import { createServer } from "node:net";
import { once } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { boundedPublicRead, createPublicReadCapacity, singlePublicRead } from "./public-read";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("finishes on a permanent stall, coalesces callers and recovers after cleanup", async () => {
  vi.useFakeTimers();
  let release!: () => void;
  const closing = new Promise<void>(resolve => { release = resolve; });
  const close = vi.fn(async () => {});
  const open = vi.fn()
    .mockReturnValueOnce({ read: () => new Promise(() => {}), close, releaseTransport: () => closing })
    .mockReturnValue({ read: async () => ["saved"], close: async () => {}, releaseTransport: async () => {} });
  const read = singlePublicRead<string[]>(open, 50);
  const stalled = Promise.allSettled([read(), read()]);
  await vi.advanceTimersByTimeAsync(50);
  expect(await stalled).toEqual([
    { status: "rejected", reason: expect.objectContaining({ code: "PUBLIC_READ_DEADLINE" }) },
    { status: "rejected", reason: expect.objectContaining({ code: "PUBLIC_READ_DEADLINE" }) },
  ]);
  expect(open).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(1);
  await expect(read()).rejects.toMatchObject({ code: "PUBLIC_READ_BUSY" });
  expect(open).toHaveBeenCalledTimes(1);
  release();
  await closing;
  await expect(read()).resolves.toEqual(["saved"]);
  expect(open).toHaveBeenCalledTimes(2);
});

it("drops a late result and closes the client only once", async () => {
  vi.useFakeTimers();
  const close = vi.fn(async () => {});
  const read = singlePublicRead(() => ({
    read: () => new Promise(resolve => setTimeout(() => resolve("late"), 100)),
    close, releaseTransport: async () => {},
  }), 25);
  const result = expect(read()).rejects.toMatchObject({ code: "PUBLIC_READ_DEADLINE" });
  await vi.advanceTimersByTimeAsync(100);
  await result;
  expect(close).toHaveBeenCalledTimes(1);
});

it("returns saved data and cancels the deadline on normal completion", async () => {
  vi.useFakeTimers();
  const close = vi.fn(async () => {});
  const read = singlePublicRead(() => ({ read: async () => ["saved"], close, releaseTransport: async () => {} }), 50);
  await expect(read()).resolves.toEqual(["saved"]);
  expect(close).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it("fails safely if the database configuration is missing", async () => {
  vi.stubEnv("DATABASE_URL", "");
  const query = vi.fn();
  await expect(boundedPublicRead(query)()).rejects.toMatchObject({ code: "DATABASE_URL_MISSING" });
  expect(query).not.toHaveBeenCalled();
});

it("ends the driver's connection when the PostgreSQL peer never completes its handshake", async () => {
  const server = createServer(socket => { socket.resume(); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture port");
  vi.stubEnv("DATABASE_URL", `postgres://fixture:fixture@127.0.0.1:${address.port}/fixture`);
  const disconnected = once(server, "connection").then(async ([socket]) => {
    await once(socket, "close");
  });
  const query = vi.fn();
  try {
    await expect(boundedPublicRead(query)()).rejects.toMatchObject({ code: "CONNECT_TIMEOUT" });
    await disconnected;
    expect(query).not.toHaveBeenCalled();
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}, 6_000);

it("closes an authenticated socket that never answers the read", async () => {
  const server = createServer(socket => {
    socket.once("data", () => socket.write(Buffer.from("5200000008000000005a0000000549", "hex")));
    socket.resume();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture port");
  vi.stubEnv("DATABASE_URL", `postgres://fixture:fixture@127.0.0.1:${address.port}/fixture`);
  const disconnected = once(server, "connection").then(async ([socket]) => {
    await once(socket, "close");
  });
  try {
    await expect(boundedPublicRead(async () => ["unreachable"])()).rejects.toMatchObject({ code: "PUBLIC_READ_DEADLINE" });
    await disconnected;
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}, 8_000);

it.each(["success", "rejection", "pending"])("recovers after driver close: %s", async mode => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  let release!: () => void;
  const released = new Promise<void>(resolve => { release = resolve; });
  const close = vi.fn(() => mode === "rejection" ? Promise.reject(new Error("private")) :
    mode === "pending" ? new Promise<void>(() => {}) : Promise.resolve());
  const open = vi.fn()
    .mockReturnValueOnce({ read: async () => 1, close, releaseTransport: () => released })
    .mockReturnValue({ read: async () => 2, close: async () => {}, releaseTransport: async () => {} });
  const read = singlePublicRead<number>(open);
  try {
    await expect(Promise.all([read(), read(), read()])).resolves.toEqual([1, 1, 1]);
    await expect(read()).rejects.toMatchObject({ code: "PUBLIC_READ_BUSY" });
    expect(open).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    release();
    await released;
    await expect(read()).resolves.toBe(2);
    expect(open).toHaveBeenCalledTimes(2);
    if (mode === "rejection") expect(log).toHaveBeenCalledWith("[public-read] driver cleanup failed", expect.any(Object));
  } finally {
    log.mockRestore();
  }
});

it("holds four shared slots until transport closure and rejects excess work without a queue", async () => {
  const acquire = createPublicReadCapacity(4);
  let finish!: () => void;
  const ready = new Promise<void>(resolve => { finish = resolve; });
  let release!: () => void;
  const closed = new Promise<void>(resolve => { release = resolve; });
  const opens = vi.fn(() => ({ read: () => ready, close: async () => {}, releaseTransport: () => closed }));
  const readers = Array.from({ length: 5 }, () => singlePublicRead(opens, 4_000, acquire));
  const first = Promise.all(readers.slice(0, 4).flatMap(read => [read(), read()]));
  await expect(readers[4]()).rejects.toMatchObject({ code: "PUBLIC_READ_BUSY" });
  expect(opens).toHaveBeenCalledTimes(4);
  finish();
  await first;
  await expect(readers[4]()).rejects.toMatchObject({ code: "PUBLIC_READ_BUSY" });
  release();
  await closed;
  await expect(readers[4]()).resolves.toBeUndefined();
  expect(opens).toHaveBeenCalledTimes(5);
});

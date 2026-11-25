import { createServer } from "node:net";
import { once } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { boundedPublicRead, singlePublicRead } from "./public-read";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("finishes on a permanent stall, coalesces callers and recovers after cleanup", async () => {
  vi.useFakeTimers();
  let release!: () => void;
  const closing = new Promise<void>(resolve => { release = resolve; });
  const close = vi.fn(() => closing);
  const open = vi.fn()
    .mockReturnValueOnce({ read: () => new Promise(() => {}), close })
    .mockReturnValue({ read: async () => ["saved"], close: async () => {} });
  const read = singlePublicRead<string[]>(open, 50);
  const stalled = Promise.allSettled([read(), read()]);
  await vi.advanceTimersByTimeAsync(50);
  expect(await stalled).toEqual([
    { status: "rejected", reason: expect.objectContaining({ code: "57014" }) },
    { status: "rejected", reason: expect.objectContaining({ code: "57014" }) },
  ]);
  expect(open).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(1);
  await expect(read()).rejects.toMatchObject({ code: "57014" });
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
    close,
  }), 25);
  const result = expect(read()).rejects.toMatchObject({ code: "57014" });
  await vi.advanceTimersByTimeAsync(100);
  await result;
  expect(close).toHaveBeenCalledTimes(1);
});

it("returns saved data and cancels the deadline on normal completion", async () => {
  vi.useFakeTimers();
  const close = vi.fn(async () => {});
  const read = singlePublicRead(() => ({ read: async () => ["saved"], close }), 50);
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
    await expect(boundedPublicRead(async () => ["unreachable"])()).rejects.toMatchObject({ code: "57014" });
    await disconnected;
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}, 8_000);

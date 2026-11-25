import { once } from "node:events";
import { createConnection, isIP, type Socket } from "node:net";
import { checkServerIdentity, connect as connectTls } from "node:tls";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { databaseUrl } from "./client";
import { connectionOptions, databaseFailure } from "./connection";
import * as schema from "./schema";

export const PUBLIC_READ_TIMEOUT_MS = 4_000;
type PublicReadDatabase = Pick<ReturnType<typeof drizzle<typeof schema>>, "select" | "execute">;

type ReadSession<T> = {
  read(): PromiseLike<T>;
  close(): Promise<void>;
  releaseTransport(): Promise<void>;
};

function unavailable(code: string) {
  return Object.assign(new Error("Public read unavailable"), { code });
}

export function createPublicReadCapacity(limit: number) {
  let inUse = 0;
  return function acquire() {
    if (inUse >= limit) throw unavailable("PUBLIC_READ_BUSY");
    inUse += 1;
    return () => { inUse -= 1; };
  };
}

// Route bundles in the same Node process must share the connection budget.
const processReads = globalThis as typeof globalThis & {
  linhaPublicReadCapacity?: ReturnType<typeof createPublicReadCapacity>;
};
const acquirePublicRead = processReads.linhaPublicReadCapacity ??= createPublicReadCapacity(4);

/** Share a pending read. Reject new callers during cleanup until capacity is released. */
export function singlePublicRead<T>(
  open: () => ReadSession<T>,
  timeoutMs = PUBLIC_READ_TIMEOUT_MS,
  acquire = acquirePublicRead,
) {
  let active: Promise<T> | "closing" | undefined;

  return async function read() {
    if (active === "closing") throw unavailable("PUBLIC_READ_BUSY");
    if (active) return active;

    const releaseCapacity = acquire();
    let session: ReadSession<T>;
    try {
      session = open();
    } catch (error) {
      releaseCapacity();
      throw error;
    }

    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(unavailable("PUBLIC_READ_DEADLINE")), timeoutMs);
    });
    const result = Promise.race([Promise.resolve().then(() => session.read()), deadline]);
    active = result;

    async function release() {
      clearTimeout(timer);
      active = "closing";
      // The driver promise is not proof of transport closure. Revoke the socket
      // independently, even when the driver's close rejects or never settles.
      void Promise.resolve().then(() => session.close()).catch(error => {
        console.error("[public-read] driver cleanup failed", databaseFailure(error));
      });
      try {
        await session.releaseTransport();
        active = undefined;
        releaseCapacity();
      } catch (error) {
        // Do not free capacity without confirmation that the transport was released.
        console.error("[public-read] transport cleanup failed", databaseFailure(error));
      }
    }

    void result.then(release, release);
    return result;
  };
}

export function boundedPublicRead<T>(read: (db: PublicReadDatabase) => PromiseLike<T>) {
  return singlePublicRead(() => {
    const { url, options } = connectionOptions(databaseUrl(), process.env.SUPABASE_DB_CA_PEM);
    const controller = new AbortController();
    const { signal } = controller;
    let ownedSocket: Socket | undefined;
    const clientOptions = {
      ...options,
      max: 1,
      connect_timeout: 2,
      // Supply the final transport so cleanup owns the same socket as Postgres.js.
      // A remote connection must still use the CA and strict verification above.
      ssl: false,
      socket: async ({ host: [host], port: [port] }: { host: string[]; port: number[] }) => {
        signal.throwIfAborted();
        if (ownedSocket && !ownedSocket.closed) throw unavailable("PUBLIC_READ_BUSY");
        const socket = createConnection({ host, port });
        ownedSocket = socket;
        await once(socket, "connect", { signal });
        if (!options.ssl) return socket;

        // PostgreSQL negotiates TLS with an eight-byte SSLRequest before the TLS handshake.
        const response = once(socket, "data", { signal });
        socket.write(Buffer.from("0000000804d2162f", "hex"));
        const [ack] = await response;
        if (!Buffer.isBuffer(ack) || ack.length !== 1 || ack[0] !== 0x53) {
          throw unavailable("PUBLIC_READ_TLS_REJECTED");
        }
        signal.throwIfAborted();
        const secured = connectTls({
          ...options.ssl,
          socket,
          servername: isIP(host) ? undefined : host,
          checkServerIdentity: (_name, certificate) => checkServerIdentity(host, certificate),
        });
        ownedSocket = secured;
        await once(secured, "secureConnect", { signal });
        return secured;
      },
    };
    const client = postgres(url, clientOptions);
    const db = drizzle(client, { schema });
    return {
      read: () => db.transaction(async tx => {
        // Scoped to this transaction, including on pooled production connections.
        await tx.execute(sql`set local statement_timeout = '2500ms'`);
        return read(tx);
      }, { accessMode: "read only" }),
      // The client is private to this operation, so closing it can't cancel unrelated work.
      close: () => client.end({ timeout: 0 }),
      releaseTransport: async () => {
        controller.abort();
        const socket = ownedSocket;
        if (!socket || socket.closed) return;
        // Wait for closure of the actual TCP or TLS transport before freeing capacity.
        const closed = new Promise<void>(resolve => { socket.once("close", resolve); });
        socket.destroy();
        await closed;
      },
    };
  });
}

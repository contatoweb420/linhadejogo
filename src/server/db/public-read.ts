import { once } from "node:events";
import { createConnection } from "node:net";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { databaseUrl } from "./client";
import { connectionOptions, databaseFailure } from "./connection";
import * as schema from "./schema";

export const PUBLIC_READ_TIMEOUT_MS = 4_000;
type PublicReadDatabase = Pick<ReturnType<typeof drizzle<typeof schema>>, "select">;

type ReadSession<T> = {
  read(): PromiseLike<T>;
  close(): Promise<void>;
};

/** Share a pending read per operation and hold its slot until cleanup finishes. */
export function singlePublicRead<T>(open: () => ReadSession<T>, timeoutMs = PUBLIC_READ_TIMEOUT_MS) {
  let active: Promise<T> | undefined;

  return async function read() {
    if (active) return active;

    const session = open();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error("Public read timed out"), { code: "57014" })), timeoutMs);
    });
    const result = Promise.race([Promise.resolve().then(() => session.read()), deadline]);
    active = result;

    async function release() {
      clearTimeout(timer);
      // If cleanup fails, keep the slot closed. Retrying could leave abandoned clients.
      try {
        await session.close();
        active = undefined;
      } catch (error) {
        console.error("[public-read] cleanup failed", databaseFailure(error));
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
    const clientOptions = {
      ...options,
      max: 1,
      connect_timeout: 2,
      // Keep ownership of the socket so a peer that ignores shutdown can't hold it open.
      // Postgres.js still negotiates TLS. It reads host from the socket for TLS SNI.
      socket: async ({ host: [host], port: [port] }: { host: string[]; port: number[] }) => {
        signal.throwIfAborted();
        const socket = createConnection({ host, port, signal });
        await once(socket, "connect", { signal });
        return Object.assign(socket, { host, port });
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
      close: async () => {
        const closing = client.end({ timeout: 0 });
        controller.abort();
        await closing;
      },
    };
  });
}

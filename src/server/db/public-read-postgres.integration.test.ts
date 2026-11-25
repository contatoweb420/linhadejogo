import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { boundedPublicRead } from "./public-read";

const fixtureUrl = process.env.LINHA_PG_FIXTURE_URL;
const caPath = process.env.LINHA_PG_FIXTURE_CA;

describe.skipIf(!fixtureUrl || !caPath)("bounded reads against disposable PostgreSQL with TLS", () => {
  let observer: ReturnType<typeof postgres>;

  beforeAll(() => {
    const target = new URL(fixtureUrl!);
    if (target.protocol !== "postgres:" || target.hostname !== "127.0.0.2" ||
        !target.port || target.pathname !== "/postgres" || target.search || target.hash) {
      throw new Error("Integration fixture must target the isolated loopback PostgreSQL listener");
    }
    const ca = readFileSync(caPath!, "utf8");
    vi.stubEnv("DATABASE_URL", fixtureUrl);
    vi.stubEnv("SUPABASE_DB_CA_PEM", ca);
    observer = postgres(fixtureUrl!, { ssl: { ca, rejectUnauthorized: true }, max: 1, connect_timeout: 2 });
  });

  afterAll(async () => {
    await observer?.end({ timeout: 0 });
    vi.unstubAllEnvs();
  });

  async function peers() {
    const rows = await observer<{ count: number }[]>`
      select count(*)::int as count from pg_stat_activity
      where datname = current_database() and backend_type = 'client backend' and pid <> pg_backend_pid()
    `;
    return rows[0].count;
  }

  const healthy = boundedPublicRead(db => db.execute<{ answer: number; tls: boolean; read_only: string }>(sql`
    select 42 as answer, (select ssl from pg_stat_ssl where pid = pg_backend_pid()) as tls,
           current_setting('transaction_read_only') as read_only
  `));

  it("reads successfully over verified TLS, then leaves no session", async () => {
    const result = await healthy();
    expect([...result]).toEqual([{ answer: 42, tls: true, read_only: "on" }]);
    await vi.waitFor(async () => expect(await peers()).toBe(0));
  }, 8_000);

  it("receives a server-generated cancellation, clears the backend and recovers", async () => {
    let pid: number | undefined;
    let slow = true;
    const read = boundedPublicRead(async db => {
      const rows = await db.execute<{ pid: number; timeout: string }>(sql`
        select pg_backend_pid() as pid, current_setting('statement_timeout') as timeout
      `);
      expect(rows[0].timeout).toBe("2500ms");
      pid = rows[0].pid;
      if (slow) await db.execute(sql`select pg_sleep(10) /* linha_fixture_public_read_timeout */`);
      return db.execute<{ answer: number }>(sql`select 42 as answer`);
    });
    const start = performance.now();
    const outcome = read().then(() => null, error => error as Error);
    await vi.waitFor(async () => {
      expect(pid).toBeDefined();
      const state = await observer<{ wait_event: string }[]>`select wait_event from pg_stat_activity where pid = ${pid!}`;
      expect(state[0]?.wait_event).toBe("PgSleep");
    });
    const error = await outcome;
    const elapsed = Math.round(performance.now() - start);
    expect(error?.cause).toMatchObject({ code: "57014", message: "canceling statement due to statement timeout" });
    expect(elapsed).toBeLessThan(4_000);
    await vi.waitFor(async () => expect(await peers()).toBe(0));
    slow = false;
    expect((await read())[0].answer).toBe(42);
    await vi.waitFor(async () => expect(await peers()).toBe(0));
    console.info(`PostgreSQL SQLSTATE 57014 (statement_timeout) in ${elapsed} ms; fixture sessions after recovery: 0`);
  }, 9_000);

  it("closes a real TLS transaction when the whole-read deadline expires", async () => {
    let block = true;
    const stalled = boundedPublicRead(async db => {
      const result = await db.execute<{ answer: number }>(sql`select 42 as answer`);
      return block ? new Promise<never>(() => {}) : result;
    });
    const result = stalled().then(() => null, error => error);
    await vi.waitFor(async () => expect(await peers()).toBe(1));
    await expect(result).resolves.toMatchObject({ code: "PUBLIC_READ_DEADLINE" });
    await vi.waitFor(async () => expect(await peers()).toBe(0));
    block = false;
    expect((await stalled())[0].answer).toBe(42);
    await vi.waitFor(async () => expect(await peers()).toBe(0));
    console.info("Application deadline: open TLS transaction released; fixture sessions after recovery: 0");
  }, 9_000);

  it("shares simultaneous operations, caps active connections at four and recovers capacity", async () => {
    let finish!: () => void;
    const gate = new Promise<void>(resolve => { finish = resolve; });
    const reads = Array.from({ length: 5 }, () => boundedPublicRead(async db => {
      const rows = await db.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
      await gate;
      return rows[0].pid;
    }));
    const pending = Promise.allSettled(reads.slice(0, 4).map(read => Promise.all([read(), read(), read()])));
    let peak = 0;
    try {
      await vi.waitFor(async () => {
        peak = Math.max(peak, await peers());
        expect(peak).toBe(4);
      });
      await expect(reads[4]()).rejects.toMatchObject({ code: "PUBLIC_READ_BUSY" });
      expect(await peers()).toBe(4);
    } finally {
      finish();
    }
    const results = await pending;
    const pids = results.map(result => {
      expect(result.status).toBe("fulfilled");
      if (result.status !== "fulfilled") throw result.reason;
      expect(new Set(result.value).size).toBe(1);
      return result.value[0];
    });
    expect(new Set(pids).size).toBe(4);
    await vi.waitFor(async () => expect(await peers()).toBe(0));
    await expect(reads[4]()).resolves.toEqual(expect.any(Number));
    await vi.waitFor(async () => expect(await peers()).toBe(0));
    console.info(`Peak public TLS sessions: ${peak}; 12 callers shared 4 operations; fifth operation rejected; remaining sessions: 0`);
  }, 9_000);
});

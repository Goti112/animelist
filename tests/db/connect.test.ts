import { EventEmitter } from "node:events";
import { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { keepConnected } from "@/db/client";

/** A pool whose first `failures` tries to open a connection fail. */
function poolFailing(failures: number) {
  let tries = 0;
  class Client extends EventEmitter {
    // The pool only keeps a connection that says it still works.
    _queryable = true;
    connect(done: (error?: Error) => void) {
      done(++tries <= failures ? new Error("socket closed") : undefined);
    }
    query(_text: unknown, _values: unknown, done: (error: Error | null, result?: unknown) => void) {
      done(null, { rows: ["answer"] });
    }
    end() {}
  }
  const pool = new Pool({ Client: Client as never });
  keepConnected(pool, 0);
  return { pool, tries: () => tries };
}

describe("keepConnected", () => {
  it("tries again when a connection cannot be opened", async () => {
    const forQuery = poolFailing(1);
    expect((await forQuery.pool.query("select 1")).rows).toEqual(["answer"]);
    const forTransaction = poolFailing(2);
    (await forTransaction.pool.connect()).release();
    expect(forTransaction.tries()).toBe(3);
  });

  it("gives up after three tries, with the reason", async () => {
    const { pool, tries } = poolFailing(9);
    await expect(pool.query("select 1")).rejects.toThrow("socket closed");
    expect(tries()).toBe(3);
  });

  it("never sends a query twice", async () => {
    const { pool } = poolFailing(0);
    const client = await pool.connect();
    const query = vi.spyOn(client, "query").mockImplementation(((...args: unknown[]) => {
      (args.at(-1) as (error: Error) => void)(new Error("lost while answering"));
    }) as never);
    client.release();
    await expect(pool.query("select 1")).rejects.toThrow("lost while answering");
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("replaces connections that died while the server was asleep", async () => {
    // Asleep, only the clock moves on: the pool's own timer to close idle ones does not.
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { pool, tries } = poolFailing(0);
      const held = await Promise.all([pool.connect(), pool.connect()]);
      for (const client of held) {
        vi.spyOn(client, "query").mockImplementation(((...args: unknown[]) => {
          (args.at(-1) as (error: Error) => void)(new Error("Connection terminated unexpectedly"));
        }) as never);
        client.release();
      }
      vi.setSystemTime(Date.now() + 60_000);
      expect((await pool.query("select 1")).rows).toEqual(["answer"]);
      expect(tries()).toBe(3);
      expect(pool.totalCount).toBe(1);

      await pool.query("select 1");
      expect(tries()).toBe(3); // Used a moment ago: kept.
    } finally {
      vi.useRealTimers();
    }
  });

  it("survives losing a connection in the middle of a transaction", async () => {
    const { pool } = poolFailing(0);
    const client = await pool.connect();
    client.emit("error", new Error("Connection terminated unexpectedly"));
    expect(pool.totalCount).toBe(0); // Whoever was using it may never give it back.
    client.release(); // Nor is it a problem if they do.

    const next = await pool.connect();
    next.release();
    expect([pool.totalCount, pool.idleCount]).toEqual([1, 1]);
    const again = await pool.connect();
    expect(again).toBe(next);
    expect(again.listenerCount("error")).toBe(1); // They do not pile up.
    again.release();
  });
});

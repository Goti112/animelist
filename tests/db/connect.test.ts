import { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { retryConnecting } from "@/db/client";

/** A pool whose first `failures` tries to open a connection fail. */
function poolFailing(failures: number) {
  let tries = 0;
  class Client {
    // The pool only keeps a connection that says it still works.
    _queryable = true;
    connect(done: (error?: Error) => void) {
      done(++tries <= failures ? new Error("socket closed") : undefined);
    }
    query(_text: unknown, _values: unknown, done: (error: Error | null, result?: unknown) => void) {
      done(null, { rows: ["answer"] });
    }
    on() {}
    once() {}
    removeListener() {}
    end() {}
  }
  const pool = new Pool({ Client: Client as never });
  retryConnecting(pool, 0);
  return { pool, tries: () => tries };
}

describe("retryConnecting", () => {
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
});

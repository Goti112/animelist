import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { verification } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { dropResets, mailReset, mayMailReset, resetMail } from "@/server/auth/password-reset";
import { mailer } from "@/server/mail";

describe("mailer", () => {
  const env = { RESEND_API_KEY: "key", EMAIL_FROM: "Animelist <hi@animelist.test>" };
  const mail = { to: "ana@test.dev", subject: "Hello", text: "Body" };
  const fetch = vi.fn();

  beforeEach(() => vi.stubGlobal("fetch", fetch.mockReset()));
  afterEach(() => vi.unstubAllGlobals());

  it("is off until both variables are set", () => {
    expect(mailer({})).toBeNull();
    expect(mailer({ RESEND_API_KEY: "key" })).toBeNull();
    expect(mailer({ EMAIL_FROM: "x" })).toBeNull();
  });

  it("sends through Resend", async () => {
    fetch.mockResolvedValue(new Response("{}"));
    await mailer(env)!(mail);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.authorization).toBe("Bearer key");
    expect(JSON.parse(init.body)).toEqual({ from: env.EMAIL_FROM, ...mail });
  });

  it("fails when refused, without the address or the key in the message", async () => {
    fetch.mockResolvedValue(new Response("ana@test.dev is invalid", { status: 422 }));
    await expect(mailer(env)!(mail)).rejects.toThrow(/^The mail was refused \(422\)$/);
  });
});

it("the mail links to our own page, whatever host the request named", () => {
  const { text } = resetMail("https://animelist.test", "a/b");
  expect(text).toContain("https://animelist.test/reset-password#token=a%2Fb");
});

describe("mayMailReset", () => {
  let db: Db;
  let tokens = 0;
  beforeEach(async () => {
    db = await createTestDb();
  });
  /** Better Auth stores the token before asking us to mail it. */
  const ask = async (userId: string, minutesAgo = 0) => {
    const token = `t${++tokens}`;
    const createdAt = new Date(Date.now() - minutesAgo * 60_000);
    await db.insert(verification).values({
      id: token,
      identifier: `reset-password:${token}`,
      value: userId,
      createdAt,
      expiresAt: new Date(createdAt.getTime() + 3_600_000),
    });
    return token;
  };
  const stored = async () => (await db.select().from(verification)).map((row) => row.id);

  it("allows three an hour, whatever was asked for in between", async () => {
    const mailed: number[] = [];
    // Somebody asks every five minutes for two hours.
    for (let minutesAgo = 120; minutesAgo >= 0; minutesAgo -= 5) {
      const now = new Date(Date.now() - minutesAgo * 60_000);
      if (await mayMailReset(db, "ana", await ask("ana", minutesAgo), now)) mailed.push(minutesAgo);
    }
    expect(mailed).toEqual([120, 115, 110, 60, 55, 50, 0]);
    expect(await mayMailReset(db, "ben", await ask("ben"))).toBe(true);
  });

  it("mails three of those asked for at once, and forgets the rest", async () => {
    const asked = [];
    for (let i = 0; i < 6; i++) asked.push(await ask("ana"));
    const allowed = await Promise.all(asked.map((token) => mayMailReset(db, "ana", token)));
    expect(allowed.filter(Boolean)).toHaveLength(3);
    expect(await stored()).toHaveLength(3);
  });

  it("a mail that could not be sent does not use up one of the three", async () => {
    const user = { id: "ana", email: "ana@test.dev" };
    const failing = vi.fn().mockRejectedValue(new Error("down"));
    for (let i = 0; i < 4; i++) {
      await expect(mailReset(db, failing, user, await ask("ana"))).rejects.toThrow("down");
    }
    expect(failing).toHaveBeenCalledTimes(4);
    const working = vi.fn().mockResolvedValue(undefined);
    await mailReset(db, working, user, await ask("ana"));
    expect(working).toHaveBeenCalledWith(expect.objectContaining({ to: user.email }));
    expect(await stored()).toHaveLength(1);
  });

  it("dropResets cancels every link of one person", async () => {
    await ask("ana");
    await ask("ana");
    const kept = await ask("ben");
    await dropResets(db, "ana");
    expect(await stored()).toEqual([kept]);
  });
});

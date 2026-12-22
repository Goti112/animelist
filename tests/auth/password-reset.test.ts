import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { verification } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { resetMail, tooManyResets } from "@/server/auth/password-reset";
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
  expect(text).toContain("https://animelist.test/reset-password?token=a%2Fb");
});

describe("tooManyResets", () => {
  let db: Db;
  beforeEach(async () => {
    db = await createTestDb();
  });
  const ask = (value: string, minutesAgo = 0, prefix = "reset-password") =>
    db.insert(verification).values({
      id: crypto.randomUUID(),
      identifier: `${prefix}:${crypto.randomUUID()}`,
      value,
      expiresAt: new Date(Date.now() + 3_600_000),
      createdAt: new Date(Date.now() - minutesAgo * 60_000),
    });

  it("allows three an hour for each person", async () => {
    for (let i = 0; i < 3; i++) await ask("ana");
    await ask("ana", 90);
    await ask("ana", 0, "other");
    await ask("ben");
    expect(await tooManyResets(db, "ana")).toBe(false);
    await ask("ana");
    expect(await tooManyResets(db, "ana")).toBe(true);
    expect(await tooManyResets(db, "ben")).toBe(false);
  });
});

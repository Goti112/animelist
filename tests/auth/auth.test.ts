import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { type Db, setDb } from "@/db/client";
import { account, user, verification } from "@/db/schema";
import { createTestDb } from "@/db/test-db";

vi.mock("better-auth/next-js", () => ({ nextCookies: () => ({ id: "none" }) }));

let db: Db;

beforeAll(async () => {
  db = await createTestDb();
  setDb(db);
  vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-only-for-this-test-0123456789");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
});
afterAll(() => {
  setDb(undefined);
  vi.unstubAllEnvs();
});

it("changing the password, either way, cancels the links already mailed", async () => {
  const { auth } = await import("@/server/auth/auth");
  const email = "ana@test.dev";
  const signedUp = await auth.api.signUpEmail({
    body: { email, password: "first-password", name: "ana" },
  });
  const link = (token: string) =>
    db.insert(verification).values({
      id: token,
      identifier: `reset-password:${token}`,
      value: signedUp.user.id,
      expiresAt: new Date(Date.now() + 3_600_000),
    });
  const links = async () => (await db.select().from(verification)).length;

  await link("one");
  await link("two");
  await auth.api.resetPassword({ body: { token: "one", newPassword: "second-password" } });
  expect(await links()).toBe(0);

  const { headers } = await auth.api.signInEmail({
    body: { email, password: "second-password" },
    returnHeaders: true,
  });
  const cookie = headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  await link("three");
  const change = (currentPassword: string) =>
    auth.api.changePassword({
      headers: new Headers({ cookie }),
      body: { currentPassword, newPassword: "third-password" },
    });
  await expect(change("wrong-password")).rejects.toThrow();
  expect(await links()).toBe(1);
  await change("second-password");
  expect(await links()).toBe(0);
  // Hashing passwords is slow on purpose.
}, 30_000);

it("deleting an account asks for its password, unless it has none", async () => {
  const { auth } = await import("@/server/auth/auth");
  const signUp = async (email: string) => {
    const { headers, response } = await auth.api.signUpEmail({
      body: { email, password: "first-password", name: "x" },
      returnHeaders: true,
    });
    const cookie = headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const remove = (body: { password?: string }) =>
      auth.api.deleteUser({ headers: new Headers({ cookie }), body });
    return { id: response.user.id, remove };
  };
  const ids = async () => (await db.select().from(user)).map((row) => row.id);

  const ben = await signUp("ben@test.dev");
  await expect(ben.remove({})).rejects.toThrow("Invalid password");
  await expect(ben.remove({ password: "wrong-password" })).rejects.toThrow("Invalid password");
  expect(await ids()).toContain(ben.id);
  await ben.remove({ password: "first-password" });
  expect(await ids()).not.toContain(ben.id);

  const google = await signUp("google@test.dev");
  await db.update(account).set({ password: null }).where(eq(account.userId, google.id));
  await google.remove({});
  expect(await ids()).not.toContain(google.id);
}, 30_000);

it("allows few tries at the password when deleting an account", async () => {
  vi.stubEnv("NODE_ENV", "production"); // The limit is off elsewhere.
  vi.resetModules();
  const client = await import("@/db/client");
  client.setDb(db);
  const { auth } = await import("@/server/auth/auth");
  const tryOnce = async () => {
    const response = await auth.handler(
      new Request("http://localhost:3000/api/auth/delete-user", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          "x-forwarded-for": "9.9.9.9",
        },
        body: JSON.stringify({ password: "a-guess" }),
      }),
    );
    return response.status;
  };
  expect([await tryOnce(), await tryOnce(), await tryOnce(), await tryOnce()]).toEqual([
    401, 401, 401, 429,
  ]);
}, 30_000);

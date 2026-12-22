import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { type Db, setDb } from "@/db/client";
import { account } from "@/db/schema";
import { createTestDb } from "@/db/test-db";

vi.mock("better-auth/next-js", () => ({ nextCookies: () => ({ id: "none" }) }));

const ORIGIN = "http://localhost:3000";
let db: Db;
let auth: typeof import("@/server/auth/auth").auth;

beforeAll(async () => {
  db = await createTestDb();
  setDb(db);
  vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-only-for-this-test-0123456789");
  vi.stubEnv("BETTER_AUTH_URL", ORIGIN);
  vi.stubEnv("GOOGLE_CLIENT_ID", "test-client");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-secret");
  ({ auth } = await import("@/server/auth/auth"));
});
afterAll(() => {
  setDb(undefined);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const cookiesOf = (headers: Headers) =>
  headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Goes to Google and back as `who`; returns where they end and whether they are signed in. */
async function throughGoogle(
  path: "sign-in/social" | "link-social",
  who: { sub: string; email: string },
  { cookie = "", error = "" } = {},
) {
  const start = await auth.handler(
    new Request(`${ORIGIN}/api/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, cookie },
      body: JSON.stringify({
        provider: "google",
        callbackURL: "/list",
        errorCallbackURL: path === "link-social" ? "/settings" : "/sign-in?next=%2Ffeed",
      }),
    }),
  );
  const google = new URL((await start.json()).url).searchParams;
  vi.stubGlobal("fetch", async () => {
    const claims = {
      ...who,
      name: "x",
      email_verified: true,
      iss: "https://accounts.google.com",
      aud: "test-client",
      exp: Math.floor(Date.now() / 1000) + 600,
      nonce: google.get("nonce") ?? undefined,
    };
    const id_token = `${encode({ alg: "RS256" })}.${encode(claims)}.c2lnbmF0dXJl`;
    return Response.json({ access_token: "a", id_token, token_type: "Bearer", expires_in: 600 });
  });
  const back = new URLSearchParams({ state: google.get("state")! });
  if (error) back.set("error", error);
  else back.set("code", "a-code");
  const end = await auth.handler(
    new Request(`${ORIGIN}/api/auth/callback/google?${back}`, {
      headers: { cookie: [cookie, cookiesOf(start.headers)].filter(Boolean).join("; ") },
    }),
  );
  const to = new URL(end.headers.get("location")!, ORIGIN);
  return { to: to.pathname + to.search, signedIn: cookiesOf(end.headers).includes("session_token=") };
}

const ana = { sub: "google-ana", email: "ana@test.dev" };

it("Google joins an account with a password only from inside it", async () => {
  const { headers, response } = await auth.api.signUpEmail({
    body: { email: ana.email, password: "first-password", name: "ana" },
    returnHeaders: true,
  });
  const cookie = cookiesOf(headers);
  const ways = async () =>
    (await db.select().from(account).where(eq(account.userId, response.user.id)))
      .map((row) => row.providerId)
      .sort();

  // Nobody has proved the address of that account is theirs.
  const refused = await throughGoogle("sign-in/social", ana);
  expect(refused.to).toBe("/sign-in?next=%2Ffeed&error=account_not_linked");
  expect(await ways()).toEqual(["credential"]);

  const other = { sub: "google-other", email: "other@test.dev" };
  const mismatch = await throughGoogle("link-social", other, { cookie });
  expect(mismatch.to).toMatch(/^\/settings\?error=email_does_not_match/);
  expect(await ways()).toEqual(["credential"]);

  expect((await throughGoogle("link-social", ana, { cookie })).to).toBe("/list");
  expect(await ways()).toEqual(["credential", "google"]);
  expect(await throughGoogle("sign-in/social", ana)).toEqual({ to: "/list", signedIn: true });

  // The address may have changed hands since.
  const successor = await throughGoogle("sign-in/social", { ...ana, sub: "google-successor" });
  expect(successor).toEqual({ to: "/sign-in?next=%2Ffeed&error=account_not_linked", signedIn: false });
  expect(await ways()).toEqual(["credential", "google"]);
}, 30_000);

it("coming back from Google with a problem ends on our own page", async () => {
  const cancelled = await throughGoogle("sign-in/social", ana, { error: "access_denied" });
  expect(cancelled.to).toBe("/sign-in?next=%2Ffeed&error=access_denied");
  const lost = await auth.handler(new Request(`${ORIGIN}/api/auth/callback/google?code=x&state=y`));
  expect(new URL(lost.headers.get("location")!, ORIGIN).pathname).toBe("/sign-in");
});

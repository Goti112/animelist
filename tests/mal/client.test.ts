import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createHttpMalClient,
  getMalClient,
  MalListPrivateError,
  MalRejectedError,
  MalUnavailableError,
  MalUserNotFoundError,
} from "@/server/mal/client";
import page1 from "../import/fixtures/mal-animelist-page1.json";
import page2 from "../import/fixtures/mal-animelist-page2.json";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Replies in order; a call beyond the last reply fails the test. */
function fakeFetch(...replies: (() => Response)[]) {
  return vi.fn<typeof fetch>(async () => {
    const reply = replies.shift();
    if (!reply) throw new Error("unexpected extra request");
    return reply();
  });
}

const listWith = (fetch: typeof globalThis.fetch, username = "someone") =>
  createHttpMalClient({ clientId: "test-id", fetch }).getUserList(username);

afterEach(() => vi.unstubAllEnvs());

describe("createHttpMalClient", () => {
  it("sends the client id and follows paging.next", async () => {
    const fetch = fakeFetch(
      () => json(page1),
      () => json(page2),
    );
    const items = await listWith(fetch, "fixture_user");

    expect(items.map((i) => i.node.id)).toEqual([52991, 21, 99999999, 205]);
    expect(String(fetch.mock.calls[0][0])).toBe(
      "https://api.myanimelist.net/v2/users/fixture_user/animelist?fields=list_status&limit=1000&nsfw=true",
    );
    expect(String(fetch.mock.calls[1][0])).toBe(page1.paging.next);
    for (const [, init] of fetch.mock.calls) {
      expect(new Headers(init?.headers).get("X-MAL-CLIENT-ID")).toBe("test-id");
    }
  });

  it("does not send the client id to another host", async () => {
    const fetch = fakeFetch(() =>
      json({ data: [], paging: { next: "https://example.com/v2/users/x/animelist" } }),
    );
    await expect(listWith(fetch)).rejects.toThrow(MalUnavailableError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    [400, MalRejectedError],
    [404, MalUserNotFoundError],
    [401, MalListPrivateError],
    [403, MalListPrivateError],
    [429, MalUnavailableError],
    [500, MalUnavailableError],
  ])("turns a %i into the right error", async (status, error) => {
    await expect(listWith(fakeFetch(() => json({ error: "x" }, status)))).rejects.toThrow(error);
  });

  it("never repeats the client id when it is rejected", async () => {
    const echo = fakeFetch(() => json({ message: `Invalid client id test-id ${"x".repeat(999)}` }, 400));
    const error: Error = await listWith(echo).then(() => expect.fail(), (e) => e);
    expect(error.message).toMatch(/Invalid client id/);
    expect(error.message).not.toContain("test-id");
    expect(error.message.length).toBeLessThan(300);
    await expect(listWith(fakeFetch(() => json(null, 400)))).rejects.toThrow(MalRejectedError);
  });

  it("treats a network failure and a non-JSON answer as unavailable", async () => {
    await expect(listWith(fakeFetch())).rejects.toThrow(MalUnavailableError);
    await expect(listWith(fakeFetch(() => new Response("<html>")))).rejects.toThrow(
      MalUnavailableError,
    );
    await expect(listWith(fakeFetch(() => json({ hello: 1 })))).rejects.toThrow(
      MalUnavailableError,
    );
  });

  it("says how long MyAnimeList asked to wait", async () => {
    const limited = () => new Response("", { status: 429, headers: { "Retry-After": "7" } });
    await expect(listWith(fakeFetch(limited))).rejects.toMatchObject({ retryAfterMs: 7000 });
    await expect(listWith(fakeFetch(() => json({}, 500)))).rejects.toMatchObject({
      retryAfterMs: undefined,
    });
  });

  it("gives up on a list that never ends", async () => {
    const endless = vi.fn<typeof fetch>(async () =>
      json({ data: [], paging: { next: "https://api.myanimelist.net/v2/again" } }),
    );
    await expect(listWith(endless)).rejects.toThrow(MalUnavailableError);
  });

  it("times out", async () => {
    const hanging = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
        ),
    );
    const client = createHttpMalClient({ clientId: "test-id", fetch: hanging, timeoutMs: 5 });
    await expect(client.getUserList("someone")).rejects.toThrow(MalUnavailableError);
  });

  it("URL-encodes usernames", async () => {
    const fetch = fakeFetch(() => json(page2));
    await listWith(fetch, "a/b");
    expect(String(fetch.mock.calls[0][0])).toContain("/users/a%2Fb/animelist");
  });
});

describe("getMalClient", () => {
  it("is null without MAL_CLIENT_ID and MAL_MOCK", () => {
    vi.stubEnv("MAL_CLIENT_ID", "");
    vi.stubEnv("MAL_MOCK", "");
    expect(getMalClient()).toBeNull();
    vi.stubEnv("MAL_CLIENT_ID", "test-id");
    expect(getMalClient()).not.toBeNull();
  });

  it("forgives the blanks around a pasted client id", async () => {
    vi.stubEnv("MAL_MOCK", "");
    vi.stubEnv("MAL_CLIENT_ID", " test-id\n");
    const fetch = fakeFetch(() => json(page2));
    vi.stubGlobal("fetch", fetch);
    await getMalClient()!.getUserList("someone");
    vi.unstubAllGlobals();
    expect(fetch.mock.calls[0][1]?.headers).toEqual({ "X-MAL-CLIENT-ID": "test-id" });
    vi.stubEnv("MAL_CLIENT_ID", " ");
    expect(getMalClient()).toBeNull();
  });

  it("serves fixtures with MAL_MOCK=1", async () => {
    vi.stubEnv("MAL_MOCK", "1");
    const client = getMalClient()!;
    expect(await client.getUserList("fixture_user")).toHaveLength(4);
    await expect(client.getUserList("private_user")).rejects.toThrow(MalListPrivateError);
    await expect(client.getUserList("nobody")).rejects.toThrow(MalUserNotFoundError);
  });
});

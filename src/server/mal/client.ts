import type { MalApiListItem } from "@/server/import/normalize";
import { createFixtureMalClient } from "./fixture-client";

const API = "https://api.myanimelist.net";

export interface MalClient {
  /** The whole public list, adult titles included. */
  getUserList(username: string): Promise<MalApiListItem[]>;
}

export class MalUserNotFoundError extends Error {
  override name = "MalUserNotFoundError";
}

export class MalListPrivateError extends Error {
  override name = "MalListPrivateError";
}

/** MyAnimeList does not take our requests, as with a wrong client id: waiting will not help. */
export class MalRejectedError extends Error {
  override name = "MalRejectedError";
}

/** MyAnimeList is down, rate-limiting us or answering garbage. */
export class MalUnavailableError extends Error {
  override name = "MalUnavailableError";
  /** How long MyAnimeList asked to wait, if it did. */
  readonly retryAfterMs: number | undefined;
  constructor(message: string, options: ErrorOptions & { retryAfterMs?: number } = {}) {
    super(message, options);
    this.retryAfterMs = options.retryAfterMs;
  }
}

const PAGE_SIZE = 1000;
/** Far more than there are anime. */
const MAX_PAGES = 100;

interface ListPage {
  data: MalApiListItem[];
  paging?: { next?: string };
}

export function createHttpMalClient({
  clientId,
  fetch: doFetch = fetch,
  timeoutMs = 10_000,
}: {
  clientId: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): MalClient {
  async function getPage(url: string): Promise<ListPage> {
    // `paging.next` comes from the response: never send the client id anywhere else.
    if (!url.startsWith(`${API}/`)) throw new MalUnavailableError("Unexpected next page URL");
    let response: Response;
    let body: ListPage | null = null;
    try {
      response = await doFetch(url, {
        headers: { "X-MAL-CLIENT-ID": clientId },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) body = await response.json();
    } catch (cause) {
      throw new MalUnavailableError("MyAnimeList request failed", { cause });
    }
    if (response.status === 400) {
      const answer = await response.json().catch(() => null);
      const reason = String(answer?.message).replaceAll(clientId, "<client id>").slice(0, 200);
      throw new MalRejectedError(`MyAnimeList rejected the request: ${reason}`);
    }
    if (response.status === 404) throw new MalUserNotFoundError();
    if (response.status === 401 || response.status === 403) throw new MalListPrivateError();
    if (!Array.isArray(body?.data)) {
      throw new MalUnavailableError(`MyAnimeList answered ${response.status} without a list`, {
        // Absent or a date: NaN or 0, and the caller picks its own wait.
        retryAfterMs: Number(response.headers.get("Retry-After")) * 1000 || undefined,
      });
    }
    return body;
  }

  return {
    async getUserList(username) {
      const items: MalApiListItem[] = [];
      let url: string | undefined =
        `${API}/v2/users/${encodeURIComponent(username)}/animelist` +
        `?fields=list_status&limit=${PAGE_SIZE}&nsfw=true`;
      for (let n = 1; url; n++) {
        if (n > MAX_PAGES) throw new MalUnavailableError("MyAnimeList's list does not end");
        const page: ListPage = await getPage(url);
        items.push(...page.data);
        url = page.paging?.next;
      }
      return items;
    },
  };
}

/** Null when no client id is configured: importing by MyAnimeList username is not offered. */
export function getMalClient(): MalClient | null {
  if (process.env.MAL_MOCK === "1") return createFixtureMalClient();
  const clientId = process.env.MAL_CLIENT_ID?.trim();
  return clientId ? createHttpMalClient({ clientId }) : null;
}

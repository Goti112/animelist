import page1 from "../../../tests/import/fixtures/mal-animelist-page1.json" with { type: "json" };
import page2 from "../../../tests/import/fixtures/mal-animelist-page2.json" with { type: "json" };
import {
  type MalClient,
  MalListPrivateError,
  MalRejectedError,
  MalUnavailableError,
  MalUserNotFoundError,
} from "./client";

/** Serves recorded MyAnimeList responses; used by e2e tests through `MAL_MOCK=1`. */
export function createFixtureMalClient(): MalClient {
  return {
    async getUserList(username) {
      if (username === "private_user") throw new MalListPrivateError();
      if (username === "rejected_user") throw new MalRejectedError("fixture rejection");
      if (username === "unavailable_user") throw new MalUnavailableError("fixture outage", { retryAfterMs: 1 });
      if (username !== "fixture_user") throw new MalUserNotFoundError();
      return [...page1.data, ...page2.data];
    },
  };
}

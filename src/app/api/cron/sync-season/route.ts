import { getDb } from "@/db/client";
import { AniListUnavailableError, getAniListClient } from "@/server/anilist/client";
import { currentSeason, syncSeason } from "@/server/catalog/season";

/** Called daily by the schedule in `vercel.json`, which sends `CRON_SECRET`. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const { season, year } = currentSeason(new Date());
  try {
    // Nobody is waiting on this request, so it can sit out AniList's rate limit.
    const client = getAniListClient({ maxRetries: 2, timeoutMs: 10_000 });
    return Response.json(await syncSeason(getDb(), client, season, year));
  } catch (error) {
    if (!(error instanceof AniListUnavailableError)) throw error;
    console.error("Season sync stopped: AniList is unavailable", error);
    return Response.json({ error: "anilist_unavailable" }, { status: 503 });
  }
}

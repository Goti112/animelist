import { start } from "workflow/api";
import { currentSeason } from "@/server/catalog/season";
import { isCronRequest } from "@/server/cron";
import { seasonSyncWorkflow } from "@/workflows/season";

/** Called daily by the schedule in `vercel.json`. */
export async function GET(request: Request) {
  if (!isCronRequest(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const { season, year } = currentSeason(new Date());
  const run = await start(seasonSyncWorkflow, [season, year]);
  return Response.json({ runId: run.runId }, { status: 202 });
}

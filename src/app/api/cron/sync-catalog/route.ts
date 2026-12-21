import { start } from "workflow/api";
import { isCronRequest } from "@/server/cron";
import { CATALOG_SCOPES, catalogSyncWorkflow } from "@/workflows/catalog";

/** Called by the schedules in `vercel.json`: recent years weekly, the full catalog monthly. */
export async function GET(request: Request) {
  if (!isCronRequest(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const requested = new URL(request.url).searchParams.get("scope") ?? "recent";
  const scope = CATALOG_SCOPES.find((s) => s === requested);
  if (!scope) return Response.json({ error: "invalid_scope" }, { status: 400 });

  const run = await start(catalogSyncWorkflow, [scope]);
  return Response.json({ runId: run.runId }, { status: 202 });
}

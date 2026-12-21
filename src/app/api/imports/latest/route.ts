import { getDb } from "@/db/client";
import { getUserId } from "@/server/auth/session";
import { getLatestImport } from "@/server/import/jobs";

/** Polled by the import page while an import runs. */
export async function GET() {
  const userId = await getUserId();
  if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json({ job: await getLatestImport(getDb(), userId) });
}

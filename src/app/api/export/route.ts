import { getDb } from "@/db/client";
import { getUserId } from "@/server/auth/session";
import { exportList } from "@/server/list/export";

export async function GET() {
  const userId = await getUserId();
  if (!userId) return new Response("Unauthorized", { status: 401 });
  return Response.json(await exportList(getDb(), userId), {
    headers: {
      "content-disposition": 'attachment; filename="anime-list.json"',
      "cache-control": "no-store",
    },
  });
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ImportForm } from "@/components/import/ImportForm";
import { ImportStatus } from "@/components/import/ImportStatus";
import { RowsSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import { withNext } from "@/lib/next-path";
import { getUserId } from "@/server/auth/session";
import { getLatestImport } from "@/server/import/jobs";
import { getMalClient } from "@/server/mal/client";
import { getProfileByUserId } from "@/server/profiles/service";

export const metadata: Metadata = { title: "Import your list" };

async function ImportContent() {
  const userId = await getUserId();
  if (!userId) redirect(withNext("/sign-in", "/import"));
  const db = getDb();
  if (!(await getProfileByUserId(db, userId))) redirect(withNext("/onboarding", "/import"));
  const job = await getLatestImport(db, userId);
  const busy = job?.status === "pending" || job?.status === "running";
  return (
    <>
      {job && <ImportStatus key={job.id} initial={job} />}
      <ImportForm malAvailable={getMalClient() !== null} busy={busy} />
    </>
  );
}

export default function ImportPage() {
  return (
    <main className="page flex max-w-3xl flex-col gap-8">
      <div>
        <h1 className="page-title">Import your list</h1>
        <p className="mt-3 max-w-prose text-muted">
          Shows you already have keep whichever progress is further along. Your scores are never
          replaced.
        </p>
      </div>
      <Suspense fallback={<RowsSkeleton rows={2} />}>
        <ImportContent />
      </Suspense>
    </main>
  );
}

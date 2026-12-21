import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ImportForm } from "@/components/import/ImportForm";
import { ImportStatus } from "@/components/import/ImportStatus";
import { getDb } from "@/db/client";
import { getUserId } from "@/server/auth/session";
import { getLatestImport } from "@/server/import/jobs";
import { getMalClient } from "@/server/mal/client";
import { getProfileByUserId } from "@/server/profiles/service";

export const metadata: Metadata = { title: "Import your list" };

async function ImportContent() {
  const userId = await getUserId();
  if (!userId) redirect("/sign-in");
  const db = getDb();
  if (!(await getProfileByUserId(db, userId))) redirect("/onboarding");
  const job = await getLatestImport(db, userId);
  return (
    <>
      <ImportForm malAvailable={getMalClient() !== null} />
      {job && <ImportStatus key={job.id} initial={job} />}
    </>
  );
}

export default function ImportPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-12">
      <div>
        <h1 className="text-2xl font-semibold">Import your list</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          Shows you already have keep whichever progress is further along. Your scores are never
          replaced.
        </p>
      </div>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <ImportContent />
      </Suspense>
    </main>
  );
}

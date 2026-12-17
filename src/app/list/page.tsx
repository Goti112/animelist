import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db/client";
import { getUserId } from "@/server/auth/session";
import { getProfileByUserId } from "@/server/profiles/service";

async function ListContent() {
  const userId = await getUserId();
  if (!userId) redirect("/sign-in");
  const profile = await getProfileByUserId(getDb(), userId);
  if (!profile) redirect("/onboarding");
  return (
    <>
      <h1 className="text-2xl font-semibold">@{profile.username}</h1>
      <p className="mt-4 text-zinc-600 dark:text-zinc-400">Your list is empty</p>
    </>
  );
}

export default function ListPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <ListContent />
      </Suspense>
    </main>
  );
}

import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { SaveProvider, VisibilityToggle } from "@/components/profile/SaveButton";
import { ConnectGoogle } from "@/components/settings/ConnectGoogle";
import { DeleteAccount, PasswordForm, UsernameForm } from "@/components/settings/SettingsForms";
import { RowsSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import { account } from "@/db/schema";
import { withNext } from "@/lib/next-path";
import { googleSignIn } from "@/server/auth/auth";
import { getUserId } from "@/server/auth/session";
import { getProfileByUserId } from "@/server/profiles/service";

export const metadata: Metadata = { title: "Settings" };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-4 border-t pt-6 sm:grid-cols-[12rem_1fr]">
      <h2 className="section-title">{title}</h2>
      <div className="flex flex-col items-start gap-3">{children}</div>
    </section>
  );
}

async function Settings() {
  const userId = await getUserId();
  if (!userId) redirect(withNext("/sign-in", "/settings"));
  const db = getDb();
  const [profile, accounts] = await Promise.all([
    getProfileByUserId(db, userId),
    db
      .select({ provider: account.providerId })
      .from(account)
      .where(eq(account.userId, userId)),
  ]);
  if (!profile) redirect(withNext("/onboarding", "/settings"));
  const has = (provider: string) => accounts.some((one) => one.provider === provider);
  const hasPassword = has("credential");

  return (
    <div className="flex flex-col gap-8">
      <Section title="Profile">
        <UsernameForm username={profile.username} />
      </Section>
      <Section title="Privacy">
        <p className="max-w-prose">
          {profile.isPublic
            ? "Your profile is public: anyone with the link can see your list."
            : "Your profile is private: others only see your username."}
        </p>
        <SaveProvider>
          <VisibilityToggle isPublic={profile.isPublic} />
        </SaveProvider>
      </Section>
      {hasPassword && (
        <Section title="Password">
          <PasswordForm />
        </Section>
      )}
      {googleSignIn && (
        <Section title="Google">
          <ConnectGoogle connected={has("google")} />
        </Section>
      )}
      <Section title="Your data">
        <p className="max-w-prose">Everything on your list, with scores and dates, as a JSON file.</p>
        <a href="/api/export" download className="btn">
          Download my list
        </a>
      </Section>
      <Section title="Account">
        <DeleteAccount username={profile.username} hasPassword={hasPassword} />
      </Section>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <main className="page flex max-w-3xl flex-col gap-10">
      <h1 className="page-title">Settings</h1>
      <Suspense fallback={<RowsSkeleton />}>
        <Settings />
      </Suspense>
    </main>
  );
}

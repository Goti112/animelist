import { and, count, eq, gt, like } from "drizzle-orm";
import type { Db } from "@/db/client";
import { verification } from "@/db/schema";
import { APP_NAME } from "@/lib/config";

const MAX_PER_HOUR = 3;

/** Counting the one just asked for. Keeps anyone from filling somebody else's inbox. */
export async function tooManyResets(db: Db, userId: string): Promise<boolean> {
  const [{ asked }] = await db
    .select({ asked: count() })
    .from(verification)
    .where(
      and(
        eq(verification.value, userId),
        like(verification.identifier, "reset-password:%"),
        gt(verification.createdAt, new Date(Date.now() - 3_600_000)),
      ),
    );
  return asked > MAX_PER_HOUR;
}

export function resetMail(site: string, token: string): { subject: string; text: string } {
  const link = new URL("/reset-password", site);
  link.searchParams.set("token", token);
  return {
    subject: `Choose a new password for ${APP_NAME}`,
    text: `Someone asked for a new password for your ${APP_NAME} account.

To choose it, open this link within the next hour:
${link}

If it wasn't you, ignore this message: your password stays as it is.
`,
  };
}

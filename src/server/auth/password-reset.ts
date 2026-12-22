import { and, asc, eq, gt, like } from "drizzle-orm";
import type { Db } from "@/db/client";
import { verification } from "@/db/schema";
import { APP_NAME } from "@/lib/config";

const MAX_PER_HOUR = 3;

const resetsOf = (userId: string) =>
  and(eq(verification.value, userId), like(verification.identifier, "reset-password:%"));

/** After a password change, the links mailed before it must not undo it. */
export async function dropResets(db: Db, userId: string): Promise<void> {
  await db.delete(verification).where(resetsOf(userId));
}

/**
 * Whether to mail the link just asked for. Keeps anyone from filling somebody else's inbox.
 * One not mailed is forgotten, so that only mailed ones count: otherwise, asking all the time
 * would keep the owner from ever getting theirs.
 */
export async function mayMailReset(
  db: Db,
  userId: string,
  token: string,
  now = new Date(),
): Promise<boolean> {
  const identifier = `reset-password:${token}`;
  const hourAgo = new Date(now.getTime() - 3_600_000);
  const recent = await db
    .select({ identifier: verification.identifier })
    .from(verification)
    .where(and(resetsOf(userId), gt(verification.createdAt, hourAgo)))
    .orderBy(asc(verification.createdAt), asc(verification.id));
  // By their order, so that several at once agree on which are the first three.
  const place = recent.findIndex((one) => one.identifier === identifier);
  if (place !== -1 && place < MAX_PER_HOUR) return true;
  await db.delete(verification).where(eq(verification.identifier, identifier));
  return false;
}

export function resetMail(site: string, token: string): { subject: string; text: string } {
  const link = new URL("/reset-password", site);
  // After the #, which browsers never send: it stays out of the server's logs.
  link.hash = new URLSearchParams({ token }).toString();
  return {
    subject: `Choose a new password for ${APP_NAME}`,
    text: `Someone asked for a new password for your ${APP_NAME} account.

To choose it, open this link within the next hour:
${link}

If it wasn't you, ignore this message: your password stays as it is.
`,
  };
}

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { mailer } from "@/server/mail";
import { dropResets, mayMailReset, resetMail } from "./password-reset";

/** Null until both variables are set; the button is hidden then. */
export const googleSignIn =
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? {
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      }
    : null;

const sendMail = mailer(process.env);
export const canResetPassword = sendMail !== null;

export const auth = betterAuth({
  database: drizzleAdapter(getDb(), { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: sendMail
      ? async ({ user, token }) => {
          // Afterwards, or the wait would tell which addresses have an account.
          after(async () => {
            try {
              if (!(await mayMailReset(getDb(), user.id, token))) return;
              // Not the address in the request, which anyone can make up.
              const site = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
              await sendMail({ to: user.email, ...resetMail(site, token) });
            } catch (error) {
              console.error("Could not send a password reset mail", error);
            }
          });
        }
      : undefined,
    onPasswordReset: ({ user }) => dropResets(getDb(), user.id),
  },
  // In the database: each server has a memory of its own, and forgets.
  rateLimit: { storage: "database" },
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/change-password" || isAPIError(ctx.context.returned)) return;
      const userId = ctx.context.session?.user.id;
      if (userId) await dropResets(getDb(), userId);
    }),
  },
  socialProviders: googleSignIn ? { google: googleSignIn } : {},
  user: { deleteUser: { enabled: true } },
  plugins: [nextCookies()], // must stay last
});

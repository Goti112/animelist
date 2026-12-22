import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { mailer } from "@/server/mail";
import { dropResets, mailReset } from "./password-reset";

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
              await mailReset(getDb(), sendMail, user, token);
            } catch (error) {
              console.error("Could not send a password reset mail", error);
            }
          });
        }
      : undefined,
    onPasswordReset: ({ user }) => dropResets(getDb(), user.id),
  },
  // In the database: each server has a memory of its own, and forgets.
  rateLimit: {
    enabled: process.env.NODE_ENV === "production",
    storage: "database",
    // It takes a password, so as few tries as signing in.
    customRules: { "/delete-user": { window: 10, max: 3 } },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // Better Auth does without it for a day after signing in.
      if (ctx.path !== "/delete-user" || ctx.body?.password) return;
      const session = await getSessionFromCtx(ctx);
      if (!session) return;
      const own = await ctx.context.internalAdapter.findCredentialAccount(session.user.id);
      if (own?.password) {
        throw APIError.from("BAD_REQUEST", {
          code: "INVALID_PASSWORD",
          message: "Invalid password",
        });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/change-password" || isAPIError(ctx.context.returned)) return;
      const userId = ctx.context.session?.user.id;
      if (userId) await dropResets(getDb(), userId);
    }),
  },
  // For those who come back from Google without saying where they came from.
  onAPIError: { errorURL: `${process.env.BETTER_AUTH_URL ?? ""}/sign-in` },
  // Google joins an account only from its settings: an address may change hands.
  account: { accountLinking: { disableImplicitLinking: true } },
  socialProviders: googleSignIn ? { google: googleSignIn } : {},
  user: { deleteUser: { enabled: true } },
  plugins: [nextCookies()], // must stay last
});

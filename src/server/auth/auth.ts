import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { mailer } from "@/server/mail";
import { resetMail, tooManyResets } from "./password-reset";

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
              if (await tooManyResets(getDb(), user.id)) return;
              // Not the address in the request, which anyone can make up.
              const site = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
              await sendMail({ to: user.email, ...resetMail(site, token) });
            } catch (error) {
              console.error("Could not send a password reset mail", error);
            }
          });
        }
      : undefined,
  },
  socialProviders: googleSignIn ? { google: googleSignIn } : {},
  user: { deleteUser: { enabled: true } },
  plugins: [nextCookies()], // must stay last
});

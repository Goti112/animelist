import { appendFile } from "node:fs/promises";

export interface Mail {
  to: string;
  subject: string;
  text: string;
}
export type SendMail = (mail: Mail) => Promise<void>;

/** Null until mail is set up; whatever needs it is hidden then. */
export function mailer(env: Record<string, string | undefined>): SendMail | null {
  // For tests: a file that gets a line of JSON for each mail.
  const outbox = env.MAIL_MOCK;
  if (outbox && !env.VERCEL) return (mail) => appendFile(outbox, `${JSON.stringify(mail)}\n`);

  const { RESEND_API_KEY: key, EMAIL_FROM: from } = env;
  if (!key || !from) return null;
  return async (mail) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from, ...mail }),
      signal: AbortSignal.timeout(10_000),
    });
    // The answer may repeat the address, which has no place in the logs.
    if (!response.ok) throw new Error(`The mail was refused (${response.status})`);
  };
}

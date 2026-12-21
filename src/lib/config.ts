import { z } from "zod";

export const APP_NAME = "Animelist";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(16),
  BETTER_AUTH_URL: z.string().url(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  CRON_SECRET: z.string().min(16),
  ANILIST_MOCK: z.string().optional(),
  MAL_CLIENT_ID: z.string().optional(),
  MAL_MOCK: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/** Parsed on first use so `next build` and unit tests don't need every variable. */
export function getEnv(): Env {
  cached ??= envSchema.parse(process.env);
  return cached;
}

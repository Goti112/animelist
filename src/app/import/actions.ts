"use server";

import { revalidatePath } from "next/cache";
import { start } from "workflow/api";
import { getDb } from "@/db/client";
import { getUserId } from "@/server/auth/session";
import { createImportJob, failImport, markRunning } from "@/server/import/jobs";
import { InvalidImportFileError, parseMalExport } from "@/server/import/normalize";
import { getMalClient } from "@/server/mal/client";
import { importWorkflow } from "@/workflows/import";

export type StartImportError =
  | "unauthorized"
  | "invalid_username"
  | "invalid_file"
  | "empty_list"
  | "file_too_large"
  | "already_running"
  | "mal_not_configured"
  | "unexpected";
export type StartImportState = null | { ok: true } | { ok: false; error: StartImportError };

type JobInput = Parameters<typeof createImportJob>[2];

/** The job the form asks for, or why it cannot be. */
async function readForm(form: FormData): Promise<JobInput | StartImportError> {
  const source = form.get("source");
  if (source === "mal_xml") {
    const file = form.get("file");
    if (!(file instanceof File)) return "invalid_file";
    try {
      const payload = parseMalExport(new Uint8Array(await file.arrayBuffer()));
      return payload.length ? { source, payload } : "empty_list";
    } catch (error) {
      if (!(error instanceof InvalidImportFileError)) throw error;
      return error.reason === "too_large" ? "file_too_large" : "invalid_file";
    }
  }
  if (source !== "mal" && source !== "anilist") return "unexpected";
  if (source === "mal" && !getMalClient()) return "mal_not_configured";
  const username = String(form.get("username") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{2,20}$/.test(username)) return "invalid_username";
  return { source, externalUsername: username };
}

export async function startImportAction(
  _prev: StartImportState,
  form: FormData,
): Promise<StartImportState> {
  try {
    const userId = await getUserId();
    if (!userId) return { ok: false, error: "unauthorized" };
    const input = await readForm(form);
    if (typeof input === "string") return { ok: false, error: input };

    const db = getDb();
    const created = await createImportJob(db, userId, input);
    if (!created.ok) return { ok: false, error: created.reason };
    try {
      const run = await start(importWorkflow, [created.job.id]);
      await markRunning(db, created.job.id, run.runId);
    } catch (error) {
      await failImport(db, created.job.id, "unexpected");
      throw error;
    }
    revalidatePath("/import");
    return { ok: true };
  } catch (error) {
    console.error("Could not start an import", error);
    return { ok: false, error: "unexpected" };
  }
}

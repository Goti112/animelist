"use client";

import { useActionState, useState } from "react";
import {
  startImportAction,
  type StartImportError,
  type StartImportState,
} from "@/app/import/actions";
import { MAX_EXPORT_BYTES, SOURCE_LABELS } from "@/lib/import";

type Source = keyof typeof SOURCE_LABELS;

const ERRORS: Record<StartImportError, string> = {
  unauthorized: "Your session has ended. Sign in again to import.",
  invalid_username: "Enter a valid username.",
  invalid_file: "That isn't a MyAnimeList anime export.",
  file_too_large: "That file is too big (max 4 MB).",
  already_running: "An import is already running.",
  mal_not_configured: "Importing by MyAnimeList username isn't available. Upload your export file.",
  unexpected: "Couldn't start the import. Please try again.",
};

async function submit(prev: StartImportState, form: FormData): Promise<StartImportState> {
  const file = form.get("file");
  if (file instanceof File && file.size > MAX_EXPORT_BYTES) {
    return { ok: false, error: "file_too_large" };
  }
  try {
    return await startImportAction(prev, form);
  } catch {
    return { ok: false, error: "unexpected" };
  }
}

export function ImportForm({ malAvailable }: { malAvailable: boolean }) {
  const sources: Source[] = malAvailable ? ["mal", "mal_xml", "anilist"] : ["mal_xml", "anilist"];
  const [source, setSource] = useState(sources[0]);
  const [state, action, pending] = useActionState(submit, null);

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Import from" className="flex flex-wrap gap-2 border-b pb-3">
        {sources.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={s === source}
            onClick={() => setSource(s)}
            className="rounded-md px-3 py-1 text-sm aria-selected:bg-zinc-900 aria-selected:text-white dark:aria-selected:bg-zinc-100 dark:aria-selected:text-zinc-900"
          >
            {SOURCE_LABELS[s]}
          </button>
        ))}
      </div>
      <form action={action} className="flex flex-col items-start gap-3">
        <input type="hidden" name="source" value={source} />
        {source === "mal_xml" ? (
          <label key={source} className="flex flex-col gap-1 text-sm">
            Export file
            <input
              type="file"
              name="file"
              accept=".xml,.gz"
              required
              className="rounded-md border px-3 py-2"
            />
            <span className="text-zinc-500">
              From{" "}
              <a href="https://myanimelist.net/panel.php?go=export" className="underline">
                MyAnimeList&apos;s export page
              </a>
              , as downloaded (.xml.gz) or unzipped.
            </span>
          </label>
        ) : (
          <label key={source} className="flex flex-col gap-1 text-sm">
            {SOURCE_LABELS[source]} username
            <input
              name="username"
              required
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className="rounded-md border px-3 py-2"
            />
            <span className="text-zinc-500">Your list there has to be public.</span>
          </label>
        )}
        <button
          disabled={pending}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
        >
          Import
        </button>
        {state?.ok === false && !pending && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {ERRORS[state.error]}
          </p>
        )}
      </form>
    </div>
  );
}

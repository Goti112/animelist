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
  empty_list: "There is no anime in that file.",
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

export function ImportForm({
  malAvailable,
  busy = false,
}: {
  malAvailable: boolean;
  /** Another import is running; only one at a time. */
  busy?: boolean;
}) {
  const sources: Source[] = malAvailable ? ["mal", "mal_xml", "anilist"] : ["mal_xml", "anilist"];
  const [source, setSource] = useState(sources[0]);
  const [state, action, pending] = useActionState(submit, null);

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Import from" className="scroll-row gap-1">
        {sources.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={s === source}
            onClick={() => setSource(s)}
            className="tab"
          >
            {SOURCE_LABELS[s]}
          </button>
        ))}
      </div>
      <form action={action} className="flex flex-col items-start gap-3">
        <input type="hidden" name="source" value={source} />
        {source === "mal_xml" ? (
          <label key={source} className="flex w-full max-w-md flex-col gap-1.5 text-sm font-medium">
            Export file
            <input
              type="file"
              name="file"
              accept=".xml,.gz"
              required
              className="field font-normal"
            />
            <span className="font-normal text-muted">
              From{" "}
              <a href="https://myanimelist.net/panel.php?go=export" className="text-link">
                MyAnimeList&apos;s export page
              </a>
              , as downloaded (.xml.gz) or unzipped.
            </span>
          </label>
        ) : (
          <label key={source} className="flex w-full max-w-md flex-col gap-1.5 text-sm font-medium">
            {SOURCE_LABELS[source]} username
            <input
              name="username"
              required
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className="field font-normal"
            />
            <span className="font-normal text-muted">Your list there has to be public.</span>
          </label>
        )}
        <button
          disabled={pending || busy}
          className="btn btn-primary"
        >
          Import
        </button>
        {state?.ok === false && !pending && (
          <p role="alert" className="text-sm font-medium text-danger">
            {ERRORS[state.error]}
          </p>
        )}
      </form>
    </div>
  );
}

"use client";

import Form from "next/form";
import { useRouter } from "next/navigation";
import { useOptimistic, useRef, useTransition } from "react";
import { CommitSelect } from "@/components/ui/CommitSelect";
import type { ListStatus } from "@/db/schema";
import type { ListSort } from "@/server/list/service";

const SORT_LABELS: Record<ListSort, string> = {
  updated: "Last updated",
  title: "Title",
  score: "Score",
};

export function ListFilters({
  status,
  sort,
  query,
}: {
  status: ListStatus;
  sort: ListSort;
  query: string;
}) {
  const router = useRouter();
  // The choice stays in view while its page loads.
  const [shown, setShown] = useOptimistic(sort);
  const [, startTransition] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  /** With the title as typed so far, submitted or not. */
  const href = (next: string) => {
    const q = form.current ? String(new FormData(form.current).get("q")) : query;
    return `/list?${new URLSearchParams({ status, q, sort: next })}`;
  };
  return (
    <Form ref={form} action="/list" className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="status" value={status} />
      <input
        type="search"
        name="q"
        defaultValue={query}
        placeholder="Filter by title"
        aria-label="Filter by title"
        className="field field-sm min-w-0 flex-1 sm:w-56 sm:flex-none"
      />
      <label className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
        Sort by
        <CommitSelect
          name="sort"
          value={shown}
          onCommit={(next) =>
            startTransition(() => {
              setShown(next as ListSort);
              router.push(href(next));
            })
          }
          className="field field-sm text-ink"
        >
          {Object.entries(SORT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </CommitSelect>
      </label>
      <noscript>
        <button className="btn btn-sm">Apply</button>
      </noscript>
    </Form>
  );
}

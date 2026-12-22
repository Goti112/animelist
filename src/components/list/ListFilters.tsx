"use client";

import Form from "next/form";
import { useRef } from "react";
import type { ListStatus } from "@/db/schema";
import type { ListSort } from "@/server/list/service";

const SORT_LABELS: Record<ListSort, string> = {
  updated: "Last updated",
  title: "Title",
  score: "Score",
};

/** A plain form, so it also works before the scripts load. */
export function ListFilters({
  status,
  sort,
  query,
}: {
  status: ListStatus;
  sort: ListSort;
  query: string;
}) {
  const form = useRef<HTMLFormElement>(null);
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
      <label className="flex items-center gap-2 text-sm text-muted">
        Sort by
        <select
          name="sort"
          defaultValue={sort}
          onChange={() => form.current?.requestSubmit()}
          className="field field-sm text-ink"
        >
          {Object.entries(SORT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </Form>
  );
}

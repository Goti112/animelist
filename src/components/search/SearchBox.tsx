"use client";

import Form from "next/form";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef } from "react";

/**
 * Part of the page's instant shell, so it can be typed in at once. The search in the address
 * arrives later and never replaces what is being typed.
 */
export function SearchBox() {
  const input = useRef<HTMLInputElement>(null);
  const shown = useRef<string | null>(null);
  const show = useCallback((query: string) => {
    const box = input.current;
    if (!box || shown.current === query) return;
    const typedBeforeLoading = shown.current === null && box.value !== "";
    if (!typedBeforeLoading) box.value = query;
    shown.current = query;
  }, []);

  return (
    <Form action="/search" className="flex max-w-xl gap-2">
      <input
        ref={input}
        type="search"
        name="q"
        placeholder="Title in English, romaji or Japanese"
        aria-label="Search anime"
        className="field min-w-0 flex-1"
      />
      <button className="btn btn-primary">Search</button>
      <Suspense>
        <AddressQuery onQuery={show} />
      </Suspense>
    </Form>
  );
}

function AddressQuery({ onQuery }: { onQuery: (query: string) => void }) {
  const query = useSearchParams().get("q") ?? "";
  useEffect(() => onQuery(query), [query, onQuery]);
  return null;
}

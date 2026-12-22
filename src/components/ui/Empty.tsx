import type { ReactNode } from "react";

/** An empty screen says what goes there and how to fill it. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed px-6 py-12 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {children && (
        <div className="mx-auto mt-2 flex max-w-prose flex-col items-center gap-4 text-muted">
          {children}
        </div>
      )}
    </div>
  );
}

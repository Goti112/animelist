import Link from "next/link";
import type { ListStatus } from "@/db/schema";
import { LIST_STATUSES, STATUS_LABELS } from "@/lib/list-status";

export function StatusTabs({
  current,
  counts,
  href,
  all = false,
}: {
  /** Null when showing them all. */
  current: ListStatus | null;
  counts: Record<ListStatus, number>;
  href: (status: ListStatus | null) => string;
  /** Adds a tab for the whole list. */
  all?: boolean;
}) {
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const tabs = [
    ...(all ? [{ status: null, label: "All", count: total }] : []),
    ...LIST_STATUSES.map((status) => ({
      status,
      label: STATUS_LABELS[status],
      count: counts[status],
    })),
  ];
  return (
    <nav aria-label="List sections" className="scroll-row -mx-4 gap-1 px-4 sm:mx-0 sm:px-0">
      {tabs.map(({ status, label, count }) => (
        <Link
          key={label}
          href={href(status)}
          aria-current={status === current ? "page" : undefined}
          className="tab"
        >
          {label} <span className="text-sm tabular-nums opacity-70">{count}</span>
        </Link>
      ))}
    </nav>
  );
}

import Link from "next/link";
import type { ListStatus } from "@/db/schema";
import { LIST_STATUSES, STATUS_LABELS } from "@/lib/list-status";

export function StatusTabs({
  current,
  counts,
}: {
  current: ListStatus;
  counts: Record<ListStatus, number>;
}) {
  return (
    <nav className="flex flex-wrap gap-2 border-b pb-3" aria-label="List sections">
      {LIST_STATUSES.map((status) => (
        <Link
          key={status}
          href={`/list?status=${status}`}
          aria-current={status === current ? "page" : undefined}
          className="rounded-md px-3 py-1 text-sm aria-[current=page]:bg-zinc-900 aria-[current=page]:text-white dark:aria-[current=page]:bg-zinc-100 dark:aria-[current=page]:text-zinc-900"
        >
          {STATUS_LABELS[status]} <span className="tabular-nums opacity-70">{counts[status]}</span>
        </Link>
      ))}
    </nav>
  );
}

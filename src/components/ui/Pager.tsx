import Link from "next/link";

export function Pager({
  page,
  pageCount,
  href,
}: {
  page: number;
  pageCount: number;
  href: (page: number) => string;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center gap-3 pt-6 text-sm">
      {page > 1 && (
        <Link href={href(page - 1)} className="btn btn-sm">
          Previous
        </Link>
      )}
      <span className="tabular-nums text-muted">
        Page {page} of {pageCount}
      </span>
      {page < pageCount && (
        <Link href={href(page + 1)} className="btn btn-sm">
          Next
        </Link>
      )}
    </nav>
  );
}

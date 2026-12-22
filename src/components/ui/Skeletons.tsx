export function RowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-4">
          <div className="skeleton h-20 w-14 shrink-0" />
          <div className="flex flex-1 flex-col gap-3 pt-1">
            <div className="skeleton h-5 w-2/5" />
            <div className="skeleton h-3 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function GridSkeleton({ cards = 12 }: { cards?: number }) {
  return (
    <div role="status" aria-label="Loading" className="show-grid">
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="skeleton aspect-[5/7] w-full" />
      ))}
    </div>
  );
}

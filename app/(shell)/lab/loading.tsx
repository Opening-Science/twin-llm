/**
 * Skeleton of a Lab page while it loads. Most Lab pages share one shape: a
 * way back to the hub, the title, a line under it, then a list (checks,
 * jobs, runs), so this shows that shape at the same widths.
 */
const ROWS = Array.from({ length: 6 }, (_, index) => index);

export default function LabLoading() {
  return (
    <div className="page-wide page-stack" role="status" aria-busy="true">
      <span className="sr-only">Loading the Lab</span>
      <div className="flex flex-col gap-2">
        <div className="bg-muted h-5 w-12 animate-pulse rounded" />
        <div className="bg-muted h-11 w-56 animate-pulse rounded" />
        <div className="bg-muted h-6 max-w-xl animate-pulse rounded" />
      </div>
      <ul className="surface divide-border divide-y" aria-hidden="true">
        {ROWS.map((row) => (
          <li key={row} className="flex items-center gap-6 px-4 py-4">
            <div className="bg-muted h-4 w-16 shrink-0 animate-pulse rounded" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="bg-muted h-4 w-40 animate-pulse rounded" />
              <div className="bg-muted h-3 max-w-sm animate-pulse rounded" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

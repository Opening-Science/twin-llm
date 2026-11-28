/**
 * Skeleton of a Customize section while it loads. The layout already shows
 * the page title, its intro and the section list, so this fills only the
 * section: its heading, a short intro line and a list of rows. Connectors
 * and the cohort pages keep their own, closer skeletons.
 */
const ROWS = Array.from({ length: 6 }, (_, index) => index);

export default function CustomizeLoading() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Loading this section</span>
      <div className="bg-muted h-7 w-32 animate-pulse rounded" />
      <div className="bg-muted mt-2 h-4 max-w-2xl animate-pulse rounded" />
      <div className="bg-muted mt-2 h-4 max-w-md animate-pulse rounded" />
      <ul className="surface divide-border mt-6 divide-y" aria-hidden="true">
        {ROWS.map((row) => (
          <li key={row} className="flex items-center gap-4 px-4 py-4">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="bg-muted h-4 w-40 animate-pulse rounded" />
              <div className="bg-muted h-3 max-w-sm animate-pulse rounded" />
            </div>
            <div className="bg-muted h-7 w-16 shrink-0 animate-pulse rounded-md" />
          </li>
        ))}
      </ul>
    </div>
  );
}

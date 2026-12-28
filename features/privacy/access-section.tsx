import { ACCESS_LIMITS, type AccessView } from "./access-view";

/**
 * Customize · Privacy, "Who read your data": what the audit chain recorded
 * for the signed-in person, one line per kind of event with running totals,
 * then the latest events. Names, times and row counts only. What the record
 * cannot show is printed with it. Server-rendered.
 */

const TOTAL_COLUMNS = [
  "Event",
  "Who",
  "Kind",
  "Times",
  "Rows",
  "First (UTC)",
  "Last (UTC)",
] as const;

export const AccessSection = ({ view }: Readonly<{ view: AccessView }>) => (
  <section aria-labelledby="access-heading" className="mt-10">
    <h2 id="access-heading" className="text-lg">
      Who read your data
    </h2>
    <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
      This app keeps a record of its own work on your data: a page or a sync that reads
      what is stored here, a tool the model calls in a chat, and anything changed, sent,
      locked or refused. Each entry holds the name of the event, the time and how many
      rows it returned, never the data itself.
    </p>
    <h3 className="mt-4 text-sm font-medium">What this record does not show</h3>
    <ul className="text-muted-foreground mt-1 flex max-w-2xl list-disc flex-col gap-1 pl-5 text-sm">
      {ACCESS_LIMITS.map((limit) => (
        <li key={limit}>{limit}</li>
      ))}
    </ul>
    {view.totals.length === 0 ? (
      <p className="mt-4 text-sm">Nothing has been recorded for you yet.</p>
    ) : (
      <>
        <div className="lab-table-wrap lab-table-fit mt-4">
          <table className="lab-table">
            <caption className="sr-only">Running totals per kind of event</caption>
            <thead>
              <tr>
                {TOTAL_COLUMNS.map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.totals.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.what}</th>
                  <td>{row.who}</td>
                  <td>{row.group}</td>
                  <td>{row.events}</td>
                  <td>{row.rows}</td>
                  <td className="whitespace-nowrap">{row.since}</td>
                  <td className="whitespace-nowrap">{row.last}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <details className="setup-disclosure mt-6">
          <summary>Latest events ({view.events.length})</summary>
          {view.shownOf === null ? null : (
            <p className="text-muted-foreground mt-2 text-sm">{view.shownOf}</p>
          )}
          <ol className="mt-3 flex flex-col gap-2">
            {view.events.map((event) => (
              <li
                key={event.key}
                className="surface flex flex-wrap items-baseline justify-between gap-2 p-3 text-sm"
              >
                <span>
                  <span className="font-medium">{event.what}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {event.group} · {event.who} · rows: {event.rows}
                  </span>
                </span>
                <span className="text-muted-foreground font-mono text-xs break-all">
                  {event.name} · {event.when}
                </span>
              </li>
            ))}
          </ol>
        </details>
      </>
    )}
  </section>
);

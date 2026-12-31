import {
  ACCESS_INCOGNITO_NOTE,
  ACCESS_LIMITS,
  ACCESS_MAIN_LIMIT,
  type AccessView,
} from "./access-view";

/**
 * Customize · Privacy, "Who read your data": what the audit chain recorded
 * for the signed-in person, one line per kind of event with running totals,
 * then the latest events. Names, times and row counts only. In sight are the
 * main limit, what an incognito chat leaves and the first kinds; the rest is folded. Server-rendered. Below
 * 40rem each line of the totals becomes a block of label and value pairs
 * (`lab-table-stack`), so every column is read without scrolling sideways.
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

/** A cell of words and numbers breaks between words only, never inside one. */
const WORDS = "[overflow-wrap:normal]";

const Totals = ({
  rows,
  caption,
}: Readonly<{ rows: AccessView["totals"]; caption: string }>) => (
  <div className="lab-table-wrap lab-table-fit lab-table-stack mt-3">
    <table className="lab-table">
      <caption className="sr-only">{caption}</caption>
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
        {rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.what}</th>
            <td data-label="Who" className={`sm:min-w-[7rem] ${WORDS}`}>
              {row.who}
            </td>
            <td data-label="Kind" className={WORDS}>
              {row.group}
            </td>
            <td data-label="Times" className={WORDS}>
              {row.events}
            </td>
            <td data-label="Rows" className={WORDS}>
              {row.rows}
            </td>
            <td data-label="First (UTC)" className="whitespace-nowrap">
              {row.since}
            </td>
            <td data-label="Last (UTC)" className="whitespace-nowrap">
              {row.last}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const AccessSection = ({ view }: Readonly<{ view: AccessView }>) => (
  <section aria-labelledby="access-heading" className="mt-10">
    <h2 id="access-heading" className="text-lg">
      Who read your data
    </h2>
    <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
      TwinLLM&apos;s own record of what was done with your data: what, when and how many
      rows. Never the data itself. {ACCESS_MAIN_LIMIT}
    </p>
    <p className="text-muted-foreground mt-2 max-w-2xl text-sm">
      {ACCESS_INCOGNITO_NOTE}
    </p>
    <details className="setup-disclosure mt-3">
      <summary>What else this record can&apos;t show</summary>
      <ul className="text-muted-foreground mt-2 flex max-w-2xl list-disc flex-col gap-1 pl-5 text-sm">
        {ACCESS_LIMITS.map((limit) => (
          <li key={limit}>{limit}</li>
        ))}
      </ul>
    </details>
    {view.totals.length === 0 ? (
      <p className="mt-4 text-sm">Nothing has been recorded for you yet.</p>
    ) : (
      <>
        <Totals rows={view.totals} caption="Totals by kind of event" />
        {view.moreTotals.length === 0 ? null : (
          <details className="setup-disclosure mt-3">
            <summary>
              More kinds of event ({view.moreTotals.length}): {view.moreGroups}
            </summary>
            <Totals rows={view.moreTotals} caption="Totals, other kinds of event" />
          </details>
        )}
        <details className="setup-disclosure mt-3">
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
                    · {event.group} · {event.who}
                    {event.rows === null ? null : ` · rows: ${event.rows}`}
                  </span>
                </span>
                <span className="text-muted-foreground font-mono text-xs">
                  <span className="break-all">{event.name}</span> ·{" "}
                  <span className="whitespace-nowrap">{event.when}</span>
                </span>
              </li>
            ))}
          </ol>
        </details>
      </>
    )}
  </section>
);

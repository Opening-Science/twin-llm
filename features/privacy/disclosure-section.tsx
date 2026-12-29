import Link from "next/link";
import type { ReactNode } from "react";

import { StatusBadge } from "@/infrastructure/ui-kit/status-badge";

import type { LedgerView } from "./disclosure-view";

/**
 * Customize · Privacy, "What left this machine" (#140): running totals per
 * recipient, then the latest events with what each carried. Behind the
 * unlock like the rest of the page. Server-rendered. Below 40rem each line of
 * the totals becomes a block of label and value pairs (`lab-table-stack`).
 */

/**
 * A recipient name that may break after a dot or a slash, so a host name
 * (`api.ouraring.com`) wraps between its parts, never inside one.
 */
const breakable = (name: string): ReactNode[] =>
  name
    .split(/(?<=[./])(?=.)/)
    .flatMap((part, index) => (index === 0 ? [part] : [<wbr key={index} />, part]));

const RECIPIENT_COLUMNS = [
  "Recipient",
  "Direction",
  "Events",
  "Values",
  "Size",
  "Stored values in text",
  "First (UTC)",
  "Last (UTC)",
] as const;

/** A cell of words and numbers breaks between words only, never inside one. */
const WORDS = "[overflow-wrap:normal]";

export const DisclosureSection = ({ view }: Readonly<{ view: LedgerView }>) => (
  <section aria-labelledby="ledger-heading" className="mt-10">
    <h2 id="ledger-heading" className="text-lg">
      What left this machine
    </h2>
    <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
      Every request to a model that does not run on this machine, every wearable sync,
      every exported thread, every analytics event and every genome report released by
      your Ark, the device that keeps your genome, is written here before it happens. If
      it cannot be written, it does not happen. Each entry lists who received it, why,
      what kind of data it carried and how much, never the data itself. Values are counted
      as references to what is stored here, such as a metric and its day.
    </p>
    <p className="text-muted-foreground mt-2 max-w-2xl text-sm">
      Before a request to a model goes out, its text is checked for values stored here:
      genome identifiers, file and body scan names, lab values, codes, clinical records,
      twin note lines and readings next to their date. Each entry records the kinds found
      and how many, never the values. A match does not stop the request, except your own
      rsIDs or genome sites: then nothing is sent and the entry says Blocked. The check is
      approximate and can miss a value written another way.
    </p>
    {view.recipients.length === 0 ? (
      <p className="mt-4 text-sm">
        Nothing has left this machine since the ledger began.
      </p>
    ) : (
      <>
        <div className="lab-table-wrap lab-table-fit lab-table-stack mt-4">
          <table className="lab-table">
            <caption className="sr-only">Running totals per recipient</caption>
            <thead>
              <tr>
                {RECIPIENT_COLUMNS.map((column) => (
                  <th key={column} scope="col" className={`whitespace-normal ${WORDS}`}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.recipients.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{breakable(row.recipient)}</th>
                  <td data-label="Direction" className={WORDS}>
                    {row.direction}
                  </td>
                  <td data-label="Events" className={WORDS}>
                    {row.events}
                  </td>
                  <td data-label="Values" className={WORDS}>
                    {row.values}
                  </td>
                  <td data-label="Size" className={WORDS}>
                    {row.size}
                  </td>
                  <td data-label="Stored values in text" className={WORDS}>
                    {row.freeTextFound ? (
                      <StatusBadge tone="warn">{row.freeText}</StatusBadge>
                    ) : (
                      row.freeText
                    )}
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
        <h3 className="mt-6 font-medium">Events</h3>
        {view.shownOf === null ? null : (
          <p className="text-muted-foreground mt-1 text-sm">{view.shownOf}</p>
        )}
        <ol className="mt-3 flex flex-col gap-3">
          {view.entries.map((entry) => (
            <li key={entry.key} className="surface flex flex-col gap-1.5 p-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium break-all">{entry.recipient}</span>
                <span className="flex items-center gap-2">
                  {entry.synthetic ? (
                    <StatusBadge tone="neutral">Synthetic</StatusBadge>
                  ) : null}
                  <span className="text-muted-foreground font-mono text-xs">
                    {entry.when}
                  </span>
                </span>
              </div>
              <p>
                {entry.direction} · {entry.what}
              </p>
              <p className="text-muted-foreground">
                Carried: {entry.categories}. Values: {entry.values}. Size: {entry.size}.
                {entry.threadHref === null ? null : (
                  <>
                    {" "}
                    <Link className="setup-link" href={entry.threadHref}>
                      Open the thread
                    </Link>
                  </>
                )}
              </p>
              <p className="text-muted-foreground">
                Free text:{" "}
                {entry.freeTextFound ? (
                  <StatusBadge tone="warn">{entry.freeText}</StatusBadge>
                ) : (
                  entry.freeText
                )}
                .
              </p>
              {entry.refs.length === 0 ? null : (
                <details className="setup-disclosure">
                  <summary>Which stored values ({entry.refs.length})</summary>
                  <ul className="mt-2 flex flex-col gap-1">
                    {entry.refs.map((ref) => (
                      <li key={ref} className="font-mono text-xs break-all">
                        {ref}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ol>
      </>
    )}
  </section>
);

import Link from "next/link";
import type { ReactNode } from "react";

import { StatusBadge } from "@/infrastructure/ui-kit/status-badge";

import type { LedgerView } from "./disclosure-view";

/**
 * Customize · Privacy, "What left this computer" (#140): running totals per
 * recipient, then the latest events with what each carried. In sight are the
 * totals and the first events; the rest is folded. Behind the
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
  "Values found",
  "First (UTC)",
  "Last (UTC)",
] as const;

/** A cell of words and numbers breaks between words only, never inside one. */
const WORDS = "[overflow-wrap:normal]";

/** Events in sight, the latest first; the others are folded. */
const EVENTS_IN_SIGHT = 5;

const Entries = ({ entries }: Readonly<{ entries: LedgerView["entries"] }>) => (
  <ol className="mt-3 flex flex-col gap-3">
    {entries.map((entry) => (
      <li key={entry.key} className="surface flex flex-col gap-1.5 p-3 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-medium break-all">{entry.recipient}</span>
          <span className="flex items-center gap-2">
            {entry.synthetic ? <StatusBadge tone="neutral">Synthetic</StatusBadge> : null}
            <span className="text-muted-foreground font-mono text-xs">{entry.when}</span>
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
);

export const DisclosureSection = ({ view }: Readonly<{ view: LedgerView }>) => (
  <section aria-labelledby="ledger-heading" className="mt-10">
    <h2 id="ledger-heading" className="text-lg">
      What left this computer
    </h2>
    <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
      Each of these is written here first: a request to an outside model, an online
      lookup, a wearable sync, a thread export, a Twin Recap picture you save or share, an
      analytics event and a genome report from your Ark. If it can&apos;t be written, it
      doesn&apos;t happen. An entry says who received it, why, what kind of data and how
      much, never the data itself.
    </p>
    <p className="text-muted-foreground mt-2 max-w-2xl text-sm">
      Before a request to a model goes out, its text is checked for values stored here.
      The check can miss some, and it stops a request only when it finds your own rsIDs or
      genome sites.
    </p>
    <details className="setup-disclosure mt-3">
      <summary>More about this record</summary>
      <p className="text-muted-foreground mt-2 max-w-2xl text-sm">
        Values are counted as references to what is stored here, such as a metric and its
        day. Your Ark is the device that keeps your genome. Exported means a file or
        picture you took out of TwinLLM: a saved file stays on this computer until you
        move it.
      </p>
      <p className="text-muted-foreground mt-2 max-w-2xl text-sm">
        The check looks for genome identifiers, file and body scan names, lab values,
        codes, clinical records, twin note lines and readings next to their date. Each
        entry records the kinds found and how many, never the values. When a match stops
        the request, nothing is sent and the entry says Blocked. &ldquo;Values
        found&rdquo; says in how many of the checked texts there was a match. The check is
        approximate: it can miss a value written another way, and it doesn&apos;t look for
        wearable readings.
      </p>
    </details>
    {view.recipients.length === 0 ? (
      <p className="mt-4 text-sm">
        Nothing has left this computer since this record began.
      </p>
    ) : (
      <>
        <div className="lab-table-wrap lab-table-fit lab-table-stack mt-4">
          <table className="lab-table">
            <caption className="sr-only">Totals by recipient</caption>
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
                  <td data-label="Values found" className={WORDS}>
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
        <Entries entries={view.entries.slice(0, EVENTS_IN_SIGHT)} />
        {view.entries.length <= EVENTS_IN_SIGHT ? null : (
          <details className="setup-disclosure mt-3">
            <summary>More events ({view.entries.length - EVENTS_IN_SIGHT})</summary>
            {view.shownOf === null ? null : (
              <p className="text-muted-foreground mt-2 text-sm">{view.shownOf}</p>
            )}
            <Entries entries={view.entries.slice(EVENTS_IN_SIGHT)} />
          </details>
        )}
      </>
    )}
  </section>
);

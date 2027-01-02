"use client";

import { useEffect, useState } from "react";

import {
  EMPTY_VALUE,
  formatNumber,
  formatRelative,
} from "@/infrastructure/format-measure";
import { Button } from "@/infrastructure/ui-kit/button";
import { StatusBadge } from "@/infrastructure/ui-kit/status-badge";

import { afterMark, afterRun, type Reports, type Settled } from "./genome-report-flow";
import { type GenomeReportView, isReportPayload } from "./genome-report-view";
import { GENOME_REPORT_COPY as COPY } from "./twin-page-copy";

/**
 * The rsid-genotypes run on the genome dashboard. Run asks the server to
 * start the Ark app; `ark run` then blocks through two phone steps (approve
 * the run within 5 minutes, review and release the report within 10), and
 * the request cannot tell which one is open, so the wait shows both. The released
 * report is stored on this machine and shown as a table; a reload shows the
 * stored one without asking the Ark again.
 *
 * An Ark can hold a test genome, so a report counts as the person's own only
 * once they mark it so. The main table is their newest own report; test and
 * unmarked reports stand apart below it, each with its mark, and an unmarked
 * one asks whose DNA it is.
 */

type Phase =
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "hidden" }>
  | (Reports &
      Readonly<{
        kind: "ready";
        error: string | null;
        notice?: string | null;
        /** False when the lists could not be loaded: only the error is shown. */
        loaded?: boolean;
      }>)
  | (Reports & Readonly<{ kind: "running" }>);

type GenomeReportProps = Readonly<{
  /** Tests and screenshots only: a fixed phase instead of the routes. */
  preview?: Phase;
}>;

const ReportTable = ({ report }: Readonly<{ report: GenomeReportView }>) => (
  <>
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[34rem] text-left text-sm">
        <caption className="sr-only">{COPY.tableCaption}</caption>
        <thead className="text-muted-foreground text-xs">
          <tr>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              rsID
            </th>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Gene
            </th>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Allele
            </th>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Position
            </th>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Ref
            </th>
            <th scope="col" className="py-1.5 font-medium">
              Genotype
            </th>
          </tr>
        </thead>
        <tbody className="divide-border divide-y">
          {report.rows.map((row) => (
            <tr key={row.rsid}>
              <td className="py-1.5 pr-3 font-mono text-xs">{row.rsid}</td>
              <td className="py-1.5 pr-3">{row.gene}</td>
              <td className="py-1.5 pr-3">{row.allele}</td>
              <td className="py-1.5 pr-3 font-mono text-xs">
                {row.chromosome ?? EMPTY_VALUE}:
                {row.position === null ? EMPTY_VALUE : formatNumber(row.position, 0)}
              </td>
              <td className="py-1.5 pr-3 font-mono text-xs">
                {row.reference ?? EMPTY_VALUE}
              </td>
              <td className="py-1.5 font-mono text-xs">
                {row.genotype ?? (
                  <span className="text-muted-foreground font-sans">
                    {row.granted ? COPY.noCall : COPY.notGranted}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
      {report.rows.some((row) => !row.granted) ? `${COPY.notGrantedNote} ` : ""}
      {report.buildNote}. Released {formatRelative(report.releasedAt)}. {report.footer}
    </p>
  </>
);

type Mark = (id: string, origin: "own" | "test") => void;

const MarkButtons = ({
  report,
  mark,
  busy,
}: Readonly<{ report: GenomeReportView; mark: Mark; busy: boolean }>) => {
  if (report.origin === "unknown") {
    return (
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => mark(report.id, "own")}
        >
          {COPY.markOwn}
        </Button>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => mark(report.id, "test")}
        >
          {COPY.markTest}
        </Button>
      </div>
    );
  }
  const next = report.origin === "own" ? "test" : "own";
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => mark(report.id, next)}
      className="text-muted-foreground mt-2 text-xs underline underline-offset-2"
    >
      {next === "own" ? COPY.markOwnAgain : COPY.markTestAgain}
    </button>
  );
};

const OtherReport = ({
  report,
  mark,
  busy,
}: Readonly<{ report: GenomeReportView; mark: Mark; busy: boolean }>) => (
  <section
    aria-label={report.origin === "test" ? COPY.testBadge : COPY.unmarkedBadge}
    className="border-border mt-4 rounded-lg border px-4 py-4"
  >
    <StatusBadge tone={report.origin === "test" ? "neutral" : "warn"}>
      {report.origin === "test" ? COPY.testBadge : COPY.unmarkedBadge}
    </StatusBadge>
    <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
      {report.origin === "test" ? COPY.testNote : COPY.unmarkedNote}
    </p>
    <MarkButtons report={report} mark={mark} busy={busy} />
    <ReportTable report={report} />
  </section>
);

const Waiting = () => (
  <div role="status" className="border-border mt-4 rounded-lg border px-4 py-4">
    <StatusBadge tone="warn">{COPY.approveTitle}</StatusBadge>
    <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed">
      {COPY.steps.map((step) => (
        <li key={step.title}>
          <span className="font-medium">{step.title}.</span> {step.body}
        </li>
      ))}
    </ol>
    <p className="text-muted-foreground mt-2 text-xs leading-relaxed">
      {COPY.approveNote}
    </p>
  </div>
);

const loadReports = async (): Promise<Reports | null> => {
  const response = await fetch("/api/genome/report");
  const value: unknown = response.ok ? await response.json() : null;
  if (!isReportPayload(value) || !value.enabled) return null;
  return { report: value.report, others: value.others };
};

export const GenomeReport = ({ preview }: GenomeReportProps) => {
  const [phase, setPhase] = useState<Phase>(preview ?? { kind: "loading" });
  const [marking, setMarking] = useState(false);

  useEffect(() => {
    if (preview !== undefined) return;
    let cancelled = false;
    void loadReports()
      .then((reports) => {
        if (cancelled) return;
        setPhase(
          reports === null
            ? { kind: "hidden" }
            : { kind: "ready", ...reports, error: null },
        );
      })
      .catch(() => {
        if (!cancelled) setPhase({ kind: "hidden" });
      });
    return () => {
      cancelled = true;
    };
  }, [preview]);

  if (phase.kind === "hidden" || phase.kind === "loading") return null;

  const { report, others } = phase;
  const running = phase.kind === "running";

  const settle = (settled: Settled) => setPhase({ kind: "ready", ...settled });

  const run = () => {
    setPhase({ kind: "running", report, others });
    void fetch("/api/genome/run", { method: "POST" })
      .then((response) => response.json())
      .catch(() => null)
      .then((value: unknown) => afterRun(value, loadReports))
      .then(settle);
  };

  const mark: Mark = (id, origin) => {
    if (running) return;
    setMarking(true);
    void fetch("/api/genome/report/mark", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, origin }),
    })
      .then((response) => response.json())
      .catch(() => null)
      .then((value: unknown) => afterMark(value, { report, others }, loadReports))
      .then(settle)
      .finally(() => setMarking(false));
  };

  const busy = marking || running;

  if (phase.kind === "ready" && phase.loaded === false) {
    // What is stored is not known: only the sentence, no "no report yet" and no Run.
    return (
      <article className="surface px-4 py-5 lg:col-span-2">
        <h2 className="font-display text-xl tracking-tight">{COPY.title}</h2>
        <p role="alert" className="mt-4 text-sm leading-relaxed">
          {phase.error ?? COPY.loadFailed}
        </p>
      </article>
    );
  }

  return (
    <article className="surface px-4 py-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl tracking-tight">{COPY.title}</h2>
          <p className="text-muted-foreground mt-1 max-w-xl text-sm leading-relaxed">
            {COPY.note}
          </p>
        </div>
        <Button
          variant={report === null && others.length === 0 ? "primary" : "secondary"}
          disabled={busy}
          onClick={run}
        >
          {report === null && others.length === 0 ? COPY.run : COPY.runAgain}
        </Button>
      </div>
      {phase.kind === "running" ? <Waiting /> : null}
      {phase.kind === "ready" && phase.notice ? (
        <p role="status" className="text-muted-foreground mt-4 text-sm leading-relaxed">
          {phase.notice}
        </p>
      ) : null}
      {phase.kind === "ready" && phase.error !== null ? (
        <p role="alert" className="mt-4 text-sm leading-relaxed">
          {phase.error}
        </p>
      ) : null}
      {report === null ? (
        phase.kind === "ready" ? (
          <p className="text-muted-foreground mt-4 text-sm">{COPY.empty}</p>
        ) : null
      ) : (
        <>
          <ReportTable report={report} />
          <MarkButtons report={report} mark={mark} busy={busy} />
        </>
      )}
      {others.length > 0 ? (
        <div className="mt-6">
          <h3 className="text-sm font-medium">{COPY.otherTitle}</h3>
          {others.map((other) => (
            <OtherReport key={other.id} report={other} mark={mark} busy={busy} />
          ))}
        </div>
      ) : null}
    </article>
  );
};

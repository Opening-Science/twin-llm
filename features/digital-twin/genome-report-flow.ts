import {
  type GenomeReportView,
  isMarkPayload,
  isRunPayload,
  runFailure,
} from "./genome-report-view";
import { GENOME_REPORT_COPY as COPY } from "./twin-page-copy";

/**
 * What the genome card shows after a run or a mark ends. Pure apart from the
 * injected `load`: the lists always come from the site again, whatever the
 * outcome, so a mark made while a run was going (or a mark that failed) can
 * never leave an old list on screen, with a test report back in the main
 * table. When the site cannot be read, nothing is shown but a sentence to
 * reload the page (`loaded` false): no report as the person's own, no "no
 * report yet", and no Run button, since what is stored is not known then.
 */

export type Reports = Readonly<{
  report: GenomeReportView | null;
  others: readonly GenomeReportView[];
}>;

export type Settled = Reports &
  Readonly<{
    /** False when the lists could not be loaded: the card then shows only `error`. */
    loaded: boolean;
    error: string | null;
    /** A plain note, not an error: e.g. that earlier chats keep what they said. */
    notice: string | null;
  }>;

type Load = () => Promise<Reports | null>;

const reload = async (
  load: Load,
  error: string | null,
  notice: string | null = null,
): Promise<Settled> => {
  const reports = await load().catch(() => null);
  if (reports === null) {
    return {
      report: null,
      others: [],
      loaded: false,
      error: COPY.loadFailed,
      notice: null,
    };
  }
  return { ...reports, loaded: true, error, notice };
};

/** After `POST /api/genome/run` answered (or failed with `value` null). */
export const afterRun = (value: unknown, load: Load): Promise<Settled> => {
  const payload = isRunPayload(value) ? value : runFailure("error");
  return reload(load, payload.ok ? null : payload.message);
};

/**
 * After `POST /api/genome/report/mark` answered (or failed with `value` null).
 * After every saved "test" mark it says that earlier chats may still count
 * the report as the person's DNA: an "own" report was, and so was a report
 * from before marks existed, which starts unmarked. The card cannot tell an
 * old unmarked report from a new one, and the sentence says "may". Marking a
 * report as the person's own, or a mark that was not saved, says nothing of it.
 */
export const afterMark = (value: unknown, load: Load): Promise<Settled> => {
  if (!isMarkPayload(value) || !value.ok) return reload(load, COPY.markFailed);
  return reload(load, null, value.origin === "test" ? COPY.earlierChats : null);
};

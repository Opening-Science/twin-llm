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
 * When the person's own report was marked as a test, it says that chats from
 * before keep what they said.
 */
export const afterMark = (
  value: unknown,
  before: Reports,
  load: Load,
): Promise<Settled> => {
  if (!isMarkPayload(value) || !value.ok) return reload(load, COPY.markFailed);
  const ownBecameTest = value.origin === "test" && before.report?.id === value.id;
  return reload(load, null, ownBecameTest ? COPY.earlierChats : null);
};

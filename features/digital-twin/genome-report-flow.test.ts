import { describe, expect, test } from "bun:test";

import { afterMark, afterRun, type Reports } from "./genome-report-flow";
import type { GenomeReportView } from "./genome-report-view";

const view = (id: string, origin: GenomeReportView["origin"]): GenomeReportView => ({
  id,
  origin,
  releasedAt: "2027-01-02T01:52:33.000Z",
  buildNote: "Build GRCh38, as the Ark names it",
  footer: "footer",
  rows: [],
});

const LOAD_FAILED = "Your reports couldn't be loaded. Reload the page.";

// What the card knew when Run was clicked: an own report in the main table.
// What the site says now: while the run was going, r-1 was marked as a test.
const NOW: Reports = { report: null, others: [view("r-1", "test")] };

describe("after a run, the lists come from the site again", () => {
  test("a finished run never puts a report marked test meanwhile back in the main table", async () => {
    const withNew: Reports = {
      report: null,
      others: [view("r-2", "unknown"), view("r-1", "test")],
    };
    const settled = await afterRun(
      { ok: true, report: view("r-2", "unknown") },
      async () => withNew,
    );
    expect(settled).toEqual({ ...withNew, loaded: true, error: null, notice: null });
  });

  test("a failed run reloads too, and keeps its sentence", async () => {
    const settled = await afterRun(
      { ok: false, code: "refused", message: "You declined." },
      async () => NOW,
    );
    expect(settled).toEqual({
      ...NOW,
      loaded: true,
      error: "You declined.",
      notice: null,
    });
  });

  test("an unreadable answer reloads and says the run did not finish", async () => {
    const settled = await afterRun(null, async () => NOW);
    expect(settled.report).toBeNull();
    expect(settled.error).toBe("The Ark run did not finish. Run again.");
  });

  test("a finished run and then no lists: no table as the person's own, only the reload sentence", async () => {
    const settled = await afterRun(
      { ok: true, report: view("r-2", "unknown") },
      async () => null,
    );
    expect(settled).toEqual({
      report: null,
      others: [],
      loaded: false,
      error: LOAD_FAILED,
      notice: null,
    });
  });

  test("a failed run and then no lists: only the reload sentence", async () => {
    const settled = await afterRun(
      { ok: false, code: "refused", message: "You declined." },
      async () => {
        throw new Error("vault locked");
      },
    );
    expect(settled.report).toBeNull();
    expect(settled.loaded).toBe(false);
    expect(settled.error).toBe(LOAD_FAILED);
  });
});

describe("after a mark, the lists come from the site again", () => {
  test("the person's own report marked as a test: the site's lists, and earlier chats may still treat it as their DNA", async () => {
    const settled = await afterMark(
      { ok: true, id: "r-1", origin: "test" },
      async () => NOW,
    );
    expect(settled).toEqual({
      ...NOW,
      loaded: true,
      error: null,
      notice:
        "Earlier chats don't change and may still treat this report as your DNA. Start a new chat for new questions.",
    });
  });

  test("an unmarked report marked as a test says it too: a report from before marks may have been used as the person's DNA", async () => {
    const after: Reports = { report: null, others: [view("r-2", "test")] };
    const settled = await afterMark(
      { ok: true, id: "r-2", origin: "test" },
      async () => after,
    );
    expect(settled.notice).toBe(
      "Earlier chats don't change and may still treat this report as your DNA. Start a new chat for new questions.",
    );
  });

  test("marking a report as the person's own says nothing about earlier chats", async () => {
    const after: Reports = { report: view("r-2", "own"), others: [] };
    const settled = await afterMark(
      { ok: true, id: "r-2", origin: "own" },
      async () => after,
    );
    expect([settled.error, settled.notice]).toEqual([null, null]);
  });

  test("a saved mark and then no lists: the report marked test is never left as the person's own", async () => {
    const settled = await afterMark(
      { ok: true, id: "r-1", origin: "test" },
      async () => null,
    );
    expect(settled).toEqual({
      report: null,
      others: [],
      loaded: false,
      error: LOAD_FAILED,
      notice: null,
    });
  });

  test("a failed mark and then no lists: only the reload sentence, no 'Try again'", async () => {
    const settled = await afterMark({ ok: false, code: "not-saved" }, async () => null);
    expect(settled.loaded).toBe(false);
    expect(settled.error).toBe(LOAD_FAILED);
  });

  test("a failed mark reloads too and says it was not saved", async () => {
    const settled = await afterMark({ ok: false, code: "not-saved" }, async () => NOW);
    expect(settled).toEqual({
      ...NOW,
      loaded: true,
      error: "The mark couldn't be saved. Try again.",
      notice: null,
    });
  });
});

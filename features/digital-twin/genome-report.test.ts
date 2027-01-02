import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { GenomeReport } from "./genome-report";
import {
  type GenomeReportView,
  isMarkPayload,
  isReportPayload,
  isRunPayload,
  toReportView,
} from "./genome-report-view";

const REPORT: GenomeReportView = toReportView(
  {
    id: "report-1",
    origin: "own",
    releasedAt: "2026-10-27T09:00:00.000Z",
    arkBuild: "GRCh38",
    rows: [
      {
        rsid: "rs4244285",
        chromosome: "chr10",
        position: 94781859,
        reference: "G",
        genotype: "A/G",
      },
      {
        rsid: "rs4986893",
        chromosome: "chr10",
        position: 94780653,
        reference: "G",
        genotype: null,
      },
    ],
  },
  null,
);

const render = (preview: Parameters<typeof GenomeReport>[0]["preview"]) =>
  renderToStaticMarkup(createElement(GenomeReport, { preview }));

describe("GenomeReport", () => {
  test("no report yet: a primary Run on Ark button", () => {
    const html = render({ kind: "ready", report: null, others: [], error: null });
    expect(html).toContain("Run on Ark");
    expect(html).toContain("No report from your own DNA yet.");
  });

  test("running: both phone steps with their windows, button disabled", () => {
    const html = render({ kind: "running", report: null, others: [] });
    expect(html).toContain("Approve on your phone.");
    expect(html).toContain("within 5 minutes");
    expect(html).toContain("Review and release the report on your phone.");
    expect(html).toContain("within 10 minutes");
    expect(html.indexOf("Approve on your phone")).toBeLessThan(
      html.indexOf("Review and release"),
    );
    expect(html).toContain('role="status"');
    expect(html).toContain("disabled");
  });

  test("an unmounted site reads not granted, with the note that says why", () => {
    const declined = toReportView(
      {
        id: "report-2",
        origin: "own",
        releasedAt: "2026-10-27T09:00:00.000Z",
        arkBuild: "GRCh38",
        rows: [
          {
            rsid: "rs1057910",
            chromosome: null,
            position: null,
            reference: null,
            genotype: null,
            granted: false,
          },
        ],
      },
      null,
    );
    const html = render({ kind: "ready", report: declined, others: [], error: null });
    expect(html).toContain(">not granted<");
    expect(html).not.toContain(">no call<");
    expect(html).toContain("The app cannot tell which.");
  });

  test("a released report: gene and allele context, genotype or no call", () => {
    const html = render({ kind: "ready", report: REPORT, others: [], error: null });
    expect(html).toContain(
      '<td class="py-1.5 pr-3">CYP2C19</td><td class="py-1.5 pr-3">*2</td>',
    );
    expect(html).toContain("chr10:94,781,859");
    expect(html).toContain(">A/G<");
    expect(html).toContain(">no call<");
    expect(html).toContain("Build GRCh38, as the Ark names it");
    expect(html).toContain(
      "Research use only; genotypes as recorded in the loaded call file.",
    );
    expect(html).toContain("Run again");
  });

  test("a failure shows the fixed sentence", () => {
    const html = render({
      kind: "ready",
      report: null,
      others: [],
      error: "You declined the run or the report on your phone; nothing was stored.",
    });
    expect(html).toContain('role="alert"');
    expect(html).toContain("declined the run or the report on your phone");
    expect(html).not.toContain("The app cannot tell which.");
  });
});

describe("GenomeReport: own, test and unmarked reports", () => {
  const unmarked = { ...REPORT, id: "report-new", origin: "unknown" as const };
  const test_ = { ...REPORT, id: "report-test", origin: "test" as const };

  test("a test report stands apart with its mark and never as the person's own", () => {
    const html = render({ kind: "ready", report: null, others: [test_], error: null });
    expect(html).toContain("No report from your own DNA yet.");
    expect(html).toContain("Other reports from your Ark");
    expect(html).toContain(">Test genome<");
    expect(html).toContain("This report is from a test genome, not your DNA.");
    expect(html).toContain("Mark as my own DNA");
  });

  test("an unmarked report asks whose DNA it is", () => {
    const html = render({ kind: "ready", report: null, others: [unmarked], error: null });
    expect(html).toContain("Not marked");
    expect(html).toContain("Is this report from your own DNA or from a test genome?");
    expect(html).toContain("If it&#x27;s from someone you know, leave it unmarked.");
    expect(html).toContain("My own DNA");
    expect(html).toContain("A test genome");
  });

  test("when the reports could not be loaded, only the reload sentence: no table, no 'no report yet', no Run", () => {
    const html = render({
      kind: "ready",
      report: null,
      others: [],
      loaded: false,
      error: "Your reports couldn't be loaded. Reload the page.",
    });
    expect(html).toContain("Your reports couldn&#x27;t be loaded. Reload the page.");
    expect(html).not.toContain("No report from your own DNA yet.");
    expect(html).not.toContain("Run on Ark");
    expect(html).not.toContain("Run again");
    expect(html).not.toContain("<table");
  });

  test("while a run is going, no report can be marked", () => {
    const html = render({ kind: "running", report: REPORT, others: [unmarked, test_] });
    const buttons = html.split("<button").slice(1);
    const marks = buttons.filter((button) =>
      [
        "My own DNA<",
        "A test genome<",
        "Mark as my own DNA<",
        "Mark as a test genome<",
      ].some((label) => button.includes(label)),
    );
    expect(marks.length).toBe(4);
    expect(marks.every((button) => button.includes("disabled"))).toBe(true);
  });

  test("the person's own report is the main table, and can be marked as a test", () => {
    const html = render({ kind: "ready", report: REPORT, others: [], error: null });
    expect(html).not.toContain("No report from your own DNA yet.");
    expect(html).not.toContain("Other reports from your Ark");
    expect(html).toContain("Mark as a test genome");
  });
});

describe("isReportPayload and isMarkPayload", () => {
  test("a report view needs a known origin, and the payload its other reports", () => {
    expect(isReportPayload({ enabled: true, report: REPORT, others: [] })).toBe(true);
    expect(isReportPayload({ enabled: true, report: REPORT })).toBe(false);
    expect(
      isReportPayload({
        enabled: true,
        report: { ...REPORT, origin: "mine" },
        others: [],
      }),
    ).toBe(false);
  });

  test("a mark is own or test, or a coded failure", () => {
    expect(isMarkPayload({ ok: true, id: "r", origin: "test" })).toBe(true);
    expect(isMarkPayload({ ok: true, id: "r", origin: "unknown" })).toBe(false);
    expect(isMarkPayload({ ok: false, code: "not-found" })).toBe(true);
  });
});

describe("isRunPayload", () => {
  test("accepts a report or a coded failure, nothing else", () => {
    expect(isRunPayload({ ok: true, report: REPORT })).toBe(true);
    expect(isRunPayload({ ok: false, code: "busy", message: "m" })).toBe(true);
    expect(isRunPayload({ ok: false, error: "raw provider text" })).toBe(false);
  });
});

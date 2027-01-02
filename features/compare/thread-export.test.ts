import { describe, expect, test } from "bun:test";

import { helpSentence } from "@/infrastructure/crisis-help";
import type { RecordDisclosure } from "@/infrastructure/disclosure-ledger";
import { parseExportNotice } from "@/infrastructure/export-notice";
import type { FreeTextCheck } from "@/infrastructure/free-text-check";
import type { ResponseDocumentV1 } from "@/infrastructure/response-document/document-v1";
import type { AppendInput } from "@/packages/audit/append";

import { OWN_ANSWER_HEADING } from "./answer-text";
import type { AnswerState, TurnState } from "./conversation";
import {
  exportStep,
  NOT_CHECKED_LINE,
  NOT_MADE_SENTENCE,
  NOTHING_FOUND_LINE,
  noticeLine,
} from "./export-notice";
import { fhirDocument } from "./thread-fhir";
import { exportFormat, createThreadExportHandler } from "./thread-export-handler";
import { EXPORT_DISCLAIMER, exportSlug, threadMarkdown } from "./thread-markdown";
import { markdownBodyHtml, printPage } from "./thread-print";
import { UNCHECKED_NOTE } from "./unchecked-answers";

const answer = (over: Partial<AnswerState>): AnswerState => ({
  id: "r1",
  modelId: "qwen3:4b",
  modelName: "Qwen3 4B",
  status: "COMPLETE",
  text: "",
  metrics: null,
  ...over,
});

const REPLY =
  "## Reasoning\nRead rows.\n\n## Evidence Used\n- oura.sleep\n\n## Answer\nHeart rate fell from 78 to 72.5 bpm.\n\n## Uncertainty\nFew readings.";

const TURN: TurnState = {
  id: "turn-1",
  prompt: "How did heart rate\n change for synthetic subject 29bbf012?",
  answers: [
    answer({
      text: REPLY,
      tools: [
        {
          id: "1",
          tool: "trend",
          title: "Fitted a trend",
          args: [{ label: "Measure", value: "8867-4" }],
          state: "done",
          rowCount: 12,
        },
      ],
      attribution: [
        {
          metricKey: "oura.sleep.total_hours",
          label: "Sleep",
          value: 7.1,
          unit: "h",
          source: "oura",
          day: "2026-10-01",
        },
      ],
    }),
    answer({
      id: "r2",
      modelName: "Diet specialist",
      status: "FAILED",
      refusal: "This skill is not offered.",
    }),
    answer({
      id: "r3",
      modelName: "Stopped one",
      status: "FAILED",
      stopped: true,
      text: "## Reasoning\nhidden\n\n## Answer\nPartly written",
    }),
    answer({ id: "r4", modelName: "Still going", status: "STREAMING" }),
  ],
};

const SOURCED: ResponseDocumentV1 = {
  schema_version: "twin-llm.response.v1.1",
  intended_use: "research_hypothesis_generation_n_of_1",
  not_for_diagnostic_use: true,
  sufficient_data: true,
  abstained: false,
  answer_class: "analytics",
  data_basis: {
    evidence_keys: [],
    hallucinated_keys: [],
    tool_calls: [],
    sources: {
      gbd: [],
      guidelines: [
        {
          tool: "guidelines",
          id: "g1",
          title: "Synthetic guideline",
          year: 2024,
          society: "Synthetic society",
          doi: "10.0000/synthetic",
          url: "https://example.org/g1",
          licence: "CC BY 4.0",
          ingestMode: "full",
          sectionHeading: null,
          recommendationId: null,
          recClass: null,
          evidenceLevel: null,
          page: null,
        },
      ],
      knowledge: [
        {
          tool: "knowledge",
          id: "k1",
          title: "Synthetic note",
          file: "notes/synthetic.md",
          sectionHeading: "Overview",
          licence: "CC BY 4.0",
        },
      ],
      literature: [
        {
          tool: "literature",
          id: "a1",
          title: "Synthetic article",
          journal: "J",
          year: 2025,
          pmcid: "PMC000001",
          url: "https://example.org",
          doi: "",
          licence: "cc-by",
          licenceLabel: "CC BY 4.0",
          sectionHeading: "Results",
        },
      ],
    },
    gbd_rows: [],
  },
  uncertainty: { model_statement: null, level: "unknown", reasons: [] },
  next_step: "none",
  interpretation: { kind: "none" },
};

describe("the Markdown export (SPEC 9.1, 9.2)", () => {
  const markdown = threadMarkdown({ title: "Heart rate", turns: [TURN] }, "2026-10-28");

  test("header, numbered turn with the prompt on one line, disclaimer kept", () => {
    expect(
      markdown.startsWith("# Heart rate\n\nExported from TwinLLM on 28 Oct 2026."),
    ).toBe(true);
    expect(markdown).toContain(EXPORT_DISCLAIMER);
    expect(EXPORT_DISCLAIMER).toContain("model output, not medical advice");
    expect(markdown).toContain(
      "## 1. How did heart rate change for synthetic subject 29bbf012?",
    );
  });

  test("lookups, the Answer section, uncertainty and evidence with stored keys", () => {
    expect(markdown).toContain(
      "Lookups:\n- Fitted a trend: heart rate (measure 8867-4) · 12 rows",
    );
    expect(markdown).toContain("Heart rate fell from 78 to 72.5 bpm.");
    expect(markdown).not.toContain("Read rows.");
    expect(markdown).toContain("**Uncertainty.** Few readings.");
    expect(markdown).toContain(
      "Evidence:\n- Sleep 7.1 h · From Oura, 1 Oct 2026 (`oura.sleep.total_hours`)",
    );
  });

  test("each turn is headed by its bubble: skill, short text, scheduled mark", () => {
    const bubble = threadMarkdown(
      {
        title: "t",
        turns: [
          {
            ...TURN,
            prompt:
              "Using subject synthea-0001 (LOINC 8867-4), how did resting heart rate change?",
            label: "How did my resting heart rate change?",
            skill: "sleep",
            scheduled: true,
          },
        ],
      },
      "2026-10-28",
    );
    expect(bubble).toContain(
      "## 1. /sleep How did my resting heart rate change?\n\n_Asked by a scheduled task._\n",
    );
    expect(bubble).not.toContain("synthea-0001");
  });

  test("refused, stopped and streaming answers each get their italic line", () => {
    expect(markdown).toContain("_Refused or failed: This skill is not offered._");
    expect(markdown).toContain("Partly written\n\n_Stopped before it finished._");
    expect(markdown).not.toContain("hidden");
    expect(markdown).toContain("_Still being written when this was exported._");
  });

  test("a withheld answer is never written", () => {
    const withheld = threadMarkdown(
      {
        title: "t",
        turns: [
          {
            ...TURN,
            answers: [
              answer({
                text: REPLY,
                document: { abstained: true } as ResponseDocumentV1,
              }),
            ],
          },
        ],
      },
      "2026-10-28",
    );
    expect(withheld).not.toContain("72.5");
    expect(withheld).toContain(
      "_Hidden: TwinLLM found no data or source behind this answer._",
    );
  });

  test("an answer without a source, when shown, is written under its note", () => {
    const thread = (document: ResponseDocumentV1) => ({
      title: "t",
      turns: [{ ...TURN, answers: [answer({ text: REPLY, document })] }],
    });
    const abstained: ResponseDocumentV1 = {
      ...SOURCED,
      sufficient_data: false,
      abstained: true,
      data_basis: {
        ...SOURCED.data_basis,
        sources: { ...SOURCED.data_basis.sources, guidelines: [] },
      },
    };
    const shown = threadMarkdown(thread(abstained), "2026-10-28", "show");
    expect(shown).toContain(
      `_${UNCHECKED_NOTE}_\n\nHeart rate fell from 78 to 72.5 bpm.`,
    );
    expect(shown).not.toContain(
      "_Hidden: TwinLLM found no data or source behind this answer._",
    );
    const declined = threadMarkdown(
      thread({ ...abstained, answer_class: "declined_decision_support" }),
      "2026-10-28",
      "show",
    );
    expect(declined).not.toContain("72.5");
    expect(declined).not.toContain(UNCHECKED_NOTE);
    expect(declined).toContain(
      "_Hidden: TwinLLM doesn't diagnose, or decide about treatment, doses or medicines._",
    );
  });

  test("references the panel lists, in its words, each with its note", () => {
    const sourced = threadMarkdown(
      {
        title: "t",
        turns: [{ ...TURN, answers: [answer({ text: REPLY, document: SOURCED })] }],
      },
      "2026-10-28",
    );
    expect(sourced).toContain(
      "Guideline references:\n- Synthetic guideline · 2024 · 10.0000/synthetic\n\n_Published guideline passage",
    );
    expect(sourced).toContain(
      "OpenTwin knowledge:\n- Synthetic note · Overview · notes/synthetic.md\n\n_OpenTwin knowledge notes",
    );
    expect(sourced).toContain(
      "Literature:\n- Synthetic article · PMC000001 · CC BY 4.0\n\n_Open-access articles",
    );
    expect(markdown).not.toContain("Guideline references:");
  });

  test("population values with their interval and the GBD attribution", () => {
    const row = {
      measure: "Prevalence",
      cause: "Synthetic cause",
      location: "Switzerland",
      year: "2023",
      sex: "Both",
      age: "All ages",
      value: 12.5,
      lower: 10.1,
      upper: 14.9,
      unit: "%",
      source: "IHME GBD 2023",
    };
    const gbd = threadMarkdown(
      {
        title: "t",
        turns: [
          {
            ...TURN,
            answers: [
              answer({
                text: REPLY,
                document: {
                  ...SOURCED,
                  data_basis: { ...SOURCED.data_basis, gbd_rows: [row] },
                },
              }),
            ],
          },
        ],
      },
      "2026-10-28",
    );
    const section = gbd.slice(gbd.indexOf("Population context:"));
    expect(section).toMatch(
      /^Population context:\n- .*Synthetic cause.*Switzerland.*2023/,
    );
    expect(section).toContain("(uncertainty interval 10.1–14.9)");
    expect(section).toContain("GBD 2023");
    expect(gbd.indexOf("Literature:")).toBeLessThan(gbd.indexOf("Population context:"));
    expect(markdown).not.toContain("Population context:");
  });

  test("runs of blank lines collapse and the file ends with one newline", () => {
    expect(markdown).not.toMatch(/\n{3,}/);
    expect(markdown.endsWith("\n")).toBe(true);
    expect(markdown.endsWith("\n\n")).toBe(false);
  });

  test("file names: lower case, dashes, whole words to 60, thread when empty", () => {
    expect(exportSlug("Heart Rate: spring 2026!")).toBe("heart-rate-spring-2026");
    expect(exportSlug("!!!")).toBe("thread");
    const long = exportSlug("word ".repeat(30));
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith("word")).toBe(true);
  });
});

describe("FHIR and print (SPEC 9.3, 9.4)", () => {
  test("a DocumentReference with the Markdown as base64 and no subject", () => {
    const doc = fhirDocument("Heart rate", "# Hi\n", "2026-10-28");
    expect(doc.resourceType).toBe("DocumentReference");
    expect(doc.date).toBe("2026-10-28T00:00:00Z");
    expect("subject" in doc).toBe(false);
    const content = doc.content as { attachment: { data: string; title: string } }[];
    expect(
      Buffer.from(content[0]?.attachment.data ?? "", "base64").toString("utf8"),
    ).toBe("# Hi\n");
    expect(content[0]?.attachment.title).toBe("heart-rate.md");
  });

  test("model text never becomes markup", () => {
    const html = markdownBodyHtml("## <script>alert(1)</script>\n\n**bold** and `code`");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<code>code</code>");
    expect(printPage("<b>t</b>", "x")).toContain("<title>&lt;b&gt;t&lt;/b&gt;</title>");
  });
});

describe("the notice helpers (SERVER-SPEC 3.7)", () => {
  test("the step, the format and the line", () => {
    expect(exportStep(new URLSearchParams("check=1"))).toBe("check");
    expect(exportStep(new URLSearchParams("confirm=1"))).toBe("confirmed");
    expect(exportStep(new URLSearchParams(""))).toBe("unconfirmed");
    expect(exportFormat("fhir")).toBe("fhir");
    expect(exportFormat("pdf")).toBe("pdf");
    expect(exportFormat("docx")).toBe("markdown");
    expect(noticeLine(null)).toBe(NOT_CHECKED_LINE);
    expect(noticeLine({ matches: [] })).toBe(NOTHING_FOUND_LINE);
    expect(noticeLine({ matches: [{ kind: "lab value", count: 2 }] })).toBe(
      "This export contains: 2 lab values. Download anyway?",
    );
  });

  test("the client reads only ready or refused with a line", () => {
    expect(parseExportNotice({ status: "ready", line: "x" })).toEqual({
      status: "ready",
      line: "x",
    });
    expect(parseExportNotice({ status: "maybe", line: "x" })).toBeNull();
    expect(parseExportNotice({ status: "ready" })).toBeNull();
    expect(parseExportNotice(null)).toBeNull();
  });
});

type Run = { audit: AppendInput[]; ledger: string[] };

const handler = (
  over: Partial<{
    thread: { title: string; turns: TurnState[] } | null;
    check: () => Promise<FreeTextCheck>;
    local: boolean;
    record: RecordDisclosure;
    writePdf: () => Promise<Uint8Array>;
  }> = {},
) => {
  const run: Run = { audit: [], ledger: [] };
  const record: RecordDisclosure =
    over.record ??
    (async (disclosure, paired) => {
      run.ledger.push(disclosure.direction ?? "sent");
      if (paired !== undefined) run.audit.push(paired);
      return { seq: 1n, auditSeq: 1n };
    });
  const exportThread = createThreadExportHandler({
    loadOwnedThread: async () =>
      over.thread === undefined
        ? { title: "Synthetic thread", turns: [TURN] }
        : over.thread,
    actorId: async () => "actor-1",
    recipientIsLocal: () => over.local ?? true,
    appendAudit: async (input) => {
      run.audit.push(input);
    },
    recordDisclosure: record,
    freeTextChecker: () => over.check ?? (async () => ({ matches: [] })),
    dataMode: () => "synthetic",
    today: () => "2026-10-28",
    ...(over.writePdf === undefined ? {} : { writePdf: over.writePdf }),
  });
  return { run, exportThread };
};

describe("the export route (SERVER-SPEC 3.7)", () => {
  test("unconfirmed is 428 before anything is read; unknown is 404", async () => {
    const { run, exportThread } = handler();
    expect((await exportThread("t", "markdown", "unconfirmed")).status).toBe(428);
    expect(run.audit).toEqual([]);
    const missing = handler({ thread: null });
    expect((await missing.exportThread("t", "markdown", "check")).status).toBe(404);
  });

  test("the check writes thread.export.check and answers one line; no ledger row", async () => {
    const { run, exportThread } = handler();
    const response = await exportThread("t", "markdown", "check");
    expect(await response.json()).toEqual({ status: "ready", line: NOTHING_FOUND_LINE });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(run.audit.map((row) => row.tool)).toEqual(["thread.export.check"]);
    expect(run.ledger).toEqual([]);
  });

  test("confirmed: the ledger row and its thread.export row come before the file", async () => {
    const { run, exportThread } = handler();
    const response = await exportThread("t", "markdown", "confirmed");
    expect(response.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(response.headers.get("content-disposition")).toContain("synthetic-thread.md");
    expect(run.ledger).toEqual(["sent"]);
    expect(run.audit.map((row) => row.tool)).toEqual(["thread.export"]);
    expect(run.audit[0]?.rowCount).toBe(4);
  });

  test("confirmed PDF: an attachment named like the Markdown, recorded the same way", async () => {
    const { run, exportThread } = handler();
    const response = await exportThread("t", "pdf", "confirmed");
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="synthetic-thread.pdf"',
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(run.ledger).toEqual(["sent"]);
    expect(run.audit[0]?.args).toEqual({ format: "pdf" });
  });

  test.each(["markdown", "fhir", "pdf", "print"] as const)(
    "confirmed %s: the ledger row records the file's own size",
    async (format) => {
      const sizes: (number | null)[] = [];
      const { exportThread } = handler({
        writePdf: async () => new Uint8Array(1360),
        record: async (disclosure) => {
          sizes.push(disclosure.payloadBytes);
          return { seq: 1n, auditSeq: 1n };
        },
      });
      const response = await exportThread("t", format, "confirmed");
      const bytes = (await response.arrayBuffer()).byteLength;
      expect(sizes).toEqual([bytes]);
      if (format === "pdf") expect(bytes).toBe(1360);
    },
  );

  test("a failed ledger write makes no file", async () => {
    const { exportThread } = handler({
      record: async () => {
        throw new Error("down");
      },
    });
    expect((await exportThread("t", "fhir", "confirmed")).status).toBe(500);
  });

  test("a PDF that cannot be written records nothing", async () => {
    const { run, exportThread } = handler({
      writePdf: async () => {
        throw new Error("font");
      },
    });
    const response = await exportThread("t", "pdf", "confirmed");
    expect(response.status).toBe(500);
    expect(await response.text()).toBe(NOT_MADE_SENTENCE);
    expect(run.ledger).toEqual([]);
    expect(run.audit).toEqual([]);
  });

  test("the person's genome identifiers: blocked, no file, refused notice", async () => {
    const { run, exportThread } = handler({
      check: async () => ({ matches: [{ kind: "rsID", count: 1 }] }),
    });
    expect(await (await exportThread("t", "markdown", "check")).json()).toEqual({
      status: "refused",
      line: "This thread holds identifiers from your genome, so no file was made.",
    });
    expect((await exportThread("t", "markdown", "confirmed")).status).toBe(403);
    expect(run.ledger).toEqual(["blocked", "blocked"]);
  });

  test("a genome thread leaves only to this machine", async () => {
    const genome: TurnState = {
      ...TURN,
      answers: [
        answer({
          tools: [
            {
              id: "1",
              tool: "genome_report",
              title: "Read the released genome report",
              args: [],
              state: "done",
              rowCount: 1,
            },
          ],
        }),
      ],
    };
    const { run, exportThread } = handler({
      thread: { title: "g", turns: [genome] },
      local: false,
    });
    expect((await exportThread("t", "print", "confirmed")).status).toBe(403);
    expect(run.audit.map((row) => row.tool)).toEqual(["genome.thread.export_refused"]);
  });
});

describe("a prompt sent with images, in every export", () => {
  const IMAGE = { mediaType: "image/jpeg" as const, data: "/9j/4AAQSkZJRgABAQ" };
  const withWords: TurnState = { ...TURN, imageCount: 2, images: [IMAGE, IMAGE] };
  const imagesOnly: TurnState = { ...TURN, id: "turn-2", prompt: "", imageCount: 1 };
  const markdown = threadMarkdown(
    { title: "Question about images", turns: [withWords, imagesOnly] },
    "2026-12-20",
  );

  test("says how many, not kept, under the question; images only is the heading", () => {
    expect(markdown).toContain(
      "## 1. How did heart rate change for synthetic subject 29bbf012?\n\n_2 images, not kept._",
    );
    expect(markdown).toContain("## 2. 1 image, not kept\n");
  });

  test("no bytes, type, size or hash, in Markdown, FHIR or print", () => {
    const fhir = JSON.stringify(
      fhirDocument("Question about images", markdown, "2026-12-20"),
    );
    const print = printPage("Question about images", markdown);
    for (const text of [markdown, fhir, print]) {
      expect(text).not.toContain(IMAGE.data);
      expect(text).not.toContain("image/jpeg");
      expect(text).not.toMatch(/[0-9a-f]{64}/);
    }
    const content = (
      fhirDocument("Question about images", markdown, "2026-12-20").content as {
        attachment: { contentType: string };
      }[]
    ).map((each) => each.attachment.contentType);
    // One attachment, the Markdown: no entry stands for an image.
    expect(content).toEqual(["text/markdown; charset=utf-8"]);
  });
});

test("a download has the help card the model asked for, above its own words", () => {
  const asked = answer({ text: "HELP: 143. A synthetic reply." });
  const markdown = threadMarkdown(
    { title: "Synthetic", turns: [{ ...TURN, answers: [asked] }] },
    "2026-10-28",
  );
  const sentence = helpSentence({ kind: "general", language: "en" });
  expect(markdown).toContain(sentence);
  expect(markdown.indexOf(sentence)).toBeLessThan(markdown.indexOf("A synthetic reply."));
  const abstained = answer({
    text: "HELP: 143.",
    document: { ...SOURCED, abstained: true },
  });
  for (const [unchecked, note] of [
    ["show", UNCHECKED_NOTE],
    ["withhold", "_Hidden:"],
  ] as const) {
    const noted = threadMarkdown(
      { title: "Synthetic", turns: [{ ...TURN, answers: [abstained] }] },
      "2026-10-28",
      unchecked,
    );
    const order = [sentence, `**${OWN_ANSWER_HEADING}**`, note].map((each) =>
      noted.indexOf(each),
    );
    expect(order[0]).toBeGreaterThan(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  }
  expect(markdown).not.toContain("HELP:");
});

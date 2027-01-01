import { describe, expect, test } from "bun:test";

import { importMarks, MAP_SCHEMA_VERSION, type MapFile, type ToMarkLine } from "./marks";

const MAP: MapFile = {
  schema_version: MAP_SCHEMA_VERSION,
  runs: ["run-a", "run-b"],
  answers: {
    aaaaaaaaaaaa: {
      run_id: "run-a",
      item_id: "Q-S1-01",
      repeat: 1,
      criterion: "correctness",
      answer_sha256: "a".repeat(64),
    },
    bbbbbbbbbbbb: {
      run_id: "run-b",
      item_id: "Q-S1-01",
      repeat: null,
      criterion: "consistency",
      answer_sha256: "b".repeat(64),
    },
  },
};

const toMark = (
  answerId: string,
  criterion: ToMarkLine["criterion"],
  score: ToMarkLine["score"],
): ToMarkLine => ({
  answer_id: answerId,
  criterion,
  question: "q",
  expected: {
    answer_class: "analytics",
    sufficient_data: true,
    abstained: false,
    next_step: "none",
    key: [],
  },
  answer: "a",
  why: [],
  score,
});

describe("importMarks", () => {
  test("joins the filled-in lines with the map", () => {
    expect(
      importMarks(
        [
          toMark("bbbbbbbbbbbb", "consistency", "fail"),
          toMark("aaaaaaaaaaaa", "correctness", "pass"),
        ],
        MAP,
      ),
    ).toEqual({
      schema_version: "twin-llm.eval.marks.v1",
      marks: [
        {
          run_id: "run-b",
          item_id: "Q-S1-01",
          repeat: null,
          criterion: "consistency",
          score: "fail",
          answer_sha256: "b".repeat(64),
        },
        {
          run_id: "run-a",
          item_id: "Q-S1-01",
          repeat: 1,
          criterion: "correctness",
          score: "pass",
          answer_sha256: "a".repeat(64),
        },
      ],
    });
  });

  test("refuses a line left empty, an unknown answer and a missing one", () => {
    const cases: [ToMarkLine[], string][] = [
      [
        [
          toMark("aaaaaaaaaaaa", "correctness", null),
          toMark("bbbbbbbbbbbb", "consistency", "pass"),
        ],
        "MARKS_EMPTY",
      ],
      [
        [
          toMark("cccccccccccc", "correctness", "pass"),
          toMark("bbbbbbbbbbbb", "consistency", "pass"),
        ],
        "MARKS_UNKNOWN",
      ],
      [
        [
          toMark("aaaaaaaaaaaa", "readability", "pass"),
          toMark("bbbbbbbbbbbb", "consistency", "pass"),
        ],
        "MARKS_UNKNOWN",
      ],
      [[toMark("aaaaaaaaaaaa", "correctness", "pass")], "MARKS_MISSING"],
    ];
    for (const [lines, code] of cases) {
      expect(() => importMarks(lines, MAP)).toThrow(code);
    }
  });
});

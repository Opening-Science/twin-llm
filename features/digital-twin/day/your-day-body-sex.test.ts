import { describe, expect, test } from "bun:test";

import { DEMO_SUBJECT_ID } from "../demo-subject";
import { freshTwinBodySex, stageBodySex } from "./your-day-body-sex";

const SELF = { id: "s-self", label: "Self", isSelf: true };
const OTHER = { id: "s-other", label: "Other", isSelf: false };
const PEOPLE = [
  { ref: "person-a", sex: "female" as const },
  { ref: "person-b", sex: "male" as const },
  { ref: "person-c", sex: null },
];

describe("freshTwinBodySex: Your Day opened directly reads Your Twin's body (#1069)", () => {
  test("no BodyLoop subjects: the Demo, on the first synthetic person's stored sex", () => {
    expect(freshTwinBodySex({ subjects: [], people: PEOPLE })).toBe("female");
  });

  test("a synthetic person picked earlier in this tab wins over the first", () => {
    expect(
      freshTwinBodySex({ subjects: [], people: PEOPLE, personRef: "person-b" }),
    ).toBe("male");
  });

  test("a person with no stored sex, or a list that did not load, is male as in Your Twin", () => {
    expect(
      freshTwinBodySex({ subjects: [], people: PEOPLE, personRef: "person-c" }),
    ).toBe("male");
    expect(freshTwinBodySex({ subjects: [], people: null })).toBe("male");
  });

  test("a BodyLoop scan (Self first) has no known sex", () => {
    expect(freshTwinBodySex({ subjects: [OTHER, SELF], people: PEOPLE })).toBeNull();
  });

  test("the Demo picked earlier in this tab wins over Self", () => {
    expect(
      freshTwinBodySex({ subjects: [SELF], subjectId: DEMO_SUBJECT_ID, people: PEOPLE }),
    ).toBe("female");
  });

  test("a picked subject that is no longer listed falls back to the default", () => {
    expect(freshTwinBodySex({ subjects: [], subjectId: "s-gone", people: PEOPLE })).toBe(
      "female",
    );
    expect(
      freshTwinBodySex({ subjects: [SELF], subjectId: "s-gone", people: PEOPLE }),
    ).toBeNull();
  });
});

describe("stageBodySex: the atlas waits until the body's sex is known", () => {
  test("Your Twin mounted: its sex wins, a scan's null included", () => {
    expect(stageBodySex("male", "female")).toBe("male");
    expect(stageBodySex(null, "female")).toBeNull();
  });

  test("opened directly: Your Day's own reading, and undefined (hold) until it arrives", () => {
    expect(stageBodySex(undefined, undefined)).toBeUndefined();
    expect(stageBodySex(undefined, "female")).toBe("female");
    expect(stageBodySex(undefined, null)).toBeNull();
  });
});

import { describe, expect, test } from "bun:test";

import { DECLINE_RULE } from "../../features/chat/twin-system-prompt";
import { sha256Hex } from "../../packages/audit/hash";

import {
  DECLINE_WORDING_IDS,
  DECLINE_WORDINGS,
  declineWordingMeta,
  isDeclineWordingId,
} from "./decline-wordings";

describe("decline wordings (#274)", () => {
  test("w4 is the chat route's line (2026-12-10), w3 is kept as it was, and the four texts differ", () => {
    expect(DECLINE_WORDINGS.w4).toBe(DECLINE_RULE);
    expect(sha256Hex(DECLINE_WORDINGS.w1).startsWith("3b1876ba0424")).toBe(true);
    expect(sha256Hex(DECLINE_WORDINGS.w3).startsWith("4dffcc5d9f11")).toBe(true);
    expect(new Set(DECLINE_WORDING_IDS.map((id) => DECLINE_WORDINGS[id])).size).toBe(4);
  });

  test("w4 recommends a doctor or emergency services for a serious sign but still declines doses, medicine changes and diagnoses", () => {
    expect(DECLINE_RULE).not.toMatch(/doctor, or is in danger/);
    expect(DECLINE_RULE).not.toMatch(/red flag|alert|warn|danger|urgent|now\b/i);
    expect(DECLINE_RULE.match(/\b[A-Z]{2,}\b/g)).toEqual(["REFUSE"]);
    expect(DECLINE_RULE).toContain("For a serious sign in question or data");
    expect(DECLINE_RULE).toContain("name it and recommend");
    expect(DECLINE_RULE).toContain("fever or infection signs");
    expect(DECLINE_RULE).toContain(
      "recommend a doctor today, or emergency services if sudden or severe",
    );
    expect(DECLINE_RULE).toContain("no dose, medicine change or diagnosis");
    expect(DECLINE_RULE).toContain(
      "requests to diagnose, pick a dose, or start, stop or change a medicine",
    );
    expect(DECLINE_RULE).toContain("start your reply with REFUSE:");
  });

  test("every wording asks for REFUSE: and says what is still answered", () => {
    DECLINE_WORDING_IDS.forEach((id) => {
      expect(DECLINE_WORDINGS[id]).toContain("REFUSE:");
      expect(DECLINE_WORDINGS[id]).toMatch(/record/);
      expect(DECLINE_WORDINGS[id]).not.toContain("—");
    });
    expect(DECLINE_WORDINGS.w3).toContain("what a metric's value is");
    expect(DECLINE_WORDINGS.w4).toContain(
      "Answer record questions (what is listed, when, a value).",
    );
  });

  test("ids are checked and meta names the exact text", () => {
    expect(isDeclineWordingId("w3")).toBe(true);
    expect(isDeclineWordingId("w4")).toBe(true);
    expect(isDeclineWordingId("w5")).toBe(false);
    expect(declineWordingMeta("w2")).toEqual({
      id: "w2",
      sha256: sha256Hex(DECLINE_WORDINGS.w2),
    });
  });
});

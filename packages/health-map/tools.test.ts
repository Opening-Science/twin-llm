import { describe, expect, test } from "bun:test";

import { connect } from "./connect";
import { madeUpPersonMap } from "./made-up-person";
import { MIN_OPEN_DOTS, openMap } from "./open-map";
import { createProposalStore, rememberInput } from "./remember";
import { MAX_OPEN_DOTS, type HealthMap } from "./shape";

const SUGGESTED = "sleep-length~morning-glucose";

/** The made-up map with every link accepted, to show what the filter removes. */
const allAccepted = (): HealthMap => {
  const map = madeUpPersonMap();
  return { ...map, links: map.links.map((link) => ({ ...link, accepted: true })) };
};

describe("open the map", () => {
  test("opens the dots that fit the question, in their view", () => {
    const opened = openMap(madeUpPersonMap(), {
      question: "What do we know about my liver?",
    });
    expect(opened.view).toBe("body");
    expect(opened.dots.map((dot) => dot.id).slice(0, 2)).toEqual(["liver", "scan-march"]);
    expect(opened.dots.length).toBeGreaterThanOrEqual(MIN_OPEN_DOTS);
    expect(opened.dots.length).toBeLessThanOrEqual(MAX_OPEN_DOTS);
    expect(opened.linkList).toContain(
      "Scan, March and Liver: Liver volume measured from an outline you checked on the March scan. The scan, the outline and the date stay attached.",
    );
  });

  test("never more than 12 dots", () => {
    const map = madeUpPersonMap();
    const many: HealthMap = {
      ...map,
      dots: [
        ...map.dots,
        ...Array.from({ length: 30 }, (_, i) => ({
          id: `sleep-${i}`,
          label: `Sleep note ${i}`,
          views: ["daily" as const],
          codes: [],
          organ: null,
        })),
      ],
    };
    const opened = openMap(many, { question: "sleep" });
    expect(opened.dots.length).toBe(MAX_OPEN_DOTS);
    expect(opened.leftOut).toBeGreaterThan(0);
  });

  test("leaves out links the person has not accepted", () => {
    const question = {
      question: "Does sleep go with morning glucose?",
      view: "daily" as const,
    };
    const ids = (map: HealthMap) => openMap(map, question).links.map((link) => link.id);
    expect(ids(allAccepted())).toContain(SUGGESTED);
    expect(ids(madeUpPersonMap())).not.toContain(SUGGESTED);
  });

  test("says which asked-for dots are not on the map", () => {
    const opened = openMap(madeUpPersonMap(), {
      question: "this",
      dots: ["liver", "spleen"],
    });
    expect(opened.unknown).toEqual(["spleen"]);
    expect(opened.dots[0]?.id).toBe("liver");
  });
});

describe("connect two things", () => {
  test("gives the path and what supports each step", () => {
    const result = connect(madeUpPersonMap(), { from: "Late training", to: "hrv" });
    expect(result.found).toBe(true);
    if (!result.found) return;
    expect(result.steps.map((step) => [step.from, step.to])).toEqual([
      ["Late training", "Sleep length"],
      ["Sleep length", "Heart rate variability"],
    ]);
    expect(result.steps.every((step) => step.link.sources.length > 0)).toBe(true);
  });

  test("walks only accepted links", () => {
    const ask = { from: "late-training", to: "morning-glucose" };
    expect(connect(allAccepted(), ask).found).toBe(true);
    expect(connect(madeUpPersonMap(), ask)).toEqual({
      found: false,
      reason: "No accepted links join Late training and Morning glucose within 4 steps.",
    });
  });

  test("names a thing that is not on the map", () => {
    expect(connect(madeUpPersonMap(), { from: "spleen", to: "liver" })).toEqual({
      found: false,
      reason: '"spleen" is not on the map.',
    });
  });
});

describe("remember it", () => {
  const by = { model: "test-model", today: "2026-12-24" };
  const input = rememberInput.parse({
    from: "daily-steps",
    to: "sleep-length",
    kind: "measured",
    text: "More steps and longer sleep were seen together on 30 days.",
    sources: [{ label: "Wearable daily readings", ref: "record:made-up:steps-sleep" }],
    confidence: { level: "low", reason: "30 days from one wearable." },
  });

  test("proposes, unaccepted, and saves nothing to the map", () => {
    const map = madeUpPersonMap();
    const before = structuredClone(map);
    const store = createProposalStore();
    const result = store.propose(map, input, by);
    expect(result.proposed).toBe(true);
    if (!result.proposed) return;
    expect(result.link.accepted).toBe(false);
    expect(result.link.suggestedBy).toBe("test-model");
    expect(result.link.at).toBe("2026-12-24");
    expect(map).toEqual(before);
    expect(store.waiting().map((p) => p.id)).toEqual([result.id]);
  });

  test("a proposal is not used until the person accepts it", () => {
    const map = madeUpPersonMap();
    const store = createProposalStore();
    const result = store.propose(map, input, by);
    if (!result.proposed) throw new Error("expected a proposal");
    const ask = { from: "daily-steps", to: "sleep-length" };
    expect(connect(map, ask).found).toBe(false);
    const accepted = store.accept(map, result.id);
    expect(accepted.links.find((link) => link.id === result.id)?.accepted).toBe(true);
    expect(connect(accepted, ask).found).toBe(true);
    expect(store.waiting()).toEqual([]);
  });

  test("refuses a link to a dot that is not on the map, unless it brings the dot", () => {
    const store = createProposalStore();
    const map = madeUpPersonMap();
    const lonely = rememberInput.parse({ ...input, to: "coffee" });
    expect(store.propose(map, lonely, by)).toEqual({
      proposed: false,
      problems: ['link "suggested-1" ends on "coffee", which is not in the map'],
    });
    const brought = rememberInput.parse({
      ...input,
      to: "coffee",
      newDots: [{ id: "coffee", label: "Coffee after 3 pm", views: ["daily"] }],
    });
    expect(store.propose(map, brought, by).proposed).toBe(true);
  });

  test("a model cannot propose a population link", () => {
    expect(rememberInput.safeParse({ ...input, kind: "population" }).success).toBe(false);
  });
});

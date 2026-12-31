import { describe, expect, test } from "bun:test";

import { connect } from "./connect";
import { syntheticPersonMap } from "./synthetic-person";
import { MIN_OPEN_DOTS, openMap } from "./open-map";
import { createRefLedger } from "./ref-ledger";
import { createProposalStore, rememberInput } from "./remember";
import { MAX_OPEN_DOTS, type HealthMap } from "./shape";

const SUGGESTED = "sleep-length~morning-glucose";

/** The synthetic map with every link accepted, to show what the filter removes. */
const allAccepted = (): HealthMap => {
  const map = syntheticPersonMap();
  return { ...map, links: map.links.map((link) => ({ ...link, accepted: true })) };
};

describe("open the map", () => {
  test("opens the dots that fit the question, in their view", () => {
    const opened = openMap(syntheticPersonMap(), {
      question: "What do we know about my liver?",
    });
    expect(opened.view).toBe("body");
    expect(opened.dots.map((dot) => dot.id).slice(0, 2)).toEqual(["liver", "scan-march"]);
    expect(opened.dots.length).toBeGreaterThanOrEqual(MIN_OPEN_DOTS);
    expect(opened.dots.length).toBeLessThanOrEqual(MAX_OPEN_DOTS);
    expect(opened.linkList).toContain(
      "Scan, March and Liver: The March scan measured the liver from an outline you checked. With one scan, no change can be seen yet. (1,721 ml on 12 March)",
    );
  });

  test("never more than 12 dots", () => {
    const map = syntheticPersonMap();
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
    const opened = openMap(many, { question: "sleep notes" });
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
    expect(ids(syntheticPersonMap())).not.toContain(SUGGESTED);
  });

  test("an off-topic question opens nothing, and says so", () => {
    const opened = openMap(syntheticPersonMap(), {
      question: "What's the weather tomorrow?",
    });
    expect(opened.matched).toBe(false);
    expect(opened.note).toBe("Nothing on the map fits this question.");
    expect(opened.dots).toEqual([]);
    expect(opened.links).toEqual([]);
  });

  test("context dots added to reach 6 are listed apart from those that fit", () => {
    const opened = openMap(syntheticPersonMap(), {
      question: "What do we know about my liver?",
    });
    expect(opened.matched).toBe(true);
    expect(opened.context).not.toContain("liver");
    expect(opened.context).not.toContain("scan-march");
    expect(opened.context.length).toBe(opened.dots.length - 2);
  });

  test("its sources are noted, so Remember it may cite them", () => {
    const refs = createRefLedger();
    refs.note(openMap(syntheticPersonMap(), { question: "kidneys" }));
    expect(refs.has("https://doi.org/10.1016/j.kint.2023.10.018")).toBe(true);
    expect(refs.has("https://doi.org/10.1000/invented")).toBe(false);
  });

  test("says which asked-for dots are not on the map", () => {
    const opened = openMap(syntheticPersonMap(), {
      question: "this",
      dots: ["liver", "spleen"],
    });
    expect(opened.unknown).toEqual(["spleen"]);
    expect(opened.dots[0]?.id).toBe("liver");
  });
});

describe("connect two things", () => {
  test("gives the path and what supports each step", () => {
    const result = connect(syntheticPersonMap(), { from: "Late training", to: "hrv" });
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
    expect(connect(syntheticPersonMap(), ask)).toEqual({
      found: false,
      reason: "No accepted links join Late training and Morning glucose within 4 steps.",
    });
  });

  test("names a thing that is not on the map", () => {
    expect(connect(syntheticPersonMap(), { from: "spleen", to: "liver" })).toEqual({
      found: false,
      reason: '"spleen" is not on the map.',
    });
  });
});

describe("remember it", () => {
  const STEPS_SLEEP = "record:synthetic:steps-sleep";
  const by = {
    model: "test-model",
    today: "2026-12-24",
    knownRef: (ref: string) => ref === STEPS_SLEEP,
  };
  const input = rememberInput.parse({
    from: "daily-steps",
    to: "sleep-length",
    kind: "measured",
    text: "More steps and longer sleep were seen together on 30 days.",
    sources: [{ label: "Wearable daily readings", ref: "record:synthetic:steps-sleep" }],
    confidence: { level: "low", reason: "30 days from one wearable." },
  });

  test("proposes, unaccepted, and saves nothing to the map", () => {
    const map = syntheticPersonMap();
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
    const map = syntheticPersonMap();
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
    const map = syntheticPersonMap();
    const lonely = rememberInput.parse({ ...input, to: "coffee" });
    expect(store.propose(map, lonely, by)).toEqual({
      proposed: false,
      problems: [
        expect.stringMatching(
          /^link "suggested-.+" ends on "coffee", which is not in the map$/,
        ),
      ],
    });
    const brought = rememberInput.parse({
      ...input,
      to: "coffee",
      newDots: [{ id: "coffee", label: "Coffee after 3 pm", views: ["daily"] }],
    });
    expect(store.propose(map, brought, by).proposed).toBe(true);
  });

  test("refuses a source no tool returned in this conversation", () => {
    const invented = rememberInput.parse({
      ...input,
      sources: [
        { label: "Smith 2025, Sleep and steps", ref: "https://doi.org/10.1000/invented" },
      ],
    });
    expect(createProposalStore().propose(syntheticPersonMap(), invented, by)).toEqual({
      proposed: false,
      problems: [
        'The source "https://doi.org/10.1000/invented" was not returned by a tool in this conversation, so it cannot back a link.',
      ],
    });
  });

  test("refuses a ref that is not a URL, DOI, record or person date, even if noted", () => {
    const loose = rememberInput.parse({
      ...input,
      sources: [{ label: "A paper", ref: "Smith et al., 2025" }],
    });
    const result = createProposalStore().propose(syntheticPersonMap(), loose, {
      ...by,
      knownRef: () => true,
    });
    expect(result).toEqual({
      proposed: false,
      problems: ["a source ref is a URL, a DOI, record:<table>:<id> or person:<date>"],
    });
  });

  test("two proposals that bring the same new dot can both be accepted", () => {
    const store = createProposalStore();
    let map = syntheticPersonMap();
    const coffee = {
      id: "coffee",
      label: "Coffee after 3 pm",
      views: ["daily" as const],
    };
    const first = store.propose(
      map,
      rememberInput.parse({ ...input, to: "coffee", newDots: [coffee] }),
      by,
    );
    const second = store.propose(
      map,
      rememberInput.parse({ ...input, from: "hrv", to: "coffee", newDots: [coffee] }),
      by,
    );
    if (!first.proposed || !second.proposed) throw new Error("expected two proposals");
    map = store.accept(map, first.id);
    map = store.accept(map, second.id);
    expect(map.dots.filter((dot) => dot.id === "coffee")).toHaveLength(1);
    expect(map.links.filter((link) => link.to === "coffee")).toHaveLength(2);
  });

  test("a different dot under an id already on the map is refused", () => {
    const clash = rememberInput.parse({
      ...input,
      newDots: [{ id: "sleep-length", label: "Naps", views: ["daily"] }],
    });
    expect(createProposalStore().propose(syntheticPersonMap(), clash, by)).toEqual({
      proposed: false,
      problems: ['a different dot "sleep-length" is already on the map'],
    });
  });

  test("ids never repeat across stores or clash with the map", () => {
    const ids = [createProposalStore(), createProposalStore()].map((store) => {
      const result = store.propose(syntheticPersonMap(), input, by);
      if (!result.proposed) throw new Error("expected a proposal");
      return result.id;
    });
    expect(new Set(ids).size).toBe(2);
    let map = syntheticPersonMap();
    for (let i = 0; i < 3; i += 1) {
      const store = createProposalStore();
      const result = store.propose(map, input, by);
      if (!result.proposed) throw new Error(result.problems.join("; "));
      map = store.accept(map, result.id);
    }
    expect(map.links.filter((link) => link.suggestedBy === "test-model")).toHaveLength(3);
  });

  test("a model cannot propose a population link", () => {
    expect(rememberInput.safeParse({ ...input, kind: "population" }).success).toBe(false);
  });
});

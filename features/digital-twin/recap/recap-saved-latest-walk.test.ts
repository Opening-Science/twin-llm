import { describe, expect, test } from "bun:test";

import { recapDemoDays } from "./recap-demo";
import { buildRecap } from "./recap-model";
import { shareTextOf } from "./recap-poster";
import { detailLines } from "./recap-save";

const trail = () => {
  const card = buildRecap(recapDemoDays(), "7d").cards.find(
    (one) => one.kind === "trail",
  );
  if (!card) throw new Error("the demo week has a Where you moved card");
  return card;
};

describe("the latest walk on a saved Where you moved picture", () => {
  test("is the line the card shows under its route", () => {
    const card = trail();
    expect(card.kind === "trail" && card.latest).toBeTruthy();
    expect(card.share.detail).toBe(card.kind === "trail" ? card.latest : "");
    expect(card.share.detail).toMatch(/^Latest walk: /);
  });

  test("Hide numbers masks it with the rest", () => {
    const text = shareTextOf(trail().share, true);
    expect(text.detail).toMatch(/^Latest walk: /);
    expect(text.detail).not.toMatch(/\d/);
  });

  test("no other card carries one, nor the route's note", () => {
    const others = buildRecap(recapDemoDays(), "7d").cards.filter(
      (one) => one.kind !== "trail",
    );
    expect(others.every((one) => one.share.detail === undefined)).toBe(true);
    expect(others.every((one) => one.share.pictureNote === undefined)).toBe(true);
  });

  test("the route's note says its ends are left out, with no number to mask", () => {
    const { pictureNote } = trail().share;
    expect(pictureNote).toBe("Start and end left out");
    expect(shareTextOf(trail().share, true).pictureNote).toBe(pictureNote);
  });
});

describe("detailLines", () => {
  const measure = (line: string) => line.length;
  const detail = "Latest walk: 6.2 km · 1 h 12 min";

  test("keeps the line whole when it fits", () => {
    expect(detailLines(detail, 40, measure)).toEqual([detail]);
  });

  test("splits at its dot, so the time stays together", () => {
    expect(detailLines(detail, 24, measure)).toEqual([
      "Latest walk: 6.2 km",
      "1 h 12 min",
    ]);
  });

  test("word-wraps only when even the halves are too long", () => {
    expect(detailLines(detail, 12, measure).every((line) => line.length <= 12)).toBe(
      true,
    );
  });
});

import { afterEach, expect, test } from "bun:test";

import { fetchWhoopWindow } from "./whoop";

/**
 * What one odd sleep does to a WHOOP sync, at the pinned open-twin (#327).
 * A `timezone_offset` of "Z" (UTC written the ISO 8601 short way) is read as
 * "+00:00"; a sleep in a shape the provider does not expect is skipped on its
 * own; and a page that fails as a whole keeps the sleeps from the pages before
 * it. Before #327 any of these dropped every sleep in the window, silently,
 * since recovery and cycles still arrived. Synthetic records only.
 */

const API = "https://api.prod.whoop.com/developer/v2";
const WINDOW = { start: "2026-01-01T00:00:00.000Z", end: "2026-01-03T00:00:00.000Z" };

const sleep = (id: string, day: string, offset: string) => ({
  id,
  cycle_id: 1,
  start: `${day}T00:00:00.000Z`,
  end: `${day}T07:00:00.000Z`,
  timezone_offset: offset,
  nap: false,
  score_state: "SCORED",
  score: { sleep_performance_percentage: 80 },
});

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

/** WHOOP's API stubbed: one recovery, and sleep in two pages. */
const stubWhoop = (secondPage: Response | string) => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const body = (records: unknown[], next_token: string | null = null) =>
      Response.json({ records, next_token });
    if (url.href.startsWith(`${API}/recovery`))
      return body([
        { cycle_id: 1, score_state: "SCORED", score: { recovery_score: 60 } },
      ]);
    if (url.href.startsWith(`${API}/activity/sleep`))
      return url.searchParams.get("nextToken") === "page-2"
        ? typeof secondPage === "string"
          ? body([sleep("s2", "2026-01-02", secondPage)])
          : secondPage
        : body([sleep("s1", "2026-01-01", "+01:00")], "page-2");
    return body([]);
  }) as typeof fetch;
};

test("sleep with ±HH:MM offsets comes through on every page", async () => {
  stubWhoop("-05:00");
  const payload = await fetchWhoopWindow("synthetic-token", WINDOW);
  expect(payload.sleep.map(({ id }) => id)).toEqual(["s1", "s2"]);
});

test('a sleep with offset "Z" is kept, as +00:00, with the rest of the window', async () => {
  stubWhoop("Z");
  const payload = await fetchWhoopWindow("synthetic-token", WINDOW);
  expect(payload.sleep.map(({ id, timezone_offset }) => [id, timezone_offset])).toEqual([
    ["s1", "+01:00"],
    ["s2", "+00:00"],
  ]);
  expect(payload.recovery).toHaveLength(1);
});

test("an offset that cannot be read skips only that sleep", async () => {
  stubWhoop("Europe/Berlin");
  const payload = await fetchWhoopWindow("synthetic-token", WINDOW);
  expect(payload.sleep.map(({ id }) => id)).toEqual(["s1"]);
});

test("a later page that fails keeps the sleep from the page before it", async () => {
  stubWhoop(new Response("", { status: 500 }));
  const payload = await fetchWhoopWindow("synthetic-token", WINDOW);
  expect(payload.sleep.map(({ id }) => id)).toEqual(["s1"]);
  expect(payload.recovery).toHaveLength(1);
});

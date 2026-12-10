import { expect, test } from "bun:test";

import { DEMO_BODY_IDS } from "@/packages/anatomy/demo-bodies";

import { fetchAnatomyStatus, parseRiggedStatus } from "./use-anatomy-view";

const hang = (signal: AbortSignal) =>
  new Promise<Response>((_, reject) =>
    signal.addEventListener("abort", () => reject(new Error("aborted"))),
  );

test("a status that never answers gives up, so the static demo body loads", async () => {
  let aborted = false;
  const value = await fetchAnatomyStatus((signal) => {
    signal.addEventListener("abort", () => (aborted = true));
    return hang(signal);
  }, 10);
  expect(value).toBeNull();
  expect(aborted).toBe(true);
  // No rigged body counts as installed, so the static body's URL is used.
  const rigged = parseRiggedStatus(value);
  expect(DEMO_BODY_IDS.every((id) => rigged[id] === false)).toBe(true);
});

test("a failed or refused status counts as none", async () => {
  expect(
    await fetchAnatomyStatus(async () => new Response("no", { status: 500 }), 1000),
  ).toBeNull();
  expect(
    await fetchAnatomyStatus(async () => {
      throw new TypeError("network");
    }, 1000),
  ).toBeNull();
});

test("an answer in time is used as it is", async () => {
  const body = { riggedBodies: [{ id: DEMO_BODY_IDS[0], installed: true }] };
  const value = await fetchAnatomyStatus(async () => Response.json(body), 1000);
  expect(value).toEqual(body);
  expect(parseRiggedStatus(value)[DEMO_BODY_IDS[0]!]).toBe(true);
});

test("leaving the page stops the wait at once", async () => {
  const leave = new AbortController();
  const pending = fetchAnatomyStatus(hang, 60_000, leave.signal);
  leave.abort();
  expect(await pending).toBeNull();
});

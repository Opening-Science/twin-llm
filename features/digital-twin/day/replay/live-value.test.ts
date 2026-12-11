import { expect, test } from "bun:test";

import { createLiveValue } from "./live-value";

test("a live value tells its listeners about a new value, once per change", () => {
  const live = createLiveValue({ bpm: 60 });
  const seen: number[] = [];
  const unsubscribe = live.subscribe(() => seen.push(live.get().bpm));
  const same = live.get();
  live.set(same);
  live.set({ bpm: 72 });
  unsubscribe();
  live.set({ bpm: 80 });
  expect(seen).toEqual([72]);
  expect(live.get().bpm).toBe(80);
});

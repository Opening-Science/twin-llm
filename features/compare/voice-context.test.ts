import { expect, test } from "bun:test";

import { voiceStatusOf } from "./voice-context";

test("voice speaks for itself only when it is on and says so", () => {
  expect(voiceStatusOf({ on: true, speaks: true })).toEqual({ on: true, speaks: true });
  expect(voiceStatusOf({ on: true, speaks: false })).toEqual({ on: true, speaks: false });
  expect(voiceStatusOf({ on: false, speaks: true })).toEqual({
    on: false,
    speaks: false,
  });
  expect(voiceStatusOf({ on: true })).toEqual({ on: true, speaks: false });
  for (const odd of [null, "on", {}])
    expect(voiceStatusOf(odd)).toEqual({ on: false, speaks: false });
});

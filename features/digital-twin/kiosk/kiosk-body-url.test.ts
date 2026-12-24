import { describe, expect, test } from "bun:test";

import { demoBodyApiUrl } from "@/packages/anatomy/demo-bodies";
import { riggedBodyApiUrl } from "@/packages/anatomy/rigged-bodies";

import { clipPose } from "../motion/clip-pose";
import { kioskBodyUrl } from "./kiosk-body-url";

const RIGGED = { "anny-adult-m": true, "anny-adult-f": true } as const;
const STATIC = { "anny-adult-m": false, "anny-adult-f": false } as const;

describe("the kiosk twin's body", () => {
  test("a motion clip loads the rigged body, the only one with bones to move", () => {
    expect(
      kioskBodyUrl({ bodyUrl: null, moving: true, rigged: RIGGED, id: "anny-adult-m" }),
    ).toBe(riggedBodyApiUrl("anny-adult-m"));
  });

  test("without a clip it stays the static body, as the kiosk has always shown", () => {
    expect(
      kioskBodyUrl({ bodyUrl: null, moving: false, rigged: RIGGED, id: "anny-adult-m" }),
    ).toBe(demoBodyApiUrl("anny-adult-m"));
  });

  test("a clip waits for the install status, then falls back to the static body", () => {
    expect(
      kioskBodyUrl({ bodyUrl: null, moving: true, rigged: null, id: "anny-adult-f" }),
    ).toBeNull();
    expect(
      kioskBodyUrl({ bodyUrl: null, moving: true, rigged: STATIC, id: "anny-adult-f" }),
    ).toBe(demoBodyApiUrl("anny-adult-f"));
  });

  test("a person's own scan is always their scan", () => {
    expect(
      kioskBodyUrl({
        bodyUrl: "/api/vitronic/avatar/x",
        moving: true,
        rigged: RIGGED,
        id: "anny-adult-m",
      }),
    ).toBe("/api/vitronic/avatar/x");
  });

  test("Walk and Run move the legs over time", () => {
    for (const clip of ["walk", "run"] as const) {
      const a = clipPose(clip, 0.1).joints.upperLegL;
      const b = clipPose(clip, 0.4).joints.upperLegL;
      expect(Math.abs(a.pitch - b.pitch)).toBeGreaterThan(0.05);
    }
  });
});

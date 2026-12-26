import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { DEMO_BODIES } from "@/packages/anatomy/demo-bodies";
import { ATLAS_IDS } from "@/packages/anatomy/manifest";
import { RIGGED_ATTRIBUTION } from "@/packages/anatomy/rigged-bodies";

import { demoBodyCredit, kioskAnatomyCredit } from "./kiosk-copy";
import { KioskAnatomyCredit, KioskBodyCredit } from "./kiosk-credits";
import { NOTHING_SHOWN } from "./twin-shown";

const BODY = { body: "static", organs: null } as const;
const BOTH = { body: "static", organs: "hra-m" } as const;
const ORGANS = { body: null, organs: "hra-m" } as const;

describe("the kiosk's credits follow what is drawn (#1283)", () => {
  test("the body's credit shows only while the body does", () => {
    const credit = (shown: Parameters<typeof KioskBodyCredit>[0]["shown"]) =>
      renderToStaticMarkup(<KioskBodyCredit shown={shown} />);
    expect(credit(BODY)).toContain(demoBodyCredit("static"));
    expect(credit(BOTH)).toContain(demoBodyCredit("static"));
    expect(credit(ORGANS)).toBe("");
    expect(credit(NOTHING_SHOWN)).toBe("");
  });

  test("the anatomy's credit shows with the organs, and keeps its room without them", () => {
    const credit = (shown: Parameters<typeof KioskAnatomyCredit>[0]["shown"]) =>
      renderToStaticMarkup(<KioskAnatomyCredit shown={shown} />);
    const words = kioskAnatomyCredit("hra-m")!;
    // The same box in every state, from before anything has loaded.
    const box = (inside: string) =>
      `<div class="kiosk-credit" data-room="${words}">${inside}</div>`;
    expect(credit(NOTHING_SHOWN)).toBe(box(""));
    expect(credit(BODY)).toBe(box(""));
    for (const shown of [BOTH, ORGANS])
      expect(credit(shown)).toBe(box(`<p>${words}</p>`));
    expect(credit({ body: null, organs: "bodyparts3d" })).toBe(
      box(`<p>${kioskAnatomyCredit("bodyparts3d")}</p>`),
    );
  });

  test("the room is the longest credit's, so none can outgrow it", () => {
    const longest = Math.max(...ATLAS_IDS.map((id) => kioskAnatomyCredit(id)!.length));
    expect(kioskAnatomyCredit("hra-m")!.length).toBe(longest);
  });

  test("the stylesheet draws the room unseen, in the credit's own place", async () => {
    const css = await Bun.file(
      new URL("../../../app/globals.css", import.meta.url),
    ).text();
    expect(css).toMatch(
      /\.kiosk-credit::before \{\s*content: attr\(data-room\);\s*visibility: hidden;/,
    );
    expect(css).toMatch(
      /\.kiosk-credit::before,\s*\.kiosk-credit > p \{\s*grid-area: 1 \/ 1;/,
    );
  });
});

describe("the synthetic body's credit", () => {
  test("names the maker, who baked it, both licences, their source and the paper", () => {
    expect(demoBodyCredit("static")).toBe(
      "Body: ANNY, NAVER LABS Europe / NAVER Corporation; baked by open-twin-xr. Apache-2.0 code, CC0 shapes derived from MakeHuman. arXiv:2511.03589.",
    );
    expect(demoBodyCredit("rigged")).toContain("baked by TwinLLM.");
  });

  test("stays true to the pinned credits and to who NOTICE says baked each", async () => {
    for (const pinned of [DEMO_BODIES["anny-adult-m"].attribution, RIGGED_ATTRIBUTION]) {
      for (const part of [
        "NAVER LABS Europe / NAVER Corporation",
        "Apache-2.0 code",
        "CC0 shape assets derived from MakeHuman",
        "arXiv:2511.03589",
      ]) {
        expect(pinned).toContain(part);
      }
    }
    const notice = await Bun.file(new URL("../../../NOTICE", import.meta.url)).text();
    expect(notice).toContain(
      "open-twin-xr, which baked and posed the bodies; TwinLLM only positions them",
    );
    expect(notice).toContain(
      'Here "this repository" is TwinLLM (`scripts/anatomy/bake-anny-rigged.py`)',
    );
  });
});

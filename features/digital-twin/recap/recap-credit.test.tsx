import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ATLAS_IDS } from "@/packages/anatomy/manifest";

import { demoBodyCredit } from "../kiosk/kiosk-copy";
import { NOTHING_SHOWN } from "../kiosk/twin-shown";
import {
  pictureAnatomyCredit,
  pictureCredit,
  RecapAnatomyCredit,
  RecapBodyCredit,
  RecapCredits,
  recapShown,
} from "./recap-credit";

const CARD = {
  view: "body",
  still: true,
  twin: NOTHING_SHOWN,
  viewerReady: false,
} as const;
const BODY = { body: "static", organs: null } as const;
const ORGANS = { body: null, organs: "bodyparts3d" } as const;

describe("what a Recap card credits (#1283)", () => {
  test("the organs view: BodyParts3D, once it has drawn", () => {
    const organs = { ...CARD, view: "organs", still: false } as const;
    expect(recapShown({ ...organs, viewerReady: true })).toEqual(ORGANS);
    expect(recapShown(organs)).toEqual(NOTHING_SHOWN);
  });

  test("the body view: what its twin draws", () => {
    for (const twin of [BODY, ORGANS, { ...ORGANS, body: "static" } as const]) {
      expect(recapShown({ ...CARD, twin })).toEqual(twin);
    }
    expect(recapShown({ ...CARD, twin: { body: "rigged", organs: null } }).body).toBe(
      "rigged",
    );
  });

  test("before its twin has loaded, the still of the static body is credited", () => {
    expect(recapShown(CARD)).toEqual(BODY);
  });

  test("with no still (the closing card, a person's scan) nothing is, until it draws", () => {
    expect(recapShown({ ...CARD, still: false })).toEqual(NOTHING_SHOWN);
  });
});

describe("what the credit says", () => {
  test("on a card: the change first, then the maker and the licence with their links", () => {
    const html = renderToStaticMarkup(<RecapAnatomyCredit atlasId="bodyparts3d" />);
    const words = html.split(/<[^>]*>/).join("");
    expect(words).toBe("Adapted from BodyParts3D © DBCLS, CC BY 4.0");
    expect(html).toContain(
      'href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html"',
    );
    expect(html).toContain('title="BodyParts3D, © The Database Center for Life Science"');
    expect(html).toContain('href="https://creativecommons.org/licenses/by/4.0/"');
  });

  test("for the body: the maker, who baked it and the licence, with the full words as its title", () => {
    const words = (bake: "static" | "rigged") =>
      renderToStaticMarkup(<RecapBodyCredit bake={bake} />)
        .split(/<[^>]*>/)
        .join("");
    expect(words("static")).toBe("Body: ANNY (NAVER) · open-twin-xr · Apache-2.0");
    expect(words("rigged")).toBe("Body: ANNY (NAVER) · TwinLLM · Apache-2.0");
    const html = renderToStaticMarkup(<RecapBodyCredit bake="static" />);
    expect(html).toContain('href="https://arxiv.org/abs/2511.03589"');
    expect(html).toContain('href="https://www.apache.org/licenses/LICENSE-2.0"');
    expect(html).toContain(`title="${demoBodyCredit("static")}"`);
  });

  test("a card's credits: only what shows, in the room the card keeps", () => {
    const card = (shown: Parameters<typeof RecapCredits>[0]["shown"]) =>
      renderToStaticMarkup(<RecapCredits shown={shown} lines={2} />);
    expect(card(NOTHING_SHOWN)).toBe('<div class="recap-credit" data-lines="2"></div>');
    expect(card(BODY)).toContain("ANNY");
    expect(card(BODY)).not.toContain("BodyParts3D");
    expect(card(ORGANS)).not.toContain("ANNY");
    const both = card({ ...ORGANS, body: "static" });
    expect(both).toContain("ANNY");
    expect(both).toContain("BodyParts3D");
  });

  test("on the closing card's saved picture: the organs while they show, else the body", () => {
    expect(pictureCredit("bodyparts3d")).toBe(pictureAnatomyCredit("bodyparts3d"));
    expect(pictureCredit(null)).toBe(demoBodyCredit("static"));
  });

  test("on a saved picture: in full, with the licence's address in words", () => {
    expect(pictureAnatomyCredit("bodyparts3d")).toBe(
      "Anatomy: BodyParts3D, © The Database Center for Life Science; changed by open-twin-xr. CC BY 4.0 (creativecommons.org/licenses/by/4.0).",
    );
    for (const id of ATLAS_IDS) {
      expect(pictureAnatomyCredit(id)).toContain("creativecommons.org/licenses/by/4.0");
    }
  });
});

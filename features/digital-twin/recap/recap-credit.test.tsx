import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ATLAS_IDS } from "@/packages/anatomy/manifest";

import {
  pictureAnatomyCredit,
  RecapAnatomyCredit,
  recapCreditAtlas,
} from "./recap-credit";

const CARD = {
  view: "body",
  sweep: "down",
  scan: false,
  reduced: false,
  bodyAtlas: "bodyparts3d",
  viewerReady: false,
} as const;

describe("which anatomy a Recap card credits", () => {
  test("the organs view: BodyParts3D, once it has drawn", () => {
    const organs = {
      ...CARD,
      view: "organs",
      sweep: undefined,
      bodyAtlas: null,
    } as const;
    expect(recapCreditAtlas({ ...organs, viewerReady: true })).toBe("bodyparts3d");
    expect(recapCreditAtlas(organs)).toBeNull();
  });

  test("the body that sweeps to or from its organs: the atlas that loaded, or none", () => {
    expect(recapCreditAtlas(CARD)).toBe("bodyparts3d");
    expect(recapCreditAtlas({ ...CARD, sweep: "up" })).toBe("bodyparts3d");
    expect(recapCreditAtlas({ ...CARD, bodyAtlas: "hra-m" })).toBe("hra-m");
    expect(recapCreditAtlas({ ...CARD, bodyAtlas: null })).toBeNull();
  });

  test("with reduced motion the opening card shows the organs, the closing card never does", () => {
    expect(recapCreditAtlas({ ...CARD, reduced: true })).toBe("bodyparts3d");
    expect(recapCreditAtlas({ ...CARD, reduced: true, sweep: "up" })).toBeNull();
  });

  test("a person's scan and the walking body draw no anatomy", () => {
    expect(recapCreditAtlas({ ...CARD, scan: true })).toBeNull();
    expect(recapCreditAtlas({ ...CARD, sweep: undefined })).toBeNull();
  });
});

describe("what the credit says", () => {
  test("on a card: the maker, the licence and the change, each with its link", () => {
    const html = renderToStaticMarkup(<RecapAnatomyCredit atlasId="bodyparts3d" />);
    const words = html.split(/<[^>]*>/).join("");
    expect(words).toBe("Anatomy: BodyParts3D © DBCLS, CC BY 4.0, adapted");
    expect(html).toContain(
      'href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html"',
    );
    expect(html).toContain('title="BodyParts3D, © The Database Center for Life Science"');
    expect(html).toContain('href="https://creativecommons.org/licenses/by/4.0/"');
  });

  test("on a saved picture: in full, with the licence's address in words", () => {
    expect(pictureAnatomyCredit("bodyparts3d")).toBe(
      "Anatomy: BodyParts3D, © The Database Center for Life Science, CC BY 4.0 (creativecommons.org/licenses/by/4.0); changed by open-twin-xr and TwinLLM.",
    );
    for (const id of ATLAS_IDS) {
      expect(pictureAnatomyCredit(id)).toContain("creativecommons.org/licenses/by/4.0");
    }
  });
});

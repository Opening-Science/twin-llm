import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ATLASES } from "@/packages/anatomy/manifest";

import { type AtlasPartEntry } from "./atlas-part-list";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";
import { organPageModel } from "./organ-page";
import { OrganScreen } from "./organ-screen";

const entry = (
  group: string,
  label: string,
  side: "left" | "right" | null,
): AtlasPartEntry => ({
  name: `${group}-${side}`,
  group,
  label,
  side,
  layer: "organs",
  system: "endocrine",
  ontologyId: null,
  centre: null,
});

const model = organPageModel({ key: "kidney", side: "right" }, [
  entry("kidney", "Kidney", "left"),
  entry("kidney", "Kidney", "right"),
  entry("renalpelvis", "Renal pelvis", "right"),
  entry("minorcalyx", "Minor calyx", "right"),
  entry("minorcalyx", "Minor calyx", "right"),
  entry("ureter", "Ureter", "right"),
  entry("urinarybladder", "Urinary bladder", null),
])!;

const html = renderToStaticMarkup(
  <OrganScreen model={model} atlasId="hra-f" demoPerson />,
);

/** A sentence as the markup writes it: an apostrophe is a code there. */
const inMarkup = (text: string) => text.replaceAll("'", "&#x27;");

describe("an organ's page", () => {
  test("has the organ's name as its one title and a way back to Body", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('<h1 class="text-display">Right kidney</h1>');
    expect(html).toContain('href="/digital-twin"');
    expect(html).toContain(`← ${ORGAN_PAGE_COPY.back}`);
  });

  test("says whose page it is, and that the data is synthetic", () => {
    expect(html).toContain(`aria-label="${ORGAN_PAGE_COPY.personLabel}"`);
    expect(html).toContain(ORGAN_PAGE_COPY.personKind);
    // No name before the people are read: the header never names anyone the panel does not.
    expect(html).not.toContain("Demo person");
    const own = renderToStaticMarkup(
      <OrganScreen model={model} atlasId="hra-f" demoPerson={false} />,
    );
    expect(own).not.toContain(ORGAN_PAGE_COPY.personLabel);
    expect(own).not.toContain(ORGAN_PAGE_COPY.personKind);
    // A person's own install: no synthetic person is read or named under "Your data".
    expect(own).toContain(`>${ORGAN_PAGE_COPY.yourData}</h2>`);
    expect(own).toContain(inMarkup(ORGAN_PAGE_COPY.dataOwn));
    expect(own).not.toContain(ORGAN_PAGE_COPY.dataLoading);
  });

  test("names the picture for a screen reader and says it is loading until it draws", () => {
    expect(html).toContain(
      'aria-label="Right kidney, reference anatomy in 3D. Drag to turn it."',
    );
    expect(html).toContain(ORGAN_PAGE_COPY.loading);
    // Before the page is live nobody knows yet whether WebGL is missing.
    expect(html).not.toContain(inMarkup(ORGAN_PAGE_COPY.needsWebgl));
  });

  test("lists what the picture draws, each other part with its own page", () => {
    expect(html).toContain(ORGAN_PAGE_COPY.inPicture);
    expect(html).toContain('href="/digital-twin/organ/right-renalpelvis"');
    // How many meshes draw a part says nothing about the body.
    expect(html).not.toMatch(/\d pieces/);
  });

  test("offers the organs nearby and the other side", () => {
    expect(html).toContain(`aria-label="${ORGAN_PAGE_COPY.nearby}"`);
    expect(html).toContain('href="/digital-twin/organ/left-kidney"');
    expect(html).toContain('href="/digital-twin/organ/urinarybladder"');
  });

  test("says it is reference anatomy and credits the atlas with its licence", () => {
    expect(html).toContain(
      "Reference anatomy from a donor atlas, not your own right kidney.",
    );
    expect(html).toContain(ATLASES["hra-f"].name);
    expect(html).toContain("humanatlas.io");
    expect(html).toContain(`href="${ATLASES["hra-f"].licenceUrl}"`);
  });

  test("offers 3D | Scan only with a scan that shows the organ", () => {
    const group = `aria-label="${ORGAN_PAGE_COPY.viewSwitch}"`;
    expect(html).not.toContain(group);
    const scanned = renderToStaticMarkup(
      <OrganScreen
        model={model}
        atlasId="hra-f"
        demoPerson
        scan={{ picture: <i>slices</i>, facts: <i>facts</i> }}
      />,
    );
    expect(scanned).toContain(group);
    expect(scanned).not.toContain("<i>slices</i>");
    expect(scanned).toContain(ORGAN_PAGE_COPY.inPicture);
  });
});

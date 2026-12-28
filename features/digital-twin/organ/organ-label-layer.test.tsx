import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { OrganLabelLayer } from "./organ-label-layer";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";
import { type PlacedLabel } from "./organ-labels";

const placed: readonly PlacedLabel[] = [
  {
    id: "kidney",
    text: "Kidney",
    side: "left",
    href: null,
    dot: { x: 380, y: 300 },
    end: { x: 152, y: 300 },
  },
  {
    id: "renalpelvis",
    text: "Renal pelvis",
    side: "right",
    href: "/digital-twin/organ/right-renalpelvis",
    dot: { x: 470, y: 330 },
    end: { x: 748, y: 330 },
  },
];

const html = renderToStaticMarkup(
  <OrganLabelLayer placed={placed} width={900} height={600} />,
);

describe("the names over an organ's picture", () => {
  test("are a named list, with a part's name opening its own page", () => {
    expect(html).toContain(`aria-label="${ORGAN_PAGE_COPY.namedParts}"`);
    expect(html).toContain("<span>Kidney</span>");
    expect(html).toContain('href="/digital-twin/organ/right-renalpelvis"');
    expect(html).toContain(">Renal pelvis</a>");
  });

  test("draw a dot on each part and a line to its name, hidden from a screen reader", () => {
    expect(html).toContain('<svg aria-hidden="true"');
    expect(html).toContain('viewBox="0 0 900 600"');
    expect(html.match(/<line /g)).toHaveLength(2);
    expect(html.match(/<circle /g)).toHaveLength(2);
    expect(html).toContain('x1="470" y1="330" x2="748" y2="330"');
    expect(html).toContain('cx="380" cy="300"');
  });

  test("put a right-hand name after its line and a left-hand name before it", () => {
    expect(html).toContain('data-side="right"');
    expect(html).toContain("left:756px;top:330px");
    expect(html).toContain("right:756px;top:300px");
  });

  test("leave the picture its drags: only a name with a page takes a click", () => {
    expect(html).toContain("pointer-events-none");
    expect(html.match(/pointer-events-auto/g)).toHaveLength(1);
  });

  test("is nothing at all with no name to show", () => {
    const empty = renderToStaticMarkup(
      <OrganLabelLayer placed={[]} width={900} height={600} />,
    );
    expect(empty).toBe("");
  });
});

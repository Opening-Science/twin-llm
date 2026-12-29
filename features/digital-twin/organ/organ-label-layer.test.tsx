import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { NUMBER_APART_PX, OrganLabelLayer, OrganNumberList } from "./organ-label-layer";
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

describe("the names over a narrow picture", () => {
  const narrow = renderToStaticMarkup(
    <OrganLabelLayer
      placed={placed}
      width={342}
      height={560}
      order={["kidney", "minorcalyx", "renalpelvis"]}
    />,
  );

  test("are numbered dots with one line saying to tap, and no lines to the side", () => {
    expect(narrow).toContain(ORGAN_PAGE_COPY.tapNumber);
    expect(narrow).not.toContain("<line");
    expect(narrow).toContain(`aria-label="${ORGAN_PAGE_COPY.namedParts}"`);
    expect(narrow.match(/<button/g)).toHaveLength(2);
  });

  test("keep a part's number from the page's order while another part is out of sight", () => {
    expect(narrow).toContain('aria-label="1: Kidney"');
    expect(narrow).toContain('aria-label="3: Renal pelvis"');
    expect(narrow).toContain(">3</span></button>");
  });

  test("show no name until its number is tapped, but tell a screen reader", () => {
    expect(narrow).toContain('aria-expanded="false"');
    expect(narrow).not.toContain(">Renal pelvis<");
    expect(narrow).not.toContain("href=");
  });

  test("a wide picture keeps the names on their lines", () => {
    expect(html).not.toContain(ORGAN_PAGE_COPY.tapNumber);
    expect(html).not.toContain("<button");
  });
});

describe("numbers on parts that lie close on a narrow picture", () => {
  const close = renderToStaticMarkup(
    <OrganLabelLayer
      placed={[
        { ...placed[0]!, dot: { x: 170, y: 300 } },
        { ...placed[1]!, dot: { x: 176, y: 300 } },
      ]}
      width={342}
      height={560}
    />,
  );

  test("do not sit on each other", () => {
    const lefts = [...close.matchAll(/style="left:([\d.]+)px;top:([\d.]+)px"/g)].map(
      (match) => Number(match[1]),
    );
    expect(lefts).toHaveLength(2);
    expect(Math.abs(lefts[1]! - lefts[0]!)).toBeGreaterThanOrEqual(
      NUMBER_APART_PX - 0.001,
    );
  });

  test("draw a circle narrower than the room they keep, inside the button a finger taps", () => {
    // The app gives every button 44 px on a touch screen: the colour must sit on the circle, not on it.
    const button = close.match(/<button[^>]*class="([^"]*)"/)![1]!;
    expect(button).not.toContain("bg-");
    expect(close).toMatch(/<span class="bg-foreground[^"]*size-7/);
    expect(NUMBER_APART_PX).toBeGreaterThan(28);
  });
});

describe("the names under a narrow picture", () => {
  const list = (width: number | null) =>
    renderToStaticMarkup(<OrganNumberList labels={placed} width={width} />);

  test("stand beside the numbers in the picture, readable without a tap", () => {
    const below = list(342);
    expect(below).toContain(`aria-label="${ORGAN_PAGE_COPY.numbersBelow}"`);
    expect(below).toMatch(/>1<\/span><span>Kidney<\/span>/);
    expect(below).toMatch(/>2<\/span><a[^>]*right-renalpelvis[^>]*>Renal pelvis<\/a>/);
  });

  test("are left out where the names stand on their lines, and before the picture draws", () => {
    expect(list(900)).toBe("");
    expect(list(null)).toBe("");
  });
});

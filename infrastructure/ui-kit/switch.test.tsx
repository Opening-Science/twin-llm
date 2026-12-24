import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { Switch, SWITCH_HIT_AREA, SWITCH_KEEPS_SHAPE } from "./switch";

const render = (checked: boolean) =>
  renderToStaticMarkup(
    createElement(Switch, { checked, onChange: () => {}, label: "Twin notes" }),
  );

describe("Switch", () => {
  test("is a named switch button that says whether it is on", () => {
    const html = render(true);
    expect(html).toContain('type="button"');
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-label="Twin notes"');
    expect(render(false)).toContain('aria-checked="false"');
  });

  test("reaches past the 20px track so a finger has at least 24px to hit", () => {
    expect(SWITCH_HIT_AREA).toContain("before:absolute");
    // 6px out from inside the 1px border, above and below the 20px track: 30px high.
    expect(SWITCH_HIT_AREA).toContain("before:-inset-y-1.5");
    expect(render(false)).toContain(SWITCH_HIT_AREA.replaceAll("'", "&#x27;"));
  });

  test("on a touch screen the track keeps its shape and only the hit area grows to 44px", () => {
    // The touch rule's 44px minimum would round the 36 by 20px track into a
    // circle; a class wins over that zero-specificity rule.
    expect(SWITCH_KEEPS_SHAPE).toBe("min-h-0 min-w-0");
    const html = render(false);
    expect(html).toContain("h-5 w-9");
    expect(html).toContain(SWITCH_KEEPS_SHAPE);
    // Insets count from inside the 1px border (34 by 18px):
    // 18 + 13 + 13 = 44px high, 34 + 5 + 5 = 44px wide.
    expect(SWITCH_HIT_AREA).toContain("pointer-coarse:before:-inset-y-[13px]");
    expect(SWITCH_HIT_AREA).toContain("pointer-coarse:before:-inset-x-[5px]");
  });
});

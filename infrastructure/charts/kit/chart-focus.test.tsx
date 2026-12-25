import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ChartFocusFrame, type ChartFocus } from "./chart-focus";

const focus = { frame: {}, readoutId: "readout" } as unknown as ChartFocus;

test("a pickable chart's frame keeps its outline class and adds the pointer", () => {
  const html = renderToStaticMarkup(
    <ChartFocusFrame focus={focus} label="Synthetic chart" pickable>
      <span />
    </ChartFocusFrame>,
  );
  expect(html).toContain("focus-visible:outline-2 cursor-pointer");
  const plain = renderToStaticMarkup(
    <ChartFocusFrame focus={focus} label="Synthetic chart">
      <span />
    </ChartFocusFrame>,
  );
  expect(plain).not.toContain("cursor-pointer");
});

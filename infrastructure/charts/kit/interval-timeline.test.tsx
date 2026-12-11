import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { IntervalTimeline, type IntervalLane } from ".";

const lanes: readonly IntervalLane[] = [
  {
    id: "light",
    label: "Light",
    color: "#94854B",
    spans: [
      { id: "a", from: 0.125, to: 0.25 },
      { id: "b", from: 0.1875, to: 0.375 },
      { id: "c", from: 0.5, to: 0.75 },
    ],
  },
  { id: "moderate", label: "Moderate", color: "#9C790F", spans: [] },
];

test("plots gaps and overlapping intervals without moving the shared cursor", () => {
  const html = renderToStaticMarkup(<IntervalTimeline lanes={lanes} cursor={0.75} />);
  expect(html).toContain("Light");
  expect(html).toContain("Moderate");
  expect(html).toContain("left:12.5%;width:12.5%;top:0%");
  expect(html).toContain("left:18.75%;width:18.75%;top:50%");
  expect(html).toContain("left:50%;width:25%;top:0%");
  expect(html.match(/left:75%"/g)).toHaveLength(2);
});

test("loading and empty states do not show interval data or the cursor", () => {
  for (const state of ["loading", "empty"] as const) {
    const html = renderToStaticMarkup(
      <IntervalTimeline lanes={lanes} cursor={0.75} state={state} />,
    );
    expect(html).toContain(`data-state="${state}"`);
    expect(html).not.toContain("left:");
  }
});

test("fill grows each lane with its rows instead of fixing its height", () => {
  const html = renderToStaticMarkup(<IntervalTimeline lanes={lanes} fill />);
  expect(html).toContain("grid-template-rows:minmax(16px, 2fr) minmax(8px, 1fr)");
  expect(html).toContain("min-height:16px");
  expect(html).toContain("height:calc(50% - 1px)");
  expect(html).not.toMatch(/[;"]height:16px/);
});

import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { YOUR_DAY_COPY } from "../../../twin-page-copy";
import { type YourDayChartId } from "../your-day-charts";
import { PANEL_NAME_MAX } from "../your-day-panels";
import { PanelSaveForm, PickerPanels } from "./picker-panels";

const COPY = YOUR_DAY_COPY.chartPicker.panels;
const SUPPORTED = new Set<YourDayChartId>(["heart_rate", "steps"]);

test("a panel whose charts are not on offer points at its note, even with a space in its name", () => {
  const html = renderToStaticMarkup(
    <PickerPanels
      dialogId="picker"
      panels={[
        { name: "Morning run", charts: ["observations:ldl"] },
        { name: "Evening walk", charts: ["observations:crp"] },
      ]}
      supported={SUPPORTED}
      onUse={() => {}}
      onRemove={() => {}}
    />,
  );
  const describedBy = [...html.matchAll(/aria-describedby="([^"]*)"/g)].map(
    ([, ids]) => ids!,
  );
  expect(describedBy).toHaveLength(2);
  for (const ids of describedBy) {
    // One id, with no space, that a note on the page carries.
    expect(ids).not.toContain(" ");
    expect(html).toContain(`id="${ids}" class="sr-only">${COPY.notOnOffer}<`);
  }
  expect(new Set(describedBy).size).toBe(2);
});

test("the name field stops at the longest name a panel can have", () => {
  const html = renderToStaticMarkup(
    <PanelSaveForm
      dialogId="picker"
      draft={["steps"]}
      panels={[]}
      supported={SUPPORTED}
      onSave={() => {}}
    />,
  );
  expect(html).toContain(`maxLength="${PANEL_NAME_MAX}"`);
});

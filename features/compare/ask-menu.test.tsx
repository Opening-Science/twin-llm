import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { AskMenu } from "./ask-menu";
import { ASK_MENU_CLOSE, ASK_ROW_LABELS } from "./ask-settings";
import { initialModeState, type ModeContext } from "./chat-modes";

const context: ModeContext = { catalog: [], incognito: false, localModelIds: [] };
const nothing = () => undefined;

const render = (over: Partial<Parameters<typeof AskMenu>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(AskMenu, {
      onClose: nothing,
      draft: "",
      imageCount: 0,
      readingImages: false,
      sending: false,
      streaming: false,
      onSource: nothing,
      onCommand: nothing,
      onImage: nothing,
      modes: initialModeState(context, []),
      context,
      prompt: "",
      onModes: nothing,
      effort: "balanced",
      onEffort: nothing,
      unchecked: "withhold",
      onUnchecked: nothing,
      catalogFailed: null,
      wearables: null,
      ...over,
    }),
  );

const count = (html: string, part: string) => html.split(part).length - 1;
/** The opening tag of the row that opens a setting. */
const row = (html: string, setting: string) =>
  new RegExp(`<button[^>]*data-ask-row="${setting}"[^>]*>`).exec(html)?.[0] ?? "";

describe("the menu behind +", () => {
  test("has six whole-row buttons and one close button", () => {
    const html = render();
    expect(count(html, 'class="ask-row"')).toBe(6);
    expect(count(html, `aria-label="${ASK_MENU_CLOSE}"`)).toBe(1);
    expect(html).not.toContain("Back");
  });

  test("a setting's row shows its current value", () => {
    const html = render({ effort: "deep" });
    expect(html).toContain("Deep");
    expect(html).not.toContain("Balanced");
  });

  test("a setting opens as a face with Back and the close button, not a popover", () => {
    for (const face of ["mode", "effort", "unchecked"] as const) {
      const html = render({ startFace: face });
      expect(html).toContain("Back");
      expect(html).toContain(ASK_ROW_LABELS[face]);
      expect(count(html, `aria-label="${ASK_MENU_CLOSE}"`)).toBe(1);
      expect(html).not.toContain('class="ask-row"');
      expect(html).not.toContain("aria-haspopup");
    }
  });

  test("the no-lookup choice is held while an answer is written, the others are not", () => {
    const html = render({ streaming: true });
    expect(row(html, "unchecked")).toContain("disabled");
    expect(row(html, "effort")).not.toContain('disabled=""');
  });

  test("without a model list it says so in place of the settings", () => {
    const html = render({ catalogFailed: "The list did not load." });
    expect(html).toContain("The list did not load.");
    expect(html).not.toContain("data-ask-row");
  });

  test("linked wearables show only when there are any", () => {
    expect(render()).not.toContain(ASK_ROW_LABELS.wearables);
    expect(render({ wearables: "Oura" })).toContain(ASK_ROW_LABELS.wearables);
  });
});

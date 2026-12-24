import { describe, expect, test } from "bun:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { UNLINK_CANCEL, UNLINK_CONFIRM, unlinkQuestion } from "../unlink-copy";
import {
  answerLooks,
  ConfirmStep,
  createOnce,
  firstFocus,
  TURN_ON,
} from "./confirm-step";

const render = (props: Partial<Parameters<typeof ConfirmStep>[0]>) =>
  renderToStaticMarkup(
    createElement(ConfirmStep, {
      text: "Turn on live PubMed lookups?",
      confirmLabel: TURN_ON.confirm,
      cancelLabel: TURN_ON.cancel,
      onConfirm: () => undefined,
      onCancel: () => undefined,
      ...props,
    }),
  );

describe("ConfirmStep: one explicit step for turning on and for unlinking", () => {
  test("turning on keeps its words", () => {
    const html = render({});
    expect(html).toContain(">Turn on</button>");
    expect(html).toContain(">Keep it off</button>");
    expect(html).not.toContain('disabled=""');
  });

  test("unlinking has its own words", () => {
    const html = render({
      text: unlinkQuestion("Oura"),
      confirmLabel: UNLINK_CONFIRM,
      cancelLabel: UNLINK_CANCEL,
    });
    expect(html).toContain("Unlink Oura?");
    expect(html).toContain(">Unlink and delete</button>");
    expect(html).toContain(">Keep it linked</button>");
  });

  test("while the request runs both buttons wait", () => {
    expect(render({ busy: true }).match(/disabled=""/g)?.length).toBe(2);
  });

  test("before a delete, focus starts on the way out; turning on may start on the action", () => {
    const button = (html: string) =>
      html.match(/<button[^>]*data-first-focus[^>]*>([^<]+)</)?.[1];
    expect(
      button(
        render({
          destroys: true,
          confirmLabel: UNLINK_CONFIRM,
          cancelLabel: UNLINK_CANCEL,
        }),
      ),
    ).toBe(UNLINK_CANCEL);
    expect(button(render({}))).toBe(TURN_ON.confirm);
    expect(firstFocus(true)).toBe("cancel");
  });

  test("Enter twice on the question: the first lands on the way out, and the action runs once at most", () => {
    // The step opens with focus on "Keep it linked", so Enter cancels.
    expect(firstFocus(true)).toBe("cancel");
    // Even if the action is pressed twice before the parent re-renders.
    const press = createOnce();
    let runs = 0;
    expect(press(() => (runs += 1))).toBe(true);
    expect(press(() => (runs += 1))).toBe(false);
    expect(runs).toBe(1);
  });

  test("the group is named by its question", () => {
    const html = render({ text: unlinkQuestion("Oura") });
    const named = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    expect(named).toBeDefined();
    expect(html).toContain(`<p id="${named}">Unlink Oura?`);
  });

  test("before a delete, the way out is the clear button and the deletion is quieter and red", () => {
    const html = render({
      destroys: true,
      confirmLabel: UNLINK_CONFIRM,
      cancelLabel: UNLINK_CANCEL,
    });
    const classOf = (label: string) =>
      html.match(new RegExp(`<button[^>]*class="([^"]+)"[^>]*>${label}</button>`))?.[1] ??
      "";
    expect(classOf(UNLINK_CANCEL)).toContain("bg-primary");
    expect(classOf(UNLINK_CONFIRM)).toContain("text-destructive");
    expect(classOf(UNLINK_CONFIRM)).not.toContain("bg-primary");
    // Same size for both.
    for (const label of [UNLINK_CANCEL, UNLINK_CONFIRM]) {
      const classes = classOf(label).split(" ");
      for (const size of [
        "flex-1",
        "basis-36",
        "rounded-md",
        "border",
        "px-3",
        "py-2",
        "pointer-coarse:min-h-11",
      ]) {
        expect(classes).toContain(size);
      }
    }
    // Red with a thin outline, so it reads as a button.
    expect(classOf(UNLINK_CONFIRM)).toContain("border-destructive/60");
    // Side by side when both fit, stacked otherwise; the inner corners are
    // smaller than the box's.
    // No container query: in a parent that sizes to its content the box
    // still takes the width of its words.
    expect(html).not.toContain("@container");
    expect(html).toContain("flex max-w-sm flex-wrap gap-2");
    expect(html).toContain("rounded-lg p-4");
    // Scrolled in whole, with 16 px to spare at either edge.
    expect(html).toContain("scroll-my-4");
  });

  test("turning on keeps the action as the clear button", () => {
    expect(answerLooks(false).confirm).toContain("bg-primary");
    expect(answerLooks(false).cancel).not.toContain("bg-primary");
    const html = render({});
    const classOf = (label: string) =>
      html.match(new RegExp(`<button[^>]*class="([^"]+)"[^>]*>${label}</button>`))?.[1] ??
      "";
    expect(classOf(TURN_ON.confirm)).toContain("bg-primary");
    expect(classOf(TURN_ON.confirm)).not.toContain("text-destructive");
    expect(classOf(TURN_ON.cancel)).not.toContain("bg-primary");
  });
});

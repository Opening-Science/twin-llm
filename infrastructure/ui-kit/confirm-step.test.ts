import { describe, expect, test } from "bun:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { UNLINK_CANCEL, UNLINK_CONFIRM, unlinkQuestion } from "../unlink-copy";
import { ConfirmStep, TURN_ON } from "./confirm-step";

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
});

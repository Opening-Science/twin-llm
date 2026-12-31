import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { helpSentence } from "@/infrastructure/crisis-help";

import { CompactDraftCard } from "./compact-draft-card";
import { COMPACT_COPY } from "./compact-handler";

const card = (message: string) =>
  renderToStaticMarkup(
    createElement(CompactDraftCard, {
      state: { kind: "message", message },
      onSaved: () => undefined,
      onClose: () => undefined,
    }),
  );

describe("the /compact card", () => {
  test("shows help with numbers that can be called", () => {
    expect(card(helpSentence({ kind: "crisis", language: "en" }))).toContain(
      'href="tel:143"',
    );
  });

  test("any other message stays a plain line", () => {
    const html = card(COMPACT_COPY.modelGone);
    expect(html).toContain(COMPACT_COPY.modelGone.replaceAll("'", "&#x27;"));
    expect(html).not.toContain("tel:");
  });
});

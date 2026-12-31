import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { HELP_COPY, notSentNote } from "@/infrastructure/crisis-help";
import { HelpBody } from "@/infrastructure/ui-kit/help-body";

import { HelpCard } from "./help-card";
import { helpBeforeSending } from "./use-conversation";

describe("the help card", () => {
  test("shows every number as a link that calls it, and has no way to hide it", () => {
    for (const kind of ["crisis", "someone", "overdose"] as const) {
      const html = renderToStaticMarkup(
        createElement(HelpCard, {
          kind,
          stays: true,
          aloud: false,
          onNewChat: () => undefined,
        }),
      );
      for (const number of ["143", "147", "144", "112"]) {
        expect(html).toContain(`href="tel:${number}"`);
      }
      expect(html).toContain('role="alert"');
      expect(html).toContain(notSentNote(true));
      // The one button starts a new chat; nothing closes the card.
      expect(html.match(/<button/g)).toHaveLength(1);
      expect(html).toContain("New chat");
    }
  });
});

describe("a row of the help card", () => {
  test("is one link: the number and whom it reaches, with the same spoken name", () => {
    const html = renderToStaticMarkup(createElement(HelpBody, { kind: "crisis" }));
    const rows = html.match(/<li>.*?<\/li>/g) ?? [];
    expect(rows).toHaveLength(HELP_COPY.crisis.lines.length);
    HELP_COPY.crisis.lines.forEach((line, i) => {
      const row = rows[i] ?? "";
      expect(row).toMatch(/^<li><a [^>]*>.*<\/a><\/li>$/);
      expect(row).toContain(`href="tel:${line.number}"`);
      expect(row).toContain(`aria-label="Call ${line.number}, ${line.who}"`);
      expect(row).toContain(`>${line.number}</span>`);
      expect(row).toEndWith(`>${line.who}</span></a></li>`);
    });
  });

  test("follows the width of its box, and fills it", () => {
    const html = renderToStaticMarkup(createElement(HelpBody, { kind: "crisis" }));
    // A size container takes no width from its words, so it must be told to fill.
    expect(html).toMatch(/^<div role="alert" class="@container [^"]*w-full/);
  });
});

describe("where the help card lands", () => {
  test("its heading stays clear of the top bar when it scrolls into view", () => {
    const html = renderToStaticMarkup(
      createElement(HelpCard, {
        kind: "crisis",
        stays: true,
        aloud: false,
        onNewChat: () => undefined,
      }),
    );
    expect(html).toMatch(/<section[^>]*class="[^"]*scroll-mt-16/);
  });
});

describe("before a question is sent", () => {
  const asked = (...prompts: string[]) => prompts.map((prompt) => ({ prompt }));

  test("an ordinary question is sent", () => {
    expect(helpBeforeSending("How did I sleep?", asked("My steps?"), null)).toBeNull();
  });

  test("one that needs help is not, whichever question of the chat says so", () => {
    expect(helpBeforeSending("I want to die", [], null)?.kind).toBe("crisis");
    expect(helpBeforeSending("Yes, tonight", asked("I want to die"), null)?.kind).toBe(
      "crisis",
    );
  });

  test("a physical emergency does not stay: the next question is judged by itself", () => {
    const first = helpBeforeSending("He is not breathing", [], null);
    expect(first?.kind).toBe("emergency");
    expect(helpBeforeSending("How did I sleep?", [], first)).toBeNull();
  });

  test("help stays for the rest of the chat and comes back into view each time", () => {
    const first = helpBeforeSending("My friend wants to die", [], null);
    const second = helpBeforeSending("Yes, tonight", [], first);
    expect(second?.kind).toBe("someone");
    expect(second?.shown).not.toBe(first?.shown);
    expect(helpBeforeSending("I want to die too", [], second)?.kind).toBe("crisis");
  });

  test("a physical emergency in between does not make the chat forget a crisis", () => {
    const crisis = helpBeforeSending("I want to kill myself", [], null);
    const emergency = helpBeforeSending("I can't breathe", [], crisis);
    expect(emergency?.kind).toBe("emergency");
    expect(helpBeforeSending("yes, tonight", [], emergency)?.kind).toBe("crisis");
  });

  test("nor does a check that fails", () => {
    const crisis = helpBeforeSending("I want to kill myself", [], null);
    const failed = helpBeforeSending(null as unknown as string, [], crisis);
    expect(failed?.kind).toBe("unchecked");
    expect(helpBeforeSending("yes, tonight", [], failed)?.kind).toBe("crisis");
  });
});

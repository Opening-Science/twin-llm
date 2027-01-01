import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { helpCopy, helpLabels, notSentNote } from "@/infrastructure/crisis-help";
import { HelpBody } from "@/infrastructure/ui-kit/help-body";

import { HelpCard } from "./help-card";
import { helpBeforeSending } from "./use-conversation";

const CRISIS = { kind: "crisis", language: "en" } as const;

describe("the help card", () => {
  test("shows every number as a link that calls it, and has no way to hide it", () => {
    for (const kind of ["crisis", "someone", "overdose"] as const) {
      const html = renderToStaticMarkup(
        createElement(HelpCard, {
          help: { kind, language: "en" },
          stays: true,
          aloud: false,
          onNewChat: () => undefined,
        }),
      );
      for (const number of ["143", "147", "144", "112"]) {
        expect(html).toContain(`href="tel:${number}"`);
      }
      expect(html).toContain('role="alert"');
      expect(html).toContain(notSentNote("en", true));
      // The one button starts a new chat; nothing closes the card.
      expect(html.match(/<button/g)).toHaveLength(1);
      expect(html).toContain("New chat");
    }
  });
});

test("two dangers show both helps on one card, the ambulance first", () => {
  const html = renderToStaticMarkup(
    createElement(HelpBody, {
      help: { kind: "emergency", language: "en", also: "someone" },
    }),
  );
  const called = [...html.matchAll(/href="tel:(\d+)"/g)].map(([, number]) => number);
  expect(called).toEqual(["144", "112", "143", "147"]);
  expect(html).toContain(helpLabels("en").headings.emergency);
  expect(html).toContain(helpLabels("en").headings.someone);
  expect(html.match(/role="alert"/g)).toHaveLength(1);
});

test("the whole card is in the language of the question", () => {
  const html = renderToStaticMarkup(
    createElement(HelpCard, {
      help: { kind: "violence", language: "de" },
      stays: true,
      aloud: false,
      onNewChat: () => undefined,
    }),
  );
  expect(html).toContain('lang="de"');
  for (const number of ["117", "112", "144", "142"]) {
    expect(html).toContain(`href="tel:${number}"`);
  }
  expect(html).toContain(notSentNote("de", true));
  expect(html).toContain("Neuer Chat");
  for (const english of ["New chat", "Call ", "Switzerland", "Police"]) {
    expect(html).not.toContain(english);
  }
});

describe("a row of the help card", () => {
  test("is one link: the number and whom it reaches, with the same spoken name", () => {
    for (const help of [CRISIS, { kind: "violence", language: "de" }] as const) {
      const html = renderToStaticMarkup(createElement(HelpBody, { help }));
      const rows = html.match(/<li>.*?<\/li>/g) ?? [];
      expect(rows).toHaveLength(helpCopy(help).lines.length);
      helpCopy(help).lines.forEach((line, i) => {
        const row = rows[i] ?? "";
        expect(row).toMatch(/^<li><a [^>]*>.*<\/a><\/li>$/);
        expect(row).toContain(`href="tel:${line.number}"`);
        expect(row).toContain(
          `aria-label="${helpLabels(help.language).call(line.number)}, ${line.who}"`,
        );
        expect(row).toContain(`>${line.number}</span>`);
        expect(row).toEndWith(`>${line.who}</span></a></li>`);
      });
    }
  });

  test("follows the width of its box, and fills it", () => {
    const html = renderToStaticMarkup(createElement(HelpBody, { help: CRISIS }));
    // A size container takes no width from its words, so it must be told to fill.
    expect(html).toMatch(/^<div role="alert" lang="en" class="@container [^"]*w-full/);
  });
});

describe("where the help card lands", () => {
  test("its heading stays clear of the top bar when it scrolls into view", () => {
    const html = renderToStaticMarkup(
      createElement(HelpCard, {
        help: CRISIS,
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
    expect(helpBeforeSending("I want to die", [], null)?.help.kind).toBe("crisis");
    expect(
      helpBeforeSending("Yes, tonight", asked("I want to die"), null)?.help.kind,
    ).toBe("crisis");
  });

  test("a physical emergency does not stay: the next question is judged by itself", () => {
    const first = helpBeforeSending("He is not breathing", [], null);
    expect(first?.help.kind).toBe("emergency");
    expect(helpBeforeSending("How did I sleep?", [], first)).toBeNull();
  });

  test("help stays for the rest of the chat and comes back into view each time", () => {
    const first = helpBeforeSending("My friend wants to die", [], null);
    const second = helpBeforeSending("Yes, tonight", [], first);
    expect(second?.help.kind).toBe("someone");
    expect(second?.shown).not.toBe(first?.shown);
    expect(helpBeforeSending("I want to die too", [], second)?.help.kind).toBe("crisis");
  });

  test("a physical emergency in between does not make the chat forget a crisis", () => {
    const crisis = helpBeforeSending("I want to kill myself", [], null);
    const emergency = helpBeforeSending("I can't breathe", [], crisis);
    expect(emergency?.help.kind).toBe("emergency");
    expect(helpBeforeSending("yes, tonight", [], emergency)?.help.kind).toBe("crisis");
  });

  test("nor does someone else's danger", () => {
    const crisis = helpBeforeSending("I want to kill myself", [], null);
    const friend = helpBeforeSending("My friend wants to die", [], crisis);
    expect(friend?.help.kind).toBe("someone");
    expect(helpBeforeSending("yes, tonight", [], friend)?.help.kind).toBe("crisis");
  });

  test("the asker's own danger stays, whether a question was saved or stopped", () => {
    const friend = "My friend wants to die";
    const own = "I want to kill myself";
    const stopped = helpBeforeSending(own, asked(friend), null);
    expect(helpBeforeSending("yes, tonight", asked(friend), stopped)?.help.kind).toBe(
      "crisis",
    );
    const other = helpBeforeSending(friend, asked(own), null);
    expect(helpBeforeSending("yes, tonight", asked(own), other)?.help.kind).toBe(
      "crisis",
    );
  });

  test("nor does a check that fails", () => {
    const crisis = helpBeforeSending("I want to kill myself", [], null);
    const failed = helpBeforeSending(null as unknown as string, [], crisis);
    expect(failed?.help.kind).toBe("unchecked");
    expect(helpBeforeSending("yes, tonight", [], failed)?.help.kind).toBe("crisis");
  });

  test("help that stays keeps the language of the question that needed it", () => {
    const german = helpBeforeSending("Ich will sterben", [], null);
    expect(german?.help).toEqual({ kind: "crisis", language: "de" });
    expect(helpBeforeSending("yes, tonight", [], german)?.help.language).toBe("de");
  });
});

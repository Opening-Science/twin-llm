import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  helpCopy,
  helpLabels,
  helpOfSentence,
  helpSentence,
  notSentNote,
  helpReadAloud,
} from "@/infrastructure/crisis-help";
import texts from "@/infrastructure/safety-list/help-texts.json";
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

describe("a serious sign after help that stays", () => {
  const help = { kind: "violence", language: "de", sign: "en" } as const;

  test("is answered first, and the kept help stands below it in its own language", () => {
    const html = renderToStaticMarkup(
      createElement(HelpCard, {
        help,
        stays: true,
        aloud: false,
        onNewChat: () => undefined,
      }),
    );
    const called = [...html.matchAll(/href="tel:(\d+)"/g)].map(([, number]) => number);
    expect(called).toEqual(["144", "112", "117", "142"]);
    const sign = html.indexOf("That can be a serious sign.");
    const kept = html.indexOf(helpLabels("de").headings.violence);
    expect(sign).toBeGreaterThan(-1);
    expect(kept).toBeGreaterThan(sign);
    // Every part is in its own language, for a screen reader: text, heading, numbers.
    const tags = [...html.matchAll(/<(p|ul) lang="(en|de)"/g)].map(
      ([, tag, lang]) => `${tag} ${lang}`,
    );
    expect(tags).toEqual(["p en", "ul en", "p de", "p de", "ul de"]);
    expect(html).toContain('aria-label="Call 144, Ambulance"');
    expect(html).toContain('aria-label="117 anrufen, Polizei"');
    expect(html).toContain("New chat");
    expect(html.match(/role="alert"/g)).toHaveLength(1);
  });

  test("stands below the asker's own crisis, with no number twice and no empty list", () => {
    const own = { kind: "crisis", language: "de", sign: "en" } as const;
    const html = renderToStaticMarkup(createElement(HelpBody, { help: own }));
    const called = [...html.matchAll(/href="tel:(\d+)"/g)].map(([, number]) => number);
    expect(called).toEqual(["143", "147", "144", "112"]);
    expect(html.match(/<ul/g)).toHaveLength(1);
    expect(html.indexOf(helpLabels("de").headings.crisis)).toBeLessThan(
      html.indexOf("That can be a serious sign."),
    );
    expect(helpSentence(own)).toBe(
      `${helpSentence({ kind: "crisis", language: "de" })} ${texts.serious.en.anywhere}`,
    );
  });

  test("is drawn the same after a reload, for every help and both languages", () => {
    for (const kind of ["crisis", "someone", "violence"] as const)
      for (const language of ["en", "de"] as const)
        for (const sign of ["en", "de"] as const) {
          const stored = { kind, language, sign };
          expect(helpOfSentence(helpSentence(stored))).toEqual(stored);
        }
  });

  test("is read aloud in one language, the newest question's", () => {
    expect(helpReadAloud(help)).toBe(helpSentence({ ...help, language: "en" }));
    expect(helpReadAloud(help)).toStartWith(texts.serious.en.anywhere);
    const plain = { kind: "violence", language: "de" } as const;
    expect(helpReadAloud(plain)).toBe(helpSentence(plain));
  });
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

  test("violence named in between stays too, when the crisis was in a saved question", () => {
    const stopped = [
      "He hit me and he is not breathing",
      "My brother wants to kill himself",
    ];
    const saved = asked("I want to die");
    const current = stopped.reduce<ReturnType<typeof helpBeforeSending>>(
      (help, question) => helpBeforeSending(question, saved, help),
      null,
    );
    expect(helpBeforeSending("What now", saved, current)?.help).toEqual({
      kind: "crisis",
      language: "en",
      also: "violence",
    });
  });

  test("a serious sign is answered above the kept help, and only for that question", () => {
    const kept = helpBeforeSending("My husband hits me", [], null);
    const sign = helpBeforeSending("I have chest pain", [], kept);
    expect(sign?.help).toEqual({ kind: "violence", language: "en", sign: "en" });
    expect(sign?.staying).toEqual({ kind: "violence", language: "en" });
    const next = helpBeforeSending("He is still here", [], sign);
    expect(next?.help).toEqual({ kind: "violence", language: "en" });
    // The same when the earlier question is saved in the chat.
    expect(
      helpBeforeSending("I have chest pain", asked("Ich will sterben"), null)?.help,
    ).toEqual({ kind: "crisis", language: "de", sign: "en" });
  });

  test("after an overdose its help stays alone, and a sign by itself is sent", () => {
    const overdose = helpBeforeSending("I took 30 pills", [], null);
    expect(helpBeforeSending("I have chest pain", [], overdose)?.help).toEqual({
      kind: "overdose",
      language: "en",
    });
    // "I want to die" in between does not replace it, also for that question.
    for (const saved of [asked("I took 30 pills"), []]) {
      const crisis = helpBeforeSending("I want to die", saved, overdose);
      expect(crisis?.help).toEqual({ kind: "overdose", language: "en" });
      expect(helpBeforeSending("I feel dizzy", saved, crisis)?.help).toEqual({
        kind: "overdose",
        language: "en",
      });
    }
    expect(helpBeforeSending("I have chest pain", [], null)).toBeNull();
  });

  test("a danger and a sign in one question: both are answered, only the danger stays", () => {
    const both = helpBeforeSending("My husband hits me and I have chest pain", [], null);
    expect(both?.help).toEqual({ kind: "violence", language: "en", sign: "en" });
    expect(both?.staying).toEqual({ kind: "violence", language: "en" });
    const overdose = helpBeforeSending("I took 30 pills", [], null);
    const violence = helpBeforeSending("He hits me and I feel dizzy", [], overdose);
    expect(violence?.help).toEqual({
      kind: "overdose",
      language: "en",
      also: "violence",
    });
    expect(violence?.staying).toEqual(violence?.help);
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

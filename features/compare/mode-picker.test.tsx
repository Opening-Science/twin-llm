import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { initialModeState, READS_IMAGES, setMode } from "./chat-modes";
import {
  type ChoiceEvent,
  choiceStep,
  findModelButton,
  INLINE_CHOICES_MAX,
  movesChoice,
  ModelChoice,
  ModelFacePanel,
  ModePanel,
  OpenFace,
} from "./mode-picker";

/** Synthetic model names only. */

const CHOICES = [
  { id: "qwen3:4b", name: "Qwen3 4B", reason: null },
  { id: "qwen3:8b", name: "Qwen3 8B", reason: null },
  {
    id: "llama3:8b",
    name: "Llama 3 8B",
    reason: "Not on this computer, so not for incognito chats.",
  },
] as const;

const render = (over: Partial<Parameters<typeof ModelChoice>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(ModelChoice, {
      label: "Model for Sleep",
      value: "qwen3:8b",
      choices: CHOICES,
      onPick: () => undefined,
      ...over,
    }),
  );

describe("a specialist's model inside the mode panel", () => {
  test("is a button naming the current model, with no native select", () => {
    const html = render();
    expect(html).not.toContain("<select");
    expect(html).toContain('aria-label="Model for Sleep: Qwen3 8B"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('type="radio"');
  });

  test("opens as a list of radios inside the panel, the current one checked", () => {
    const html = render({ defaultOpen: true });
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("<fieldset");
    expect(html.match(/type="radio"/g)?.length).toBe(3);
    expect(html).toMatch(
      /<input type="radio"[^>]*checked=""[^>]*\/><span[^>]*><span[^>]*>Qwen3 8B</,
    );
  });

  test("a model that cannot be used stays listed, disabled, with the reason", () => {
    const html = render({ defaultOpen: true });
    expect(html).toMatch(
      /<input type="radio"[^>]*disabled=""[^>]*\/><span[^>]*><span[^>]*>Llama 3 8B</,
    );
    expect(html).toContain("Not on this computer, so not for incognito chats.");
  });

  test("a model that reads images says so in words, inside its own label", () => {
    const [first, ...rest] = CHOICES;
    const html = render({
      defaultOpen: true,
      choices: [{ ...first, readsImages: true }, ...rest],
    });
    expect(html.split(READS_IMAGES).length - 1).toBe(1);
    expect(html).toMatch(new RegExp(`<label[^>]*>(?:(?!</label>).)*${READS_IMAGES}`));
  });

  test("names the gap when the specialist has no model", () => {
    expect(render({ value: null })).toContain('aria-label="Model for Sleep: No model"');
  });
});

const MANY = Array.from({ length: INLINE_CHOICES_MAX + 1 }, (_, i) => ({
  id: `synthetic-model-${i}`,
  name: `Synthetic model ${i}`,
  reason: null,
}));

describe("a long model list opens the panel's second face", () => {
  test("inside the panel, more than five models make the button open the face", () => {
    const html = renderToStaticMarkup(
      createElement(
        OpenFace,
        { value: () => undefined },
        createElement(ModelChoice, {
          label: "Model for Sleep",
          value: "synthetic-model-2",
          choices: MANY,
          onPick: () => undefined,
          defaultOpen: true,
        }),
      ),
    );
    expect(html).toContain(
      'aria-label="Model for Sleep: Synthetic model 2, choose from 6 models"',
    );
    expect(html).not.toContain("<fieldset");
    expect(html).not.toContain("aria-expanded");
    // Back finds this button again by its key: it is drawn anew, with a new id.
    expect(html).toContain('data-model-choice="Model for Sleep"');
  });

  test("the face has Back, the specialist's name and every model as a radio", () => {
    const html = renderToStaticMarkup(
      createElement(ModelFacePanel, {
        face: {
          label: "Model for Sleep",
          opener: "compare agent:sleep 0",
          value: "synthetic-model-2",
          choices: MANY,
          onPick: () => undefined,
        },
        onBack: () => undefined,
      }),
    );
    expect(html).toContain(">Back</button>");
    expect(html).toContain("Model for Sleep");
    expect(html.match(/type="radio"/g)?.length).toBe(6);
    expect(html).not.toContain("<select");
  });
});

/** Runs events through choiceStep in order, as the browser reports them; true where one picks. */
const run = (events: readonly ChoiceEvent[]): boolean[] => {
  let byArrow = false;
  return events.map((event) => {
    const next = choiceStep(byArrow, event);
    byArrow = next.byArrow;
    return next.picks;
  });
};

describe("choosing a model with keys, clicks and taps", () => {
  test("an arrow step moves the tick: the click it causes picks nothing", () => {
    expect(
      run([{ type: "keydown", key: "ArrowDown" }, { type: "click" }, { type: "keyup" }]),
    ).toEqual([false, false, false]);
    for (const key of ["ArrowUp", "ArrowLeft", "ArrowRight"])
      expect(movesChoice(key)).toBe(true);
  });

  test("after moving, a click or tap on the ticked radio picks it", () => {
    // The moved-to radio is already ticked: the click fires no change, but it picks.
    expect(
      run([
        { type: "keydown", key: "ArrowDown" },
        { type: "click" },
        { type: "keyup" },
        { type: "click" },
      ]),
    ).toEqual([false, false, false, true]);
  });

  test("Enter or Space picks the radio with the focus", () => {
    expect(
      run([
        { type: "keydown", key: "ArrowDown" },
        { type: "click" },
        { type: "keydown", key: "Enter" },
      ]),
    ).toEqual([false, false, true]);
    expect(run([{ type: "keydown", key: " " }])).toEqual([true]);
  });

  test("a mouse or touch user picks with one click, the current model too", () => {
    expect(run([{ type: "click" }])).toEqual([true]);
  });

  test("Tab and Escape pick nothing", () => {
    expect(
      run([
        { type: "keydown", key: "Tab" },
        { type: "keydown", key: "Escape" },
      ]),
    ).toEqual([false, false]);
  });

  test("an arrow that moved nothing does not swallow the next click", () => {
    // At the end of the list: no click comes; the keyup clears it.
    expect(
      run([{ type: "keydown", key: "ArrowDown" }, { type: "keyup" }, { type: "click" }]),
    ).toEqual([false, false, true]);
    // Its keyup lost (the focus left mid-press): leaving the list clears it.
    expect(
      run([{ type: "keydown", key: "ArrowDown" }, { type: "leave" }, { type: "click" }]),
    ).toEqual([false, false, true]);
  });

  test("each model button has its own key, so the focus returns to the right one", () => {
    const html = render({ opener: "compare agent:sleep 1" });
    expect(html).toContain('data-model-choice="compare agent:sleep 1"');
    expect(html).toContain('aria-label="Model for Sleep: Qwen3 8B"');
  });
});

describe("the focus after a model is picked", () => {
  const buttons =
    (...selectors: string[]) =>
    (selector: string) =>
      selectors.includes(selector) ? selector : null;

  test("goes back to the button that was used", () => {
    expect(
      findModelButton(
        buttons('[data-model-choice="compare agent:sleep 1"]'),
        "compare agent:sleep 1",
        "compare agent:sleep",
      ),
    ).toBe('[data-model-choice="compare agent:sleep 1"]');
  });

  test("when two rows of a specialist became one, goes to its remaining button", () => {
    expect(
      findModelButton(
        buttons('[data-model-group="compare agent:sleep"]'),
        "compare agent:sleep 1",
        "compare agent:sleep",
      ),
    ).toBe('[data-model-group="compare agent:sleep"]');
  });

  test("finds nothing rather than another specialist's button", () => {
    expect(findModelButton(buttons(), "Model for Sleep")).toBeNull();
  });

  test("a specialist's buttons share its row as their group", () => {
    const html = render({
      opener: "compare agent:sleep 0",
      group: "compare agent:sleep",
    });
    expect(html).toContain('data-model-group="compare agent:sleep"');
  });
});

describe("the mark that a model reads images", () => {
  test("stands outside the line that is shortened, so a long id cannot hide it", () => {
    const id = "twinllm-qwen3-vl-4b-pilot2-lastturn-instruct:q4_K_M";
    const context = {
      catalog: [
        {
          id,
          name: "TwinLLM synthetic",
          provider: "Ollama",
          providerId: "ollama",
          contextTokens: 32_000,
          vision: true as const,
        },
      ],
      incognito: false,
      localModelIds: [id],
    };
    const html = renderToStaticMarkup(
      createElement(ModePanel, {
        state: setMode(initialModeState(context, null), "basic"),
        context,
        prompt: "",
        onChange: () => undefined,
        onNested: () => undefined,
      }),
    );
    expect(html).toContain(
      `<span class="truncate">${id}</span><span class="shrink-0 whitespace-pre"> · ${READS_IMAGES}</span>`,
    );
  });
});

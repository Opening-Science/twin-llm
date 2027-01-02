import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { kioskReply } from "./kiosk-answer";
import { KIOSK_CLOSE_HELP, KIOSK_VOICE_HINT, kioskHeard } from "./kiosk-copy";
import { keyPress } from "./kiosk-trigger";
import { KIOSK_HOLD_KEY, KioskHelp } from "./kiosk-voice";

describe("voice on the kiosk", () => {
  test("shows what was heard inside one pair of quotation marks", () => {
    expect(kioskHeard(" Show me my heart.")).toBe("You said: “Show me my heart.”");
    expect(kioskHeard('"Show me my heart!"')).toBe("You said: “Show me my heart!”");
    expect(kioskHeard("„Zeig mir mein Herz“")).toBe("You said: “Zeig mir mein Herz”");
  });

  test("asks plainly before anything is heard", () => {
    expect(KIOSK_VOICE_HINT).toBe("Hold the microphone and speak.");
  });

  test("the help says last, in its own language, that a press closes it", () => {
    const source = { readings: [], night: null, beatTime: null };
    for (const [said, language] of [
      ["I want to die", "en"],
      ["Ich will sterben", "de"],
    ] as const) {
      const text = kioskReply(said, language, source)?.text ?? "";
      expect(text).not.toBe("");
      const html = renderToStaticMarkup(
        createElement(KioskHelp, { text, language }),
      ).replaceAll("&#x27;", "'");
      expect(html).toContain(`lang="${language}"`);
      expect(html).toEndWith(
        `<p class="kiosk-urgent-note">${KIOSK_CLOSE_HELP[language]}</p></div>`,
      );
      // What is read aloud is the answer's own text, without that line.
      expect(text).not.toContain(KIOSK_CLOSE_HELP[language]);
    }
  });

  test("M holds the microphone, a key no other kiosk trigger reads", () => {
    expect(KIOSK_HOLD_KEY).toBe("m");
    expect(keyPress("m")).toBeNull();
    expect(keyPress("M")).toBeNull();
  });
});

import { describe, expect, test } from "bun:test";

import { KIOSK_VOICE_HINT, kioskHeard } from "./kiosk-copy";
import { keyPress } from "./kiosk-trigger";
import { KIOSK_HOLD_KEY } from "./kiosk-voice";

describe("voice on the kiosk", () => {
  test("shows what was heard inside one pair of quotation marks", () => {
    expect(kioskHeard(" Show me my heart.")).toBe("You said: “Show me my heart.”");
    expect(kioskHeard('"Show me my heart!"')).toBe("You said: “Show me my heart!”");
    expect(kioskHeard("„Zeig mir mein Herz“")).toBe("You said: “Zeig mir mein Herz”");
  });

  test("asks plainly before anything is heard", () => {
    expect(KIOSK_VOICE_HINT).toBe("Hold the microphone and speak.");
  });

  test("M holds the microphone, a key no other kiosk trigger reads", () => {
    expect(KIOSK_HOLD_KEY).toBe("m");
    expect(keyPress("m")).toBeNull();
    expect(keyPress("M")).toBeNull();
  });
});

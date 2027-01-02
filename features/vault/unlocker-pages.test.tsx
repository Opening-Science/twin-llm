import { describe, expect, mock, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { LocaleProvider } from "@/infrastructure/locale/locale-provider";
import { type Locale } from "@/infrastructure/locale/locale";

import { FingerprintOffer } from "./fingerprint-setup";
import {
  browserNameFrom,
  refusalCodeOf,
  suggestedName,
  UNLOCKER_COPY,
} from "./unlocker-copy";
import { VaultScreen } from "./vault-screen";
import { stepAfterCode, unlockLead } from "./vault-screen-model";

void mock.module("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
const { UnlockerSettings } = await import("./unlocker-settings");

const render = (locale: Locale, element: ReactElement): string =>
  renderToStaticMarkup(<LocaleProvider locale={locale}>{element}</LocaleProvider>);

const ENTRY = {
  id: "0123456789abcdef",
  kind: "passkey",
  name: "Safari on this Mac",
  createdAt: "2027-01-02T12:00:00.000Z",
} as const;

describe("the page after the recovery code", () => {
  const offer = (afterRecovery = false) =>
    createElement(FingerprintOffer, {
      Heading: "h1",
      afterRecovery,
      onDone: () => undefined,
    });

  test("can be left, and says what still works and what a synced passkey is worth", () => {
    const html = render("en", offer());
    expect(html).toContain("Not now");
    expect(html).toContain("Your passphrase always works too");
    expect(html).toContain("opens nothing without a file on this computer");
    expect(html).not.toContain("the recovery code removed it");
    expect(render("en", offer(true))).toContain("the recovery code removed it");
  });

  test("in German, marked as German", () => {
    const html = render("de", offer());
    expect(html).toContain('lang="de"');
    expect(html).toContain("Jetzt nicht");
  });

  test("comes only where the browser said it can", () => {
    expect(stepAfterCode(true)).toBe("fingerprint");
    expect(stepAfterCode(false)).toBe(null);
    expect(stepAfterCode(null)).toBe(null);
  });
});

describe("the lock page", () => {
  const page = (passkey: "ready" | "restarted" | "two-weeks") =>
    createElement(VaultScreen, { initialStep: "unlock", passkeyAddress: true, passkey });

  test("says why the passphrase comes first, in the chosen language", () => {
    expect(render("en", page("restarted"))).toContain("This computer has restarted.");
    expect(render("en", page("two-weeks"))).toContain("every 14 days");
    expect(render("de", page("restarted"))).toContain("wurde neu gestartet");
  });

  test("before the browser has answered, only the passphrase is offered", () => {
    const html = render("en", page("ready"));
    expect(html).toContain('name="passphrase"');
    expect(html).not.toContain("Unlock with your fingerprint");
    expect(html).toContain(unlockLead(false));
  });

  test("its first sentence names the fingerprint only with the button", () => {
    expect(unlockLead(true)).toStartWith("Use your fingerprint or passphrase");
    expect(unlockLead(false)).toStartWith("Type your passphrase");
    expect(render("en", page("restarted"))).toContain(unlockLead(false));
  });
});

describe("the Settings section", () => {
  const section = (
    addressWorks: boolean,
    unlockers: readonly (typeof ENTRY)[] = [ENTRY],
  ) => createElement(UnlockerSettings, { unlockers, addressWorks });

  test("lists each by name with its own Remove", () => {
    const html = render("en", section(true));
    expect(html).toContain("Safari on this Mac");
    expect(html).toContain('aria-label="Remove Safari on this Mac"');
    expect(html).toContain("2 Jan 2027");
  });

  test("at another address it offers no setup", () => {
    const html = render("en", section(false, []));
    expect(html).toContain("Not set up.");
    expect(html).not.toContain("<button");
  });
});

describe("words", () => {
  test("both languages have a sentence for every refusal", () => {
    expect(Object.keys(UNLOCKER_COPY.de.refusals)).toEqual(
      Object.keys(UNLOCKER_COPY.en.refusals),
    );
    expect(refusalCodeOf({ code: "expired" })).toBe("expired");
    expect(refusalCodeOf({ code: "toString" })).toBe("failed");
    expect(refusalCodeOf(null)).toBe("failed");
  });

  test("a suggested name fits the key file's limit in both languages", () => {
    const mac = "Mozilla/5.0 (Macintosh) AppleWebKit/605 Version/26 Safari/605";
    const chrome = "Mozilla/5.0 (X11; Linux) Chrome/143.0 Safari/537";
    expect(browserNameFrom(mac)).toBe("Safari");
    expect(browserNameFrom(chrome)).toBe("Chrome");
    for (const words of Object.values(UNLOCKER_COPY)) {
      for (const agent of [mac, chrome, `${chrome} Edg/143`, "Firefox/140", "?"]) {
        expect(suggestedName(words, agent).length).toBeLessThanOrEqual(30);
      }
    }
    expect(suggestedName(UNLOCKER_COPY.en, mac)).toBe("Safari on this Mac");
  });
});

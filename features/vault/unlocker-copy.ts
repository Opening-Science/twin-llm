import { type Translated } from "@/infrastructure/locale/locale";

import { type RefusalCode } from "./vault-service";

/**
 * The words for the fingerprint unlock, in both interface languages: the
 * page after the recovery code, the button on the lock screen, and the
 * section in Settings. The server's own sentences are English, so the pages
 * pick theirs by the refusal's code.
 */

type Words = Readonly<{
  offerTitle: string;
  offerLead: string;
  /** What a synced passkey is worth, and who else can use it. */
  offerNote: string;
  offerAfterRecovery: string;
  setUp: string;
  notNow: string;
  waiting: string;
  touchAgainLead: string;
  touchAgain: string;
  unlock: string;
  or: string;
  passphraseLead: string;
  passphraseLabel: string;
  continue: string;
  sectionTitle: string;
  sectionLead: string;
  none: string;
  nameLabel: string;
  addAnother: string;
  cancel: string;
  kind: Readonly<Record<"passkey" | "device", string>>;
  added: (day: string) => string;
  remove: string;
  removeLabel: (name: string) => string;
  removeQuestion: (name: string) => string;
  removeNote: string;
  keep: string;
  wrongAddress: string;
  unsupported: string;
  leftBehind: string;
  cancelled: string;
  defaultName: (browser: string, mac: boolean) => string;
  refusals: Readonly<Record<RefusalCode, string>>;
}>;

export const UNLOCKER_COPY: Translated<Words> = {
  en: {
    offerTitle: "Unlock with your fingerprint",
    offerLead:
      "Open your data with a touch instead of typing. Your passphrase and recovery code still work.",
    offerNote:
      "Your browser saves a passkey for this. It may sync to your other devices, but it opens nothing without the key file on this computer. Anyone who knows this computer's password may be able to use it too.",
    offerAfterRecovery:
      "If you used fingerprint unlock before, the recovery code removed it. You can set it up again here.",
    setUp: "Set up",
    notNow: "Not now",
    waiting: "Waiting for your fingerprint…",
    touchAgainLead: "One more touch, and it's ready.",
    touchAgain: "Touch again",
    unlock: "Unlock with your fingerprint",
    or: "Or type your passphrase",
    passphraseLead: "Type your passphrase first, so only you can add a fingerprint.",
    passphraseLabel: "Passphrase",
    continue: "Continue",
    sectionTitle: "Fingerprint unlock",
    sectionLead:
      "Other ways to open your data on this computer. Your passphrase and recovery code always work.",
    none: "Not set up.",
    nameLabel: "Name",
    addAnother: "Add another",
    cancel: "Cancel",
    kind: { passkey: "Fingerprint in a browser", device: "App on this computer" },
    added: (day) => `Added ${day}`,
    remove: "Remove",
    removeLabel: (name) => `Remove ${name}`,
    removeQuestion: (name) => `Remove "${name}"? It will no longer open your data.`,
    removeNote:
      "Removing it here leaves the passkey in your password manager. You can delete it there.",
    keep: "Keep it",
    wrongAddress:
      "Fingerprint unlock works only when you open TwinLLM at an address that starts with http://localhost.",
    unsupported: "This browser can't unlock with a fingerprint. Use your passphrase.",
    leftBehind:
      "This browser can't unlock with a fingerprint, so nothing was set up. You can delete the new TwinLLM passkey in your password manager.",
    cancelled: "No fingerprint was read. Try again, or use your passphrase.",
    defaultName: (browser, mac) => `${browser} on this ${mac ? "Mac" : "computer"}`,
    refusals: {
      "passphrase-needed": "Type your passphrase first.",
      "wrong-passphrase": "That passphrase did not unlock your data.",
      wait: "Too many tries. Wait a moment and try again.",
      expired: "That took too long. Try again.",
      none: "This fingerprint unlock is no longer set up. Use your passphrase.",
      "too-many": "There are already 10. Remove one first.",
      exists: "This browser is already set up.",
      "not-opened": "That did not unlock your data. Use your passphrase.",
      locked: "Your data is locked again. Unlock it and try again.",
      failed: "Something went wrong. Try again.",
    },
  },
  de: {
    offerTitle: "Mit dem Fingerabdruck entsperren",
    offerLead:
      "Öffne deine Daten mit einer Berührung, statt zu tippen. Deine Passphrase und dein Wiederherstellungscode funktionieren weiter.",
    offerNote:
      "Dein Browser speichert dafür einen Passkey. Er kann auf deine anderen Geräte übertragen werden, öffnet aber ohne die Schlüsseldatei auf diesem Computer nichts. Wer das Passwort dieses Computers kennt, kann ihn vielleicht auch benutzen.",
    offerAfterRecovery:
      "Falls du vorher mit dem Fingerabdruck entsperrt hast: Der Wiederherstellungscode hat das entfernt. Hier kannst du es neu einrichten.",
    setUp: "Einrichten",
    notNow: "Jetzt nicht",
    waiting: "Warte auf deinen Fingerabdruck …",
    touchAgainLead: "Noch eine Berührung, dann ist es fertig.",
    touchAgain: "Noch einmal berühren",
    unlock: "Mit dem Fingerabdruck entsperren",
    or: "Oder gib deine Passphrase ein",
    passphraseLead:
      "Gib zuerst deine Passphrase ein, damit nur du einen Fingerabdruck hinzufügen kannst.",
    passphraseLabel: "Passphrase",
    continue: "Weiter",
    sectionTitle: "Entsperren mit Fingerabdruck",
    sectionLead:
      "Weitere Wege, deine Daten auf diesem Computer zu öffnen. Passphrase und Wiederherstellungscode funktionieren immer.",
    none: "Nicht eingerichtet.",
    nameLabel: "Name",
    addAnother: "Weiteren hinzufügen",
    cancel: "Abbrechen",
    kind: {
      passkey: "Fingerabdruck in einem Browser",
      device: "App auf diesem Computer",
    },
    added: (day) => `Hinzugefügt am ${day}`,
    remove: "Entfernen",
    removeLabel: (name) => `${name} entfernen`,
    removeQuestion: (name) =>
      `„${name}“ entfernen? Damit öffnen sich deine Daten nicht mehr.`,
    removeNote:
      "Der Passkey bleibt danach in deinem Passwortmanager. Dort kannst du ihn löschen.",
    keep: "Behalten",
    wrongAddress:
      "Das Entsperren mit Fingerabdruck geht nur, wenn du TwinLLM unter einer Adresse öffnest, die mit http://localhost beginnt.",
    unsupported:
      "Dieser Browser kann nicht mit dem Fingerabdruck entsperren. Nimm deine Passphrase.",
    leftBehind:
      "Dieser Browser kann nicht mit dem Fingerabdruck entsperren, deshalb wurde nichts eingerichtet. Den neuen TwinLLM-Passkey kannst du in deinem Passwortmanager löschen.",
    cancelled:
      "Es wurde kein Fingerabdruck gelesen. Versuch es noch einmal oder nimm deine Passphrase.",
    defaultName: (browser, mac) => `${browser} auf diesem ${mac ? "Mac" : "Computer"}`,
    refusals: {
      "passphrase-needed": "Gib zuerst deine Passphrase ein.",
      "wrong-passphrase": "Diese Passphrase hat deine Daten nicht entsperrt.",
      wait: "Zu viele Versuche. Warte einen Moment und versuch es noch einmal.",
      expired: "Das hat zu lange gedauert. Versuch es noch einmal.",
      none: "Dieses Entsperren ist nicht mehr eingerichtet. Nimm deine Passphrase.",
      "too-many": "Es gibt schon 10. Entferne zuerst einen.",
      exists: "Dieser Browser ist schon eingerichtet.",
      "not-opened": "Das hat deine Daten nicht entsperrt. Nimm deine Passphrase.",
      locked:
        "Deine Daten sind wieder gesperrt. Entsperre sie und versuch es noch einmal.",
      failed: "Etwas ist schiefgegangen. Versuch es noch einmal.",
    },
  },
};

const REFUSAL_CODES = Object.keys(UNLOCKER_COPY.en.refusals);

const isRefusalCode = (code: unknown): code is RefusalCode =>
  typeof code === "string" && REFUSAL_CODES.includes(code);

/** The refusal's code from a route's answer; anything else reads as a plain failure. */
export const refusalCodeOf = (body: unknown): RefusalCode => {
  const code =
    typeof body === "object" && body !== null ? Reflect.get(body, "code") : null;
  return isRefusalCode(code) ? code : "failed";
};

/** A name to start from, by what the browser says it is; Settings lets the person change it first. */
export const browserNameFrom = (userAgent: string): string =>
  /Edg\//.test(userAgent)
    ? "Edge"
    : /Firefox\//.test(userAgent)
      ? "Firefox"
      : /Chrom(e|ium)\//.test(userAgent)
        ? "Chrome"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : "Browser";

export const suggestedName = (words: Words, userAgent: string): string =>
  words.defaultName(browserNameFrom(userAgent), /Macintosh/.test(userAgent));

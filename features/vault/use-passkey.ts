"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { useCopy } from "@/infrastructure/locale/locale-provider";

import {
  askPasskey,
  createPasskey,
  insideAnApp,
  type CreatedPasskey,
  passkeysSupported,
  textOf,
} from "./passkey-browser";
import { refusalCodeOf, suggestedName, UNLOCKER_COPY } from "./unlocker-copy";

/** The steps of adding and using a fingerprint, shared by the lock screen, its setup page and Settings. */

const JSON_HEADERS = { "content-type": "application/json" };

type Reply = Readonly<{ ok: boolean; body: unknown }>;

const post = async (url: string, body: unknown): Promise<Reply> => {
  const response = await fetch(url, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
    credentials: "same-origin",
  });
  return { ok: response.ok, body: await response.json().catch(() => null) };
};

const textIn = (body: unknown, key: string): string => {
  const value =
    typeof body === "object" && body !== null ? Reflect.get(body, key) : undefined;
  return typeof value === "string" ? value : "";
};

const listIn = (body: unknown, key: string): readonly string[] => {
  const value =
    typeof body === "object" && body !== null ? Reflect.get(body, key) : undefined;
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
};

/** Null while the browser is asked; then whether a fingerprint can be offered. */
export const usePasskeySupport = (wanted: boolean): boolean | null => {
  const [supported, setSupported] = useState<boolean | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let shown = true;
    void passkeysSupported().then((answer) => {
      if (shown) setSupported(answer);
    });
    return () => {
      shown = false;
    };
  }, [wanted]);
  return wanted ? supported : false;
};

const NEVER_CHANGES = () => () => undefined;

/** True once the browser says this is an ordinary browser window, not an app's. */
export const useOrdinaryBrowser = (): boolean =>
  useSyncExternalStore(
    NEVER_CHANGES,
    () => !insideAnApp(navigator.userAgent),
    () => false,
  );

type Half = Readonly<{ passkey: CreatedPasskey; prfInput: string; name: string }>;

export type AddPhase = "idle" | "busy" | "passphrase" | "again";

export const useAddPasskey = (onAdded: () => void) => {
  const words = useCopy(UNLOCKER_COPY);
  const [phase, setPhase] = useState<AddPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [half, setHalf] = useState<Half | null>(null);

  const stop = (message: string, next: AddPhase = "idle") => {
    setError(message);
    setPhase(next);
    if (next !== "again") setHalf(null);
  };

  const save = async ({ passkey, name }: Half, prf: string) => {
    const saved = await post("/api/vault/unlockers", {
      kind: "passkey",
      name,
      ...passkey,
      prf,
    });
    if (!saved.ok) {
      return stop(`${words.refusals[refusalCodeOf(saved.body)]} ${words.leftover}`);
    }
    setHalf(null);
    setError(null);
    setPhase("idle");
    onAdded();
  };

  /** Some browsers give the secret only when the new passkey is used once. */
  const use = async (made: Half) => {
    const answer = await askPasskey(navigator.credentials, {
      // Only the secret is used; the new passkey was already checked, so this
      // challenge goes nowhere.
      challenge: textOf(crypto.getRandomValues(new Uint8Array(32))),
      prfInput: made.prfInput,
      credentialIds: [made.passkey.credentialId],
    });
    if (answer.kind === "answered") return save(made, answer.reply.prf);
    if (answer.kind === "unsupported")
      return stop(`${words.unsupported} ${words.leftover}`);
    setHalf(made);
    setPhase("again");
  };

  const guarded = async (run: () => Promise<void>) => {
    setPhase("busy");
    setError(null);
    try {
      await run();
    } catch {
      stop(words.refusals.failed);
    }
  };

  const start = (input: Readonly<{ name?: string; passphrase?: string }> = {}) =>
    guarded(async () => {
      const { passphrase } = input;
      const ready = await post("/api/vault/unlockers/begin", {
        kind: "passkey",
        ...(passphrase === undefined ? {} : { passphrase }),
      });
      if (!ready.ok) {
        const code = refusalCodeOf(ready.body);
        if (code === "passphrase-needed") {
          setPhase("passphrase");
          return;
        }
        const retype = passphrase !== undefined && code !== "locked";
        return stop(words.refusals[code], retype ? "passphrase" : "idle");
      }
      const typedName = input.name?.trim() ?? "";
      const name =
        typedName.length > 0 ? typedName : suggestedName(words, navigator.userAgent);
      const prfInput = textIn(ready.body, "prfInput");
      const made = await createPasskey(navigator.credentials, {
        challenge: textIn(ready.body, "challenge"),
        prfInput,
        known: listIn(ready.body, "known"),
        name,
      });
      switch (made.kind) {
        case "created": {
          const next = { passkey: made.passkey, prfInput, name };
          return made.prf === null ? use(next) : save(next, made.prf);
        }
        case "left-behind":
          return stop(`${words.unsupported} ${words.leftover}`);
        case "exists":
          return stop(words.refusals.exists);
        case "unsupported":
          return stop(words.unsupported);
        case "cancelled":
          return stop(words.notSetUp);
      }
    });

  const again = () => (half === null ? Promise.resolve() : guarded(() => use(half)));

  const reset = () => {
    setHalf(null);
    setError(null);
    setPhase("idle");
  };

  return { phase, error, start, again, reset };
};

/** The lock screen's button: null on success, else the sentence to show. */
export const useUnlockWithPasskey = (onOpened: () => void) => {
  const words = useCopy(UNLOCKER_COPY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unlock = async () => {
    setBusy(true);
    setError(null);
    try {
      const asked = await post("/api/vault/unlock/passkey/begin", {});
      if (!asked.ok) return setError(words.refusals[refusalCodeOf(asked.body)]);
      const answer = await askPasskey(navigator.credentials, {
        challenge: textIn(asked.body, "challenge"),
        prfInput: textIn(asked.body, "prfInput"),
        credentialIds: listIn(asked.body, "credentialIds"),
      });
      if (answer.kind !== "answered") {
        return setError(
          answer.kind === "unsupported" ? words.unsupported : words.cancelled,
        );
      }
      const opened = await post("/api/vault/unlock/passkey", answer.reply);
      if (!opened.ok) return setError(words.refusals[refusalCodeOf(opened.body)]);
      onOpened();
    } catch {
      setError(words.refusals.failed);
    } finally {
      setBusy(false);
    }
  };

  return { unlock, busy, error };
};

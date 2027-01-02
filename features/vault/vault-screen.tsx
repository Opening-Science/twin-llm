"use client";

import { type FormEvent, useEffect, useState } from "react";

import { htmlLang } from "@/infrastructure/locale/locale";
import { useCopy, useLocale } from "@/infrastructure/locale/locale-provider";
import { Button } from "@/infrastructure/ui-kit/button";
import { Card } from "@/infrastructure/ui-kit/card";
import { Field } from "@/infrastructure/ui-kit/field";
import { HoldToSubmit } from "@/infrastructure/ui-kit/hold-to-submit";

import { FingerprintOffer } from "./fingerprint-setup";
import { UNLOCKER_COPY } from "./unlocker-copy";
import { type PasskeyState, type TypeFirst } from "./unlocker-service";
import { usePasskeySupport, useUnlockWithPasskey } from "./use-passkey";
import { VAULT_COPY } from "./vault-copy";
import {
  clearReloadMark,
  errorFrom,
  freshAddress,
  type MarkStore,
  newPassphraseProblem,
  recoveryCodeIn,
  reloadIfUnlocked,
  stepAfterCode,
  unlockLead,
  VAULT_ROUTE,
  type VaultStep,
} from "./vault-screen-model";

/**
 * Shown in place of a personal page while the data is locked (#142): set a
 * passphrase (first run), unlock, or use the recovery code; after setup or
 * recovery, the new recovery code once. On load it asks the server whether
 * this browser is already unlocked, because the unlock cookie is
 * SameSite=Strict and is not sent when the page was reached from another
 * site (an OAuth return); a reload from here sends it. It reloads by itself
 * once at most (`mayReloadOnce`): if the page is still locked after that,
 * the form stays, whatever the reason.
 *
 * Using the recovery code replaces the passphrase and the recovery code for
 * good, so that form submits only through a completed press and hold (#350).
 */

const reload = () => window.location.replace(freshAddress(window.location.href));

/** This tab's sessionStorage, or null where the browser refuses it. */
const sessionStore = (): MarkStore | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

/** After the person unlocked, set up or recovered: reload, and allow one automatic reload again. */
const reloadAfterUnlock = () => {
  clearReloadMark(sessionStore());
  reload();
};

const LockGlyph = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    className="text-muted-foreground size-6"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

const post = async (
  url: string,
  body: Readonly<Record<string, string>>,
): Promise<Readonly<{ ok: boolean; body: unknown }>> => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    credentials: "same-origin",
  });
  return { ok: response.ok, body: await response.json().catch(() => null) };
};

const CodeStep = ({
  code,
  Heading,
  onContinue,
}: Readonly<{ code: string; Heading: "h1" | "h2"; onContinue: () => void }>) => {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <>
      <Heading className="text-xl">{VAULT_COPY.codeTitle}</Heading>
      <p className="text-muted-foreground text-sm leading-relaxed">
        {VAULT_COPY.codeLead}
      </p>
      <p
        className="bg-muted grid grid-cols-4 justify-items-center gap-x-2 gap-y-1 rounded-md px-3 py-3 font-mono text-base tracking-wider"
        aria-label={VAULT_COPY.codeLabel}
      >
        {code.split("-").map((group, index) => (
          <span key={`${index}-${group}`} className="whitespace-nowrap">
            {group}
          </span>
        ))}
      </p>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => {
            void navigator.clipboard
              ?.writeText(code)
              .then(() => setCopied(true))
              .catch(() => undefined);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
        />
        {VAULT_COPY.codeSaved}
      </label>
      <Button variant="primary" type="button" disabled={!saved} onClick={onContinue}>
        {VAULT_COPY.continue}
      </Button>
    </>
  );
};

/** The fingerprint button above the passphrase, where it is set up and can work. */
const FingerprintUnlock = () => {
  const words = useCopy(UNLOCKER_COPY);
  const locale = useLocale();
  const { unlock, busy, error } = useUnlockWithPasskey(reloadAfterUnlock);
  return (
    <div className="flex flex-col gap-2" lang={htmlLang(locale)}>
      <Button variant="primary" disabled={busy} onClick={() => void unlock()}>
        {busy ? words.waiting : words.unlock}
      </Button>
      <p role="alert" className="text-destructive text-sm empty:hidden">
        {error}
      </p>
      <p className="text-muted-foreground text-sm">{words.or}</p>
    </div>
  );
};

/** Why the fingerprint button is missing today. */
const TypeFirstNote = ({ why }: Readonly<{ why: TypeFirst }>) => {
  const words = useCopy(UNLOCKER_COPY);
  const locale = useLocale();
  return (
    <p className="text-sm leading-relaxed" lang={htmlLang(locale)}>
      {words.refusals[why]}
    </p>
  );
};

export const VaultScreen = ({
  initialStep,
  headingLevel = 1,
  fromAnotherSite = false,
  passkeyAddress = false,
  passkey = "none",
}: Readonly<{
  initialStep: VaultStep;
  headingLevel?: 1 | 2;
  /** Another site led to this page request, so the unlock cookie was not sent. */
  fromAnotherSite?: boolean;
  /** The page was opened at `localhost`, the one address a passkey works at. */
  passkeyAddress?: boolean;
  /** Whether a fingerprint can open this vault now, or why the passphrase comes first. */
  passkey?: PasskeyState;
}>) => {
  const Heading = headingLevel === 2 ? "h2" : "h1";
  const [step, setStep] = useState<VaultStep>(initialStep);
  const [passphrase, setPassphrase] = useState("");
  const [repeat, setRepeat] = useState("");
  const [code, setCode] = useState("");
  const [shownCode, setShownCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A refused try gives the hold button a fresh start, even one refused here.
  const [tries, setTries] = useState(0);
  const [recovered, setRecovered] = useState(false);
  const supported = usePasskeySupport(passkeyAddress);
  const offerUnlock = step === "unlock" && passkey === "ready" && supported === true;
  const typeFirst =
    step === "unlock" && (passkey === "restarted" || passkey === "two-weeks")
      ? passkey
      : null;

  useEffect(() => {
    // Once only: a page that is still locked after it keeps the form. React
    // runs this twice in development; the first run is over by its cleanup.
    let shown = true;
    void reloadIfUnlocked({
      status: () =>
        fetch("/api/vault/status", { credentials: "same-origin" }).then((response) =>
          response.json(),
        ),
      store: sessionStore(),
      fromAnotherSite,
      href: window.location.href,
      now: Date.now(),
      stillShown: () => shown,
      reload: (address) => window.location.replace(address),
    });
    return () => {
      shown = false;
    };
  }, [fromAnotherSite]);

  const goTo = (next: VaultStep) => {
    setStep(next);
    setPassphrase("");
    setRepeat("");
    setCode("");
    setError(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step === "code" || step === "fingerprint") return;
    const problem = step === "unlock" ? null : newPassphraseProblem(passphrase, repeat);
    if (problem !== null) {
      setError(problem);
      setTries((value) => value + 1);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await post(
        VAULT_ROUTE[step],
        step === "recover" ? { code, passphrase } : { passphrase },
      );
      setPassphrase("");
      setRepeat("");
      if (!result.ok) {
        setError(errorFrom(result.body));
        return;
      }
      const recoveryCode = recoveryCodeIn(result.body);
      if (recoveryCode !== null) {
        setShownCode(recoveryCode);
        setRecovered(step === "recover");
        setCode("");
        setStep("code");
        return;
      }
      reloadAfterUnlock();
    } catch {
      setError(VAULT_COPY.failed);
    } finally {
      setBusy(false);
    }
  };

  const title =
    step === "setup"
      ? VAULT_COPY.setupTitle
      : step === "recover"
        ? VAULT_COPY.recoverTitle
        : VAULT_COPY.unlockTitle;
  const lead =
    step === "setup"
      ? VAULT_COPY.setupLead
      : step === "recover"
        ? VAULT_COPY.recoverLead
        : unlockLead(offerUnlock);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col px-4 py-8">
      <Card padding="lg" className="flex flex-col gap-4">
        <LockGlyph />
        {step === "code" && shownCode !== null ? (
          <CodeStep
            code={shownCode}
            Heading={Heading}
            onContinue={() => {
              const next = stepAfterCode(supported);
              if (next === null) return reloadAfterUnlock();
              setShownCode(null);
              setStep(next);
            }}
          />
        ) : step === "fingerprint" ? (
          <FingerprintOffer
            Heading={Heading}
            afterRecovery={recovered}
            onDone={reloadAfterUnlock}
          />
        ) : (
          <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
            <Heading className="text-xl">{title}</Heading>
            <p className="text-muted-foreground text-sm leading-relaxed">{lead}</p>
            {offerUnlock ? <FingerprintUnlock /> : null}
            {typeFirst === null ? null : <TypeFirstNote why={typeFirst} />}
            {step === "recover" ? (
              <Field
                label={VAULT_COPY.codeLabel}
                name="code"
                autoComplete="off"
                spellCheck={false}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                required
              />
            ) : null}
            <Field
              label={
                step === "unlock"
                  ? VAULT_COPY.passphraseLabel
                  : VAULT_COPY.newPassphraseLabel
              }
              type="password"
              name="passphrase"
              autoComplete={step === "unlock" ? "current-password" : "new-password"}
              value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)}
              hint={step === "unlock" ? undefined : VAULT_COPY.passphraseHint}
              required
            />
            {step === "unlock" ? null : (
              <Field
                label={VAULT_COPY.repeatLabel}
                type="password"
                name="repeat"
                autoComplete="new-password"
                value={repeat}
                onChange={(event) => setRepeat(event.target.value)}
                required
              />
            )}
            <p role="alert" className="text-destructive min-h-5 text-sm">
              {error}
            </p>
            {step === "recover" ? (
              <HoldToSubmit
                key={tries}
                variant="primary"
                label={VAULT_COPY.recover}
                pendingLabel={VAULT_COPY.recovering}
                pending={busy}
              />
            ) : (
              <Button
                variant={offerUnlock ? "secondary" : "primary"}
                type="submit"
                disabled={busy}
              >
                {step === "setup" ? VAULT_COPY.setUp : VAULT_COPY.unlock}
              </Button>
            )}
            {step === "unlock" ? (
              <Button variant="ghost" type="button" onClick={() => goTo("recover")}>
                {VAULT_COPY.forgot}
              </Button>
            ) : null}
            {step === "recover" ? (
              <Button variant="ghost" type="button" onClick={() => goTo("unlock")}>
                {VAULT_COPY.backToUnlock}
              </Button>
            ) : null}
          </form>
        )}
      </Card>
    </div>
  );
};

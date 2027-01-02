"use client";

import { type FormEvent, useState } from "react";

import { htmlLang } from "@/infrastructure/locale/locale";
import { useCopy, useLocale } from "@/infrastructure/locale/locale-provider";
import { Button } from "@/infrastructure/ui-kit/button";
import { Field } from "@/infrastructure/ui-kit/field";

import { UNLOCKER_COPY } from "./unlocker-copy";
import { useAddPasskey } from "./use-passkey";

/**
 * Setting up the fingerprint unlock: the steps both places share (the page
 * after the recovery code, and Settings), and the page itself. The page can
 * always be left with "Not now"; nothing is set up unless the person asks.
 */

export const FingerprintSteps = ({
  adding,
  name,
  children,
}: Readonly<{
  adding: ReturnType<typeof useAddPasskey>;
  /** The name typed in Settings; the page after the recovery code has none. */
  name?: string;
  /** The first step's own buttons. */
  children: React.ReactNode;
}>) => {
  const words = useCopy(UNLOCKER_COPY);
  const [passphrase, setPassphrase] = useState("");
  const { phase, error } = adding;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = passphrase;
    setPassphrase("");
    void adding.start({ name, passphrase: typed });
  };

  return (
    <>
      {phase === "passphrase" ? (
        <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
          <p className="text-sm">{words.passphraseLead}</p>
          <Field
            label={words.passphraseLabel}
            type="password"
            name="passphrase"
            autoComplete="current-password"
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
            required
          />
          <Button variant="primary" type="submit" disabled={passphrase.length === 0}>
            {words.continue}
          </Button>
        </form>
      ) : phase === "again" ? (
        <>
          <p className="text-sm">{words.touchAgainLead}</p>
          <Button variant="primary" onClick={() => void adding.again()}>
            {words.touchAgain}
          </Button>
        </>
      ) : (
        children
      )}
      <p role="alert" className="text-destructive text-sm empty:hidden">
        {error}
      </p>
    </>
  );
};

export const FingerprintOffer = ({
  Heading,
  afterRecovery,
  onDone,
}: Readonly<{
  Heading: "h1" | "h2";
  /** The recovery code was just used, which removed earlier fingerprint unlocks. */
  afterRecovery: boolean;
  onDone: () => void;
}>) => {
  const words = useCopy(UNLOCKER_COPY);
  const locale = useLocale();
  const adding = useAddPasskey(onDone);
  const busy = adding.phase === "busy";
  return (
    <div className="flex flex-col gap-4" lang={htmlLang(locale)}>
      <Heading className="text-xl">{words.offerTitle}</Heading>
      <p className="text-sm leading-relaxed">{words.offerLead}</p>
      <p className="text-sm leading-relaxed">{words.offerTypeAgain}</p>
      {afterRecovery ? (
        <p className="text-sm leading-relaxed">{words.offerAfterRecovery}</p>
      ) : null}
      <p className="text-muted-foreground text-sm leading-relaxed">{words.offerNote}</p>
      <FingerprintSteps adding={adding}>
        <Button variant="primary" disabled={busy} onClick={() => void adding.start()}>
          {busy ? words.waiting : words.setUp}
        </Button>
      </FingerprintSteps>
      <Button variant="ghost" onClick={onDone}>
        {words.notNow}
      </Button>
    </div>
  );
};

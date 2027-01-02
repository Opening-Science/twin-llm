"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { formatDate } from "@/infrastructure/format-measure";
import { htmlLang } from "@/infrastructure/locale/locale";
import { useCopy, useLocale } from "@/infrastructure/locale/locale-provider";
import { Button } from "@/infrastructure/ui-kit/button";
import { Card } from "@/infrastructure/ui-kit/card";
import { ConfirmStep } from "@/infrastructure/ui-kit/confirm-step";
import { Field } from "@/infrastructure/ui-kit/field";

import { FingerprintSteps } from "./fingerprint-setup";
import { refusalCodeOf, suggestedName, UNLOCKER_COPY } from "./unlocker-copy";
import { type UnlockerView } from "./unlocker-service";
import { useAddPasskey, useOrdinaryBrowser, usePasskeySupport } from "./use-passkey";

/**
 * Settings · Fingerprint unlock: what opens this vault beside the passphrase,
 * each by its name, with Remove, and a way to add this browser. Shown in
 * personal mode only; at an address where a passkey cannot work it says so
 * and still lists and removes.
 */

const UnlockerRow = ({
  entry,
  onRemoved,
}: Readonly<{ entry: UnlockerView; onRemoved: () => void }>) => {
  const words = useCopy(UNLOCKER_COPY);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/vault/unlockers/${entry.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (response.ok) return onRemoved();
      const body: unknown = await response.json().catch(() => null);
      setError(words.refusals[refusalCodeOf(body)]);
    } catch {
      setError(words.refusals.failed);
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <li className="flex flex-col gap-2 px-1 py-3 sm:px-2">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium break-words">{entry.name}</p>
          <p className="text-muted-foreground mt-0.5 text-xs">
            {words.kind[entry.kind]} ·{" "}
            {words.added(formatDate(new Date(entry.createdAt)))}
          </p>
        </div>
        <Button
          ref={opener}
          size="sm"
          aria-label={words.removeLabel(entry.name)}
          disabled={asking}
          onClick={() => setAsking(true)}
        >
          {words.remove}
        </Button>
      </div>
      {asking ? (
        <ConfirmStep
          text={
            entry.kind === "passkey"
              ? `${words.removeQuestion(entry.name)} ${words.removeNote}`
              : words.removeQuestion(entry.name)
          }
          confirmLabel={words.remove}
          cancelLabel={words.keep}
          destroys
          busy={busy}
          returnFocus={opener}
          onConfirm={() => void remove()}
          onCancel={() => setAsking(false)}
        />
      ) : null}
      <p role="alert" className="text-destructive text-sm empty:hidden">
        {error}
      </p>
    </li>
  );
};

const AddUnlocker = ({
  first,
  onAdded,
}: Readonly<{ first: boolean; onAdded: () => void }>) => {
  const words = useCopy(UNLOCKER_COPY);
  const [name, setName] = useState<string | null>(null);
  const close = () => setName(null);
  const adding = useAddPasskey(() => {
    close();
    onAdded();
  });
  const busy = adding.phase === "busy";
  if (name === null) {
    return (
      <Button onClick={() => setName(suggestedName(words, navigator.userAgent))}>
        {first ? words.setUp : words.addAnother}
      </Button>
    );
  }
  return (
    <div className="flex max-w-sm flex-col gap-3">
      <p className="text-muted-foreground text-sm leading-relaxed">{words.offerNote}</p>
      <FingerprintSteps adding={adding} name={name}>
        <Field
          label={words.nameLabel}
          name="name"
          autoComplete="off"
          maxLength={30}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => void adding.start({ name })}
        >
          {busy ? words.waiting : words.setUp}
        </Button>
      </FingerprintSteps>
      <Button
        variant="ghost"
        onClick={() => {
          adding.reset();
          close();
        }}
      >
        {words.cancel}
      </Button>
    </div>
  );
};

export const UnlockerSettings = ({
  unlockers,
  addressWorks,
}: Readonly<{
  unlockers: readonly UnlockerView[];
  /** The page was opened at `localhost`, the one address a passkey works at. */
  addressWorks: boolean;
}>) => {
  const words = useCopy(UNLOCKER_COPY);
  const locale = useLocale();
  const router = useRouter();
  const supported = usePasskeySupport(addressWorks);
  const ordinaryBrowser = useOrdinaryBrowser();
  const refresh = () => router.refresh();
  return (
    <section
      aria-labelledby="settings-fingerprint"
      lang={htmlLang(locale)}
      className="mt-8"
    >
      <h3 id="settings-fingerprint" className="text-base font-medium">
        {words.sectionTitle}
      </h3>
      <p className="text-muted-foreground mt-1 max-w-2xl text-sm">{words.sectionLead}</p>
      <Card padding="sm" className="mt-3">
        {unlockers.length === 0 ? (
          <p className="px-1 py-3 text-sm sm:px-2">{words.none}</p>
        ) : (
          <ul className="divide-border divide-y">
            {unlockers.map((entry) => (
              <UnlockerRow key={entry.id} entry={entry} onRemoved={refresh} />
            ))}
          </ul>
        )}
      </Card>
      <div className="mt-3">
        {!addressWorks ? (
          ordinaryBrowser ? (
            <p className="text-muted-foreground text-sm">{words.wrongAddress}</p>
          ) : null
        ) : supported === false ? (
          <p className="text-muted-foreground text-sm">{words.unsupported}</p>
        ) : supported ? (
          <AddUnlocker
            first={!unlockers.some((entry) => entry.kind === "passkey")}
            onAdded={refresh}
          />
        ) : null}
      </div>
    </section>
  );
};

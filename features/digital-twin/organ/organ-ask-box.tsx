"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";

import { Button } from "@/infrastructure/ui-kit/button";
import { Card } from "@/infrastructure/ui-kit/card";
import { Field } from "@/infrastructure/ui-kit/field";

import { askedThreadHref, ORGAN_ASK_MAX, type OrganAsk } from "./organ-ask";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";

const COPY = ORGAN_PAGE_COPY;

/**
 * "Ask about what you see": one line for a question about the organ, which
 * opens a new chat with the text model. It says under the box that the model
 * reads the person's values and not the picture. A refusal (not signed in,
 * vault locked, no model reachable) is shown as the sentence the server gave.
 */
export const OrganAskBox = ({
  organ,
  subjectRef,
  loincs = [],
  waiting = false,
  onAsk,
}: Readonly<{
  /** The organ as the page names it, in lower case. */
  organ: string;
  /** The synthetic person whose values the page shows; null where it shows nobody's. */
  subjectRef: string | null;
  /** The LOINC codes of those values. */
  loincs?: readonly string[];
  /** The values are still being read: a question sent now would name nobody. */
  waiting?: boolean;
  onAsk: OrganAsk;
}>) => {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (busy || waiting) return;
    if (question.trim() === "") {
      setError(COPY.askEmpty);
      return;
    }
    setBusy(true);
    setError(null);
    // null: the call itself failed (offline, the server gone).
    const result = await onAsk({ question, organ, subjectRef, loincs }).catch(() => null);
    if (result === null) {
      setError(COPY.askFailed);
      setBusy(false);
      return;
    }
    if (result.ok) {
      // A full load of the new chat, which streams the answer as it arrives.
      window.location.assign(askedThreadHref(result.threadId));
      return;
    }
    setError(result.error);
    setBusy(false);
  };

  return (
    <Card as="section" className="flex flex-col gap-3">
      <h2 className="text-base font-medium">{COPY.ask}</h2>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          void send();
        }}
      >
        <Field
          label={COPY.askLabel(organ)}
          name="question"
          value={question}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            setQuestion(event.target.value)
          }
          maxLength={ORGAN_ASK_MAX}
          autoComplete="off"
          disabled={busy}
          hint={COPY.askHint}
          error={error ?? undefined}
        />
        <Button
          type="submit"
          variant="primary"
          className="self-start"
          disabled={busy || waiting}
        >
          {busy ? COPY.asking : waiting ? COPY.askWaiting : COPY.askSend}
        </Button>
      </form>
    </Card>
  );
};

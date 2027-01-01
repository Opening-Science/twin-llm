"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { hoursMinutes } from "@/infrastructure/charts/kit";
import { type AtlasId } from "@/packages/anatomy/manifest";

import { RecapCardBody } from "./recap-cards";
import { PICKED_PERSON_COPY } from "../picked-person";
import { RECAP_COPY as COPY } from "./recap-copy";
import { RecapCopyProvider } from "./recap-copy-context";
import { pictureCredit } from "./recap-credit";
import { recapLink } from "./recap-link";
import {
  type Recap,
  type RecapAccent,
  RECAP_PERIODS,
  type RecapPeriod,
  savedOf,
} from "./recap-model";
import {
  cardAnnouncement,
  FOCUSABLE,
  takesFocus,
  trappedFocus,
  trapScope,
} from "./recap-focus";
import { posterFor, shareTextOf } from "./recap-poster";
import { shareRoute } from "./recap-route";
import { RecapReceipt } from "./recap-receipt";
import { createPictureShare, recordPicture, savePicture } from "./recap-record";
import { shareChartOf } from "./recap-share-chart";
import {
  createCaptureWait,
  saveOutcome,
  saveStillWanted,
  showCard,
  type TwinPicture,
} from "./recap-twin-capture";
import {
  downloadPicture,
  type Poster,
  posterFile,
  routeImageUrl,
  shareCardFile,
  shareFileName,
} from "./recap-save";
import {
  advance,
  type CardClock,
  cardLength,
  flightCardLength,
  heldForTwin,
  isDue,
  progressOf,
  TWIN_WAIT_MS,
  type TwinState,
  waitsForTwin,
} from "./recap-timer";
import {
  CARD_MS,
  type Gesture,
  gestureOf,
  HOLD_MS,
  keyGesture,
  nextSpeed,
  type Speed,
  step,
} from "./recap-steps";

/**
 * Twin Recap's story player (#1018): full-screen 9:16 cards with a segmented
 * progress bar. Tap right for the next card and left for the one before,
 * hold to pause, swipe down or ✕ to close. Words stay 6 s, charts 9 s, the
 * globe its flight; the guess waits for an answer; a speed button plays at
 * 0.75×, 1× or 1.5×. With reduced motion nothing moves by itself.
 *
 * Every domain card has a Receipt: how its numbers were counted, the source
 * and coverage. On a wide screen the story stands in the middle, periods on
 * its left, the cards and the open card's receipt on its right.
 */

// A press on these is theirs, not a tap or swipe on the card; the twin's
// canvas keeps its own drag to turn the body.
const INTERACTIVE =
  "a, button, input, select, canvas, [role='group'], [role='dialog'], [tabindex]";

const usePrefersReduced = (): boolean => {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const onChange = () => setReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return reduced;
};

/** The kit's colour token for each accent, read live for the saved poster. */
const ACCENT_TOKEN: Readonly<Record<RecapAccent, string>> = {
  sleep: "--area-sleep",
  heart: "--area-heart",
  activity: "--area-activity",
  vitals: "--chart-1",
  none: "--foreground",
};

type Press = { x: number; y: number; timer: number; held: boolean };
type Saving = "idle" | "busy" | "done" | "copied" | "failed" | "notSaved" | "notShared";

export const RecapStory = ({
  recap,
  initialCard,
  closeHref,
  basePath,
  data = "synthetic",
  bodyUrl = null,
  noteOverride,
}: Readonly<{
  recap: Recap;
  initialCard?: string;
  closeHref: string;
  basePath: string;
  /**
   * Whose numbers these are: the demo's, the viewer's own, or a scan
   * subject's. Real numbers start hidden, so a saved or shared card carries
   * none unless the viewer shows them.
   */
  data?: "synthetic" | "own" | "subject";
  /** The person's own scan for the body views (personal mode); null keeps the demo body. */
  bodyUrl?: string | null;
  /** A line every card carries in place of the usual one, e.g. your own data on the demo body. */
  noteOverride?: string;
}>) => {
  const note =
    noteOverride ??
    (data === "own" ? COPY.own : data === "subject" ? COPY.subject : COPY.synthetic);
  // Saved cards and copied text carry the same line with TwinLLM before it.
  const footer =
    data === "own" || data === "subject" ? COPY.shareFooter : COPY.shareFooterSynthetic;
  // The closing card and the walking card always draw the demo body: on real
  // data they say so, and so does the poster saved from the closing card.
  const demoNote =
    data === "own"
      ? PICKED_PERSON_COPY.recap.onDemoBody
      : data === "subject"
        ? PICKED_PERSON_COPY.recap.subjectOnDemoBody
        : undefined;
  const posterFooter =
    data === "synthetic" ? footer : PICKED_PERSON_COPY.recap.posterFooterOnDemoBody;
  const router = useRouter();
  const reduced = usePrefersReduced();
  const sheetHeading = useId();
  const count = recap.cards.length;
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      recap.cards.findIndex((card) => card.id === initialCard),
    ),
  );
  const [held, setHeld] = useState(false);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const [answered, setAnswered] = useState(false);
  const [sheet, setSheet] = useState<"receipt" | "settings" | null>(null);
  const [hidden, setHidden] = useState(data !== "synthetic");
  const [saving, setSaving] = useState<Saving>("idle");
  const [landedAt, setLandedAt] = useState<number | null>(null);
  const [stillOnly, setStillOnly] = useState(false);
  const onGlobeStill = useCallback(() => setStillOnly(true), []);
  const [twin, setTwin] = useState<TwinState>("loading");
  const [twinWaitedOut, setTwinWaitedOut] = useState(false);
  const fill = useRef<HTMLSpanElement>(null);
  const cardElement = useRef<HTMLElement>(null);
  const press = useRef<Press | null>(null);
  // The closing card's twin, once it has finished its sweep (recap-twin-capture.ts).
  const [twinWait] = useState(createCaptureWait);
  // The organs the closing card's twin shows now, for the credit on its poster.
  const organsInPicture = useRef<AtlasId | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const sheetElement = useRef<HTMLElement>(null);

  // Focus goes to the card on open and when the person moves the story (or
  // when their focus was already in the card), never on an auto-advance; an
  // opening sheet takes it, and a closing one hands it back.
  const moveFocus = useRef(true);
  useEffect(() => {
    if (moveFocus.current) cardElement.current?.focus({ preventScroll: true });
  }, [index]);
  useEffect(() => {
    if (sheet) sheetElement.current?.focus({ preventScroll: true });
    else cardElement.current?.focus({ preventScroll: true });
  }, [sheet]);

  const trap = (event: KeyboardEvent): boolean => {
    const scope = trapScope(sheet ? sheetElement.current : null, root.current);
    if (event.key !== "Tab" || !scope) return false;
    const controls = [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (one) => one.offsetParent !== null,
    );
    const at = controls.indexOf(document.activeElement as HTMLElement);
    const next = trappedFocus(controls.length, at, event.shiftKey);
    if (next === null) return true;
    event.preventDefault();
    controls[next]?.focus();
    return true;
  };
  const trapRef = useRef(trap);
  useEffect(() => {
    trapRef.current = trap;
  });

  const onTwinCapture = useCallback(
    (twin: TwinPicture) => {
      organsInPicture.current = twin.organs ?? null;
      twinWait.set(twin);
    },
    [twinWait],
  );

  const card = recap.cards[index]!;
  // Which card is shown, for a Save that waits on its twin.
  const shownCardKey = useRef("");
  const setShownCard = useCallback((key: string) => {
    shownCardKey.current = key;
  }, []);
  // Recap closed (or the card changing): no card is shown until the next one says so.
  useEffect(
    () => showCard(setShownCard, `${recap.period}:${card.id}`),
    [recap.period, card.id, setShownCard],
  );
  const last = index === count - 1;

  const periodHref = useCallback(
    (period: RecapPeriod) => recapLink(basePath, { period }),
    [basePath],
  );

  const close = useCallback(() => router.push(closeHref), [router, closeHref]);

  const show = useCallback((next: number, byPerson = true) => {
    moveFocus.current = takesFocus(
      byPerson,
      cardElement.current?.contains(document.activeElement) ?? false,
    );
    setIndex(next);
    setLandedAt(null);
    setStillOnly(false);
    setTwin("loading");
    setTwinWaitedOut(false);
    setSaving("idle");
    setSheet(null);
    setAnswered(false);
  }, []);

  const go = useCallback(
    (gesture: Gesture, byPerson = true) => {
      if (gesture === "close") return close();
      show(step(index, count, gesture), byPerson);
    },
    [close, count, index, show],
  );

  // The address names the card, so a link or a reload opens on it.
  // The prototype's street map switch (?map=1) stays on as cards change.
  useEffect(() => {
    const link = recapLink(basePath, { period: recap.period, card: card.id });
    const streetMap = new URLSearchParams(window.location.search).get("map") === "1";
    window.history.replaceState(null, "", streetMap ? `${link}&map=1` : link);
  }, [basePath, recap.period, card.id]);

  // The timer fills the open segment, then the story moves on. Time on a
  // card survives a pause (recap-timer.ts); a new card starts from zero.
  const waiting =
    (card.timing === "guess" && !answered) || heldForTwin(card.kind, twin, twinWaitedOut);
  const holding = held || paused || sheet !== null;
  const stopped = reduced || holding || waiting || last;
  const clock = useRef<CardClock>({ index, elapsed: 0 });
  const onFlightDone = useCallback(() => setLandedAt(clock.current.elapsed), []);
  useEffect(() => {
    clock.current = advance(clock.current, index, 0, speed, false);
    const length =
      card.timing === "flight"
        ? flightCardLength(CARD_MS.flight, CARD_MS.text, landedAt, stillOnly)
        : cardLength(CARD_MS[card.timing], landedAt);
    const bar = fill.current;
    if (bar) bar.style.transform = `scaleX(${progressOf(clock.current, length)})`;
    if (stopped) return;
    let before = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      clock.current = advance(
        clock.current,
        index,
        now - before,
        speed,
        !document.hidden,
      );
      before = now;
      if (bar) bar.style.transform = `scaleX(${progressOf(clock.current, length)})`;
      if (isDue(clock.current, length)) go("next", false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [index, stopped, go, card.timing, speed, landedAt, stillOnly]);

  // The heart card's timer waits for its organs to draw, up to a cap, so a
  // cold load never moves on while only "Loading reference atlas…" shows.
  // Pause and taps work as on any card; the cap runs in real time.
  const twinPending = waitsForTwin(card.kind) && twin === "loading" && !twinWaitedOut;
  useEffect(() => {
    if (!twinPending) return;
    const timer = window.setTimeout(() => setTwinWaitedOut(true), TWIN_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [twinPending, index]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (trapRef.current(event)) return;
      if (event.target instanceof HTMLElement && event.target.closest("input, select"))
        return;
      if (sheet !== null && event.key === "Escape") {
        event.preventDefault();
        setSheet(null);
        return;
      }
      const gesture = keyGesture(event.key);
      if (gesture === "none") return;
      if (gesture === "pause") {
        if (event.target instanceof HTMLElement && event.target.closest("button, a"))
          return;
        event.preventDefault();
        setPaused((now) => !now);
        return;
      }
      event.preventDefault();
      go(gesture);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, sheet]);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || sheet !== null) return;
    if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return;
    const timer = window.setTimeout(() => {
      if (press.current) press.current.held = true;
      setHeld(true);
    }, HOLD_MS);
    press.current = { x: event.clientX, y: event.clientY, timer, held: false };
    // Keep the press on the card even when the finger slides off it mid-swipe.
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const started = press.current;
    press.current = null;
    if (!started) return;
    window.clearTimeout(started.timer);
    setHeld(false);
    const rect = event.currentTarget.getBoundingClientRect();
    go(
      gestureOf({
        dx: event.clientX - started.x,
        dy: event.clientY - started.y,
        held: started.held,
        x: event.clientX - rect.left,
        width: rect.width,
      }),
    );
  };

  const onPointerCancel = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
    setHeld(false);
  };

  // What Save and Copy text use: on a subject's recap, words that name no one.
  const saved = savedOf(card);
  const text = { ...shareTextOf(saved.share, hidden), footer };
  // A walk's card shares its route with the first and last 200 m cut, and
  // none at all when location is kept out of shares.
  const pictureOf = (element: HTMLElement): string | null => {
    if (card.kind !== "trail") return null;
    const route = shareRoute(card.route, card.locationInShares);
    return route === null ? null : routeImageUrl(route, getComputedStyle(element).color);
  };
  // The chart the card shows, drawn into its saved PNG (fixed labels only, never a name), with "Hide numbers" applied.
  const chart = shareChartOf(card, hidden, hoursMinutes);
  const fileName = shareFileName(saved.title, recap.period);

  // The closing card saves as a poster: its persona, your twin from the front, three numbers.
  const posterOf = (element: HTMLElement): Poster | null => {
    const style = getComputedStyle(element);
    const poster = posterFor(
      card,
      hidden,
      (accent: RecapAccent) =>
        style.getPropertyValue(ACCENT_TOKEN[accent]).trim() || style.color,
    );
    return poster ? { ...poster, footer: posterFooter } : null;
  };

  /** The poster credits what its picture shows: the organs, or the body. */
  const credited = (poster: Poster, picture: string | null): Poster =>
    picture === null
      ? poster
      : { ...poster, credit: pictureCredit(organsInPicture.current) };

  // What the ledger entry says of the picture: its kind, never a number or a name.
  const recordAs = (way: "save" | "share") => (bytes: number) =>
    recordPicture({
      picture: card.kind === "share" ? "poster" : "card",
      way,
      numbers: !hidden,
      route:
        card.kind === "trail" && shareRoute(card.route, card.locationInShares) !== null,
      otherPerson: data === "subject",
      bytes,
    });
  /** Nothing is saved unless its entry is written first. */
  const saveFile = async (draw: () => Promise<File | null>) => {
    const outcome = await saveOutcome(async () =>
      savePicture(await draw(), recordAs("save"), downloadPicture),
    );
    setSaving(outcome === "failed" ? "notSaved" : outcome);
  };

  const save = async () => {
    const element = cardElement.current;
    if (!element) return;
    setSaving("busy");
    const poster = posterOf(element);
    if (poster) {
      const startedOn = shownCardKey.current;
      const twin = await twinWait.next();
      // Left while waiting (another card, another period): no poster of it.
      if (!saveStillWanted(startedOn, shownCardKey.current)) {
        setSaving("idle");
        return;
      }
      await saveFile(async () => {
        const picture = twin?.() ?? null;
        return posterFile(element, credited(poster, picture), fileName, picture);
      });
      return;
    }
    await saveFile(async () =>
      shareCardFile(element, text, fileName, pictureOf(element), chart),
    );
  };

  // The phone's own share sheet with the picture; else the words, copied.
  // Safari shares only straight from the tap, so the picture is made when
  // the settings sheet opens and the tap shares it at once.
  const shareReady = useRef<File | null>(null);
  const [sharePicture] = useState(createPictureShare);
  const [preparing, setPreparing] = useState(false);
  useEffect(() => {
    shareReady.current = null;
    setPreparing(sheet === "settings");
    const element = cardElement.current;
    if (sheet !== "settings" || !element) return;
    let cancelled = false;
    const poster = posterOf(element);
    void (
      poster
        ? twinWait.next().then((capture) => {
            const picture = capture?.() ?? null;
            return posterFile(element, credited(poster, picture), fileName, picture);
          })
        : shareCardFile(element, text, fileName, pictureOf(element), chart)
    )
      .then((file) => {
        if (cancelled) return;
        shareReady.current = file;
        setPreparing(false);
        if (!file) setSaving("failed");
      })
      .catch(() => {
        if (cancelled) return;
        setPreparing(false);
        setSaving("failed");
      });
    return () => {
      cancelled = true;
    };
    // The picture follows the open card and the hide-numbers choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, index, hidden]);

  const share = () => {
    const file = shareReady.current;
    const words = [text.kicker, text.big, text.line, text.detail, footer]
      .filter(Boolean)
      .join("\n");
    const failed = () => setSaving("failed");
    if (file && navigator.canShare?.({ files: [file] })) {
      void sharePicture(file, recordAs("share"), (one) =>
        navigator.share({ files: [one], title: COPY.title }),
      ).then((result) => {
        if (result === "failed") failed();
        if (result === "again") setSaving("notShared");
        if (result === "shared" || result === "closed") setSaving("idle");
      });
      return;
    }
    if (!navigator.clipboard) return failed();
    navigator.clipboard.writeText(words).then(() => setSaving("copied"), failed);
  };

  return (
    <RecapCopyProvider viewer={recap.viewer}>
      <div
        ref={root}
        className="recap-root dark"
        role="dialog"
        aria-modal="true"
        aria-label={COPY.title}
      >
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {cardAnnouncement(card.title, index, count)}
        </p>
        <aside className="recap-side recap-side-periods">
          <p className="recap-side-title">{COPY.title}</p>
          <nav aria-label={COPY.periodsLabel} className="recap-side-list">
            {RECAP_PERIODS.map((period) => (
              <Link
                key={period}
                href={periodHref(period)}
                replace
                scroll={false}
                aria-current={period === recap.period ? "page" : undefined}
                className="recap-side-item"
              >
                {COPY.periodWord[period]}
              </Link>
            ))}
          </nav>
          <p className="recap-fine">{note}</p>
        </aside>

        <div className="recap-column">
          <article
            ref={cardElement}
            tabIndex={-1}
            className="recap-card"
            data-accent={card.accent}
            data-reduced={reduced || undefined}
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onPointerLeave={onPointerCancel}
          >
            <div className="recap-top">
              <div className="recap-segments" aria-hidden="true">
                {recap.cards.map((one, i) => (
                  <span
                    key={one.id}
                    className="recap-segment"
                    data-done={i < index || undefined}
                  >
                    {i === index ? (
                      <span ref={fill} className="recap-segment-fill" />
                    ) : null}
                  </span>
                ))}
              </div>
              <div className="recap-controls">
                <p className="recap-count">{`${index + 1} / ${count}`}</p>
                {reduced ? null : (
                  <button
                    type="button"
                    className="recap-icon-button"
                    aria-label={paused ? COPY.play : COPY.pause}
                    aria-pressed={paused}
                    onClick={() => setPaused((now) => !now)}
                  >
                    {paused ? "▶" : "❚❚"}
                  </button>
                )}
                <button
                  type="button"
                  className="recap-icon-button"
                  aria-label={COPY.settings}
                  aria-expanded={sheet === "settings"}
                  onClick={() =>
                    setSheet((now) => (now === "settings" ? null : "settings"))
                  }
                >
                  ⋯
                </button>
                <button
                  type="button"
                  className="recap-icon-button"
                  aria-label={COPY.close}
                  onClick={close}
                >
                  ✕
                </button>
              </div>
            </div>

            <div key={card.id} className="recap-body">
              <RecapCardBody
                card={card}
                period={recap.period}
                live
                reduced={reduced}
                periodHref={periodHref}
                note={note}
                demoNote={demoNote}
                onAnswer={() => setAnswered(true)}
                onReceipt={card.receipt ? () => setSheet("receipt") : undefined}
                onTwinCapture={onTwinCapture}
                bodyUrl={bodyUrl}
                onFlightDone={onFlightDone}
                onGlobeStill={onGlobeStill}
                onTwinState={setTwin}
                speed={speed}
                holding={holding}
                onJump={(id) => {
                  const target = recap.cards.findIndex((one) => one.id === id);
                  if (target >= 0) show(target);
                }}
              />
            </div>

            {sheet === "receipt" && card.receipt ? (
              <section
                ref={sheetElement}
                tabIndex={-1}
                className="recap-sheet"
                data-kind="receipt"
                role="dialog"
                aria-labelledby={sheetHeading}
              >
                <button
                  type="button"
                  className="recap-icon-button recap-sheet-close"
                  aria-label={COPY.receipt.close}
                  onClick={() => setSheet(null)}
                >
                  ✕
                </button>
                <RecapReceipt
                  title={card.title}
                  receipt={card.receipt}
                  headingId={sheetHeading}
                />
              </section>
            ) : null}

            {sheet === "settings" ? (
              <section
                ref={sheetElement}
                tabIndex={-1}
                className="recap-sheet"
                data-kind="settings"
                role="dialog"
                aria-labelledby={sheetHeading}
              >
                <button
                  type="button"
                  className="recap-icon-button recap-sheet-close"
                  aria-label={COPY.closeSettings}
                  onClick={() => setSheet(null)}
                >
                  ✕
                </button>
                <div className="recap-settings">
                  <h3 id={sheetHeading} className="recap-receipt-title">
                    {COPY.settings}
                  </h3>
                  <div className="recap-settings-row">
                    <span>{COPY.hideNote}</span>
                    <button
                      type="button"
                      className="recap-toggle"
                      aria-pressed={hidden}
                      onClick={() => setHidden((now) => !now)}
                    >
                      {COPY.hideNumbers}
                    </button>
                  </div>
                  {reduced ? null : (
                    <div className="recap-settings-row">
                      <span>{COPY.speedLabel}</span>
                      <button
                        type="button"
                        className="recap-toggle"
                        aria-label={COPY.speed(speed)}
                        onClick={() => setSpeed(nextSpeed)}
                      >
                        {`${speed}×`}
                      </button>
                    </div>
                  )}
                  <div className="recap-settings-row">
                    <span>{COPY.shareNote}</span>
                    <button
                      type="button"
                      className="recap-toggle"
                      onClick={share}
                      disabled={preparing}
                      aria-busy={preparing || undefined}
                    >
                      {preparing
                        ? COPY.preparing
                        : saving === "copied"
                          ? COPY.copied
                          : saving === "failed"
                            ? COPY.shareFailed
                            : saving === "notShared"
                              ? COPY.notShared
                              : COPY.shareCard}
                    </button>
                  </div>
                </div>
              </section>
            ) : null}

            <div className="recap-bottom">
              <button
                type="button"
                className="recap-nav-button"
                aria-label={COPY.back}
                disabled={index === 0}
                onClick={() => go("back")}
              >
                ‹
              </button>
              <button
                type="button"
                className="recap-save"
                onClick={save}
                disabled={saving === "busy"}
              >
                {saving === "busy"
                  ? COPY.saving
                  : saving === "done"
                    ? COPY.saveAgain
                    : saving === "notSaved"
                      ? COPY.notSaved
                      : COPY.save}
              </button>
              <button
                type="button"
                className="recap-nav-button"
                aria-label={COPY.next}
                disabled={last}
                onClick={() => go("next")}
              >
                ›
              </button>
            </div>
          </article>
        </div>

        <aside className="recap-side recap-side-cards">
          <p className="recap-side-title">{COPY.cardsLabel}</p>
          <ol className="recap-side-list">
            {recap.cards.map((one, i) => (
              <li key={one.id}>
                <button
                  type="button"
                  className="recap-side-item"
                  aria-current={i === index ? "step" : undefined}
                  onClick={() => show(i)}
                >
                  <span
                    className="recap-side-dot"
                    data-accent={one.accent}
                    aria-hidden="true"
                  />
                  {one.title}
                </button>
              </li>
            ))}
          </ol>
          {card.receipt ? (
            <div className="recap-side-receipt">
              <RecapReceipt title={card.title} receipt={card.receipt} />
            </div>
          ) : null}
        </aside>
      </div>
    </RecapCopyProvider>
  );
};

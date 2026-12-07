"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { RecapCardBody } from "./recap-cards";
import { RECAP_COPY as COPY } from "./recap-copy";
import { type Recap, RECAP_PERIODS, type RecapPeriod } from "./recap-model";
import { saveShareCard, shareFileName } from "./recap-save";
import {
  CARD_MS,
  type Gesture,
  gestureOf,
  HOLD_MS,
  keyGesture,
  step,
} from "./recap-steps";

/**
 * Twin Recap's story player (#1018): full-screen 9:16 cards with a segmented
 * progress bar. Tap right for the next card and left for the one before,
 * hold to pause, swipe down or ✕ to close; a card moves on by itself after
 * seven seconds. With reduced motion nothing moves by itself: no timer, no
 * transitions, objects stay still. On a wide screen the story stands in the
 * middle, the periods on its left and the list of cards on its right.
 */

const INTERACTIVE = "a, button, input, select, [role='group'], [tabindex]";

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

type Press = { x: number; y: number; timer: number; held: boolean };

export const RecapStory = ({
  recap,
  initialCard,
  closeHref,
  basePath,
}: Readonly<{
  recap: Recap;
  initialCard?: string;
  closeHref: string;
  basePath: string;
}>) => {
  const router = useRouter();
  const reduced = usePrefersReduced();
  const count = recap.cards.length;
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      recap.cards.findIndex((card) => card.id === initialCard),
    ),
  );
  const [held, setHeld] = useState(false);
  const [paused, setPaused] = useState(false);
  const [saving, setSaving] = useState<"idle" | "busy" | "done">("idle");
  const fill = useRef<HTMLSpanElement>(null);
  const cardElement = useRef<HTMLElement>(null);
  const press = useRef<Press | null>(null);
  const card = recap.cards[index]!;
  const last = index === count - 1;

  const periodHref = useCallback(
    (period: RecapPeriod) => `${basePath}?period=${period}`,
    [basePath],
  );

  const close = useCallback(() => router.push(closeHref), [router, closeHref]);

  const go = useCallback(
    (gesture: Gesture) => {
      if (gesture === "close") return close();
      setIndex((current) => step(current, count, gesture));
      setSaving("idle");
    },
    [close, count],
  );

  // The address names the card, so a link or a reload opens on it.
  useEffect(() => {
    window.history.replaceState(
      null,
      "",
      `${basePath}?period=${recap.period}&card=${card.id}`,
    );
  }, [basePath, recap.period, card.id]);

  // The timer: the open segment fills over seven seconds, then the story moves on.
  const stopped = reduced || held || paused || last;
  useEffect(() => {
    const bar = fill.current;
    if (bar) bar.style.transform = "scaleX(0)";
    if (stopped) return;
    let elapsed = 0;
    let before = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      if (!document.hidden) elapsed += now - before;
      before = now;
      if (bar) bar.style.transform = `scaleX(${Math.min(1, elapsed / CARD_MS)})`;
      if (elapsed >= CARD_MS) go("next");
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [index, stopped, go]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest("input, select"))
        return;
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
  }, [go]);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return;
    const timer = window.setTimeout(() => {
      if (press.current) press.current.held = true;
      setHeld(true);
    }, HOLD_MS);
    press.current = { x: event.clientX, y: event.clientY, timer, held: false };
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

  const save = async () => {
    if (!cardElement.current) return;
    setSaving("busy");
    const ok = await saveShareCard(
      cardElement.current,
      card.share,
      shareFileName(card.title, recap.period),
    );
    setSaving(ok ? "done" : "idle");
  };

  return (
    <div
      className="recap-root dark"
      role="dialog"
      aria-modal="true"
      aria-label={COPY.title}
    >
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
        <p className="recap-fine">{COPY.synthetic}</p>
      </aside>

      <div className="recap-column">
        <article
          ref={cardElement}
          className="recap-card"
          data-stage={card.stage}
          data-reduced={reduced || undefined}
          aria-roledescription="card"
          aria-label={`${card.title}, ${index + 1} of ${count}`}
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
                aria-label={COPY.close}
                onClick={close}
              >
                ✕
              </button>
            </div>
          </div>

          <div key={card.id} className="recap-body" aria-live="polite">
            <RecapCardBody
              card={card}
              period={recap.period}
              live
              reduced={reduced}
              periodHref={periodHref}
            />
          </div>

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
                onClick={() => {
                  setIndex(i);
                  setSaving("idle");
                }}
              >
                <span
                  className="recap-side-dot"
                  data-stage={one.stage}
                  aria-hidden="true"
                />
                {one.title}
              </button>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
};

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import type { TwinFocusOrgan } from "@/packages/anatomy/twin-focus";
import type { HealthMap, MapLink, MapView } from "@/packages/health-map/shape";

import {
  ACCEPT_WORDS,
  confidenceWords,
  decided,
  DISMISS_WORDS,
  type Decisions,
  HEALTH_MAP_LINE,
  HEALTH_MAP_TITLE,
  HIDE_MAP_WORDS,
  KIND_WORDS,
  type LinkNext,
  meaningOf,
  NEXT_LABEL,
  nextWords,
  SEE_MAP_WORDS,
  SUGGESTED_WORDS,
  sizeWords,
  lineStyle,
  linkDateWords,
  linkKindWords,
  linkTitle,
  rowSentence,
  SYNTHETIC_NOTE,
  MAP_VIEWS_IN_ORDER,
  NO_DECISIONS,
  PAGE_ONLY_NOTE,
  screenView,
  sourceHref,
  UNDO_WORDS,
  VIEW_LABELS,
  viewHref,
} from "./map-screen-model";
import { AnswerFirst } from "./answer-first";
import { addedWords } from "./daily-questions";
import { RING_PHONE, ringDrawing, shortAmount } from "./drawing";
import { ARROW_WORDS, MapDrawing } from "./map-drawing";
import type { DailyQuestion } from "./daily-questions";

/**
 * `/health-map` (docs/health-map.md): a row of views, a few dots with the
 * lines between them, and the same links as a plain list beside the drawing
 * (below it on a phone). The list is the way in for the keyboard and a
 * screen reader; a line in the drawing is a shortcut to the same row. The
 * open row shows where the link comes from, its dates and how sure it is, and
 * for a suggested link Accept and Dismiss, which hold on this page only.
 */

const Line = ({ style }: Readonly<{ style: ReturnType<typeof lineStyle> }>) => (
  <span aria-hidden="true" className="health-map-swatch" data-style={style} />
);

export const HealthMapScreen = ({
  map,
  initialView,
  organ,
  initialQuestion,
}: Readonly<{
  map: HealthMap;
  initialView: MapView;
  organ: TwinFocusOrgan | null;
  initialQuestion: DailyQuestion;
}>) => {
  const router = useRouter();
  const listId = useId();
  const [view, setView] = useState<MapView>(initialView);
  const [decisions, setDecisions] = useState<Decisions>(NO_DECISIONS);
  const [said, setSaid] = useState("");
  /** The link just dismissed, and the view it was in, until the next one. */
  const [undo, setUndo] = useState<Readonly<{ link: MapLink; view: MapView }> | null>(
    null,
  );
  // The button just pressed may be gone after it; the focus goes where the
  // person would look next, and the browser scrolls it into sight.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (focusNext.current === null) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  });
  const rowId = (link: MapLink) => `${listId}-${link.id}`;
  const undoId = `${listId}-undo`;
  const [question, setQuestion] = useState<DailyQuestion>(initialQuestion);
  const [showMap, setShowMap] = useState(false);

  const address = (next: { view?: MapView; question?: DailyQuestion }) =>
    `${viewHref(next.view ?? view, organ)}&q=${(next.question ?? question).id}`;

  const shown = screenView(map, view, organ);
  const links = decided(shown.links, decisions);
  const drawing = ringDrawing(shown.dots, links);
  const phoneDrawing = ringDrawing(shown.dots, links, RING_PHONE);
  // No row opens by itself: the list is a way in, the answer above is the reading.
  const [picked, setPicked] = useState<string | null>(null);
  const selected = links.find((link) => link.id === picked) ?? null;

  const choose = (next: MapView) => {
    setView(next);
    setPicked(null);
    router.replace(address({ view: next }), { scroll: false });
  };

  const pick = (link: MapLink, focusRow: boolean) => {
    setPicked((was) => (was === link.id && !focusRow ? null : link.id));
    if (!focusRow) return;
    // An open row changes nothing on the page, so no effect follows: focus it now.
    if (picked === link.id) document.getElementById(rowId(link))?.focus();
    else focusNext.current = rowId(link);
  };

  const accept = (link: MapLink) => {
    setDecisions((was) => ({ ...was, accepted: new Set([...was.accepted, link.id]) }));
    focusNext.current = rowId(link);
    setSaid(`Accepted on this page: ${linkTitle(link, shown.dots)}.`);
  };

  const dismiss = (link: MapLink) => {
    setDecisions((was) => ({ ...was, dismissed: new Set([...was.dismissed, link.id]) }));
    setUndo({ link, view });
    setPicked(null);
    focusNext.current = undoId;
    setSaid(`Dismissed on this page: ${linkTitle(link, shown.dots)}.`);
  };

  const restore = ({ link, view: from }: Readonly<{ link: MapLink; view: MapView }>) => {
    if (from !== view) choose(from);
    setDecisions((was) => ({
      ...was,
      dismissed: new Set([...was.dismissed].filter((id) => id !== link.id)),
    }));
    setUndo(null);
    setPicked(link.id);
    focusNext.current = rowId(link);
    setSaid(`Back on the page: ${linkTitle(link, map.dots)}.`);
  };

  return (
    <div className="page-wide page-stack">
      <header className="flex flex-col gap-2">
        <h1 className="text-display">{HEALTH_MAP_TITLE}</h1>
        <p className="text-muted-foreground max-w-prose leading-relaxed">
          {HEALTH_MAP_LINE}
        </p>
        <p className="text-interface">{SYNTHETIC_NOTE}</p>
      </header>

      <AnswerFirst
        map={{ ...map, links: decided(map.links, decisions) }}
        question={question}
        onQuestion={(next) => {
          setQuestion(next);
          router.replace(address({ question: next }), { scroll: false });
        }}
      />

      <section aria-labelledby={`${listId}-all`} className="health-map surface">
        <div className="health-map-views">
          <h2 id={`${listId}-all`} className="text-section">
            All links
          </h2>
          <div role="group" aria-label="Views" className="segmented">
            {MAP_VIEWS_IN_ORDER.map((each) => (
              <button
                key={each}
                type="button"
                aria-pressed={each === view}
                onClick={() => choose(each)}
                className="segmented-item health-map-view"
              >
                {VIEW_LABELS[each]}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-expanded={showMap}
            aria-controls={`${listId}-drawing`}
            onClick={() => setShowMap((was) => !was)}
            className="health-map-action"
          >
            {showMap ? HIDE_MAP_WORDS : SEE_MAP_WORDS}
          </button>
        </div>

        <div className="health-map-body" data-map={showMap ? "" : undefined}>
          {/* The drawing, on request; the list says the same for keyboard and screen reader. */}
          <div id={`${listId}-drawing`} hidden={!showMap}>
            <MapDrawing
              drawing={drawing}
              on={new Set(selected === null ? [] : [selected.id])}
              organ={organ}
              backed
              onPick={(link) => pick(link, true)}
              className="health-map-drawing max-lg:hidden"
              label={`${VIEW_LABELS[view]}: ${String(drawing.dots.length)} dots and ${String(links.length)} links, listed with the drawing`}
            />
            <MapDrawing
              drawing={phoneDrawing}
              on={new Set(selected === null ? [] : [selected.id])}
              organ={organ}
              backed
              onPick={(link) => pick(link, true)}
              className="health-map-drawing lg:hidden"
              label={`${VIEW_LABELS[view]}: ${String(drawing.dots.length)} dots and ${String(links.length)} links, listed with the drawing`}
            />
            {drawing.links.some((each) => each.arrow) ? (
              <p className="text-muted-foreground text-caption px-4 pb-4 text-center text-balance">
                {ARROW_WORDS}
              </p>
            ) : null}
          </div>

          <div className="health-map-list">
            {undo === null ? null : (
              <p className="health-map-undo">
                <span>Dismissed: {linkTitle(undo.link, map.dots)}</span>
                <button
                  id={undoId}
                  type="button"
                  className="chip"
                  onClick={() => restore(undo)}
                >
                  {UNDO_WORDS}
                </button>
              </p>
            )}
            <ul className="health-map-rows">
              {links.map((link) => {
                const on = link.id === selected?.id;
                return (
                  <li
                    key={link.id}
                    className="health-map-row"
                    data-on={on ? "" : undefined}
                  >
                    <button
                      id={rowId(link)}
                      type="button"
                      aria-expanded={on}
                      aria-controls={`${listId}-${link.id}-more`}
                      onClick={() => pick(link, false)}
                      className="health-map-row-button"
                    >
                      <Line style={lineStyle(link)} />
                      <span className="min-w-0 leading-snug">
                        <span className="block">{rowSentence(link)}</span>
                        {link.accepted ? null : (
                          <span className="health-map-tag mt-1">{SUGGESTED_WORDS}</span>
                        )}
                      </span>
                      <span className="health-map-row-amount">
                        {shortAmount(link) ?? ""}
                      </span>
                      <span className="sr-only">, {linkKindWords(link)}</span>
                    </button>
                    <div
                      id={`${listId}-${link.id}-more`}
                      hidden={!on}
                      className="health-map-more"
                    >
                      <p className="text-muted-foreground text-xs">
                        {[
                          // The row above already says when it is only suggested.
                          KIND_WORDS[link.kind],
                          ...[link.from, link.to].map((id) => {
                            const dot = shown.dots.find((each) => each.id === id);
                            return dot === undefined ? null : addedWords(dot);
                          }),
                        ]
                          .filter((part) => part !== null)
                          .join(" · ")}
                      </p>
                      {link.text.trim() === rowSentence(link) ? null : (
                        <p>{link.text.trim().slice(rowSentence(link).length).trim()}</p>
                      )}
                      <p className="text-xs">{sizeWords(meaningOf(link), link.kind)}</p>
                      {meaningOf(link).next === null ? null : (
                        <p className="text-xs">
                          {NEXT_LABEL}: {nextWords(meaningOf(link).next as LinkNext)}
                        </p>
                      )}
                      <p className="text-muted-foreground text-xs">
                        {confidenceWords(link)}
                      </p>
                      <dl className="health-map-facts">
                        <div>
                          <dt>Where it comes from</dt>
                          <dd>
                            <ul>
                              {link.sources.map((source) => {
                                const href = sourceHref(source.ref);
                                return (
                                  <li key={source.ref}>
                                    {href === null ? (
                                      source.label
                                    ) : (
                                      <a href={href} target="_blank" rel="noreferrer">
                                        {source.label}
                                      </a>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          </dd>
                        </div>
                        <div>
                          <dt>Dates</dt>
                          <dd>{linkDateWords(link)}</dd>
                        </div>
                        {link.suggestedBy === null ? null : (
                          <div>
                            <dt>Suggested by</dt>
                            <dd>{link.suggestedBy}</dd>
                          </div>
                        )}
                      </dl>
                      {link.accepted ? null : (
                        <div className="flex flex-col gap-2">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              className="health-map-action health-map-accept"
                              onClick={() => accept(link)}
                            >
                              {ACCEPT_WORDS}
                            </button>
                            <button
                              type="button"
                              className="health-map-action"
                              onClick={() => dismiss(link)}
                            >
                              {DISMISS_WORDS}
                            </button>
                          </div>
                          <p className="text-muted-foreground text-xs">
                            {PAGE_ONLY_NOTE}
                          </p>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {shown.leftOut > 0 ? (
              <p className="text-muted-foreground px-2 pt-2 text-xs">
                {String(shown.leftOut)} more {shown.leftOut === 1 ? "dot" : "dots"} in
                this view, left out to keep it readable.
              </p>
            ) : null}
          </div>
        </div>
        <p role="status" aria-live="polite" className="sr-only">
          {said}
        </p>
      </section>
    </div>
  );
};

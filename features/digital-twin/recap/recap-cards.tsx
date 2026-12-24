"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";

import {
  ComparisonPair,
  Consistency,
  Hypnogram,
  hoursMinutes,
  Sparkline,
  WeeklyBars,
} from "@/infrastructure/charts/kit";

import { formatNumber } from "@/infrastructure/format-measure";

import { RECAP_COPY as COPY } from "./recap-copy";
import { useRecapCopy } from "./recap-copy-context";
import {
  type NextStep,
  type RecapCard,
  type RecapCardKind,
  RECAP_PERIODS,
  type RecapPeriod,
} from "./recap-model";
import { RecapGlobe } from "./recap-objects";
import { countedText } from "./recap-motion";
import { type TwinState, twinStateOf } from "./recap-timer";
import { RecapTwin } from "./recap-twin";
import { type TwinCapture } from "../kiosk/kiosk-twin";

/**
 * What each Twin Recap card shows (#1018): a kicker, one bold message, and
 * a hero in the middle third (a Blender object, a big kit chart or a big
 * number), so no card is a headline over empty space. Charts sit on a dark
 * plate so the kit's colours read on any stage. Copy and numbers arrive
 * worked out from the model; nothing is computed here.
 */

type CardProps = Readonly<{
  card: RecapCard;
  period: RecapPeriod;
  /** The card is the one on screen. */
  live: boolean;
  reduced: boolean;
  periodHref: (period: RecapPeriod) => string;
  /** The guess card was answered: the story may move on. */
  onAnswer?: () => void;
  /** Opens this card's receipt. */
  onReceipt?: () => void;
  /** Jumps to another card, from a next step's "from Sleep". */
  onJump?: (id: RecapCardKind) => void;
  /** The globe's flight has landed. */
  onFlightDone?: () => void;
  /** The globe cannot fly here (no GLB, no WebGL): only its still shows. */
  onGlobeStill?: () => void;
  /** Playback speed, so the flight keeps pace with the story. */
  speed?: number;
  /** The story is held (paused, pressed or a sheet open): the flight waits too. */
  holding?: boolean;
  /** The small print on the opening and closing cards: synthetic or personal data. */
  note?: string;
  /**
   * The line for cards that always draw the demo body (the closing card, the
   * walking and running card), on real data; the usual note otherwise.
   */
  demoNote?: string;
  /** The closing card's twin, for the saved PNG. */
  onTwinCapture?: (capture: TwinCapture | null) => void;
  /** The person's own scan for the body views (personal mode); null keeps the demo body. */
  bodyUrl?: string | null;
  /** The heart card's organs have drawn, or cannot: its timer waits for this. */
  onTwinState?: (state: TwinState) => void;
}>;

const Kicker = ({ children }: Readonly<{ children: string }>) => (
  <p className="recap-kicker">{children}</p>
);

const Big = ({ children }: Readonly<{ children: string }>) => (
  <h2 className="recap-big">{children}</h2>
);

/**
 * A big line whose numbers count up (the headline's count-up, for words
 * with units), for a card with no other motion. Screen readers get the
 * final words at once; reduced motion shows them as they are.
 */
const CountUpBig = ({ text, reduced }: Readonly<{ text: string; reduced: boolean }>) => {
  const [t, setT] = useState(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 900);
      setT(progress);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [text, reduced]);
  return (
    <h2 className="recap-big">
      <span aria-hidden="true">{reduced ? text : countedText(text, t)}</span>
      <span className="sr-only">{text}</span>
    </h2>
  );
};

/** A list item's entrance, one after another (the cards' own reveal steps). */
const revealAt = (index: number): string => `recap-reveal-${Math.min(index + 1, 3)}`;

const Line = ({ children }: Readonly<{ children: string }>) => (
  <p className="recap-line">{children}</p>
);

const Plate = ({ children }: Readonly<{ children: ReactNode }>) => (
  <div className="recap-plate">{children}</div>
);

/** The middle third: whatever carries the card, centred in the room it has. */
const Hero = ({ children }: Readonly<{ children: ReactNode }>) => (
  <div className="recap-hero">{children}</div>
);

const HowLink = ({ onReceipt }: Readonly<{ onReceipt?: () => void }>) =>
  onReceipt ? (
    <button type="button" className="recap-how" onClick={onReceipt}>
      {COPY.howWeGotThis}
      <span aria-hidden="true"> ›</span>
    </button>
  ) : null;

/** The giant number counts up to its value, unless motion is reduced. */
const CountUp = ({ value, reduced }: Readonly<{ value: number; reduced: boolean }>) => {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (reduced) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 900);
      setShown(Math.round(value * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);
  return (
    <p className="recap-giant">
      <span aria-hidden="true">{reduced ? value : shown}</span>
      <span className="sr-only">{value}</span>
    </p>
  );
};

const STEP_ICON: Readonly<Record<NextStep["icon"], ReactNode>> = {
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  walk: (
    <>
      <circle cx="13" cy="4.5" r="1.8" />
      <path d="m9 21 2.5-6.5L14 17v4M8 11l3-3.5 3.5 2.5 2.5 3M11 8l-1 6" />
    </>
  ),
  plate: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4.5" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
    </>
  ),
};

const Guess = ({
  card,
  onAnswer,
}: Readonly<{ card: Extract<RecapCard, { kind: "guess" }>; onAnswer?: () => void }>) => {
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <>
      <Kicker>{card.title}</Kicker>
      <h2 className="recap-question">{card.question}</h2>
      <Line>
        {chosen === null
          ? COPY.guessPrompt
          : chosen === card.answer
            ? COPY.guessRight
            : COPY.guessWrong}
      </Line>
      <Hero>
        <div className="recap-guess" role="group" aria-label={card.question}>
          {card.options.map((option, index) => (
            <button
              key={option.label}
              type="button"
              className="recap-guess-option"
              aria-pressed={chosen === index}
              data-answer={chosen !== null && index === card.answer ? true : undefined}
              disabled={chosen !== null}
              onClick={() => {
                setChosen(index);
                onAnswer?.();
              }}
            >
              <span>{option.label}</span>
              {chosen !== null ? (
                <span className="recap-guess-reveal">{option.reveal}</span>
              ) : null}
            </button>
          ))}
        </div>
      </Hero>
      {chosen !== null ? <Line>{card.share.line}</Line> : null}
    </>
  );
};

/** How long the demo body plays each clip on the Walking and running card. */
export const PACE_CLIP_MS = 6000;

/** The clip on screen: each in turn for PACE_CLIP_MS at the story's speed, held while it is held. */
const usePaceClip = (
  clips: readonly ("walk" | "run")[],
  live: boolean,
  holding: boolean,
  speed: number,
): "walk" | "run" | null => {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!live || holding || clips.length < 2) return;
    const tick = 200;
    const timer = window.setInterval(() => setElapsed((ms) => ms + tick * speed), tick);
    return () => window.clearInterval(timer);
  }, [live, holding, speed, clips.length]);
  if (!live) return null;
  return clips[Math.min(clips.length - 1, Math.floor(elapsed / PACE_CLIP_MS))] ?? null;
};

const Pace = ({
  card,
  live,
  reduced,
  holding,
  speed,
  onReceipt,
  demoNote,
}: Readonly<{
  card: Extract<RecapCard, { kind: "pace" }>;
  live: boolean;
  reduced: boolean;
  holding: boolean;
  speed: number;
  onReceipt?: () => void;
  /** This card always draws the demo body: said so on real data. */
  demoNote?: string;
}>) => {
  const copy = useRecapCopy();
  const clip = usePaceClip(card.clips, live, holding, speed);
  const speeds = [
    ...(card.walk === null
      ? []
      : [{ kind: "walk" as const, label: copy.paceWalking, pace: card.walk }]),
    ...(card.run === null
      ? []
      : [{ kind: "run" as const, label: copy.paceRunning, pace: card.run }]),
  ];
  return (
    <>
      <Kicker>{card.title}</Kicker>
      <Line>{card.sentence}</Line>
      <Hero>
        <RecapTwin
          live={live}
          reduced={reduced}
          view="body"
          size="small"
          clip={clip}
          label={clip === null ? undefined : copy.paceObject(clip)}
        />
        <dl className="recap-stats" data-count={speeds.length}>
          {speeds.map((one) => (
            <div key={one.kind} data-accent="activity">
              <dt>{one.label}</dt>
              <dd>{copy.kmh(formatNumber(one.pace.kmh, 1))}</dd>
              <dt>{copy.paceCount(one.pace.count, one.kind)}</dt>
            </div>
          ))}
        </dl>
      </Hero>
      <p className="recap-fine">{copy.paceNote}</p>
      {demoNote ? <p className="recap-fine">{demoNote}</p> : null}
      <HowLink onReceipt={onReceipt} />
    </>
  );
};

export const RecapCardBody = ({
  card,
  period,
  live,
  reduced,
  periodHref,
  onAnswer,
  onReceipt,
  onJump,
  onTwinCapture,
  onFlightDone,
  onGlobeStill,
  onTwinState,
  speed = 1,
  holding = false,
  note = COPY.synthetic,
  demoNote,
  bodyUrl = null,
}: CardProps) => {
  // Words about the person this recap is about; the rest are the same on every recap.
  const copy = useRecapCopy();
  switch (card.kind) {
    case "intro":
      return (
        <>
          <Kicker>{card.dates}</Kicker>
          <h2 className="recap-title">
            {COPY.title}
            <span className="recap-title-period">{COPY.periodWord[period]}</span>
          </h2>
          <Hero>
            <RecapTwin
              live={live}
              reduced={reduced}
              view="body"
              sweep="down"
              bodyUrl={bodyUrl}
            />
            <p className="recap-line">{copy.introLine(COPY.periodWord[period])}</p>
          </Hero>
          <nav aria-label={COPY.periodsLabel} className="recap-chips">
            {RECAP_PERIODS.map((one) => (
              <Link
                key={one}
                href={periodHref(one)}
                replace
                scroll={false}
                aria-current={one === period ? "page" : undefined}
                className="recap-chip"
              >
                {COPY.periodChip[one]}
              </Link>
            ))}
          </nav>
          <p className="recap-fine">{note}</p>
        </>
      );
    case "headline":
      return (
        <>
          <Kicker>{card.share.kicker}</Kicker>
          <Hero>
            {card.count ? (
              <>
                <CountUp value={card.count.value} reduced={reduced} />
                <p className="recap-giant-rest recap-reveal-2">{card.count.rest}</p>
                {card.nights.length > 0 ? (
                  <ol className="recap-dots recap-reveal-2" aria-hidden="true">
                    {card.nights.map((lit, i) => (
                      <li
                        key={i}
                        data-lit={lit === true || undefined}
                        data-gap={lit === null || undefined}
                      />
                    ))}
                  </ol>
                ) : null}
              </>
            ) : (
              <>
                <p className="recap-huge recap-reveal-1">{card.share.big}</p>
                <p className="recap-giant-rest recap-reveal-2">{card.share.line}</p>
              </>
            )}
            {card.comparison ? (
              <p className="recap-comparison recap-reveal-3">{card.comparison}</p>
            ) : null}
          </Hero>
          <HowLink onReceipt={onReceipt} />
        </>
      );
    case "guess":
      return <Guess card={card} onAnswer={onAnswer} />;
    case "sleep":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <CountUpBig text={card.share.big} reduced={reduced} />
          <Line>{card.sentence}</Line>
          <Hero>
            {card.stages ? (
              <Plate>
                <p className="recap-plate-label">{COPY.lastNight}</p>
                <Hypnogram
                  category="sleep"
                  label={COPY.lastNight}
                  spans={card.stages.spans}
                  axis={[card.stages.bed, card.stages.wake]}
                  duration={(minutes) => hoursMinutes(Math.round(minutes))}
                />
              </Plate>
            ) : null}
          </Hero>
          <HowLink onReceipt={onReceipt} />
        </>
      );
    case "heart":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <Big>{`${card.resting.now} bpm`}</Big>
          <Line>{card.sentence}</Line>
          <Hero>
            <RecapTwin
              live={live}
              reduced={reduced}
              bpm={card.resting.now}
              onAvailability={
                onTwinState && ((availability) => onTwinState(twinStateOf(availability)))
              }
            />
          </Hero>
          <Plate>
            {card.resting.before !== null ? (
              <ComparisonPair
                category="heart"
                label={COPY.restingLabel}
                today={{
                  label: COPY.restingLabel,
                  value: String(card.resting.now),
                  unit: "bpm",
                }}
                reference={{
                  label: COPY.beforeLabel,
                  value: String(card.resting.before),
                  unit: "bpm",
                }}
              />
            ) : null}
            <div className="recap-plate-row">
              <p className="recap-plate-label">{COPY.hrvTrend}</p>
              <Sparkline category="hrv" values={card.hrvSeries} />
            </div>
          </Plate>
          <HowLink onReceipt={onReceipt} />
        </>
      );
    case "activity":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <Big>{`${card.hero} ${card.heroUnit}`}</Big>
          <Line>{card.sentence}</Line>
          <Hero>
            <RecapTwin live={live} reduced={reduced} size="small" />
          </Hero>
          <Plate>
            <WeeklyBars
              category="steps"
              label={card.caption}
              values={card.bars.values}
              readouts={card.bars.readouts}
              letters={card.bars.letters}
              average={card.bars.average}
              caption={card.caption}
              hero={card.hero}
            />
          </Plate>
          <HowLink onReceipt={onReceipt} />
        </>
      );
    case "trail":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <Big>{card.share.big}</Big>
          <Line>{COPY.onWalks(card.walks)}</Line>
          <Hero>
            <RecapGlobe
              live={live}
              reduced={reduced}
              label={card.imported ? copy.globeObjectImported : COPY.globeObject}
              arrival={card.latest}
              route={card.route}
              paused={holding}
              speed={speed}
              onLanded={onFlightDone}
              onStill={onGlobeStill}
            />
          </Hero>
          <p className="recap-fine">
            {card.imported ? copy.trailNoteImported : COPY.trailNote}
          </p>
          <HowLink onReceipt={onReceipt} />
        </>
      );
    case "pace":
      return (
        <Pace
          card={card}
          live={live}
          reduced={reduced}
          holding={holding}
          speed={speed}
          onReceipt={onReceipt}
          demoNote={demoNote}
        />
      );
    case "rhythm":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <p className="recap-huge">{card.persona}</p>
          <Line>{card.sentence}</Line>
          <Hero>
            <Plate>
              <Consistency
                category="sleep"
                label={COPY.bedtimes}
                values={card.bedtimes}
                readouts={card.readouts}
                target={null}
                reference={{ label: COPY.usualBed, value: card.usual }}
                last={{ label: COPY.lastBed, value: card.last }}
                floor={card.floor}
              />
            </Plate>
          </Hero>
          <p className="recap-fine">{copy.personaNote}</p>
          <HowLink onReceipt={onReceipt} />
        </>
      );
    case "movers":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <Hero>
            <ol className="recap-movers">
              {card.movers.map((mover, index) => (
                <li key={mover.label} className={revealAt(index)}>
                  <span className="recap-rank">{index + 1}</span>
                  <span className="recap-mover">
                    {mover.sentence}
                    <span className="recap-from-to">{mover.fromTo}</span>
                  </span>
                  <span className="recap-arrow" aria-hidden="true">
                    {mover.rise ? "↑" : "↓"}
                  </span>
                </li>
              ))}
            </ol>
          </Hero>
          <p className="recap-fine">{copy.movedNote}</p>
          <HowLink onReceipt={onReceipt} />
        </>
      );
    case "receipts":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <Line>{card.share.line}</Line>
          <div className="recap-receipts">
            {card.receipts.map((receipt) => (
              <Plate key={receipt.label}>
                <WeeklyBars
                  category={receipt.category}
                  label={receipt.label}
                  values={receipt.bars.values}
                  readouts={receipt.bars.readouts}
                  letters={receipt.bars.letters}
                  average={receipt.bars.average}
                  caption={receipt.label}
                  hero={receipt.hero}
                  unit={receipt.unit || undefined}
                />
              </Plate>
            ))}
          </div>
          <HowLink onReceipt={onReceipt} />
        </>
      );
    case "steps":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <Hero>
            <ol className="recap-steps">
              {card.steps.map((one, index) => (
                <li key={one.text} className={revealAt(index)}>
                  <svg viewBox="0 0 24 24" className="recap-step-icon" aria-hidden="true">
                    {STEP_ICON[one.icon]}
                  </svg>
                  <span className="recap-step-text">
                    {one.text}
                    {onJump ? (
                      <button
                        type="button"
                        className="recap-step-from"
                        onClick={() => onJump(one.from)}
                      >
                        {COPY.fromCard(one.fromTitle)}
                      </button>
                    ) : (
                      <span className="recap-step-from">
                        {COPY.fromCard(one.fromTitle)}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </Hero>
          <p className="recap-fine">{COPY.notAdvice}</p>
        </>
      );
    case "share":
      return (
        <>
          <Kicker>{card.share.kicker}</Kicker>
          <Hero>
            {/* Always the demo body: this card is the one saved and shared as a PNG. */}
            <RecapTwin
              live={live}
              reduced={reduced}
              view="body"
              sweep="up"
              onCapture={onTwinCapture}
            />
            <p className="recap-line">{copy.closing}</p>
            {card.persona ? <p className="recap-giant-rest">{card.persona}</p> : null}
            <dl className="recap-stats">
              {card.stats.map((stat) => (
                <div key={stat.label} data-accent={stat.accent}>
                  <dt>{stat.label}</dt>
                  <dd>{stat.value}</dd>
                </div>
              ))}
            </dl>
          </Hero>
          <p className="recap-fine">{demoNote ?? note}</p>
        </>
      );
  }
};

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

import { RECAP_COPY as COPY } from "./recap-copy";
import {
  type NextStep,
  type RecapCard,
  type RecapCardKind,
  RECAP_PERIODS,
  type RecapPeriod,
} from "./recap-model";
import { RECAP_OBJECT_FILES, RecapGlobe, RecapObject } from "./recap-objects";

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
}>;

const Kicker = ({ children }: Readonly<{ children: string }>) => (
  <p className="recap-kicker">{children}</p>
);

const Big = ({ children }: Readonly<{ children: string }>) => (
  <h2 className="recap-big">{children}</h2>
);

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
      <Big>{card.question}</Big>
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

/** A plain still; next/image would add a wrapper and nothing else. */
const Still = ({ src }: Readonly<{ src: string }>) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={src} alt="" />
);

export const RecapCardBody = ({
  card,
  period,
  live,
  reduced,
  periodHref,
  onAnswer,
  onReceipt,
  onJump,
}: CardProps) => {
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
            <div className="recap-intro-stage">
              <div className="recap-rings" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <RecapObject
                name="heart"
                motion={{ kind: "turn" }}
                live={live}
                reduced={reduced}
                label={COPY.introObject}
                size="large"
              />
            </div>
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
          <p className="recap-fine">{COPY.synthetic}</p>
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
          <Big>{card.share.big}</Big>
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
            <RecapObject
              name="heart"
              motion={{ kind: "beat", bpm: card.resting.now }}
              live={live}
              reduced={reduced}
              label={COPY.heartObject(card.resting.now)}
              size="large"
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
          <Big>{`${card.hero} steps`}</Big>
          <Line>{card.sentence}</Line>
          <Hero>
            <RecapObject
              name="dumbbells"
              motion={{ kind: "lift" }}
              live={live}
              reduced={reduced}
              label={COPY.dumbbellsObject}
            />
          </Hero>
          <Plate>
            <WeeklyBars
              category="steps"
              label={COPY.stepsCaption}
              values={card.bars.values}
              readouts={card.bars.readouts}
              letters={card.bars.letters}
              average={card.bars.average}
              caption={COPY.stepsCaption}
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
          <Big>{COPY.kmAndWalks(card.share.big, card.walks)}</Big>
          <Hero>
            <RecapGlobe
              live={live}
              reduced={reduced}
              label={COPY.globeObject}
              arrival={card.latest}
            />
          </Hero>
          <p className="recap-fine">{COPY.trailNote}</p>
          <HowLink onReceipt={onReceipt} />
        </>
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
          <p className="recap-fine">{COPY.personaNote}</p>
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
                <li key={mover.label}>
                  <span className="recap-rank">{index + 1}</span>
                  <span className="recap-mover">
                    {mover.sentence}
                    <span className="recap-from-to">{mover.fromTo}</span>
                  </span>
                  <span
                    className="recap-arrow"
                    data-better={mover.better || undefined}
                    aria-hidden="true"
                  >
                    {mover.rise ? "↑" : "↓"}
                  </span>
                </li>
              ))}
            </ol>
          </Hero>
          <p className="recap-fine">{COPY.movedNote}</p>
          <HowLink onReceipt={onReceipt} />
        </>
      );
    case "receipts":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <Line>{COPY.receiptsLine}</Line>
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
              {card.steps.map((one) => (
                <li key={one.text}>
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
            <div className="recap-collage" aria-hidden="true">
              <Still src={RECAP_OBJECT_FILES.globe.still} />
              <Still src={RECAP_OBJECT_FILES.heart.still} />
              <Still src={RECAP_OBJECT_FILES.dumbbells.still} />
            </div>
            {card.persona ? <p className="recap-poster-persona">{card.persona}</p> : null}
            <dl className="recap-stats">
              {card.stats.map((stat) => (
                <div key={stat.label}>
                  <dt>{stat.label}</dt>
                  <dd>{stat.value}</dd>
                </div>
              ))}
            </dl>
          </Hero>
          <p className="recap-fine">{COPY.shareFooter}</p>
        </>
      );
  }
};

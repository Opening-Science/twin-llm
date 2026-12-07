"use client";

import Link from "next/link";
import { useState } from "react";

import {
  ComparisonPair,
  Consistency,
  Hypnogram,
  hoursMinutes,
  Sparkline,
  WeeklyBars,
} from "@/infrastructure/charts/kit";

import { RECAP_COPY as COPY } from "./recap-copy";
import { type RecapCard, RECAP_PERIODS, type RecapPeriod } from "./recap-model";
import { RecapGlobe, RecapObject } from "./recap-objects";

/**
 * What each Twin Recap card shows (#1018): one bold message in big type,
 * then the one picture that backs it, drawn with the chart kit on a plate
 * so its colours read on the card's stage. Copy and numbers come worked out
 * from the model; nothing is computed here.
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

const Plate = ({ children }: Readonly<{ children: React.ReactNode }>) => (
  <div className="recap-plate">{children}</div>
);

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
      <div className="recap-spacer" />
      {chosen !== null ? <Line>{card.share.line}</Line> : null}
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
}: CardProps) => {
  switch (card.kind) {
    case "intro":
      return (
        <>
          <Kicker>{card.dates}</Kicker>
          <Big>{COPY.intro(COPY.periodWord[period])}</Big>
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
          <div className="recap-spacer" />
          <Line>{COPY.introNote}</Line>
          <p className="recap-fine">{COPY.synthetic}</p>
        </>
      );
    case "headline":
      return (
        <>
          <Kicker>{card.share.kicker}</Kicker>
          <p className="recap-huge recap-reveal-1">{card.share.big}</p>
          <p className="recap-line recap-reveal-2">{card.share.line}</p>
          {card.comparison ? (
            <p className="recap-comparison recap-reveal-3">{card.comparison}</p>
          ) : null}
          <div className="recap-spacer" />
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
          <div className="recap-spacer" />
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
        </>
      );
    case "heart":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <Big>{`${card.resting.now} bpm`}</Big>
          <Line>{card.sentence}</Line>
          <RecapObject
            name="heart"
            motion={{ kind: "beat", bpm: card.resting.now }}
            live={live}
            reduced={reduced}
            label={COPY.heartObject(card.resting.now)}
          />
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
        </>
      );
    case "activity":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <Big>{`${card.hero} steps`}</Big>
          <Line>{card.sentence}</Line>
          <RecapObject
            name="dumbbells"
            motion={{ kind: "lift" }}
            live={live}
            reduced={reduced}
            label={COPY.dumbbellsObject}
          />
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
        </>
      );
    case "trail":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <Big>{card.share.big}</Big>
          <Line>{card.share.line}</Line>
          <RecapGlobe
            live={live}
            reduced={reduced}
            label={COPY.globeObject}
            arrival={card.latest}
          />
          <p className="recap-fine">{COPY.trailNote}</p>
        </>
      );
    case "rhythm":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <p className="recap-huge">{card.persona}</p>
          <Line>{card.sentence}</Line>
          <div className="recap-spacer" />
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
          <p className="recap-fine">{COPY.personaNote}</p>
        </>
      );
    case "movers":
      return (
        <>
          <Kicker>{card.title}</Kicker>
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
          <div className="recap-spacer" />
          <p className="recap-fine">{COPY.movedNote}</p>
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
        </>
      );
    case "steps":
      return (
        <>
          <Kicker>{card.title}</Kicker>
          <ol className="recap-steps">
            {card.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <div className="recap-spacer" />
          <p className="recap-fine">{COPY.notAdvice}</p>
        </>
      );
    case "share":
      return (
        <>
          <Kicker>{card.share.kicker}</Kicker>
          <ul className="recap-summary">
            {card.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <div className="recap-spacer" />
          <Line>{COPY.shareNote}</Line>
          <p className="recap-fine">{COPY.synthetic}</p>
        </>
      );
  }
};

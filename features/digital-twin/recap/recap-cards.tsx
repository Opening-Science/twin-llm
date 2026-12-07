"use client";

import Link from "next/link";

import {
  ComparisonPair,
  Consistency,
  Hypnogram,
  hoursMinutes,
  ScoreRing,
  Sparkline,
  WeeklyBars,
} from "@/infrastructure/charts/kit";

import { RECAP_COPY as COPY } from "./recap-copy";
import { type RecapCard, RECAP_PERIODS, type RecapPeriod } from "./recap-model";
import { RecapObject } from "./recap-objects";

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

/** A made-up loop, drawn in its own square: no map, no place. */
const TRAIL =
  "M18 70 C22 52 34 40 48 38 C60 36 66 26 78 24 C90 22 96 34 92 46 C88 58 74 60 70 72 C66 84 54 90 42 86 C30 82 16 84 18 70 Z";

const Trail = ({ reduced }: Readonly<{ reduced: boolean }>) => (
  <div className="recap-trail" data-reduced={reduced || undefined}>
    <svg viewBox="0 0 120 120" className="recap-globe" aria-hidden="true">
      <defs>
        <radialGradient id="recap-globe-fill" cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="var(--recap-glow)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--chart-1)" stopOpacity="0.25" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="50" fill="url(#recap-globe-fill)" />
      <g fill="none" stroke="var(--recap-ink-soft)" strokeWidth="0.6">
        <circle cx="60" cy="60" r="50" />
        <ellipse cx="60" cy="60" rx="22" ry="50" />
        <ellipse cx="60" cy="60" rx="40" ry="50" />
        <line x1="10" y1="60" x2="110" y2="60" />
        <ellipse cx="60" cy="60" rx="50" ry="18" />
        <ellipse cx="60" cy="60" rx="50" ry="36" />
      </g>
      <circle cx="74" cy="44" r="2.4" fill="var(--chart-2)" />
    </svg>
    <svg viewBox="0 0 110 110" className="recap-route" aria-hidden="true">
      <path d={TRAIL} fill="none" stroke="var(--recap-ink-soft)" strokeWidth="5" />
      <path d={TRAIL} pathLength={1} className="recap-route-line" fill="none" />
      <circle cx="18" cy="70" r="3.5" fill="var(--recap-ink)" />
    </svg>
  </div>
);

export const RecapCardBody = ({ card, period, live, reduced, periodHref }: CardProps) => {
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
          <p className="recap-huge">{card.share.big}</p>
          <div className="recap-spacer" />
          <Line>{card.share.line}</Line>
        </>
      );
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
          ) : card.score ? (
            <Plate>
              <ScoreRing
                category="sleep"
                title="Sleep score"
                band={card.score.band}
                parts={card.score.parts}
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
          <RecapObject name="heart" live={live} reduced={reduced} label={card.title} />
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
            live={live}
            reduced={reduced}
            label={card.title}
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
          <Trail reduced={reduced} />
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

"use client";

import { useId } from "react";

import type { TwinFocusOrgan } from "@/packages/anatomy/twin-focus";
import type { MapLink } from "@/packages/health-map/shape";

import type { Drawing, DrawnText } from "./drawing";
import { ARROW, DOT_R } from "./drawing";
import { lineStyle } from "./map-screen-model";

/** What an arrow means, said near every drawing that has one. */
export const ARROW_WORDS = "Arrows show what was seen together, not what causes what.";

const Words = ({ text, className }: Readonly<{ text: DrawnText; className: string }>) => (
  <text
    x={text.x}
    y={text.y}
    textAnchor={text.anchor}
    fontSize={text.size}
    className={className}
  >
    {text.lines.map((line, index) => (
      <tspan key={line} x={text.x} dy={index === 0 ? 0 : text.size * 1.25}>
        {line}
      </tspan>
    ))}
  </text>
);

/**
 * One health map drawing (drawing.ts): dots, the lines between them in each
 * link's style, labels outside the lines and each line's amount on it. The
 * list or the answer beside it says the same in words, so the drawing is an
 * image for screen readers, and a line is only a shortcut for the pointer.
 */
export const MapDrawing = ({
  drawing,
  on,
  label,
  organ = null,
  onPick,
  backed = false,
  id,
  className,
}: Readonly<{
  drawing: Drawing;
  /** Links drawn highlighted. */
  on: ReadonlySet<string>;
  label: string;
  organ?: TwinFocusOrgan | null;
  onPick?: (link: MapLink) => void;
  /** Amounts sit on the lines: a patch of the card behind each, so no line runs through it. */
  backed?: boolean;
  id?: string;
  className?: string;
}>) => {
  // React ids may hold ":" or "«»", which a url(#…) reference cannot carry.
  const marker = `arrow${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      id={id}
      viewBox={`0 0 ${String(drawing.width)} ${String(drawing.height)}`}
      className={className}
      // Never more than a little over its own size, so every drawing's text matches.
      style={{ maxWidth: `${String(Math.round(drawing.width * 1.2))}px` }}
      role="img"
      aria-label={label}
    >
      <defs>
        {(["off", "on"] as const).map((state) => (
          <marker
            key={state}
            id={`${marker}-${state}`}
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth={ARROW}
            markerHeight={ARROW}
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M0,0 L10,5 L0,10 z" className={`health-map-arrow ${state}`} />
          </marker>
        ))}
      </defs>
      {drawing.links.map(({ link, x1, y1, x2, y2, arrow }) => (
        <g
          key={link.id}
          className="health-map-link"
          data-style={lineStyle(link)}
          data-on={on.has(link.id) ? "" : undefined}
          data-pick={onPick === undefined ? undefined : ""}
          onClick={onPick === undefined ? undefined : () => onPick(link)}
        >
          {onPick === undefined ? null : (
            <line x1={x1} y1={y1} x2={x2} y2={y2} className="hit" />
          )}
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            markerEnd={
              arrow ? `url(#${marker}-${on.has(link.id) ? "on" : "off"})` : undefined
            }
          />
          {arrow ? <title>{ARROW_WORDS}</title> : null}
        </g>
      ))}
      {drawing.dots.map(({ dot, x, y, label: words }) => (
        <g
          key={dot.id}
          className="health-map-dot"
          data-organ={organ !== null && dot.organ === organ ? "" : undefined}
        >
          <circle cx={x} cy={y} r={DOT_R} />
          <Words text={words} className="health-map-label" />
        </g>
      ))}
      {drawing.links.map(({ link, amount }) =>
        amount === null ? null : (
          <g key={link.id}>
            {backed ? (
              <rect {...amount.box} rx={4} className="health-map-amount-back" />
            ) : null}
            <Words
              text={amount}
              className={
                on.has(link.id) ? "health-map-amount" : "health-map-amount faint"
              }
            />
          </g>
        ),
      )}
    </svg>
  );
};

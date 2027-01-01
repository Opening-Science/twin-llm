"use client";

import Link from "next/link";
import { useState } from "react";

import { dragThrough } from "./drag-through";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";
import { type OrganLabel, type PlacedLabel, spreadDots } from "./organ-labels";

const COPY = ORGAN_PAGE_COPY;

/** The gap between the end of a line and the first letter of its name. */
const NAME_GAP_PX = 8;
const DOT_RADIUS_PX = 4;
/** The room kept free between a name and the edge of the picture. */
const NAME_EDGE_PX = 6;
/** Dark behind a name, so it can be read where it lies over a pale part. */
const NAME_LOOK = "bg-background/75 -mx-1 inline-block rounded-sm px-1";
/** A picture narrower than this has no room for names beside the organ: it gets numbers. */
export const NUMBERED_BELOW_PX = 520;
/**
 * A number's circle is this wide (`size-7`), and two keep this much between
 * their middles. The button around it is larger: on a touch screen the app
 * makes every button at least 44 px, which is the area a finger gets.
 */
const NUMBER_PX = 28;
export const NUMBER_APART_PX = NUMBER_PX + 8;
/** From a number's middle to the near edge of its name. */
const NUMBER_NAME_GAP_PX = 24;

type LayerProps = Readonly<{
  placed: readonly PlacedLabel[];
  width: number;
  height: number;
  /** Every part's id in the page's order, so a part keeps its number while another is out of sight. */
  order?: readonly string[];
}>;

/**
 * The names on a narrow picture, a phone's (the drawing of 24 December): a
 * numbered dot on each part and one line saying to tap. A tap shows that
 * part's name beside its number, on the side with more room, and a second tap
 * hides it. A drag that begins on a number turns the organ. A screen reader hears
 * number and name without a tap.
 */
const NumberedLabels = ({ placed, width, height, order }: LayerProps) => {
  const [open, setOpen] = useState<string | null>(null);
  const [drag] = useState(dragThrough);
  // Numbers on parts that lie close (the calyces and the pelvis) move apart, and stay in the picture.
  const dots = spreadDots(
    placed.map((label) => ({ id: label.id, ...label.dot })),
    NUMBER_APART_PX,
  ).map((dot) => ({
    x: Math.min(
      Math.max(dot.x, NUMBER_PX / 2),
      Math.max(NUMBER_PX / 2, width - NUMBER_PX / 2),
    ),
    y: Math.min(
      Math.max(dot.y, NUMBER_PX / 2),
      Math.max(NUMBER_PX / 2, height - NUMBER_PX / 2),
    ),
  }));
  return (
    <div className="dark pointer-events-none absolute inset-0 text-(--stage-foreground)">
      <p className="text-caption absolute top-3 left-4 opacity-80">{COPY.tapNumber}</p>
      <ul aria-label={COPY.namedParts}>
        {placed.map((label, index) => {
          const at = order?.indexOf(label.id) ?? -1;
          const number = (at < 0 ? index : at) + 1;
          const shown = open === label.id;
          const dot = dots[index]!;
          // The name stands on the side with more room and breaks there, never past the edge.
          const onRight = dot.x < width / 2;
          const room = (onRight ? width - dot.x : dot.x) - NUMBER_NAME_GAP_PX - 8;
          return (
            <li key={label.id} className="absolute" style={{ left: dot.x, top: dot.y }}>
              <button
                type="button"
                aria-expanded={shown}
                aria-label={COPY.numberedPart(number, label.text)}
                {...drag}
                onClick={() => setOpen(shown ? null : label.id)}
                className="pointer-events-auto absolute flex size-7 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full"
              >
                <span className="bg-foreground text-background flex size-7 items-center justify-center rounded-full text-xs font-medium shadow">
                  {number}
                </span>
              </button>
              {shown ? (
                <span
                  className={`bg-background text-foreground absolute top-0 z-10 w-max -translate-y-1/2 rounded-md px-2 py-1 text-xs font-medium shadow ${
                    onRight ? "left-6" : "right-6"
                  }`}
                  style={{ maxWidth: Math.max(room, 64) }}
                >
                  {label.href === null ? (
                    label.text
                  ) : (
                    <Link
                      href={label.href}
                      className="pointer-events-auto underline underline-offset-2"
                    >
                      {label.text}
                    </Link>
                  )}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/**
 * The names over an organ's picture: a dot on each part, a thin line to the
 * side and the name there, which opens the part's own page where it has one.
 * The lines are decoration; the names are a list a screen reader can read.
 * Nothing here takes a drag away from the picture except the names themselves.
 * A narrow picture gets numbered dots instead (`NumberedLabels`).
 */
export const OrganLabelLayer = ({ placed, width, height, order }: LayerProps) =>
  placed.length === 0 ? null : width < NUMBERED_BELOW_PX ? (
    <NumberedLabels placed={placed} width={width} height={height} order={order} />
  ) : (
    <div className="dark pointer-events-none absolute inset-0 text-(--stage-foreground)">
      <svg
        aria-hidden="true"
        className="absolute inset-0 size-full"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
      >
        {placed.map((label) => (
          <g key={label.id}>
            <line
              x1={label.dot.x}
              y1={label.dot.y}
              x2={label.end.x}
              y2={label.end.y}
              stroke="currentColor"
              strokeOpacity={0.55}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            <circle
              cx={label.dot.x}
              cy={label.dot.y}
              r={DOT_RADIUS_PX}
              fill="currentColor"
              stroke="var(--background)"
              strokeWidth={1.5}
            />
          </g>
        ))}
      </svg>
      <ul aria-label={COPY.namedParts}>
        {placed.map((label) => (
          <li
            key={label.id}
            data-side={label.side}
            className={`absolute w-max -translate-y-1/2 text-xs leading-tight font-medium sm:text-sm ${
              label.side === "right" ? "text-left" : "text-right"
            }`}
            style={
              label.side === "right"
                ? {
                    left: label.end.x + NAME_GAP_PX,
                    top: label.end.y,
                    maxWidth: width - label.end.x - NAME_GAP_PX - NAME_EDGE_PX,
                  }
                : {
                    right: width - label.end.x + NAME_GAP_PX,
                    top: label.end.y,
                    maxWidth: label.end.x - NAME_GAP_PX - NAME_EDGE_PX,
                  }
            }
          >
            {label.href === null ? (
              <span className={NAME_LOOK}>{label.text}</span>
            ) : (
              <Link
                href={label.href}
                className={`${NAME_LOOK} pointer-events-auto underline-offset-2 hover:underline`}
              >
                {label.text}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );

/**
 * Under a narrow picture, the same numbers with their names, so every name can
 * be read without a tap. It lists every part of the page, also one that is
 * turned out of sight. A wide picture has the names on their lines and gets
 * none of this. Before the picture's width is known there is nothing to number.
 */
export const OrganNumberList = ({
  labels,
  width,
}: Readonly<{ labels: readonly OrganLabel[]; width: number | null }>) =>
  width === null || width >= NUMBERED_BELOW_PX || labels.length === 0 ? null : (
    <ol aria-label={COPY.numbersBelow} className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
      {labels.map((label, index) => (
        <li key={label.id} className="flex items-center gap-2">
          <span className="bg-foreground text-background flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-medium">
            {index + 1}
          </span>
          {label.href === null ? (
            <span>{label.text}</span>
          ) : (
            <Link href={label.href} className="underline underline-offset-2">
              {label.text}
            </Link>
          )}
        </li>
      ))}
    </ol>
  );

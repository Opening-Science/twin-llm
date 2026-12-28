import Link from "next/link";

import { ORGAN_PAGE_COPY } from "./organ-page-copy";
import { type PlacedLabel } from "./organ-labels";

const COPY = ORGAN_PAGE_COPY;

/** The gap between the end of a line and the first letter of its name. */
const NAME_GAP_PX = 8;
const DOT_RADIUS_PX = 4;

/**
 * The names over an organ's picture: a dot on each part, a thin line to the
 * side and the name there, which opens the part's own page where it has one.
 * The lines are decoration; the names are a list a screen reader can read.
 * Nothing here takes a drag away from the picture except the names themselves.
 */
export const OrganLabelLayer = ({
  placed,
  width,
  height,
}: Readonly<{
  placed: readonly PlacedLabel[];
  width: number;
  height: number;
}>) =>
  placed.length === 0 ? null : (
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
            className="absolute -translate-y-1/2 text-xs leading-tight font-medium sm:text-sm"
            style={
              label.side === "right"
                ? { left: label.end.x + NAME_GAP_PX, top: label.end.y }
                : { right: width - label.end.x + NAME_GAP_PX, top: label.end.y }
            }
          >
            {label.href === null ? (
              <span>{label.text}</span>
            ) : (
              <Link
                href={label.href}
                className="pointer-events-auto underline-offset-2 hover:underline"
              >
                {label.text}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );

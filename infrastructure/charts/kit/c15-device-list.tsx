import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/infrastructure/ui";
import { ChevronIcon } from "@/infrastructure/ui-kit/icons";

import { categoryTextClass } from "../category-token";
import type { DeviceListProps, DeviceRow, VendorLogo } from "./types";

/** WHOOP's minimum; other vendors give none or a smaller one. */
const LOGO_SIZE = 30;

const STATUS_TONE: Readonly<Record<NonNullable<DeviceRow["status"]>["tone"], string>> = {
  ok: "text-winner",
  warn: "text-destructive",
  neutral: "text-muted-foreground",
};

/** The tile every row leads with: 44px, rounded, on the raised neutral surface. */
const TILE =
  "bg-muted flex h-11 min-w-11 shrink-0 items-center justify-center rounded-[10px] px-[7px]";

/**
 * The vendor's file as it is, at its size, centred on the tile. With a dark
 * version the right one shows per theme (WHOOP's white circle on the dark
 * tile, its black one on the light tile); without one the same file shows
 * in both, never recoloured.
 */
const Logo = ({ logo }: Readonly<{ logo: VendorLogo }>) => {
  const size = logo.size ?? LOGO_SIZE;
  const width = Math.round((size * logo.width) / logo.height);
  const image = (src: string, className?: string) => (
    <Image
      src={src}
      alt={logo.alt}
      width={width}
      height={size}
      unoptimized
      className={cn("block max-w-none", className)}
      style={{ width, height: size }}
    />
  );
  return logo.darkSrc ? (
    <>
      {image(logo.src, "dark:hidden")}
      {image(logo.darkSrc, "hidden dark:block")}
    </>
  ) : (
    image(logo.src)
  );
};

/**
 * The detail line, led by the vendor's attribution when it asks for one:
 * "Data by WHOOP · synced 2 hours ago".
 */
export const detailLine = (row: DeviceRow): string | null => {
  const credit =
    row.logo?.attribution && !row.hideAttribution
      ? `${row.logo.attribution} ${row.name}`
      : null;
  const parts = [credit, row.detail].filter((p): p is string => Boolean(p));
  return parts.length === 0 ? null : parts.join(" · ");
};

/**
 * The row's lead: the vendor's logo on a tile, or the first letter of its
 * name on the same tile when the list has logos and this row has none (Oura
 * today): a plain letter, never a drawn logo, so no row looks as if its
 * picture failed to load. A list with no logos has no lead column.
 */
const Lead = ({
  logo,
  name,
  slot,
}: Readonly<{ logo?: VendorLogo; name: string; slot: boolean }>) => {
  if (logo) {
    return (
      <span className={TILE}>
        <Logo logo={logo} />
      </span>
    );
  }
  return slot ? (
    <span aria-hidden="true" className={cn(TILE, "text-muted-foreground font-medium")}>
      {name.charAt(0)}
    </span>
  ) : null;
};

/** One row's content: lead, name and detail, status word, actions, chevron. */
const RowBody = ({ row, slot }: Readonly<{ row: DeviceRow; slot: boolean }>) => {
  const detail = detailLine(row);
  // With actions the row is not one link (a link cannot hold buttons), so
  // the name carries the link instead.
  const nameLinks = Boolean(row.href && row.actions);
  return (
    <>
      {/* Never a drawn glyph: the vendor's file or nothing. */}
      <Lead logo={row.logo} name={row.name} slot={slot} />
      <span className="min-w-0 flex-1">
        {nameLinks ? (
          <Link
            href={row.href!}
            className="text-foreground block truncate font-sans underline-offset-4 hover:underline"
          >
            {row.name}
          </Link>
        ) : (
          <span className="text-foreground block truncate font-sans">{row.name}</span>
        )}
        {detail ? (
          // Wraps rather than cutting off on a phone.
          <span className="text-muted-foreground block text-xs leading-snug">
            {detail}
          </span>
        ) : null}
      </span>
      {row.status ? (
        <span className={cn("shrink-0 font-mono text-xs", STATUS_TONE[row.status.tone])}>
          {row.status.word}
        </span>
      ) : null}
      {row.actions ? (
        <span className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {row.actions}
        </span>
      ) : null}
      {row.href && !row.actions ? (
        <ChevronIcon className="text-muted-foreground" />
      ) : null}
    </>
  );
};

const ROW_BASE = "flex min-h-16 items-center gap-3 py-2.5";

/**
 * C15: a group of rows, one per device or source, with hairlines
 * between them. A row with a logo leads with a 44px tile holding the
 * vendor's own file, unmodified, at its size; the kit never draws a device
 * glyph, and a row without one has its first letter there. A row
 * with `href` is a link with a chevron. The detail line wraps on a phone.
 * Loading shows row shapes; empty shows the outline of a row with what is
 * needed. A row can end in `actions` (Refresh, View, Unlink); without
 * `title` and with `framed={false}` the list sits inside a card of its own.
 */
export const DeviceList = ({
  category,
  state = "default",
  title,
  framed = true,
  rows,
  emptyNote,
  label,
}: DeviceListProps) => {
  // Framed rows keep the card's inset; frameless rows line up with their parent's content.
  const ROW = cn(ROW_BASE, framed ? "px-5" : "px-0");
  const slot = rows.some((row) => row.logo);
  const body: ReactNode =
    state === "loading" ? (
      <ul aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <li key={i} className={cn(ROW, i > 0 && "border-border border-t")}>
            <span className="bg-chart-track size-11 rounded-[10px] motion-safe:animate-pulse" />
            <span className="bg-chart-track h-4 w-1/3 rounded-full motion-safe:animate-pulse" />
          </li>
        ))}
      </ul>
    ) : state === "empty" ? (
      <p
        className={cn(
          ROW,
          "border-chart-reference text-muted-foreground m-3 rounded-lg border border-dashed text-sm",
        )}
      >
        {emptyNote ?? " "}
      </p>
    ) : (
      <ul>
        {rows.map((row, i) => (
          <li key={row.name} className={cn(i > 0 && "border-border border-t")}>
            {row.href && !row.actions ? (
              <Link
                href={row.href}
                className={cn(
                  ROW,
                  "hover:bg-muted focus-visible:outline-ring outline-offset-[-2px] focus-visible:outline-2",
                )}
              >
                <RowBody row={row} slot={slot} />
              </Link>
            ) : (
              <div className={ROW}>
                <RowBody row={row} slot={slot} />
              </div>
            )}
          </li>
        ))}
      </ul>
    );
  return (
    // A named group, not a named section: a section with a name is a region
    // landmark, and a page with several lists would gain one landmark each.
    <div
      role="group"
      aria-label={label ?? title ?? "Devices"}
      // Inline-size containment: long, truncated detail lines never widen a
      // grid or flex parent; the list takes the width it is given.
      className="flex flex-col gap-2 [contain:inline-size]"
      aria-busy={state === "loading" ? true : undefined}
      data-state={state}
    >
      {title ? (
        <h3 className="text-foreground flex items-center gap-2 font-sans font-bold">
          <span
            aria-hidden="true"
            className={cn(
              "inline-block size-2.5 rounded-full bg-current",
              categoryTextClass(category),
            )}
          />
          {title}
        </h3>
      ) : null}
      {framed ? <div className="surface overflow-hidden">{body}</div> : body}
    </div>
  );
};

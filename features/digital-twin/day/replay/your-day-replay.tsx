"use client";

import {
  ChevronDown,
  Droplet,
  Dumbbell,
  HeartPulse,
  Moon,
  PersonStanding,
  type LucideIcon,
} from "lucide-react";
import { memo, useMemo } from "react";

import { formatDate } from "@/infrastructure/format-measure";
import { localClock } from "@/packages/query-tools/replay/local-time";
import { useReplayActions, useReplaySnapshot } from "../../replay/replay-provider";
import { stepReplayOnArrow } from "../../replay/replay-seek-keys";
import { YOUR_DAY_COPY } from "../../twin-page-copy";
import {
  activeTimelineEvents,
  EVENT_KINDS,
  timelineSegments,
  type TimelineEvent,
  type TimelineKind,
  type YourDayReplayData,
} from "./your-day-replay-events";
import { replayClockClass } from "./replay-clock";
import styles from "./your-day-replay.module.css";

const COPY = YOUR_DAY_COPY.replay;
const KIND = COPY.kinds;

/**
 * A workout and the rest of the day's activity share the activity colour, so
 * they differ by their fill, not by a second hue that would sit beside
 * glucose's ochre: a workout is solid, other activity striped and lighter.
 * Sleep is solid violet. Heart and glucose draw no block, only their icon.
 */
const STYLES = {
  workout: {
    label: KIND.workout,
    icon: Dumbbell,
    color: "text-area-activity",
    fill: "solid",
  },
  activity: {
    label: KIND.activity,
    icon: PersonStanding,
    color: "text-area-activity",
    fill: "striped",
  },
  sleep: { label: KIND.sleep, icon: Moon, color: "text-area-sleep", fill: "solid" },
  heart: { label: KIND.heart, icon: HeartPulse, color: "text-area-heart", fill: null },
  glucose: { label: KIND.glucose, icon: Droplet, color: "text-chart-2", fill: null },
} satisfies Record<
  TimelineKind,
  { label: string; icon: LucideIcon; color: string; fill: "solid" | "striped" | null }
>;

/** A block's fill: solid, or stripes of the colour over a lighter wash of it. */
const STRIPES = {
  backgroundImage:
    "repeating-linear-gradient(135deg, currentColor 0 2px, color-mix(in oklab, currentColor 30%, transparent) 2px 5px)",
} as const;

const blockFill = (kind: TimelineKind) =>
  STYLES[kind].fill === "striped"
    ? { className: STYLES[kind].color, style: STRIPES }
    : { className: `${STYLES[kind].color} bg-current`, style: undefined };

const timeAt = (ms: number, zone: string) => localClock(new Date(ms), zone).time;
/** "27 Oct": the local day of an instant, for a replay over several days. */
const dateAt = (ms: number, zone: string) =>
  formatDate(localClock(new Date(ms), zone).day, "short");
/** The clock of a day; with the date in front when the replay runs over several days. */
const stampAt = (ms: number, zone: string, multiDay: boolean) =>
  multiDay ? `${dateAt(ms, zone)} ${timeAt(ms, zone)}` : timeAt(ms, zone);
const iconSize = "block size-3.5 shrink-0";
const clockBadge =
  "bg-card grid size-5 shrink-0 place-items-center rounded-full border border-current";

function EventIcon({ kind }: Readonly<{ kind: TimelineKind }>) {
  const { icon: Icon, color } = STYLES[kind];
  return <Icon aria-hidden="true" focusable="false" className={`${iconSize} ${color}`} />;
}

const spanPosition = (ms: number, startMs: number, endMs: number) =>
  ((Math.min(endMs, Math.max(startMs, ms)) - startMs) / (endMs - startMs)) * 100;

// The track and its labels do not move with the cursor, so a seek skips them:
// over a long range the track has hundreds of segments.
const TimelineTrack = memo(function TimelineTrack({
  segments,
  startMs,
  endMs,
}: Readonly<{
  segments: ReturnType<typeof timelineSegments>;
  startMs: number;
  endMs: number;
}>) {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-1/2 flex h-2.5 -translate-y-1/2"
      aria-hidden="true"
      data-replay-track
    >
      {segments.map((segment) => (
        <span
          key={segment.start}
          className="min-w-0 px-px"
          style={{
            width: `${spanPosition(segment.end, startMs, endMs) - spanPosition(segment.start, startMs, endMs)}%`,
          }}
        >
          <span
            className={`block h-full rounded-[3px] ${segment.event ? blockFill(segment.event.kind).className : "bg-muted not-dark:bg-chart-track"}`}
            style={segment.event ? blockFill(segment.event.kind).style : undefined}
            data-fill={segment.event ? STYLES[segment.event.kind].fill : undefined}
          />
        </span>
      ))}
    </div>
  );
});

const TimelineTicks = memo(function TimelineTicks({
  startMs,
  endMs,
  zone,
  multiDay,
}: Readonly<{ startMs: number; endMs: number; zone: string; multiDay: boolean }>) {
  return (
    <div
      aria-hidden="true"
      className="text-muted-foreground text-caption relative h-4 tabular-nums"
    >
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((tick) => (
        <span
          key={tick}
          className={
            tick === 0
              ? "absolute left-0"
              : tick === 8
                ? "absolute right-0"
                : `absolute -translate-x-1/2 ${tick % 2 ? "hidden @lg:inline" : ""}`
          }
          style={tick > 0 && tick < 8 ? { left: `${tick * 12.5}%` } : undefined}
        >
          {(multiDay ? dateAt : timeAt)(
            tick === 8 ? endMs - 1 : startMs + ((endMs - startMs) * tick) / 8,
            zone,
          )}
        </span>
      ))}
    </div>
  );
});

function YourDayReplayClock({ data }: Readonly<{ data: YourDayReplayData | null }>) {
  const { cursorMs, selection, multiDay } = useReplaySnapshot();
  const active = data ? activeTimelineEvents(data.events, cursorMs) : [];
  const primary = active[0];
  const activeKinds = [...new Set(active.map(({ kind }) => kind))].reverse();
  return (
    <div className="bg-muted flex h-8 shrink-0 items-center gap-2 rounded-lg px-2.5">
      <h2 id="your-day-replay" className="sr-only">
        {YOUR_DAY_COPY.clock}
      </h2>
      <span aria-hidden="true" className="flex w-13 shrink-0 items-center justify-start">
        {activeKinds.length === 0 && (
          <span className={`${clockBadge} text-muted-foreground`}>
            <svg
              viewBox="0 0 16 16"
              focusable="false"
              className={`${iconSize} fill-none stroke-current`}
            >
              <circle cx="8" cy="8" r="6" />
              <path d="M8 4.5V8l2.5 1.5" strokeLinecap="round" />
            </svg>
          </span>
        )}
        {activeKinds.map((kind) => (
          <span
            key={kind}
            className={`${clockBadge} relative not-first:-ml-3 not-dark:only:border-transparent not-dark:only:bg-transparent ${STYLES[kind].color}`}
          >
            <EventIcon kind={kind} />
          </span>
        ))}
      </span>
      <span
        className={replayClockClass(
          multiDay,
          primary ? STYLES[primary.kind].color : "text-foreground",
        )}
      >
        {data ? stampAt(cursorMs, selection.time_zone, multiDay) : "--:--"}
      </span>
      <span className="sr-only">
        {active.length
          ? active.map(({ kind, label }) => `${STYLES[kind].label}: ${label}`).join("; ")
          : data
            ? COPY.noActiveEvent
            : COPY.noData}
      </span>
    </div>
  );
}

export function YourDayReplay({ data }: Readonly<{ data: YourDayReplayData | null }>) {
  const { cursorMs, startMs, endMs, selection, speed, status, multiDay } =
    useReplaySnapshot();
  const { play, pause, replay, seek, setSpeed, step } = useReplayActions();
  const segments = useMemo(
    () => timelineSegments(data?.events ?? [], startMs, endMs),
    [data, startMs, endMs],
  );
  if (!data) {
    return (
      <section
        aria-labelledby="your-day-replay"
        className="surface your-day-replay-bar flex items-center gap-3 not-dark:border-transparent"
      >
        <YourDayReplayClock data={data} />
        <p className="text-muted-foreground text-sm">{COPY.noDemoDay}</p>
      </section>
    );
  }
  const { events, notice } = data;
  const zone = selection.time_zone;
  const atEnd = cursorMs === endMs - 1;
  const position = (ms: number) => spanPosition(ms, startMs, endMs);
  const eventTime = (event: TimelineEvent) =>
    stampAt(Math.max(startMs, event.start), zone, multiDay);
  const eventLabel = (event: TimelineEvent) =>
    `${COPY.seekTo} ${STYLES[event.kind].label}: ${event.label}, ${eventTime(event)}`;
  const jump = (event: TimelineEvent) => seek(event.start);
  const active = activeTimelineEvents(events, cursorMs)[0];
  const eventRange = (event: TimelineEvent) =>
    `${eventTime(event)}${event.end > event.start ? `–${stampAt(Math.min(endMs - 1, event.end), zone, multiDay)}` : ""}`;
  const playLabel = status === "playing" ? COPY.pause : atEnd ? COPY.replay : COPY.play;

  return (
    <section
      aria-labelledby="your-day-replay"
      className="surface your-day-replay-bar @container"
    >
      {/* The clock and controls above the track; what is happening and the legend below it. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-max flex-1 items-center gap-2">
          <YourDayReplayClock data={data} />
          {notice && (
            <span className="bg-muted text-muted-foreground shrink-0 rounded-full px-2 py-0.5 text-xs">
              {COPY.demoData}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 pointer-coarse:-my-1.5">
          <span className="text-foreground mr-1 text-xs tabular-nums">
            {stampAt(cursorMs, zone, multiDay)} /{" "}
            {multiDay ? dateAt(endMs - 1, zone) : timeAt(endMs - 1, zone)}
          </span>
          <button
            type="button"
            className="bg-foreground text-background hover:bg-foreground/85 focus-visible:outline-ring not-dark:bg-primary not-dark:text-primary-foreground not-dark:hover:bg-primary/85 grid size-8 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2"
            aria-label={playLabel}
            title={playLabel}
            onClick={status === "playing" ? pause : atEnd ? replay : play}
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 fill-current">
              {status === "playing" ? (
                <path d="M4 3h3v10H4zm5 0h3v10H9z" />
              ) : atEnd ? (
                <path d="M8 3a5 5 0 1 1-4.9 6h1.6A3.5 3.5 0 1 0 8 4.5H6.5l2 2H6.4L3.2 3.3 6.4 0h2.1l-3 3z" />
              ) : (
                <path d="M5 2.5 13 8l-8 5.5z" />
              )}
            </svg>
          </button>
          <div className="relative">
            <select
              aria-label={COPY.speed}
              className="bg-card border-input hover:bg-muted focus-visible:outline-ring not-dark:bg-background block appearance-none rounded-md border py-1.5 ps-3 pe-9 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 forced-colors:appearance-auto forced-colors:pe-3"
              value={speed}
              onChange={(event) =>
                setSpeed(event.currentTarget.value === "fast" ? "fast" : "default")
              }
            >
              <option value="default">{COPY.speedDefault}</option>
              <option value="fast">{COPY.speedFast}</option>
            </select>
            <ChevronDown
              aria-hidden="true"
              className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 forced-colors:hidden"
            />
          </div>
        </div>
      </div>
      <div className="mt-0.5 px-1.5">
        {/* A little room above and below the seek track, so it is easy to grab. */}
        <div className="relative my-2 pointer-coarse:my-0">
          <TimelineTrack segments={segments} startMs={startMs} endMs={endMs} />
          <input
            type="range"
            aria-label={COPY.seek}
            aria-valuetext={`${stampAt(cursorMs, zone, multiDay)} (${localClock(new Date(cursorMs), zone).offset})`}
            className={`${styles.seek} focus-visible:outline-ring relative block h-7 w-full cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2`}
            min={0}
            max={endMs - startMs - 1}
            value={cursorMs - startMs}
            // The cursor follows the pointer exactly; it never sticks at an event's start.
            onChange={(event) => seek(startMs + event.currentTarget.valueAsNumber)}
            onKeyDown={(event) => stepReplayOnArrow(event, step)}
          />
          <span
            aria-hidden="true"
            className="bg-foreground pointer-events-none absolute top-1/2 h-6 w-0.5 -translate-1/2"
            style={{ left: `${position(cursorMs)}%` }}
          >
            <span className="border-card bg-foreground absolute top-1/2 left-1/2 size-2.5 -translate-1/2 rounded-full border-2" />
          </span>
        </div>
        <TimelineTicks startMs={startMs} endMs={endMs} zone={zone} multiDay={multiDay} />
      </div>
      <div className="mt-0.5 flex min-h-4 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1.5">
        <div className="flex min-w-0 items-center">
          {events.length === 0 ? (
            <p className="text-muted-foreground min-w-0 truncate text-xs/4">
              {COPY.noEvents}
            </p>
          ) : active ? (
            <button
              type="button"
              className="focus-visible:outline-ring flex h-4 max-w-xs min-w-0 items-center gap-2 rounded-sm text-left text-xs hover:underline focus-visible:outline-2 pointer-coarse:-my-3.5"
              aria-label={eventLabel(active)}
              title={`${active.label} · ${eventRange(active)}`}
              onClick={() => jump(active)}
            >
              <EventIcon kind={active.kind} />
              <span className="min-w-0 flex-1 truncate font-medium">{active.label}</span>
              <span className="text-muted-foreground shrink-0 text-right tabular-nums">
                {eventRange(active)}
              </span>
            </button>
          ) : (
            <p className="text-muted-foreground min-w-0 truncate text-xs/4">
              {COPY.noActiveEvent}
            </p>
          )}
        </div>
        {events.length > 0 && (
          <ul
            aria-label={COPY.eventTypes}
            // On every width: the colours and stripes never stand without their words.
            className="text-muted-foreground flex basis-full flex-wrap gap-x-3 gap-y-1 text-xs/4 @lg:basis-auto"
          >
            {EVENT_KINDS.map((kind) => (
              <li key={kind} className="flex items-center gap-1">
                {STYLES[kind].fill ? (
                  <span
                    aria-hidden="true"
                    className={`block h-2 w-3 shrink-0 rounded-[2px] ${blockFill(kind).className}`}
                    style={blockFill(kind).style}
                  />
                ) : null}
                <EventIcon kind={kind} />
                <span>{STYLES[kind].label}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

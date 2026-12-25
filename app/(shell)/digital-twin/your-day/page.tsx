import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import {
  readPersonalRange,
  readPersonalReplay,
} from "@/features/digital-twin/day/data/your-day-personal";
import {
  demoRangeDefaults,
  demoRangeMetrics,
} from "@/features/digital-twin/day/data/your-day-demo-range";
import { yourDayKit } from "@/features/digital-twin/day/data/your-day-kit";
import {
  demoRangeTimeline,
  yourDayReplayFixtures,
} from "@/features/digital-twin/day/data/your-day-replay-demo";
import {
  parseTimeSelection,
  selectionDays,
  type SelectionQuery,
} from "@/features/digital-twin/day/time-selection";
import { YourDayScreen } from "@/features/digital-twin/day/your-day-screen";
import { YourDayViewerZone } from "@/features/digital-twin/day/your-day-viewer-zone";
import {
  YOUR_DAY_ZONE_COOKIE,
  zoneFromCookie,
} from "@/features/digital-twin/day/your-day-zone";
import {
  PICKED_PERSON_COPY,
  replayDecision,
} from "@/features/digital-twin/picked-person";
import {
  hasSelfSubject,
  pickedPerson,
} from "@/features/digital-twin/picked-person-server";
import {
  TwinHeroDayBody,
  TwinHeroDayPending,
} from "@/features/digital-twin/twin-hero-stage";
import { YOUR_DAY_COPY } from "@/features/digital-twin/twin-page-copy";
import { lockedScreen } from "@/features/vault/page-gate";
import { findAppUserId } from "@/infrastructure/current-user";
import { dataMode } from "@/infrastructure/data-mode";
import { vitronicEnv } from "@/infrastructure/env";
import { vaultDecisionForPage } from "@/infrastructure/vault-runtime";
import {
  DEMO_PERSON_A,
  DEMO_REFERENCE_DAY,
  DEMO_TEN_DAYS,
  DEMO_TIME_ZONE,
  demoPerson,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";
import { localClock } from "@/packages/query-tools/replay/local-time";
import { type PopulationContext } from "@/packages/biomarkers/population";

/** What a demo person's record says about them for published ranges: age only, no sex. */
const demoPopulation = (subjectRef: string): PopulationContext => {
  const age = demoPerson(subjectRef)?.age_years;
  return typeof age === "number" ? { ageYears: age } : {};
};
import { nightSummaries } from "@/packages/query-tools/replay/nights";

const COPY = YOUR_DAY_COPY.personal;

/**
 * Your Day: one day or a range of up to a year (#866), chosen in the date
 * picker and carried in the URL as calendar dates only. Old Your 10-Days
 * links redirect here.
 */

type ReplayQuery = SelectionQuery & Readonly<{ subject?: string | string[] }>;

const REPLAY = PICKED_PERSON_COPY.replay;

/**
 * Said in place of the replay when the person picked on Your Twin is someone
 * else: Replay reads only your own readings, and never plays them under their
 * body. The way back is one the person can take.
 */
const NotYourDay = ({ text, next }: Readonly<{ text: string; next: string }>) => (
  <section className="surface mt-6 px-4 py-5 text-sm">
    <p role="status">{text}</p>
    <p className="text-muted-foreground mt-2">{next}</p>
    <p className="mt-3">
      <Link href={REPLAY.twinHref} className="underline">
        {REPLAY.backToTwin}
      </Link>
    </p>
  </section>
);

async function PersonalReplay({ query }: Readonly<{ query: ReplayQuery }>) {
  const gate = await vaultDecisionForPage();
  if (!gate.ok) return (await lockedScreen({ headingLevel: 2 })) ?? <p>{COPY.signIn}</p>;
  if (!gate.actorId || !gate.keys) return <p>{COPY.unlock}</p>;
  const userId = await findAppUserId(gate.actorId);
  if (!userId) return <p>{COPY.noAccount}</p>;
  const who = await pickedPerson(
    userId,
    Array.isArray(query.subject) ? query.subject[0] : query.subject,
  );
  const decision = replayDecision(
    who,
    who.kind === "own" || who.kind === "demo" ? true : await hasSelfSubject(userId),
  );
  if (decision.kind === "notice") {
    return <NotYourDay text={decision.text} next={decision.next ?? ""} />;
  }
  // The demo body is a reference body: your own day plays on it, and says so.
  const onDemo = decision.kind === "own" && decision.onDemoBody;
  // The zone comes from a first-party cookie, never the URL (your-day-zone.ts).
  const stored = (await cookies()).get(YOUR_DAY_ZONE_COOKIE)?.value;
  const timeZone = zoneFromCookie(stored);
  if (timeZone === null) return <YourDayViewerZone fallback={stored !== undefined} />;
  const today = localClock(new Date(), timeZone).day;
  // Checked before any read: a malformed or too long range reads one day only.
  const { selection, problem } = parseTimeSelection(query, today);
  const actor = gate.actorId;
  const failed = (what: string) => (error: unknown) => {
    console.error(
      `[digital-twin] personal ${what} read failed`,
      error instanceof Error ? error.name : "unknown",
    );
    return null;
  };
  const [replay, summary] = await Promise.all([
    // A range's replay starts on its first day; later days load as play reaches them.
    readPersonalReplay(
      actor,
      userId,
      selection.mode === "day" ? selection.day : selection.start,
      timeZone,
    ).catch(failed("day replay")),
    selection.mode === "range"
      ? readPersonalRange(actor, userId, selectionDays(selection), timeZone).catch(
          failed("range"),
        )
      : null,
  ]);
  if (!replay) return <p role="alert">{COPY.loadFailed}</p>;
  return (
    <YourDayScreen
      personal
      selection={selection}
      problem={problem}
      rangeData={selection.mode === "range" ? { kind: "personal", summary } : null}
      demoDays={[replay]}
      demoIdentity={replay.selection}
      bodyNote={onDemo ? REPLAY.onDemoBody : undefined}
    >
      <div className="p-4 text-sm">
        <p>{COPY.heading(timeZone)}</p>
        <p className="text-muted-foreground mt-2">{COPY.sources}</p>
      </div>
    </YourDayScreen>
  );
}

export default function YourDayPage({
  searchParams,
}: Readonly<{ searchParams: Promise<ReplayQuery> }>) {
  return (
    <>
      {/* Opened directly, Your Twin is not mounted: Your Day reads its body itself (#1069). */}
      <TwinHeroDayBody bodyLoopConfigured={vitronicEnv() !== null} />
      <Suspense
        fallback={<TwinHeroDayPending>{YOUR_DAY_COPY.loadingDay}</TwinHeroDayPending>}
      >
        <DayReplay searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function DayReplay({
  searchParams,
}: Readonly<{ searchParams: Promise<ReplayQuery> }>) {
  const query = await searchParams;
  const personal = dataMode() === "personal";
  return personal ? <PersonalReplay query={query} /> : <SyntheticReplay query={query} />;
}

/** The demo person's day or range; presets end on the last demo day. */
function SyntheticReplay({ query }: Readonly<{ query: SelectionQuery }>) {
  const history = demoReplayDays(DEMO_PERSON_A);
  const scope = { subject_ref: DEMO_PERSON_A, time_zone: DEMO_TIME_ZONE };
  const { selection, problem } = parseTimeSelection(
    query,
    DEMO_REFERENCE_DAY,
    DEMO_TEN_DAYS.at(-1) ?? DEMO_REFERENCE_DAY,
  );
  const days = selectionDays(selection);
  // A single day comes from the same demo history as a range, not only the ten.
  const shown =
    selection.mode === "day"
      ? [...new Set([...DEMO_TEN_DAYS, selection.day])]
      : DEMO_TEN_DAYS;
  const kit = yourDayKit(history, scope, [...new Set([...DEMO_TEN_DAYS, ...days])]);
  const metrics =
    selection.mode === "range"
      ? demoRangeMetrics(
          history,
          days,
          days.map((day) => kit[day]?.score?.score ?? null),
        )
      : [];
  return (
    <YourDayScreen
      selection={selection}
      problem={problem}
      rangeData={
        selection.mode === "range"
          ? {
              kind: "demo",
              nights: nightSummaries(
                history,
                { ...scope, origin: "synthetic_demo" },
                days,
              ),
              // Only what the range's cards draw, not each day's hours and steps.
              cards: days.flatMap((day) => {
                const one = kit[day];
                return one ? [{ day, score: one.score, stepsTotal: one.stepsTotal }] : [];
              }),
              metrics,
              defaults: demoRangeDefaults(metrics),
            }
          : null
      }
      demoDays={yourDayReplayFixtures(shown)}
      demoIdentity={scope}
      // The demo person's age is on record, so age-specific ranges can place a value.
      population={demoPopulation(scope.subject_ref)}
      rangeTimeline={selection.mode === "range" ? demoRangeTimeline(days) : undefined}
      kit={Object.fromEntries(
        shown.flatMap((day) => (kit[day] ? [[day, kit[day]]] : [])),
      )}
    />
  );
}

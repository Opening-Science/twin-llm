import { cookies } from "next/headers";

import {
  YOUR_DAY_ZONE_COOKIE,
  zoneFromCookie,
} from "@/features/digital-twin/day/your-day-zone";
import Link from "next/link";

import {
  otherPeriodLinks,
  PICKED_PERSON_COPY,
  recapBase,
  recapDecision,
} from "@/features/digital-twin/picked-person";
import { DEMO_SUBJECT_ID } from "@/features/digital-twin/demo-subject";
import { pickedPerson } from "@/features/digital-twin/picked-person-server";
import { OWN_RECAP, RECAP_COPY } from "@/features/digital-twin/recap/recap-copy";
import {
  personalHistory,
  recapDates,
  recapDevices,
} from "@/features/digital-twin/recap/recap-personal-history";
import { readPersonalRecap } from "@/features/digital-twin/recap/recap-personal-server";
import {
  asOwnRoutes,
  routeOfDay,
  routesByDay,
  routeWindow,
  withRouteWalk,
} from "@/features/digital-twin/recap/recap-real-routes";
import {
  onFootByDay,
  withOnFoot,
  withWhoopOnFoot,
} from "@/features/digital-twin/recap/recap-pace";
import { recapScanUrl } from "@/features/digital-twin/recap/recap-scan";
import { findAppUserId } from "@/infrastructure/current-user";
import { readRoutes } from "@/infrastructure/personal-routes";
import { vaultDecisionForPage } from "@/infrastructure/vault-runtime";
import { localClock } from "@/packages/query-tools/replay/local-time";
import { recapDemoDays } from "@/features/digital-twin/recap/recap-demo";
import {
  buildRecap,
  parsePeriod,
  recapIsEmpty,
} from "@/features/digital-twin/recap/recap-model";
import { demoStreetWalk } from "@/features/digital-twin/recap/recap-street-walks";
import { RecapStory } from "@/features/digital-twin/recap/recap-story";
import { lockedScreen } from "@/features/vault/page-gate";
import { dataMode } from "@/infrastructure/data-mode";
import {
  DEMO_TEN_DAYS,
  demoReplayDays,
  DEMO_PERSON_A,
} from "@/packages/query-tools/replay/demo-days";
import { dayCards } from "@/packages/query-tools/replay/sleep-cards";

type Query = Readonly<{
  period?: string | string[];
  card?: string | string[];
  subject?: string | string[];
}>;

const one = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/**
 * Your own Recap (#1034): the same cards and periods, from your Oura, WHOOP
 * and Google Health data, or a scan subject's linked WHOOP (?subject=).
 * Devices are never averaged; recap-personal picks one per card per day.
 */
async function PersonalRecap({
  period,
  card,
  subject,
}: Readonly<{
  period: ReturnType<typeof parsePeriod>;
  card?: string;
  subject?: string;
}>) {
  const gate = await vaultDecisionForPage();
  const userId = gate.ok && gate.actorId ? await findAppUserId(gate.actorId) : null;
  if (!gate.ok || !gate.actorId || !userId) {
    return (
      <section className="surface mt-6 px-4 py-5">
        <p className="text-muted-foreground text-sm">{RECAP_COPY.unavailable}</p>
      </section>
    );
  }
  const zone =
    zoneFromCookie((await cookies()).get(YOUR_DAY_ZONE_COOKIE)?.value) ?? "Europe/Zurich";
  const dates = recapDates(localClock(new Date(), zone).day);
  // The twin page passes whoever is picked; picking yourself is your own Recap.
  // Someone who can't be opened is said so, never replaced by your own story.
  const decision = recapDecision(await pickedPerson(userId, subject));
  if (decision.kind === "notice") return <RecapNotice text={decision.text} ownLink />;
  const picked = decision.kind === "subject" ? decision : undefined;
  const onDemoBody = decision.kind === "own" && decision.onDemoBody;
  const other = picked?.id;
  const span = routeWindow(dates);
  const [rows, routes] = await Promise.all([
    readPersonalRecap(gate.actorId, userId, dates, zone, other),
    span === null
      ? []
      : readRoutes(gate.actorId, userId, other ?? null, span.from, span.to),
  ]);
  // Their own scan in the body views (not the shared closing card): the subject's, else
  // Self's; the demo body without one or with the vault locked.
  // The demo body stays the demo body: no one's scan stands in for it.
  const bodyUrl = onDemoBody
    ? null
    : await recapScanUrl({
        userId,
        actor: gate.actorId,
        subjectId: other ?? null,
      });
  // Walks from imported GPX routes (Customize · Data) fill days a wearable left empty.
  const walks = routesByDay(routes, zone);
  const filled = withRouteWalk(walks);
  // The same tracks as walks and runs by pace, for the Walking and running card,
  // then WHOOP's own walks and runs with a distance, where no track has one.
  const onFoot = withOnFoot(onFootByDay(routes, zone));
  const recap = asOwnRoutes(
    buildRecap(
      personalHistory(
        rows.map((row) => ({
          ...row,
          day: withWhoopOnFoot(row.workouts)(onFoot(filled(row.day))),
        })),
      ),
      period,
      undefined,
      routeOfDay(walks),
      recapDevices(rows).join(" · ") || undefined,
      picked ? { kind: "subject", name: picked.name } : OWN_RECAP,
    ),
  );
  const base = recapBase(other ?? (onDemoBody ? DEMO_SUBJECT_ID : null));
  // Whenever the body is the demo body (picked, or no scan to show), say so.
  const demoNote =
    bodyUrl !== null
      ? undefined
      : picked
        ? PICKED_PERSON_COPY.recap.subjectOnDemoBody
        : PICKED_PERSON_COPY.recap.onDemoBody;
  if (recapIsEmpty(recap)) {
    // Say it is empty, for this period, and keep the way to the others.
    const words = RECAP_COPY.periodWord[period];
    return (
      <RecapNotice
        text={
          picked
            ? PICKED_PERSON_COPY.recap.emptySubject(picked.name, words)
            : PICKED_PERSON_COPY.recap.emptyOwn(words)
        }
        ownLink={picked !== undefined}
        periods={otherPeriodLinks(base, period)}
      />
    );
  }
  return (
    <RecapStory
      key={`${other ?? "self"}-${period}`}
      recap={recap}
      initialCard={card}
      closeHref="/digital-twin"
      basePath={base}
      data={other ? "subject" : "own"}
      bodyUrl={bodyUrl}
      noteOverride={demoNote}
    />
  );
}

/** A plain sentence in place of the story, with the other periods and a way to your own Recap. */
const RecapNotice = ({
  text,
  ownLink,
  periods = [],
}: Readonly<{
  text: string;
  ownLink: boolean;
  periods?: readonly Readonly<{ href: string; label: string }>[];
}>) => (
  <section className="surface mt-6 px-4 py-5">
    <p className="text-sm" role="status">
      {text}
    </p>
    {periods.length > 0 ? (
      <nav aria-label={PICKED_PERSON_COPY.recap.otherPeriods} className="mt-3 text-sm">
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          {periods.map((one) => (
            <li key={one.href}>
              <Link href={one.href} className="underline">
                {one.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    ) : null}
    {ownLink ? (
      <p className="mt-3 text-sm">
        <Link href={PICKED_PERSON_COPY.recap.ownHref} className="underline">
          {PICKED_PERSON_COPY.recap.openOwn}
        </Link>
      </p>
    ) : null}
  </section>
);

/**
 * Twin Recap (#1018): the synthetic demo person's habits and numbers as a
 * tap-through story, for the last day up to the last six months. Worked out
 * here, so the page sends the story, not the months behind it.
 */
export default async function TwinRecapPage({
  searchParams,
}: Readonly<{ searchParams: Promise<Query> }>) {
  const locked = await lockedScreen({ headingLevel: 2 });
  if (locked) return locked;
  const query = await searchParams;
  const period = parsePeriod(query.period);
  if (dataMode() === "personal") {
    return (
      <PersonalRecap
        period={period}
        card={one(query.card)}
        subject={one(query.subject)}
      />
    );
  }
  const lastDay = DEMO_TEN_DAYS.at(-1);
  const night = lastDay ? dayCards(demoReplayDays(DEMO_PERSON_A), lastDay) : null;
  const recap = buildRecap(
    recapDemoDays(),
    period,
    {
      stages: night?.stages ?? null,
      score: night?.score ?? null,
    },
    (day) =>
      day.walkKm === null || day.walkMinutes === null
        ? null
        : demoStreetWalk(day.walkKm, day.walkMinutes),
  );
  const card = Array.isArray(query.card) ? query.card[0] : query.card;
  return (
    <RecapStory
      key={period}
      recap={recap}
      initialCard={card}
      closeHref="/digital-twin"
      basePath="/digital-twin/recap"
    />
  );
}

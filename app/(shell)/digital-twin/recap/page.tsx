import { cookies } from "next/headers";

import {
  YOUR_DAY_ZONE_COOKIE,
  zoneFromCookie,
} from "@/features/digital-twin/day/your-day-zone";
import {
  firstName,
  OWN_RECAP,
  RECAP_COPY,
} from "@/features/digital-twin/recap/recap-copy";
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
import { database } from "@/infrastructure/database";
import {
  cipherForUser,
  PersonalDataLockedError,
} from "@/infrastructure/field-cipher-runtime";
import { readRoutes } from "@/infrastructure/personal-routes";
import { vaultDecisionForPage } from "@/infrastructure/vault-runtime";
import { localClock } from "@/packages/query-tools/replay/local-time";
import { recapDemoDays } from "@/features/digital-twin/recap/recap-demo";
import { buildRecap, parsePeriod } from "@/features/digital-twin/recap/recap-model";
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

/** A scan subject of this user who is not Self, or undefined. */
/**
 * A subject of this person's other than Self, with the first name their
 * recap uses on screen; null when the label does not open (a locked vault),
 * and the recap then says "they".
 */
const otherSubject = async (userId: string, id: string) => {
  const row = await database().vitronicSubject.findFirst({
    where: { id, userId, isSelf: false },
    select: { id: true, label: true },
  });
  if (!row) return undefined;
  try {
    const cipher = await cipherForUser(userId);
    return {
      id: row.id,
      name: firstName(cipher.openText("vitronic_subjects", "label", row.id, row.label)),
    };
  } catch (error) {
    if (error instanceof PersonalDataLockedError) return { id: row.id, name: null };
    throw error;
  }
};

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
  const picked = subject ? await otherSubject(userId, subject) : undefined;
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
  const bodyUrl = await recapScanUrl({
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
  const base = other
    ? `/digital-twin/recap?${new URLSearchParams({ subject: other }).toString()}`
    : "/digital-twin/recap";
  return (
    <RecapStory
      key={`${other ?? "self"}-${period}`}
      recap={recap}
      initialCard={card}
      closeHref="/digital-twin"
      basePath={base}
      data={other ? "subject" : "own"}
      bodyUrl={bodyUrl}
    />
  );
}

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

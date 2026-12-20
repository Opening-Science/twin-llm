import { cookies } from "next/headers";

import { connectedDayObservations } from "@/features/digital-twin/day/data/your-day-personal-observations";
import {
  YOUR_DAY_ZONE_COOKIE,
  zoneFromCookie,
} from "@/features/digital-twin/day/your-day-zone";
import { personalRecapDays } from "@/features/digital-twin/recap/recap-personal";
import {
  ouraSleepPeriods,
  personalHistory,
  recapDates,
  recapDevices,
} from "@/features/digital-twin/recap/recap-personal-history";
import { getLatestGoogleHealthBundle } from "@/features/google-health/connection";
import { getLatestOuraBundle } from "@/features/oura/connection";
import { getLatestWhoopBundle } from "@/features/whoop/connection";
import { getLatestSubjectWhoopBundle } from "@/features/whoop/subject-connection";
import { findAppUserId } from "@/infrastructure/current-user";
import { vaultDecisionForPage } from "@/infrastructure/vault-runtime";
import { localClock } from "@/packages/query-tools/replay/local-time";
import { recapDemoDays } from "@/features/digital-twin/recap/recap-demo";
import { buildRecap, parsePeriod } from "@/features/digital-twin/recap/recap-model";
import { demoWalkRoute } from "@/features/digital-twin/recap/recap-route";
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
  if (!gate.ok || !gate.actorId) return null;
  const userId = await findAppUserId(gate.actorId);
  if (!userId) return null;
  const zone =
    zoneFromCookie((await cookies()).get(YOUR_DAY_ZONE_COOKIE)?.value) ?? "Europe/Zurich";
  const bundles: readonly (readonly [unknown, string])[] = subject
    ? [[await getLatestSubjectWhoopBundle(userId, subject), "WHOOP"]]
    : [
        [await getLatestOuraBundle(userId), "Oura"],
        [await getLatestWhoopBundle(userId), "WHOOP"],
        [await getLatestGoogleHealthBundle(userId), "Google Health"],
      ];
  const dates = recapDates(localClock(new Date(), zone).day);
  const observations = bundles.flatMap(([bundle, source]) =>
    bundle === null
      ? []
      : dates.flatMap((day) => connectedDayObservations(bundle, source, day, zone)),
  );
  const sleepPeriods = bundles.flatMap(([bundle, source]) =>
    source === "Oura" ? ouraSleepPeriods(bundle, zone) : [],
  );
  const rows = personalRecapDays(dates, observations, sleepPeriods, zone);
  const recap = buildRecap(
    personalHistory(rows),
    period,
    undefined,
    undefined,
    recapDevices(rows).join(" · ") || undefined,
  );
  const base = subject
    ? `/digital-twin/recap?${new URLSearchParams({ subject }).toString()}`
    : "/digital-twin/recap";
  return (
    <RecapStory
      key={`${subject ?? "self"}-${period}`}
      recap={recap}
      initialCard={card}
      closeHref="/digital-twin"
      basePath={base}
      real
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
        : demoWalkRoute(day.walkKm, day.walkMinutes),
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

import { DigitalTwinFrame } from "@/features/digital-twin/digital-twin-frame";
import { RECAP_COPY } from "@/features/digital-twin/recap/recap-copy";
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

type Query = Readonly<{ period?: string | string[]; card?: string | string[] }>;

/**
 * Twin Recap (#1018): the synthetic demo person's habits and numbers as a
 * tap-through story, for the last day up to the last six months. Worked out
 * here, so the page sends the story, not the months behind it.
 */
export default async function TwinRecapPage({
  searchParams,
}: Readonly<{ searchParams: Promise<Query> }>) {
  const locked = await lockedScreen();
  if (locked) return locked;
  if (dataMode() === "personal") {
    return (
      <DigitalTwinFrame>
        <section className="surface mt-6 px-4 py-5">
          <p className="text-muted-foreground text-sm">{RECAP_COPY.personal}</p>
        </section>
      </DigitalTwinFrame>
    );
  }
  const query = await searchParams;
  const period = parsePeriod(query.period);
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

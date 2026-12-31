import type { Metadata } from "next";

import { parseQuestion } from "@/features/health-map/daily-questions";
import { HealthMapScreen } from "@/features/health-map/health-map-screen";
import {
  HEALTH_MAP_TITLE,
  parseOrgan,
  parseView,
} from "@/features/health-map/map-screen-model";
import { syntheticPersonMap } from "@/packages/health-map/synthetic-person";

export const metadata: Metadata = { title: HEALTH_MAP_TITLE };

const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/**
 * `/health-map?view=daily|body&organ=<key>&q=<question>`: the map of the
 * synthetic person. It reads no personal record, so it needs no unlock; a view
 * or organ it does not know just opens the page on Daily life.
 */
export default async function HealthMapPage({
  searchParams,
}: Readonly<{ searchParams: Promise<Record<string, string | string[] | undefined>> }>) {
  const params = await searchParams;
  return (
    <HealthMapScreen
      map={syntheticPersonMap()}
      initialView={parseView(one(params.view))}
      organ={parseOrgan(one(params.organ))}
      initialQuestion={parseQuestion(one(params.q))}
    />
  );
}

import "server-only";

import type { AgentOffer } from "@/infrastructure/agents";
import {
  featureAllowed,
  type FeatureStorePorts,
} from "@/infrastructure/feature-switch-store";
import { fetchChatCatalog } from "@/infrastructure/fetch-model-catalog";
import {
  answerersWithoutSpecialists,
  type CatalogModel,
  isNamedSpecialist,
  listedWithoutSpecialists,
} from "@/infrastructure/model-catalog";

/**
 * The "Specialists" feature switch (#1262) in front of the chat's catalog.
 * Off, the named specialists are neither listed nor picked by Auto, which
 * then answers as General with the chat's own tools. The models themselves
 * and everything a question may read stay as they were, so a switch that
 * cannot be read follows its default.
 */

type Catalog = readonly CatalogModel[];

export type SpecialistsPorts = Readonly<{
  switchedOff: (userId: string | null) => Promise<boolean>;
  catalog: (skills: AgentOffer["skills"]) => Promise<Catalog | null>;
}>;

/** Whether this person switched the named specialists off; null is someone with no row yet. */
export const specialistsSwitchedOff = async (
  userId: string | null,
  ports: Partial<FeatureStorePorts> = {},
): Promise<boolean> => !(await featureAllowed(userId, "specialists", ports));

const PORTS: SpecialistsPorts = {
  switchedOff: (userId) => specialistsSwitchedOff(userId),
  catalog: (skills) => fetchChatCatalog(skills),
};

const holdsSpecialist = (catalog: Catalog): boolean =>
  catalog.some(({ agent }) => agent !== undefined && isNamedSpecialist(agent));

const catalogFor = async (
  userId: string | null,
  skills: AgentOffer["skills"],
  ports: SpecialistsPorts,
  without: (catalog: Catalog) => Catalog,
): Promise<Catalog | null> => {
  const [catalog, off] = await Promise.all([
    ports.catalog(skills),
    ports.switchedOff(userId),
  ]);
  // Where none can run, Settings cannot turn the switch back on, so a stored "off" changes nothing.
  return catalog !== null && off && holdsSpecialist(catalog) ? without(catalog) : catalog;
};

/** The rows this person's pickers and forms list. */
export const listedCatalogFor = (
  userId: string | null,
  skills: AgentOffer["skills"],
  ports: SpecialistsPorts = PORTS,
): Promise<Catalog | null> => catalogFor(userId, skills, ports, listedWithoutSpecialists);

/**
 * The rows a turn is planned and answered from. `requested` are the ids the
 * turn names: a specialist among them stays, so that the answer's start can
 * refuse it by name (`features/chat/start-answer.ts`).
 */
export const answeringCatalogFor = (
  userId: string | null,
  skills: AgentOffer["skills"],
  requested: readonly string[],
  ports: SpecialistsPorts = PORTS,
): Promise<Catalog | null> =>
  catalogFor(userId, skills, ports, (catalog) =>
    answerersWithoutSpecialists(catalog, requested),
  );

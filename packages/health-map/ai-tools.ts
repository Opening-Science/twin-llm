import { tool } from "ai";

import { modelInputSchema } from "@/packages/query-tools/model-schema";

import { connect, connectInput } from "./connect";
import { openMap, openMapInput } from "./open-map";
import type { RefLedger } from "./ref-ledger";
import { rememberInput, type ProposalStore } from "./remember";
import type { HealthMap } from "./shape";

export const OPEN_MAP_TOOL = "open_map";
export const CONNECT_TOOL = "connect_two_things";
export const REMEMBER_TOOL = "remember_it";

export const HEALTH_MAP_TOOLS = [OPEN_MAP_TOOL, CONNECT_TOOL, REMEMBER_TOOL] as const;

/**
 * What the three map tools need. The chat gets them only when a caller passes
 * these (`createChatTools`'s `healthMap` option), and today none does: the
 * feature is off by default and reads a synthetic person only.
 */
export type HealthMapToolDeps = Readonly<{
  /** The map as it is now; read on every call. */
  map: () => HealthMap;
  proposals: ProposalStore;
  /**
   * The source refs tools returned in this conversation. The map tools note
   * their own results here; Remember it accepts no other source.
   */
  refs: RefLedger;
  /** The model answering, recorded on anything it suggests. */
  model: string;
  /** Today's date, YYYY-MM-DD. */
  today: () => string;
}>;

export const createHealthMapTools = (deps: HealthMapToolDeps) => ({
  [OPEN_MAP_TOOL]: tool({
    description:
      "Open the small part of the person's health map that fits the question: at most 12 dots " +
      "(things like sleep length, a blood result or an organ) and the accepted links between " +
      "them, each with its sources, date and how sure it is. Measured links mean seen together, " +
      "not that one causes the other.",
    inputSchema: modelInputSchema(openMapInput),
    execute: async (input) => {
      const opened = openMap(deps.map(), input);
      deps.refs.note(opened);
      return opened;
    },
  }),
  [CONNECT_TOOL]: tool({
    description:
      "Find how two things on the person's health map are connected: the shortest path over " +
      "accepted links, with what supports each step. Give dot ids or labels.",
    inputSchema: modelInputSchema(connectInput),
    execute: async (input) => {
      const connection = connect(deps.map(), input);
      deps.refs.note(connection);
      return connection;
    },
  }),
  [REMEMBER_TOOL]: tool({
    description:
      "Propose a new link on the person's health map. Its sources must be refs a tool returned in " +
      "this conversation; anything else is refused. Nothing is saved: the " +
      "proposal waits until the person accepts it, and until then it is never used in an answer.",
    inputSchema: modelInputSchema(rememberInput),
    execute: async (input) =>
      deps.proposals.propose(deps.map(), input, {
        model: deps.model,
        today: deps.today(),
        knownRef: deps.refs.has,
      }),
  }),
});

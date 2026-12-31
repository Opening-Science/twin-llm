import type {
  DataMode,
  ExoscalePersonalData,
  LlmProvider,
} from "@/infrastructure/data-mode-policy";

import type { GbdSource } from "@/infrastructure/gbd-source";

/**
 * "Where your data goes", from the server's real configuration.
 *
 * Which provider runs is read from env at startup (`LOCAL_ONLY`,
 * `LLM_PROVIDER`), so the step shows it read-only and says who can change
 * it, rather than offering a switch that could not do anything. The words
 * are for the person, so no env names or commands appear in them (#480). The rows follow
 * docs/providers.md, "What leaves the host"; keep them in step.
 */

export type ResidencyConfig = Readonly<{
  localOnly: boolean;
  provider: LlmProvider;
  dataMode: DataMode;
  /** Where chat takes the disease figures from (`gbd-source.ts`). */
  gbd: GbdSource;
  /** `OLLAMA_BASE_URL` is on loopback; only read when the provider is ollama. */
  ollamaOnLoopback: boolean;
  /** `EXOSCALE_PERSONAL_DATA`; only read when the provider is exoscale. */
  exoscalePersonalData: ExoscalePersonalData;
}>;

/** Where a row's data ends up, said in a word as well as a sentence. */
export type ResidencyTone = "stays" | "leaves" | "download" | "off";

export type ResidencyRow = Readonly<{
  id: string;
  label: string;
  where: string;
  tone: ResidencyTone;
}>;

export type ResidencyChoice = "local-only" | "own-cloud" | "other";

export const RESIDENCY_TONE_LABEL: Readonly<Record<ResidencyTone, string>> = {
  stays: "Stays here",
  leaves: "Leaves",
  download: "Download",
  off: "Off",
};

const EXOSCALE_DESTINATION: Readonly<Record<ExoscalePersonalData, string>> = {
  off: "Sent to our own open models on Exoscale in Switzerland, synthetic data only.",
  "consented-pilot":
    "Sent to our own open models on Exoscale in Switzerland. Personal data goes there only in a pilot whose participants have agreed. Each request is listed under Privacy › What left this computer.",
};

/** Shown only when that Ollama is not on this computer. */
const OTHER_OLLAMA =
  "Sent to an Ollama server on another computer, the one set up for TwinLLM.";

const PROVIDER_DESTINATION: Readonly<Record<Exclude<LlmProvider, "exoscale">, string>> = {
  ollama: OTHER_OLLAMA,
  infomaniak:
    "Sent to Infomaniak in Switzerland (older setup). Synthetic data only, never with wearable data.",
  openrouter: "Sent to OpenRouter. Synthetic data only, never with wearable data.",
  "remote-gpu":
    "Sent to a rented graphics server over a secure connection. Synthetic data only, never with wearable data.",
};

/** The disease figures row: where they are read or asked. */
const gbdWhere = (config: ResidencyConfig): Pick<ResidencyRow, "where" | "tone"> => {
  switch (config.gbd) {
    case "imported":
      return {
        where: "Stays on this computer: TwinLLM reads the figures imported here.",
        tone: "stays",
      };
    case "remote":
      return {
        where:
          "TwinLLM sends the cause, place and year it needs to the world disease figures server, not your own words.",
        tone: "leaves",
      };
    case "none":
      return {
        where: "Not set up here.",
        tone: "off",
      };
  }
};

export const PROVIDER_NAME: Readonly<Record<LlmProvider, string>> = {
  exoscale: "Exoscale (our own models, Switzerland)",
  ollama: "Ollama",
  infomaniak: "Infomaniak (older setup)",
  openrouter: "OpenRouter",
  "remote-gpu": "Rented graphics server",
};

const modelOnThisMachine = (config: ResidencyConfig): boolean =>
  config.localOnly || (config.provider === "ollama" && config.ollamaOnLoopback);

export const residencyChoice = (config: ResidencyConfig): ResidencyChoice =>
  config.localOnly
    ? "local-only"
    : config.provider === "exoscale"
      ? "own-cloud"
      : "other";

export const HOW_TO_SWITCH =
  "Whoever runs TwinLLM here sets this and restarts it. It can't be changed in the browser.";

export const residencyRows = (config: ResidencyConfig): readonly ResidencyRow[] => [
  {
    id: "chat",
    label:
      "Your questions and earlier messages, what is open on your screen (names and dates, no values), skills you run, twin notes, wearable summaries, body scan measurements, and what the tools looked up",
    where: modelOnThisMachine(config)
      ? "Stays on this computer: the model runs here."
      : config.provider === "exoscale"
        ? EXOSCALE_DESTINATION[config.exoscalePersonalData]
        : PROVIDER_DESTINATION[config.provider],
    tone: modelOnThisMachine(config) ? "stays" : "leaves",
  },
  {
    id: "embeddings",
    label: "Guideline and knowledge search",
    where:
      config.localOnly || config.ollamaOnLoopback
        ? "Stays on this computer."
        : "The search text goes to an Ollama server on another computer, the one set up for TwinLLM.",
    tone: config.localOnly || config.ollamaOnLoopback ? "stays" : "leaves",
  },
  {
    id: "wearables",
    label: "Wearable data",
    where:
      "Downloaded from each maker's cloud after you sign in there. TwinLLM sends them your sign-in and the dates it asks for, but none of your health data.",
    tone: "download",
  },
  {
    // Each switch says exactly what is sent (`infrastructure/live-sources.ts`).
    id: "lookups",
    label: "Online lookups (PubMed, Ensembl)",
    where: config.localOnly
      ? "Off when TwinLLM runs only on this computer."
      : "Off until you switch one on. Then the search terms the model writes go to that service.",
    tone: config.localOnly ? "off" : "leaves",
  },
  {
    id: "gbd",
    label: "Population data (GBD)",
    ...gbdWhere(config),
  },
  {
    id: "services",
    label: "Analytics and sign-in (PostHog, Arcjet, Clerk)",
    where: config.localOnly
      ? "Off when TwinLLM runs only on this computer."
      : "Used only when whoever runs TwinLLM here has set them up.",
    tone: config.localOnly ? "off" : "leaves",
  },
  {
    id: "bodyloop",
    label: "BodyLoop scan",
    where: "Read straight from the scanner, or from files you import.",
    tone: "stays",
  },
  {
    id: "genome",
    label: "Genome (Ark)",
    where:
      "Your genome stays on your Ark. TwinLLM reads its status and a list of what's on it, and gets a report only after you release it on your phone.",
    tone: "stays",
  },
  {
    id: "raw-data",
    label: "Raw wearable data, body scan models and markers",
    where: "Stays on this computer.",
    tone: "stays",
  },
  {
    // Every sync sends a sign-in to its maker, so this row is not "Stays here".
    id: "wearable-sign-ins",
    label: "Wearable sign-ins",
    where: "Kept on this computer, and sent only to the maker they belong to.",
    tone: "leaves",
  },
];

export const dataModeSentence = (mode: DataMode): string =>
  mode === "synthetic"
    ? "This TwinLLM uses synthetic data."
    : "This TwinLLM uses personal data, so OpenRouter, Infomaniak and the rented graphics server are switched off, and Exoscale is used only in a pilot whose participants have agreed.";

/** The line under the "what do you want to explore" box. */
export const interestHint = (config: ResidencyConfig): string => {
  const chat = residencyRows(config).find((row) => row.id === "chat");
  return chat?.tone === "leaves"
    ? `Leave out names and other personal details. What you type goes to the model that writes the starters. ${chat.where}`
    : "Leave out names and other personal details. What you type stays on this computer.";
};

import { describe, expect, test } from "bun:test";

import {
  dataModeSentence,
  HOW_TO_SWITCH,
  interestHint,
  residencyChoice,
  type ResidencyConfig,
  residencyRows,
} from "./data-residency";

const localOnly: ResidencyConfig = {
  localOnly: true,
  provider: "ollama",
  dataMode: "synthetic",
  gbd: "none",
  ollamaOnLoopback: true,
  exoscalePersonalData: "off",
};

const where = (config: ResidencyConfig) =>
  Object.fromEntries(residencyRows(config).map((row) => [row.id, [row.tone, row.where]]));

describe("where your data goes", () => {
  test("local-only keeps the model and embeddings here and turns cloud services off", () => {
    expect(residencyChoice(localOnly)).toBe("local-only");
    expect(where(localOnly)).toEqual({
      chat: ["stays", "Stays on this computer: the model runs here."],
      embeddings: ["stays", "Stays on this computer."],
      wearables: [
        "download",
        "Downloaded from each maker's cloud after you sign in there. TwinLLM sends them your sign-in and the dates it asks for, but none of your health data.",
      ],
      lookups: ["off", "Off when TwinLLM runs only on this computer."],
      gbd: ["off", "Not set up here."],
      services: ["off", "Off when TwinLLM runs only on this computer."],
      bodyloop: ["stays", "Read straight from the scanner, or from files you import."],
      genome: [
        "stays",
        "Your genome stays on your Ark. TwinLLM reads its status and a list of what's on it, and gets a report only after you release it on your phone.",
      ],
      "raw-data": ["stays", "Stays on this computer."],
      "wearable-sign-ins": [
        "leaves",
        "Kept on this computer, and sent only to the maker they belong to.",
      ],
    });
  });

  test("exoscale sends the chat payload to our own models and GBD when set up", () => {
    const config: ResidencyConfig = {
      ...localOnly,
      localOnly: false,
      provider: "exoscale",
      gbd: "remote",
    };
    expect(residencyChoice(config)).toBe("own-cloud");
    const rows = where(config);
    expect(rows.chat).toEqual([
      "leaves",
      "Sent to our own open models on Exoscale in Switzerland, synthetic data only.",
    ]);
    expect(rows.gbd).toEqual([
      "leaves",
      "TwinLLM sends the cause, place and year it needs to the world disease figures server, not your own words.",
    ]);
    expect(rows.services).toEqual([
      "leaves",
      "Used only when whoever runs TwinLLM here has set them up.",
    ]);
    expect(rows.embeddings).toEqual(["stays", "Stays on this computer."]);
  });

  test("figures imported here stay on this machine, in local-only mode too", () => {
    const stays = [
      "stays",
      "Stays on this computer: TwinLLM reads the figures imported here.",
    ];
    expect(where({ ...localOnly, gbd: "imported" }).gbd).toEqual(stays);
    expect(where({ ...localOnly, localOnly: false, gbd: "imported" }).gbd).toEqual(stays);
  });

  test("exoscale under the consented pilot says personal data goes there, and is logged", () => {
    const config: ResidencyConfig = {
      ...localOnly,
      localOnly: false,
      provider: "exoscale",
      dataMode: "personal",
      exoscalePersonalData: "consented-pilot",
    };
    expect(where(config).chat).toEqual([
      "leaves",
      "Sent to our own open models on Exoscale in Switzerland. Personal data goes there only in a pilot whose participants have agreed. Each request is listed under Privacy › What left this computer.",
    ]);
  });

  test("the setting changes nothing for another provider", () => {
    const remote: ResidencyConfig = {
      ...localOnly,
      localOnly: false,
      provider: "openrouter",
      ollamaOnLoopback: false,
    };
    expect(where({ ...remote, exoscalePersonalData: "consented-pilot" }).chat).toEqual(
      where(remote).chat,
    );
  });

  test("the personal data sentence names every refusal", () => {
    expect(dataModeSentence("personal")).toBe(
      "This TwinLLM uses personal data, so OpenRouter, Infomaniak and the rented graphics server are switched off, and Exoscale is used only in a pilot whose participants have agreed.",
    );
    expect(dataModeSentence("synthetic")).toBe("This TwinLLM uses synthetic data.");
  });

  test("ollama elsewhere and OpenRouter read as leaving, never as local", () => {
    const remoteOllama: ResidencyConfig = {
      ...localOnly,
      localOnly: false,
      ollamaOnLoopback: false,
    };
    expect(residencyChoice(remoteOllama)).toBe("other");
    expect(where(remoteOllama).chat).toEqual([
      "leaves",
      "Sent to an Ollama server on another computer, the one set up for TwinLLM.",
    ]);
    expect(where(remoteOllama).embeddings[0]).toBe("leaves");

    const openrouter: ResidencyConfig = { ...remoteOllama, provider: "openrouter" };
    expect(where(openrouter).chat).toEqual([
      "leaves",
      "Sent to OpenRouter. Synthetic data only, never with wearable data.",
    ]);
    expect(where({ ...openrouter, gbd: "none" }).gbd).toEqual([
      "off",
      "Not set up here.",
    ]);
  });
});

describe("the rows say what really happens", () => {
  const rows = residencyRows(localOnly);
  const row = (id: string) => rows.find((one) => one.id === id);

  test("sign-ins go to their maker, so they never read as staying here", () => {
    expect(row("wearable-sign-ins")?.tone).toBe("leaves");
    expect(row("raw-data")?.label).not.toMatch(/sign-in|token/i);
  });

  test("the chat row names every kind of text a model gets, and no pictures", () => {
    const label = row("chat")?.label ?? "";
    for (const kind of [
      "questions",
      "earlier messages",
      "screen",
      "twin notes",
      "wearable",
    ])
      expect(label).toContain(kind);
    expect(label).not.toMatch(/picture|image/i);
  });
});

describe("online lookups", () => {
  test("are off in local-only mode, and otherwise never read as staying here", () => {
    expect(where(localOnly).lookups?.[0]).toBe("off");
    expect(where({ ...localOnly, localOnly: false }).lookups).toEqual([
      "leaves",
      "Off until you switch one on. Then the search terms the model writes go to that service.",
    ]);
  });
});

describe("interest hint", () => {
  test("says where the typed text goes", () => {
    expect(interestHint(localOnly)).toBe(
      "Leave out names and other personal details. What you type stays on this computer.",
    );
    expect(interestHint({ ...localOnly, localOnly: false, provider: "exoscale" })).toBe(
      "Leave out names and other personal details. What you type goes to the model that writes the starters. Sent to our own open models on Exoscale in Switzerland, synthetic data only.",
    );
  });
});

describe("plain words for the person (#480)", () => {
  const configs: readonly ResidencyConfig[] = [
    localOnly,
    { ...localOnly, localOnly: false, provider: "exoscale", dataMode: "personal" },
    { ...localOnly, localOnly: false, provider: "openrouter", ollamaOnLoopback: false },
  ];
  const developerWords = /DATA_MODE|LOCAL_ONLY|LLM_PROVIDER|\.env|loopback|bun run/;

  test("no step text names an env variable, a file or a command", () => {
    const shown = [
      HOW_TO_SWITCH,
      dataModeSentence("synthetic"),
      dataModeSentence("personal"),
      ...configs.flatMap((config) => [
        interestHint(config),
        ...residencyRows(config).flatMap((row) => [row.label, row.where]),
      ]),
    ];
    expect(shown.filter((text) => developerWords.test(text))).toEqual([]);
  });

  test("the switch line says who can change it", () => {
    expect(HOW_TO_SWITCH).toBe(
      "Whoever runs TwinLLM here sets this and restarts it. It can't be changed in the browser.",
    );
  });
});

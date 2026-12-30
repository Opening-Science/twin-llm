import { describe, expect, test } from "bun:test";
import type { CaptureResult, PostHogConfig } from "posthog-js";

import { createBrowserStatistics } from "./browser-statistics";

const CONFIG = { key: "synthetic-key", host: "https://statistics.example" };

const PAGEVIEW = {
  uuid: "e1",
  event: "$pageview",
  properties: { $pathname: "/t/cmabc123" },
} as unknown as CaptureResult;

const fakeClient = () => {
  const inits: { key: string; options: Partial<PostHogConfig> }[] = [];
  const configs: Partial<PostHogConfig>[] = [];
  const client = {
    __loaded: false,
    init: (key: string, options: Partial<PostHogConfig>) => {
      inits.push({ key, options });
      client.__loaded = true;
    },
    set_config: (options: Partial<PostHogConfig>) => {
      configs.push(options);
    },
  };
  const send = (event: CaptureResult) => {
    const hook = inits[0]?.options.before_send;
    if (typeof hook !== "function") throw new Error("the client was not started");
    return hook(event);
  };
  return { client, inits, configs, send };
};

describe("createBrowserStatistics", () => {
  test("switched off, the client is never started", () => {
    const { client, inits, configs } = fakeClient();
    createBrowserStatistics(client, CONFIG).follow(false);
    expect(inits).toEqual([]);
    expect(configs).toEqual([]);
  });

  test("switched on, it starts once with the private options", () => {
    const { client, inits, send } = fakeClient();
    const statistics = createBrowserStatistics(client, CONFIG);
    statistics.follow(true);
    statistics.follow(true);
    expect(inits).toHaveLength(1);
    expect(inits[0]?.key).toBe("synthetic-key");
    expect(inits[0]?.options).toMatchObject({
      api_host: "https://statistics.example",
      autocapture: false,
      persistence: "memory",
    });
    expect(send(PAGEVIEW)?.properties.$pathname).toBe("/t/:id");
  });

  test("switched off on an open page, every event is dropped and the refresh stops", () => {
    const { client, configs, send } = fakeClient();
    const statistics = createBrowserStatistics(client, CONFIG);
    statistics.follow(true);
    statistics.follow(false);
    expect(send(PAGEVIEW)).toBeNull();
    expect(configs.at(-1)).toEqual({ advanced_disable_flags: true });

    statistics.follow(true);
    expect(send(PAGEVIEW)).not.toBeNull();
    expect(configs.at(-1)).toEqual({ advanced_disable_flags: false });
  });
});

import { describe, expect, test } from "bun:test";

import { unstable_doesMiddlewareMatch } from "next/dist/experimental/testing/server/middleware-testing-utils.js";

import { NextFetchEvent } from "next/dist/server/web/spec-extension/fetch-event.js";
import { NextRequest } from "next/server";

import nextConfig from "./next.config";
import { config, handleRequest, type ProxySetup } from "./proxy";

/**
 * Which requests run through proxy.ts, and so have their body buffered and
 * cut at `proxyClientMaxBodySize` (#434). Only the GBD upload is left out.
 */

const runsProxy = (url: string): boolean => unstable_doesMiddlewareMatch({ config, url });

describe("proxy matcher (#434)", () => {
  test("the GBD upload is the one route the proxy leaves out", () => {
    expect(["/api/gbd/imports", "/api/gbd/imports/"].map(runsProxy)).toEqual([
      false,
      false,
    ]);
  });

  test("every other route still runs through the proxy and its body limit", () => {
    const routes = [
      `/api/gbd/imports/${"a".repeat(64)}`,
      "/api/gbd/importsx",
      "/api/gbd/status",
      "/api/personal-data/review",
      "/api/chat",
      "/api/synthea/jobs",
      "/customize/data",
      "/t/made-up",
      "/",
    ];
    expect(routes.filter((url) => !runsProxy(url))).toEqual([]);
    expect(nextConfig.experimental?.proxyClientMaxBodySize).toBe("52mb");
  });

  test("Next internals and static files stay out, as before", () => {
    expect(["/_next/static/a.js", "/favicon.ico"].map(runsProxy)).toEqual([false, false]);
  });
});

describe("framing headers", () => {
  test("every route refuses to be shown in a frame", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    expect(rules.map((rule) => rule.source)).toEqual(["/:path*"]);
    const sent = new Map(rules[0]?.headers.map(({ key, value }) => [key, value]));
    expect(sent.get("Content-Security-Policy")).toBe("frame-ancestors 'none'");
    expect(sent.get("X-Frame-Options")).toBe("DENY");
    expect(sent.get("X-Content-Type-Options")).toBe("nosniff");
  });
});

const SYNTHEA = "synthea.example.test";
const LOCAL = {
  authDisabled: true,
  syntheaOnly: false,
  syntheaHost: SYNTHEA,
  launch: { kind: "off" },
  appMode: false,
} as const;
const SYNTHEA_ONLY = { ...LOCAL, syntheaOnly: true } as const;

const answer = (
  path: string,
  headers: Readonly<Record<string, string>>,
  setup: ProxySetup,
): Promise<Response> => {
  const request = new NextRequest(`http://127.0.0.1:3000${path}`, { headers });
  const event = new NextFetchEvent({ request, page: path, context: undefined });
  return handleRequest(request, event, setup);
};

const passedOn = (response: Response): boolean =>
  response.headers.get("x-middleware-next") === "1" ||
  response.headers.get("x-middleware-rewrite") !== null;

describe("proxy with auth off", () => {
  test("a request from this machine goes on", async () => {
    expect(passedOn(await answer("/", { host: "localhost:3000" }, LOCAL))).toBe(true);
  });

  test("a loopback Host passed on by a reverse proxy with X-Real-IP is refused", async () => {
    const response = await answer(
      "/customize/data",
      { host: "localhost", "x-real-ip": "203.0.113.7" },
      LOCAL,
    );
    expect(response.status).toBe(403);
    expect(passedOn(response)).toBe(false);
  });
});

describe("proxy on a server that serves only the Synthea generator", () => {
  test("any other host is not found, a spoofed loopback Host included", async () => {
    const hosts = ["localhost", "localhost:3000", "127.0.0.1:3000", "203.0.113.9"];
    const paths = ["/", "/customize/data", "/api/chat", "/api/oura/sync"];
    const answers = await Promise.all(
      hosts.flatMap((host) =>
        paths.map(async (path) => {
          const response = await answer(path, { host }, SYNTHEA_ONLY);
          return [host, path, response.status, passedOn(response)];
        }),
      ),
    );
    expect(answers).toEqual(
      hosts.flatMap((host) => paths.map((path) => [host, path, 404, false])),
    );
  });

  test("the generator's host still answers", async () => {
    const home = await answer("/", { host: SYNTHEA }, SYNTHEA_ONLY);
    expect(new URL(home.headers.get("x-middleware-rewrite") ?? "").pathname).toBe(
      "/synthea",
    );
    const jobs = await answer("/api/synthea/jobs", { host: SYNTHEA }, SYNTHEA_ONLY);
    expect(passedOn(jobs)).toBe(true);
    expect((await answer("/start", { host: SYNTHEA }, SYNTHEA_ONLY)).status).toBe(404);
  });
});

describe("proxy with the Mac app's launch key", () => {
  const KEY = "k".repeat(64);
  const APP = { ...LOCAL, launch: { kind: "on", token: KEY } } as const;
  const local = { host: "localhost:3000" };

  test("unset, nothing changes", async () => {
    expect(passedOn(await answer("/", local, LOCAL))).toBe(true);
  });

  test("a page or API request with the key's cookie goes on", async () => {
    for (const path of ["/", "/api/chat", "/lab/evaluations"]) {
      const response = await answer(
        path,
        { ...local, cookie: `twinllm_launch=${KEY}` },
        APP,
      );
      expect(passedOn(response)).toBe(true);
    }
  });

  test("without it, or with another value, the answer is a bare 403", async () => {
    const cookies = [
      undefined,
      "theme=dark",
      `twinllm_launch=${"x".repeat(64)}`,
      `twinllm_launch=${KEY.slice(1)}`,
      `twinllm_launch=${KEY}x`,
      "twinllm_launch=",
    ];
    for (const cookie of cookies) {
      const response = await answer(
        "/api/chat",
        cookie === undefined ? local : { ...local, cookie },
        APP,
      );
      expect(response.status).toBe(403);
      expect(passedOn(response)).toBe(false);
      expect(await response.text()).toBe("");
    }
  });

  test("it comes before the Synthea host and the auth-off checks", async () => {
    const response = await answer("/", { host: SYNTHEA }, APP);
    expect(response.status).toBe(403);
    const forwarded = await answer(
      "/",
      { host: "localhost", "x-real-ip": "203.0.113.7", cookie: `twinllm_launch=${KEY}` },
      APP,
    );
    expect(forwarded.status).toBe(403);
    expect(passedOn(forwarded)).toBe(false);
  });

  test("a key too short to trust refuses everything, the right cookie included", async () => {
    const response = await answer(
      "/",
      { ...local, cookie: "twinllm_launch=short" },
      { ...LOCAL, launch: { kind: "too-short" } },
    );
    expect(response.status).toBe(403);
  });
});

describe("proxy on the Mac app's own server (TWINLLM_APP=1)", () => {
  const KEY = "k".repeat(64);
  const APP_MODE = {
    ...LOCAL,
    launch: { kind: "on", token: KEY },
    appMode: true,
  } as const;
  const withKey = { host: "127.0.0.1:3000", cookie: `twinllm_launch=${KEY}` };

  test("the Lab and the Synthea generator are not found, with the key", async () => {
    const paths = [
      "/lab",
      "/lab/",
      "/lab/evaluations",
      "/lab/rate?set=hb",
      "/synthea",
      "/synthea/docs",
      "/api/synthea/jobs",
      "/api/synthea/jobs/x/download",
    ];
    const answers = await Promise.all(
      paths.map(async (path) => {
        const response = await answer(path, withKey, APP_MODE);
        return [path, response.status, passedOn(response)];
      }),
    );
    expect(answers).toEqual(paths.map((path) => [path, 404, false]));
  });

  test("without the key they are refused first, like every page", async () => {
    const response = await answer("/lab", { host: "127.0.0.1:3000" }, APP_MODE);
    expect(response.status).toBe(403);
  });

  test("the rest of the app goes on, the activity feed included", async () => {
    const paths = ["/", "/labx", "/docs", "/customize/data", "/api/activity/events"];
    const answers = await Promise.all(
      paths.map(async (path) => passedOn(await answer(path, withKey, APP_MODE))),
    );
    expect(answers).toEqual(paths.map(() => true));
  });

  test("the website keeps its Lab and generator", async () => {
    const website = { ...APP_MODE, appMode: false } as const;
    for (const path of ["/lab", "/synthea", "/api/synthea/jobs"]) {
      expect(passedOn(await answer(path, withKey, website))).toBe(true);
    }
  });
});

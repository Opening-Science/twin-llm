import { describe, expect, test } from "bun:test";

import {
  type AppLinksDeps,
  createAppLinksRoutes,
  type LinkedSource,
  linkMovedEvent,
  type MovedLink,
  parseLinkBody,
} from "./app-links";

const ACCESS = "synthetic-access-token-0001";
const REFRESH = "synthetic-refresh-token-0001";

const body = (overrides: Record<string, unknown> = {}) => ({
  source: "oura",
  accessToken: ACCESS,
  refreshToken: REFRESH,
  expiresAt: "2026-12-24T10:00:00Z",
  scopes: ["daily", "personal"],
  ...overrides,
});

const post = (value: unknown) =>
  new Request("http://127.0.0.1:3000/api/app/links", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof value === "string" ? value : JSON.stringify(value),
  });

const fakes = (
  options: {
    appMode?: boolean;
    linked?: LinkedSource[];
    unconfigured?: LinkedSource["source"][];
  } = {},
) => {
  const links: LinkedSource[] = [...(options.linked ?? [])];
  const stored: MovedLink[] = [];
  const audits: unknown[] = [];
  const logs: string[] = [];
  const deps: AppLinksDeps = {
    appMode: () => options.appMode ?? true,
    actorId: async () => "local-actor",
    userIdOf: async () => "user-1",
    linked: async () => links,
    configured: (source) => !(options.unconfigured ?? []).includes(source),
    store: async (_userId, link) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      stored.push(link);
      links.push({ source: link.source, linkedAt: new Date("2026-12-23T19:00:00Z") });
    },
    appendAudit: async (input) => {
      audits.push(input);
    },
    logError: (message, detail) => {
      logs.push(`${message} ${detail}`);
    },
  };
  return { deps, stored, audits, logs, routes: createAppLinksRoutes(deps) };
};

describe("parseLinkBody", () => {
  test("takes a well-formed link", () => {
    const link = parseLinkBody(body({ source: "google-health" }));
    expect(link?.source).toBe("google-health");
    expect(link?.expiresAt.toISOString()).toBe("2026-12-24T10:00:00.000Z");
  });

  test("refuses an unknown source, extra fields, bad tokens and bad dates", () => {
    expect(parseLinkBody(body({ source: "apple-health" }))).toBeNull();
    expect(parseLinkBody(body({ extra: 1 }))).toBeNull();
    expect(parseLinkBody(body({ accessToken: "" }))).toBeNull();
    expect(parseLinkBody(body({ refreshToken: "has space" }))).toBeNull();
    expect(parseLinkBody(body({ accessToken: "x".repeat(8193) }))).toBeNull();
    expect(parseLinkBody(body({ expiresAt: "tomorrow" }))).toBeNull();
    expect(parseLinkBody(body({ scopes: "daily" }))).toBeNull();
    expect(parseLinkBody(null)).toBeNull();
  });
});

describe("POST /api/app/links", () => {
  test("stores a new link and answers 201 with when it was linked", async () => {
    const { routes, stored, audits } = fakes();
    const response = await routes.POST(post(body()));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      source: "oura",
      linkedAt: "2026-12-23T19:00:00.000Z",
    });
    expect(stored).toHaveLength(1);
    expect(stored[0]?.accessToken).toBe(ACCESS);
    expect(audits).toEqual([linkMovedEvent("local-actor", "oura")]);
  });

  test("keeps the existing link and answers 409", async () => {
    const linkedAt = new Date("2026-12-01T08:00:00Z");
    const { routes, stored } = fakes({ linked: [{ source: "oura", linkedAt }] });
    const response = await routes.POST(post(body()));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      reason: "already-linked",
      source: "oura",
      linkedAt: linkedAt.toISOString(),
    });
    expect(stored).toHaveLength(0);
  });

  test("two links for one source at once: the first is stored, the second gets 409", async () => {
    const { routes, stored } = fakes();
    const [first, second] = await Promise.all([
      routes.POST(post(body())),
      routes.POST(post(body({ accessToken: "synthetic-access-token-0002" }))),
    ]);
    expect([first.status, second.status]).toEqual([201, 409]);
    expect(stored.map((link) => link.accessToken)).toEqual([ACCESS]);
  });

  test("a bad body gets 400 and the reply names no token", async () => {
    const { routes, stored } = fakes();
    for (const bad of [
      body({ source: "fitbit" }),
      "{not json",
      body({ extra: ACCESS }),
    ]) {
      const response = await routes.POST(post(bad));
      expect(response.status).toBe(400);
      const text = await response.text();
      expect(text).toBe(JSON.stringify({ reason: "bad-body" }));
    }
    expect(stored).toHaveLength(0);
  });

  test("a service this Mac has no settings for gets 503, and nothing is stored", async () => {
    const { routes, stored } = fakes({ unconfigured: ["whoop"] });
    const response = await routes.POST(post(body({ source: "whoop" })));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ reason: "not-set-up", source: "whoop" });
    expect(stored).toHaveLength(0);
  });

  test("outside the Mac app the route is not there", async () => {
    const { routes, stored } = fakes({ appMode: false });
    expect((await routes.POST(post(body()))).status).toBe(404);
    expect((await routes.GET()).status).toBe(404);
    expect(stored).toHaveLength(0);
  });

  test("a vault that locks while storing gets 423; nothing logged names a token", async () => {
    const { deps, logs } = fakes();
    const locked = new Error("Your data is locked. Unlock it to continue.");
    locked.name = "PersonalDataLockedError";
    const routes = createAppLinksRoutes({
      ...deps,
      store: async () => {
        throw locked;
      },
    });
    const response = await routes.POST(post(body()));
    expect(response.status).toBe(423);
    expect(await response.json()).toEqual({ reason: "locked" });
    expect(logs.join(" ")).not.toContain(ACCESS);
    expect(logs.join(" ")).not.toContain(REFRESH);
  });

  test("a failed audit row still answers 201: the link is stored", async () => {
    const { deps, logs } = fakes();
    const routes = createAppLinksRoutes({
      ...deps,
      appendAudit: async () => {
        throw new Error("audit down");
      },
    });
    expect((await routes.POST(post(body()))).status).toBe(201);
    expect(logs).toEqual(["[app-links] moved link not audited Error"]);
  });

  test("the audit row holds the source only", () => {
    const event = linkMovedEvent("local-actor", "whoop");
    expect(event.tool).toBe("app.link.moved.whoop");
    expect(JSON.stringify(event)).not.toContain("token");
  });
});

describe("GET /api/app/links", () => {
  test("lists what is linked here and what this Mac can take", async () => {
    const linkedAt = new Date("2026-12-01T08:00:00Z");
    const { routes } = fakes({
      linked: [{ source: "whoop", linkedAt }],
      unconfigured: ["google-health"],
    });
    const response = await routes.GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      sources: [{ source: "whoop", linkedAt: linkedAt.toISOString() }],
      accepts: ["oura", "whoop"],
    });
  });
});

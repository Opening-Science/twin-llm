import { describe, expect, test } from "bun:test";

import { VAULT_COPY } from "./vault-copy";
import {
  arrivedFromAnotherSite,
  clearReloadMark,
  errorFrom,
  firstStep,
  freshAddress,
  type MarkStore,
  mayReloadOnce,
  newPassphraseProblem,
  RELOAD_MARK_MS,
  recoveryCodeIn,
  reloadIfUnlocked,
  VAULT_ROUTE,
} from "./vault-screen-model";

describe("unlock screen model (#142)", () => {
  test("the first step follows the gate's code", () => {
    expect(firstStep("PERSONAL_DATA_NOT_SET_UP")).toBe("setup");
    expect(firstStep("PERSONAL_DATA_LOCKED")).toBe("unlock");
  });

  test("routes per step", () => {
    expect(VAULT_ROUTE).toEqual({
      setup: "/api/vault/setup",
      unlock: "/api/vault/unlock",
      recover: "/api/vault/recover",
    });
  });

  test("a new passphrase must be long enough and typed twice the same", () => {
    expect(newPassphraseProblem("short", "short")).toBe("Use at least 12 characters.");
    expect(newPassphraseProblem("synthetic words", "synthetic word")).toBe(
      VAULT_COPY.mismatch,
    );
    expect(newPassphraseProblem("synthetic words", "synthetic words")).toBe(null);
  });

  test("a recovery code in the answer is shown, else the page reloads", () => {
    expect(recoveryCodeIn({ recoveryCode: "AAAA-BBBB" })).toBe("AAAA-BBBB");
    expect(recoveryCodeIn({ status: "unlocked" })).toBe(null);
    expect(recoveryCodeIn(null)).toBe(null);
  });

  test("the route's sentence, or a fallback", () => {
    expect(errorFrom({ error: "That passphrase did not unlock your data." })).toBe(
      "That passphrase did not unlock your data.",
    );
    expect(errorFrom({})).toBe(VAULT_COPY.failed);
    expect(errorFrom("text")).toBe(VAULT_COPY.failed);
  });

  test("the wait sentence counts seconds", () => {
    expect(VAULT_COPY.wait(1)).toBe("Too many tries. Wait 1 second and try again.");
    expect(VAULT_COPY.wait(4)).toBe("Too many tries. Wait 4 seconds and try again.");
  });
});

describe("the lock screen reloads by itself at most once", () => {
  const memory = (): MarkStore & { items: Map<string, string> } => {
    const items = new Map<string, string>();
    return {
      items,
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => {
        items.set(key, value);
      },
      removeItem: (key) => {
        items.delete(key);
      },
    };
  };
  const PAGE = "http://localhost:3000/digital-twin";

  test("page locked, status unlocked: one reload, then the form", () => {
    const store = memory();
    // Arrival: the status says unlocked, so the screen reloads once.
    expect(mayReloadOnce(store, PAGE, 1_000)).toBe(true);
    // The reloaded page is still locked and the status still says unlocked.
    expect(mayReloadOnce(store, PAGE, 1_400)).toBe(false);
    expect(mayReloadOnce(store, PAGE, 9_000)).toBe(false);
  });

  test("a later arrival (an OAuth return) and another page still get their reload", () => {
    const store = memory();
    expect(mayReloadOnce(store, PAGE, 1_000)).toBe(true);
    expect(mayReloadOnce(store, `${PAGE}/your-day`, 1_100)).toBe(true);
    expect(mayReloadOnce(store, PAGE, 1_000 + RELOAD_MARK_MS)).toBe(true);
  });

  test("a successful unlock clears the mark", () => {
    const store = memory();
    expect(mayReloadOnce(store, PAGE, 1_000)).toBe(true);
    clearReloadMark(store);
    expect(mayReloadOnce(store, PAGE, 1_200)).toBe(true);
  });

  test("without working storage there is no automatic reload", () => {
    const throwing = (which: "get" | "set"): MarkStore => ({
      getItem: (key) => {
        if (which === "get") throw new Error("SecurityError");
        return key === "" ? null : null;
      },
      setItem: () => {
        if (which === "set") throw new Error("QuotaExceededError");
      },
      removeItem: () => undefined,
    });
    expect(mayReloadOnce(null, PAGE, 1_000)).toBe(false);
    expect(mayReloadOnce(throwing("get"), PAGE, 1_000)).toBe(false);
    expect(mayReloadOnce(throwing("set"), PAGE, 1_000)).toBe(false);
    // A store that drops what it is given cannot hold the mark either.
    const forgetful: MarkStore = {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(mayReloadOnce(forgetful, PAGE, 1_000)).toBe(false);
    expect(() => clearReloadMark(null)).not.toThrow();
  });

  test("a mark that is not ours, or from the future, does not block", () => {
    const store = memory();
    store.items.set("twinllm-vault-reload", "not json");
    expect(mayReloadOnce(store, PAGE, 1_000)).toBe(true);
    store.items.set("twinllm-vault-reload", JSON.stringify({ href: PAGE, at: 5_000 }));
    expect(mayReloadOnce(store, PAGE, 1_000)).toBe(true);
  });
});

describe("loading the page afresh", () => {
  test("drops the fragment, so #main does not turn the reload into a scroll", () => {
    expect(freshAddress("http://localhost:3000/digital-twin#main")).toBe(
      "http://localhost:3000/digital-twin",
    );
    expect(freshAddress("http://localhost:3000/t/1?x=2#main")).toBe(
      "http://localhost:3000/t/1?x=2",
    );
    expect(freshAddress("http://localhost:3000/digital-twin")).toBe(
      "http://localhost:3000/digital-twin",
    );
  });
});

describe("the lock screen's on-load check", () => {
  const store = (): MarkStore => {
    const items = new Map<string, string>();
    return {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => {
        items.set(key, value);
      },
      removeItem: (key) => {
        items.delete(key);
      },
    };
  };
  const arrive = async (
    shared: MarkStore | null,
    status: () => Promise<unknown>,
    href: string,
    now: number,
    fromAnotherSite = false,
    stillShown = () => true,
  ) => {
    const reloads: string[] = [];
    const did = await reloadIfUnlocked({
      status,
      store: shared,
      fromAnotherSite,
      href,
      now,
      stillShown,
      reload: (address) => reloads.push(address),
    });
    return { did, reloads };
  };
  const unlocked = async () => ({ status: "unlocked" });
  const PAGE = "http://localhost:3000/digital-twin#main";

  test("status unlocked on a locked page: one reload without #main, then the form", async () => {
    const shared = store();
    const first = await arrive(shared, unlocked, PAGE, 1_000);
    expect(first).toEqual({ did: true, reloads: ["http://localhost:3000/digital-twin"] });
    // The reloaded page is still locked; the status still says unlocked.
    const second = await arrive(
      shared,
      unlocked,
      "http://localhost:3000/digital-twin",
      1_500,
    );
    expect(second).toEqual({ did: false, reloads: [] });
  });

  test("two returns from another site within the mark's time: each gets its one reload", async () => {
    const shared = store();
    const reloads = { did: true, reloads: ["http://localhost:3000/digital-twin"] };
    const stays = { did: false, reloads: [] };
    expect(await arrive(shared, unlocked, PAGE, 1_000, true)).toEqual(reloads);
    // Still locked after the reload, which the browser marks as same-origin.
    expect(await arrive(shared, unlocked, PAGE, 1_400, false)).toEqual(stays);
    // Back from the other site a few seconds later.
    expect(await arrive(shared, unlocked, PAGE, 6_000, true)).toEqual(reloads);
    expect(await arrive(shared, unlocked, PAGE, 6_400, false)).toEqual(stays);
  });

  test("two overlapping checks on one page load, the first one over: one reload", async () => {
    const shared = store();
    let firstShown = true;
    const first = arrive(shared, unlocked, PAGE, 1_000, true, () => firstShown);
    firstShown = false;
    const second = arrive(shared, unlocked, PAGE, 1_001, true);
    expect((await first).reloads).toEqual([]);
    expect((await second).reloads).toHaveLength(1);
  });

  test("a return from another site while locked does not reload", async () => {
    const locked = async () => ({ status: "locked" });
    expect(await arrive(store(), locked, PAGE, 1_000, true)).toEqual({
      did: false,
      reloads: [],
    });
  });

  test("only a cross-site request counts as a new arrival", () => {
    expect(arrivedFromAnotherSite("cross-site")).toBe(true);
    for (const value of ["same-origin", "same-site", "none", "", null]) {
      expect(arrivedFromAnotherSite(value)).toBe(false);
    }
  });

  test("locked, a failed request or an odd answer: no reload", async () => {
    for (const status of [
      async () => ({ status: "locked" }),
      async () => null,
      async () => "unlocked",
      async () => {
        throw new TypeError("network");
      },
    ]) {
      expect(await arrive(store(), status, PAGE, 1_000)).toEqual({
        did: false,
        reloads: [],
      });
    }
  });

  test("no storage: no automatic reload", async () => {
    expect(await arrive(null, unlocked, PAGE, 1_000)).toEqual({
      did: false,
      reloads: [],
    });
  });
});

import { describe, expect, test } from "bun:test";

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  UNLINK_CANCEL,
  UNLINK_CONFIRM,
  UNLINK_IDLE,
  unlinkFailed,
  unlinkOtherFailed,
  unlinkOtherQuestion,
  unlinkQuestion,
  unlinkStep,
} from "@/infrastructure/unlink-copy";

import { statusAfter, SubjectWhoopView } from "@/features/digital-twin/subject-whoop-row";

import { WearableChips } from "./wearable-slash";

const ROOT = join(import.meta.dir, "..", "..");
const source = (path: string) => readFileSync(join(ROOT, path), "utf8");

describe("unlinking a wearable asks first", () => {
  test("the words say what is deleted and that it can't be undone", () => {
    expect(unlinkQuestion("Oura")).toBe(
      "Unlink Oura? Its synced data on this machine is deleted, and that can’t be undone. You can link it again later.",
    );
    expect(unlinkOtherQuestion("Demo person, synthetic data")).toBe(
      "Unlink WHOOP for Demo person, synthetic data? Their synced data on this machine is deleted, and that can’t be undone. It can be linked again later.",
    );
    expect([UNLINK_CONFIRM, UNLINK_CANCEL]).toEqual([
      "Unlink and delete",
      "Keep it linked",
    ]);
    expect(unlinkFailed("Oura")).toBe(
      "Couldn’t unlink Oura. It is still linked; try again.",
    );
  });

  test("ask, confirm, done: the request starts only on confirm", () => {
    const asked = unlinkStep(UNLINK_IDLE, { kind: "ask", id: "oura" });
    expect(asked).toEqual({ asking: "oura", running: null, failed: null });
    expect(unlinkStep(asked, { kind: "cancel" }).asking).toBeNull();
    // Confirming a chip whose question is not open does nothing.
    expect(unlinkStep(UNLINK_IDLE, { kind: "confirm", id: "oura" })).toEqual(UNLINK_IDLE);
    const running = unlinkStep(asked, { kind: "confirm", id: "oura" });
    expect(running.running).toBe("oura");
    expect(unlinkStep(running, { kind: "done", id: "oura", ok: true })).toEqual(
      UNLINK_IDLE,
    );
  });

  test("a second tap while the request runs does nothing", () => {
    const running = unlinkStep(unlinkStep(UNLINK_IDLE, { kind: "ask", id: "oura" }), {
      kind: "confirm",
      id: "oura",
    });
    for (const event of [
      { kind: "confirm", id: "oura" },
      { kind: "ask", id: "whoop" },
      { kind: "cancel" },
    ] as const) {
      expect(unlinkStep(running, event)).toBe(running);
    }
  });

  test("a failed unlink closes the question and marks the chip; it stays linked", () => {
    const running = unlinkStep(unlinkStep(UNLINK_IDLE, { kind: "ask", id: "oura" }), {
      kind: "confirm",
      id: "oura",
    });
    expect(unlinkStep(running, { kind: "done", id: "oura", ok: false })).toEqual({
      asking: null,
      running: null,
      failed: "oura",
    });
    const markup = renderToStaticMarkup(
      createElement(WearableChips, {
        oura: {
          configured: true,
          connected: true,
          linkedAt: null,
          lastSyncAt: null,
          signedIn: true,
        },
        whoop: null,
        googleHealth: null,
        onDisconnectOura: async () => false,
      }),
    );
    expect(markup).toContain("Oura");
    expect(markup).not.toContain(UNLINK_CONFIRM);
  });

  test("Connectors, the ask box chip and another person's Whoop all ask", () => {
    for (const path of [
      "features/wearables/wearables-screen.tsx",
      "features/wearables/wearable-slash.tsx",
      "features/digital-twin/subject-whoop-row.tsx",
    ]) {
      expect(source(path)).toContain("<ConfirmStep");
    }
    expect(source("features/digital-twin/subject-whoop-row.tsx")).not.toContain(
      'onClick={() => run(fetch(base, { method: "DELETE" }))}',
    );
  });

  const OURA = {
    configured: true,
    connected: true,
    linkedAt: null,
    lastSyncAt: null,
    signedIn: true,
  } as const;
  const chips = (initial: Parameters<typeof WearableChips>[0]["initial"]) =>
    renderToStaticMarkup(
      createElement(WearableChips, {
        oura: OURA,
        whoop: null,
        googleHealth: null,
        onDisconnectOura: async () => false,
        initial,
      }),
    );

  test("the WHOOP chip is spelled as on its card, and its × stays small to the eye", () => {
    const html = renderToStaticMarkup(
      createElement(WearableChips, {
        oura: null,
        whoop: OURA,
        googleHealth: null,
        onDisconnectWhoop: async () => false,
      }),
    );
    expect(html).toContain('aria-label="Disconnect WHOOP"');
    expect(html).not.toContain(">Whoop<");
    // As on main with a mouse (16 px); on touch 24 px drawn and 44 px to tap
    // through ::after, with a row gap so wrapped chips' areas do not meet.
    expect(html).toContain("size-4 min-h-0 min-w-0");
    expect(html).toContain("after:-inset-1");
    expect(html).toContain("pointer-coarse:size-6 pointer-coarse:after:-inset-2.5");
  });

  test("on a wide touch screen, the ask bar leaves as much room between rows as the phone sheet", () => {
    // The × reaches 10 px past its 24 px button on touch. If the wide bar's
    // row wraps, its rows are 12 px apart, as in the phone sheet, not 6 px.
    const bar = source("features/compare/prompt-bar.tsx");
    const rows = [
      ...bar.matchAll(/className="(hidden flex-wrap[^"]*lg:flex[^"]*)"/g),
    ].map((m) => m[1]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("pointer-coarse:gap-y-3");
  });

  test("the chip's failure line is drawn under the chips, and the chip stays", () => {
    const html = chips({ asking: null, running: null, failed: "oura" });
    expect(html).toContain('aria-label="Disconnect Oura"');
    expect(html).toContain(`>${unlinkFailed("Oura")}</p>`);
    expect(html).toContain('class="text-destructive basis-full text-xs"');
  });

  test("the chip's question opens in the row, full width, with focus on Keep it linked", () => {
    const html = chips({ asking: "oura", running: null, failed: null });
    expect(html).toContain('<div class="basis-full">');
    // Not a floating box: nothing is placed absolutely (the ×'s touch area,
    // `after:absolute`, is a pseudo-element of its own button).
    expect(html).not.toMatch(/class="(absolute|[^"]* absolute)[ "]/);
    expect(html.match(/<button[^>]*data-first-focus[^>]*>([^<]+)</)?.[1]).toBe(
      UNLINK_CANCEL,
    );
    expect(html).toContain('aria-expanded="true"');
  });

  test("while the chip's unlink runs, both answers and the × wait", () => {
    const html = chips({ asking: "oura", running: "oura", failed: null });
    expect(html.match(/disabled=""/g)?.length).toBe(3);
  });

  const whoop = (failure: "sync" | "unlink" | null, confirming = false) =>
    renderToStaticMarkup(
      createElement(SubjectWhoopView, {
        subjectId: "subject-1",
        label: "Demo person, synthetic data",
        status: { configured: true, connected: true, lastSyncAt: null },
        busy: false,
        confirming,
        failure,
        onSync: () => undefined,
        onAskUnlink: () => undefined,
        onConfirmUnlink: () => undefined,
        onCancelUnlink: () => undefined,
      }),
    ).replaceAll("<!-- -->", "");

  test("another person's failed unlink keeps the row linked and says so", () => {
    const html = whoop("unlink");
    expect(html).toContain("Unlink WHOOP</button>");
    expect(html).toContain(unlinkOtherFailed("Demo person, synthetic data"));
    expect(unlinkOtherFailed("Demo person, synthetic data")).toBe(
      "Couldn’t unlink WHOOP for Demo person, synthetic data. It is still linked; try again.",
    );
    expect(html).not.toContain("WHOOP did not answer");
    // A failed sync keeps its own sentence.
    expect(whoop("sync")).toContain("WHOOP did not answer. Try again.");
  });

  test("another person's question starts on Keep it linked", () => {
    const html = whoop(null, true);
    expect(html).toContain("Unlink WHOOP for Demo person, synthetic data?");
    expect(html.match(/<button[^>]*data-first-focus[^>]*>([^<]+)</)?.[1]).toBe(
      UNLINK_CANCEL,
    );
  });

  test("changing the person closes an open question: the row is keyed by person", () => {
    // Without a page to click in, this checks the key that makes React start
    // the row afresh for each person, with no question open.
    expect(source("features/digital-twin/bodyloop-avatar.tsx")).toMatch(
      /<SubjectWhoopRow\s+key=\{selectedSubject\.id\}/,
    );
  });

  test("after another person's unlink worked, the row says not linked even if the next read fails", () => {
    const linked = { configured: true, connected: true, lastSyncAt: null };
    const after = statusAfter(linked, "unlink", true);
    expect(after?.connected).toBe(false);
    // A failed unlink, or any sync, leaves the status as it was.
    expect(statusAfter(linked, "unlink", false)).toBe(linked);
    expect(statusAfter(linked, "sync", true)).toBe(linked);
    // Drawn from that status: Link again, no Unlink, no "is linked".
    const html = renderToStaticMarkup(
      createElement(SubjectWhoopView, {
        subjectId: "subject-1",
        label: "Demo person, synthetic data",
        status: after ?? linked,
        busy: false,
        confirming: false,
        failure: null,
        onSync: () => undefined,
        onAskUnlink: () => undefined,
        onConfirmUnlink: () => undefined,
        onCancelUnlink: () => undefined,
      }),
    ).replaceAll("<!-- -->", "");
    expect(html).toContain("Link Demo person, synthetic data’s WHOOP");
    expect(html).not.toContain("Unlink WHOOP");
    expect(html).not.toContain("is linked");
  });
});

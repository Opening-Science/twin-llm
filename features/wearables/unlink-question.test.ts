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
  unlinkOtherQuestion,
  unlinkQuestion,
  unlinkStep,
} from "@/infrastructure/unlink-copy";

import { WearableChips } from "./wearable-slash";

const ROOT = join(import.meta.dir, "..", "..");
const source = (path: string) => readFileSync(join(ROOT, path), "utf8");

describe("unlinking a wearable asks first", () => {
  test("the words say what is deleted and that it can't be undone", () => {
    expect(unlinkQuestion("Oura")).toBe(
      "Unlink Oura? Its synced data on this machine is deleted, and that can’t be undone. You can link it again later.",
    );
    expect(unlinkOtherQuestion("Ana")).toBe(
      "Unlink Ana’s Whoop? Their synced data on this machine is deleted, and that can’t be undone. It can be linked again later.",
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
});

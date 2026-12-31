import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { scanLabel } from "./body-twin-payloads";
import { mergeScanRows } from "./scan-default";
import { deleteStoredScan, SCAN_DELETE_UNDO, scanDeleteLimits } from "./scan-delete";
import { ScanDeleteButton, scanDeleteDisabled } from "./scan-delete-button";

const answer = async (status: number, body: unknown) => {
  const asked: unknown[] = [];
  const outcome = await deleteStoredScan("sub-1", 22, async (url, init) => {
    asked.push([url, init?.method]);
    return Response.json(body, { status });
  });
  return { ...outcome, asked };
};

describe("deleting a scan from the viewer", () => {
  test("asks for this one scan and says the file is gone only when the server does", async () => {
    const deleted = await answer(200, { ok: true, model: "deleted" });
    expect(deleted.asked).toEqual([["/api/vitronic/subjects/sub-1/scans/22", "DELETE"]]);
    expect(deleted.gone).toBe(true);
    expect(deleted.text).toBe("Scan 22 deleted, with its measurements and 3D model.");
    expect((await answer(200, { ok: true, model: "shared" })).text).toContain(
      "Its 3D model stays",
    );
    expect((await answer(200, { ok: true })).text).toBe("Scan 22 deleted.");
  });

  test("a refused delete keeps the scan and says why", async () => {
    const cases = [
      [500, { reason: "model-left" }, "because its 3D model couldn't be removed"],
      [409, { reason: "changed" }, "because it was saved again at the same moment"],
      [423, null, "because your data is locked"],
      [500, { reason: "server" }, "Try again."],
    ] as const;
    for (const [status, body, words] of cases) {
      const { gone, text } = await answer(status, body);
      expect(gone).toBe(false);
      expect(text).toStartWith("Scan 22 wasn't deleted");
      expect(text).toContain(words);
    }
  });

  test('a model gone without its measurements is not called "not deleted"', async () => {
    const { gone, text } = await answer(500, { reason: "model-only" });
    expect(gone).toBe(false);
    expect(text).toBe(
      "Only the 3D model of scan 22 was deleted. Its measurements are still here. Try again.",
    );
  });

  test("Undo can be pressed while the page syncs; a first press cannot", () => {
    expect(scanDeleteDisabled("pending", true)).toBe(false);
    expect(scanDeleteDisabled("shown", true)).toBe(true);
    expect(scanDeleteDisabled("failed", false)).toBe(false);
    expect(scanDeleteDisabled("deleting", false)).toBe(true);
  });

  test("every way to save a scan waits while a delete is counting down", () => {
    const source = readFileSync(join(import.meta.dir, "bodyloop-avatar.tsx"), "utf8");
    expect(source).toContain("onBusy={setDeletingScan}");
    const syncButtons = source.split("onClick={syncNow}").slice(0, -1);
    expect(syncButtons).toHaveLength(3);
    for (const before of syncButtons)
      expect(before.slice(before.lastIndexOf("disabled="))).toContain("deletingScan");
    const importer = source.slice(source.indexOf("<BodyLoopExportImport"));
    expect(importer.slice(0, importer.indexOf("/>"))).toContain(
      "disabled={deletingScan}",
    );
  });

  test("what came of it stands right under the buttons, before Import", () => {
    const source = readFileSync(join(import.meta.dir, "bodyloop-avatar.tsx"), "utf8");
    const at = [
      "<ScanDeleteButton",
      "{scanDeleted.outcome.text}",
      "<BodyLoopExportImport",
    ];
    const places = at.map((part) => source.indexOf(part));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  test("no answer is not called a failure: the scan may be gone", async () => {
    const outcome = await deleteStoredScan("sub-1", 22, async () => {
      throw new TypeError("network");
    });
    const said =
      "We couldn't tell whether scan 22 was deleted. Reload the page to check.";
    expect(outcome).toEqual({ gone: false, text: said });
    // Nor does an answer that is not the app's own say anything, whatever its status.
    for (const [status, body] of [
      [200, null],
      [200, { model: "deleted" }],
      [200, { reason: "not-found" }],
      [404, null],
      [404, { error: "Not found." }],
      [502, null],
    ] as const) {
      const { gone, text } = await answer(status, body);
      expect({ gone, text }).toEqual({ gone: false, text: said });
    }
    expect(await answer(404, { reason: "not-found" })).toMatchObject({
      gone: true,
      text: "Scan 22 isn't stored here any more.",
    });
  });

  test("the seconds it names are the seconds Undo lasts", () => {
    const button = readFileSync(
      join(import.meta.dir, "../../infrastructure/ui-kit/undo-button.tsx"),
      "utf8",
    );
    expect(button).toContain("undoWindow = 5000");
    expect(SCAN_DELETE_UNDO).toContain("five seconds");
  });

  test("the button, and what a delete here does not reach", () => {
    const markup = renderToStaticMarkup(
      createElement(ScanDeleteButton, {
        subjectId: "sub-1",
        viatarId: 22,
        fromScanner: true,
        disabled: false,
        onBusy: () => undefined,
        onDone: () => undefined,
      }),
    );
    expect(markup).toContain("Delete scan");
    expect(scanDeleteLimits(true)).toContain("The scanner keeps its own copy");
    expect(scanDeleteLimits(false)).not.toContain("scanner");
  });

  test("a scan the scanner still lists reads as deleted here until it is synced", () => {
    const live = [{ viatarId: 22, crtime: "2026-10-02T09:00:00Z", removed: true }];
    const [row] = mergeScanRows(live, [], "scanner");
    expect(row && scanLabel(row, null)).toContain("deleted here");
    const [again] = mergeScanRows(
      live,
      [{ viatarId: 22, hasAvatar: true, markers: [], properties: [] }],
      "scanner",
    );
    expect(again && scanLabel(again, null)).toContain("synced");
    expect(again && scanLabel(again, null)).not.toContain("deleted here");
  });
});

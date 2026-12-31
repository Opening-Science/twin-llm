import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { scanLabel } from "./body-twin-payloads";
import { mergeScanRows } from "./scan-default";
import { deleteStoredScan, scanDeleteLimits } from "./scan-delete";
import { ScanDeleteButton } from "./scan-delete-button";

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
    expect(deleted.text).toBe(
      "Scan 22 deleted. Its measurements and its 3D model file are gone.",
    );
    expect((await answer(200, { ok: true, model: "shared" })).text).toContain(
      "The 3D model file stays",
    );
    expect((await answer(200, null)).text).toBe("Scan 22 deleted.");
  });

  test("a refused delete keeps the scan and says why", async () => {
    const cases = [
      [500, { reason: "model-left" }, "3D model file could not be removed"],
      [409, { reason: "changed" }, "synced at the same moment"],
      [423, null, "Your data is locked"],
      [500, null, "Try again."],
    ] as const;
    for (const [status, body, words] of cases) {
      const { gone, text } = await answer(status, body);
      expect(gone).toBe(false);
      expect(text).toStartWith("Scan 22 was not deleted. ");
      expect(text).toContain(words);
    }
  });

  test("no answer is not called a failure: the scan may be gone", async () => {
    const outcome = await deleteStoredScan("sub-1", 22, async () => {
      throw new TypeError("network");
    });
    expect(outcome.gone).toBe(false);
    expect(outcome.text).toContain("Reload the page to see");
  });

  test("the button, and what a delete here does not reach", () => {
    const markup = renderToStaticMarkup(
      createElement(ScanDeleteButton, {
        subjectId: "sub-1",
        viatarId: 22,
        fromScanner: true,
        disabled: false,
        onDone: () => undefined,
      }),
    );
    expect(markup).toContain("Delete scan");
    expect(scanDeleteLimits(true)).toContain("The scanner keeps its own copy.");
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

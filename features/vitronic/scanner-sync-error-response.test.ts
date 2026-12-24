import { expect, test } from "bun:test";

import {
  VitronicNotConnectedError,
  VitronicScannerHttpError,
  VitronicScanNotFoundError,
} from "@/packages/vitronic/sync-errors";
import {
  TlsPinMismatchError,
  VitronicRequestTimeoutError,
} from "@/packages/vitronic/tls";

import { scannerSyncErrorResponse } from "./scanner-sync-error-response";

const label = "[vitronic] sync failed (test)";

test("no matching scan is a 404 with scan key guidance", async () => {
  const response = scannerSyncErrorResponse(new VitronicScanNotFoundError(), label);
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({
    error: expect.stringContaining("proband ID"),
    reason: "not-found",
  });
});

test.each([401, 403])(
  "scanner HTTP %i returns a token permissions hint",
  async (status) => {
    const response = scannerSyncErrorResponse(
      new VitronicScannerHttpError(status),
      label,
    );
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: expect.stringContaining("Check that the token can read scans."),
      reason: "token",
    });
  },
);

test("other scanner HTTP failures report only the status", async () => {
  const response = scannerSyncErrorResponse(new VitronicScannerHttpError(503), label);
  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({
    error: "The BodyLoop scanner returned HTTP 503. Check the scanner API and try again.",
    reason: "scanner",
  });
});

test("unexpected errors are this side's fault, not the scanner's, and keep their message private", async () => {
  const response = scannerSyncErrorResponse(new Error("private details"), label);
  expect(response.status).toBe(500);
  const body = await response.json();
  expect(body).toEqual({
    error: "Could not sync BodyLoop data. Try again.",
    reason: "server",
  });
  expect(JSON.stringify(body)).not.toContain("private");
});

test("each cause gets its own reason code", async () => {
  const reasonOf = async (error: unknown) =>
    ((await scannerSyncErrorResponse(error, label).json()) as { reason: string }).reason;
  expect(await reasonOf(new VitronicNotConnectedError())).toBe("not-connected");
  expect(await reasonOf(new TlsPinMismatchError())).toBe("certificate");
  expect(await reasonOf(new VitronicRequestTimeoutError())).toBe("unreachable");
  const refused = Object.assign(new Error("connect ECONNREFUSED 10.0.0.9:443"), {
    code: "ECONNREFUSED",
  });
  expect(await reasonOf(refused)).toBe("unreachable");
  const wrapped = new Error("fetch failed", { cause: { code: "EHOSTUNREACH" } });
  expect(await reasonOf(wrapped)).toBe("unreachable");
});

test("an error that is its own cause's cause does not loop", async () => {
  const a = new Error("a") as Error & { cause?: unknown };
  const b = new Error("b", { cause: a });
  a.cause = b;
  expect(scannerSyncErrorResponse(a, label).status).toBe(500);
});

test("an unreachable scanner's address stays in no answer", async () => {
  const refused = Object.assign(new Error("connect ECONNREFUSED 10.0.0.9:443"), {
    code: "ECONNREFUSED",
  });
  const response = scannerSyncErrorResponse(refused, label);
  expect(response.status).toBe(504);
  expect(JSON.stringify(await response.json())).not.toContain("10.0.0.9");
});

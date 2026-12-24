import { NextResponse } from "next/server";

import {
  VitronicNotConnectedError,
  VitronicScannerHttpError,
  VitronicScanKeyConflictError,
  VitronicScanNotFoundError,
} from "@/packages/vitronic/sync-errors";
import {
  TlsPinMismatchError,
  VitronicRequestTimeoutError,
} from "@/packages/vitronic/tls";

/**
 * Why a sync failed, as a short code the page maps to its own words (scan-sync.ts).
 * Only "scanner" and "unreachable" blame the scanner; "server" is a fault on this side.
 */
export type ScannerSyncReason =
  | "scan-key"
  | "not-found"
  | "not-connected"
  | "token"
  | "certificate"
  | "unreachable"
  | "scanner"
  | "server";

/** Network errors that mean the scanner was not reached at all. */
const UNREACHABLE_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
]);

/** The network code of an error or its causes, a few levels deep (a cause loop ends). */
const codeOf = (error: unknown, depth = 0): string | undefined => {
  if (depth > 4) return undefined;
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string") return code;
  const cause = (error as { cause?: unknown } | null)?.cause;
  return cause && cause !== error ? codeOf(cause, depth + 1) : undefined;
};

const failure = (status: number, reason: ScannerSyncReason, error: string) =>
  NextResponse.json({ error, reason }, { status });

/** The scanner's own error text never reaches the page; the log gets only names and codes. */
export const scannerSyncErrorResponse = (error: unknown, logLabel: string) => {
  if (error instanceof VitronicScanKeyConflictError) {
    console.warn(logLabel, error.name);
    return failure(
      409,
      "scan-key",
      "The scan key could not be changed. Reload Connectors. For a different subject, keep existing scans separate in Digital Twin.",
    );
  }
  if (error instanceof VitronicScanNotFoundError) {
    console.warn(logLabel, error.name);
    return failure(
      404,
      "not-found",
      "No matching BodyLoop scan was found. Check that the scan key is the subject's proband ID and that it has a completed scan.",
    );
  }
  if (error instanceof VitronicNotConnectedError) {
    console.warn(logLabel, error.name);
    return failure(409, "not-connected", "Connect BodyLoop before syncing.");
  }
  if (error instanceof VitronicScannerHttpError) {
    console.error(logLabel, error.name, error.status);
    return error.status === 401 || error.status === 403
      ? failure(
          502,
          "token",
          "The BodyLoop scanner rejected the API token or its permissions. Check that the token can read scans.",
        )
      : failure(
          502,
          "scanner",
          `The BodyLoop scanner returned HTTP ${error.status}. Check the scanner API and try again.`,
        );
  }
  if (error instanceof TlsPinMismatchError) {
    console.error(logLabel, error.name);
    return failure(
      502,
      "certificate",
      "The BodyLoop scanner's TLS certificate no longer matches the saved connection. Verify the certificate with the scanner operator.",
    );
  }
  const code = codeOf(error);
  if (
    error instanceof VitronicRequestTimeoutError ||
    (code && UNREACHABLE_CODES.has(code))
  ) {
    console.error(logLabel, error instanceof Error ? error.name : "unknown", code ?? "");
    return failure(
      504,
      "unreachable",
      "The BodyLoop scanner could not be reached. Check that it is on and connected.",
    );
  }
  console.error(logLabel, error instanceof Error ? error.name : "unknown");
  return failure(500, "server", "Could not sync BodyLoop data. Try again.");
};

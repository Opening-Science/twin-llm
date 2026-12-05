import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import {
  isReservedScannerHost,
  ScannerUrlRejectedError,
  scannerHostKey,
  type ScannerUrlPolicy,
} from "./base-url";

/**
 * The scanner URL check in base-url.ts sees only the hostname as typed, so a DNS
 * name whose A record is 127.0.0.1 or 169.254.x passes it. This resolves the name
 * once, refuses it when any answer is a reserved address, and returns the address
 * the request then dials. Dialling that exact address, rather than the name again,
 * means the address checked is the address connected to, so a second DNS answer
 * (rebinding) cannot swap it.
 *
 * Hosts on the operator's `VITRONIC_SCANNER_HOSTS` list are trusted as named:
 * the operator chose them, loopback included.
 */

export type ScannerLookup = (
  hostname: string,
) => Promise<readonly Readonly<{ address: string; family: number }>[]>;

const systemLookup: ScannerLookup = (hostname) =>
  lookup(hostname, { all: true, verbatim: true });

export const resolveScannerAddress = async (
  hostname: string,
  policy: ScannerUrlPolicy = {},
  resolve: ScannerLookup = systemLookup,
): Promise<string> => {
  const host = scannerHostKey(hostname);
  if (isIP(host) !== 0) {
    // An IP literal needs no lookup; base-url.ts already judged it.
    if ((policy.allowedHosts ?? []).length === 0 && isReservedScannerHost(host)) {
      throw new ScannerUrlRejectedError("host-not-allowed");
    }
    return host;
  }
  const answers = await resolve(host);
  const first = answers[0];
  if (first === undefined) throw new ScannerUrlRejectedError("host-not-allowed");
  const allowlisted = (policy.allowedHosts ?? []).includes(host);
  if (!allowlisted && answers.some((answer) => isReservedScannerHost(answer.address))) {
    throw new ScannerUrlRejectedError("host-not-allowed");
  }
  return first.address;
};

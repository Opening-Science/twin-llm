import "server-only";

import { connect } from "node:net";
import { networkInterfaces } from "node:os";

/**
 * Whether this server can be reached only from this machine. The kiosk's
 * speech routes trust a request's Host header to say it came from this
 * machine, and a sender on the network could write "Host: localhost". That is
 * safe only while the server listens on 127.0.0.1 (`bun run start`, `bun run
 * dev`). So before answering, the routes try to reach the server's own port on
 * each of the machine's network addresses: if any answers, the server listens
 * more widely, and the routes stay off.
 */

const PROBE_MS = 300;

/** Whether something accepts a connection on `address:port` within `ms`. */
export const answersOn = (
  address: string,
  port: number,
  ms: number = PROBE_MS,
): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect({ host: address, port });
    const done = (open: boolean) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(ms, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });

/** The machine's own addresses other than loopback, from every network interface. */
export const networkAddresses = (): readonly string[] =>
  Object.values(networkInterfaces())
    .flat()
    .filter((entry) => entry !== undefined && !entry.internal)
    .map((entry) => entry!.address.split("%")[0] ?? entry!.address);

/** True when none of `addresses` reaches `port`. */
export const onlyLoopback = async (
  port: number,
  addresses: readonly string[],
  probe: (address: string, port: number) => Promise<boolean> = answersOn,
): Promise<boolean> => {
  const results = await Promise.all(addresses.map((address) => probe(address, port)));
  return !results.some(Boolean);
};

const RECHECK_MS = 60_000;
let last: Readonly<{ at: number; ok: boolean }> | null = null;

/**
 * The check for this server, kept for a minute. The port is the one Next
 * listens on (`PORT`, which `next start` and `next dev` set); without it the
 * answer is no, so the routes stay off.
 */
export const servesOnlyLoopback = async (): Promise<boolean> => {
  const now = Date.now();
  if (last !== null && now - last.at < RECHECK_MS) return last.ok;
  // Not configuration: Next writes the port it actually listens on here once it is
  // listening, after startup validation has run, so serverEnv() cannot hold it.
  // eslint-disable-next-line no-restricted-syntax
  const port = Number(process.env.PORT ?? "");
  const ok =
    Number.isInteger(port) && port > 0 && (await onlyLoopback(port, networkAddresses()));
  if (!ok && last?.ok !== false) {
    console.error(
      "[kiosk voice] off: this server can be reached from the network. Start it on 127.0.0.1 only (bun run start).",
    );
  }
  last = { at: now, ok };
  return ok;
};

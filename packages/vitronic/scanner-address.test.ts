import { describe, expect, test } from "bun:test";

import { ScannerUrlRejectedError } from "./base-url";
import { resolveScannerAddress, type ScannerLookup } from "./scanner-address";

/** A fake resolver: synthetic names only, never the network. */
const answers =
  (table: Readonly<Record<string, readonly string[]>>): ScannerLookup =>
  async (hostname) =>
    (table[hostname] ?? []).map((address) => ({
      address,
      family: address.includes(":") ? 6 : 4,
    }));

const DNS = answers({
  "scanner.synthetic.test": ["192.168.10.20"],
  "loopback.synthetic.test": ["127.0.0.1"],
  "metadata.synthetic.test": ["169.254.169.254"],
  "mixed.synthetic.test": ["192.168.10.20", "127.0.0.1"],
  "mapped.synthetic.test": ["::ffff:127.0.0.1"],
  "nat64.synthetic.test": ["64:ff9b::a9fe:a9fe"],
  "linklocal6.synthetic.test": ["fe80::1"],
});

const refused = async (attempt: Promise<string>) => {
  const error = await attempt.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ScannerUrlRejectedError);
  expect((error as ScannerUrlRejectedError).reason).toBe("host-not-allowed");
};

describe("resolveScannerAddress", () => {
  test("a name on the local network resolves to the address that is dialled", async () => {
    expect(await resolveScannerAddress("scanner.synthetic.test", {}, DNS)).toBe(
      "192.168.10.20",
    );
  });

  test("names that resolve to loopback or link-local are refused", async () => {
    await refused(resolveScannerAddress("loopback.synthetic.test", {}, DNS));
    await refused(resolveScannerAddress("metadata.synthetic.test", {}, DNS));
    await refused(resolveScannerAddress("linklocal6.synthetic.test", {}, DNS));
  });

  test("one reserved answer among several refuses the name", async () => {
    await refused(resolveScannerAddress("mixed.synthetic.test", {}, DNS));
  });

  test("IPv4-mapped and NAT64 forms of a reserved address are refused", async () => {
    await refused(resolveScannerAddress("mapped.synthetic.test", {}, DNS));
    await refused(resolveScannerAddress("nat64.synthetic.test", {}, DNS));
  });

  test("a name with no answer is refused", async () => {
    await refused(resolveScannerAddress("missing.synthetic.test", {}, DNS));
  });

  test("an operator-listed host is trusted as named, loopback included", async () => {
    expect(
      await resolveScannerAddress(
        "loopback.synthetic.test",
        { allowedHosts: ["loopback.synthetic.test"] },
        DNS,
      ),
    ).toBe("127.0.0.1");
  });

  test("an IP literal is not looked up", async () => {
    const never: ScannerLookup = async () => {
      throw new Error("looked up");
    };
    expect(await resolveScannerAddress("192.168.10.20", {}, never)).toBe("192.168.10.20");
    await refused(resolveScannerAddress("127.0.0.1", {}, never));
  });
});

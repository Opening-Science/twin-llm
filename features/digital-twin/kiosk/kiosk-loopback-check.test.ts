import { afterEach, describe, expect, test } from "bun:test";
import { createServer, type Server } from "node:net";

import { answersOn, onlyLoopback } from "./kiosk-loopback-check";

const servers: Server[] = [];
afterEach(() => {
  servers.splice(0).forEach((server) => server.close());
});

const listen = (host: string): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = createServer((socket) => socket.destroy());
    servers.push(server);
    server.once("error", reject);
    server.listen(0, host, () => {
      const address = server.address();
      resolve(typeof address === "object" && address !== null ? address.port : 0);
    });
  });

describe("the kiosk server's loopback check", () => {
  test("a server on 127.0.0.1 does not answer on another address", async () => {
    const port = await listen("127.0.0.1");
    expect(await answersOn("127.0.0.1", port)).toBe(true);
    // ::1 stands in for a network address: the server is not listening there.
    expect(await onlyLoopback(port, ["::1"])).toBe(true);
  });

  test("a server on every address answers on another one, so the routes stay off", async () => {
    const port = await listen("::");
    expect(await onlyLoopback(port, ["::1"])).toBe(false);
  });

  test("no network addresses means only loopback", async () => {
    expect(await onlyLoopback(1, [])).toBe(true);
  });

  test("any address that answers is enough to say no", async () => {
    const probe = async (address: string) => address === "10.0.0.2";
    expect(await onlyLoopback(3009, ["192.168.1.5", "10.0.0.2"], probe)).toBe(false);
    expect(await onlyLoopback(3009, ["192.168.1.5"], probe)).toBe(true);
  });
});

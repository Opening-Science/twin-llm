import { describe, expect, test } from "bun:test";

import type { Disclosure } from "@/infrastructure/disclosure-ledger";

import { createRecapPictureHandler } from "./recap-picture-handler";
import {
  createPictureShare,
  recapPictureSchema,
  recordPicture,
  savePicture,
  type RecapPicture,
} from "./recap-record";

/** #140: a Twin Recap picture is written in the ledger before it is saved or shared. */

const PICTURE: RecapPicture = {
  picture: "card",
  way: "save",
  numbers: true,
  route: false,
  otherPerson: false,
  bytes: 1200,
};
const file = () => new File(["synthetic"], "twin-recap-7d-sleep.png");
const fails = async () => {
  throw new Error("synthetic: not recorded");
};

const handler = (
  over: Partial<Parameters<typeof createRecapPictureHandler>[0]> = {},
  rows: Disclosure[] = [],
) =>
  createRecapPictureHandler({
    resolveActorId: async () => "user_synthetic_1",
    recordDisclosure: async (row) => {
      rows.push(row);
      return { seq: 1n, auditSeq: 1n };
    },
    dataMode: () => "personal",
    newId: () => "save-synthetic-1",
    ...over,
  });
const post = (body: unknown) =>
  new Request("http://localhost/api/digital-twin/recap/pictures", {
    method: "POST",
    body: JSON.stringify(body),
  });

describe("the entry on the server", () => {
  test("holds the kind of picture, the kind of data and the size, nothing else", async () => {
    const rows: Disclosure[] = [];
    expect((await handler({}, rows)(post(PICTURE))).status).toBe(204);
    expect(rows).toEqual([
      {
        actor: "user_synthetic_1",
        sessionId: "save-synthetic-1",
        kind: "recap-picture",
        recipient: "picture file",
        target: "card",
        purpose: "saved",
        categories: ["wearable summary"],
        refs: [],
        payloadBytes: 1200,
        threadId: null,
        synthetic: false,
      },
    ]);
  });

  test("says the share menu opened, hidden numbers, a walk, another person and synthetic data", async () => {
    const rows: Disclosure[] = [];
    const run = handler({ dataMode: () => "synthetic" }, rows);
    await run(post({ ...PICTURE, way: "share", numbers: false, route: true }));
    await run(post({ ...PICTURE, picture: "poster" }));
    await run(post({ ...PICTURE, otherPerson: true }));
    expect(
      rows.map((row) => [
        row.recipient,
        row.target,
        row.purpose,
        row.categories,
        row.synthetic,
      ]),
    ).toEqual([
      [
        "share menu",
        "card",
        "share menu opened",
        ["wearable summary without numbers", "walk route"],
        true,
      ],
      ["picture file", "poster", "saved", ["wearable summary"], true],
      [
        "picture file",
        "card",
        "saved",
        ["wearable summary", "another person's data"],
        true,
      ],
    ]);
  });

  test("a failed write, no sign-in or another body is never a 204", async () => {
    expect((await handler({ recordDisclosure: fails })(post(PICTURE))).status).toBe(500);
    const rows: Disclosure[] = [];
    const out = handler({ resolveActorId: async () => null }, rows);
    expect((await out(post(PICTURE))).status).toBe(401);
    const run = handler({}, rows);
    for (const body of [
      null,
      {},
      { ...PICTURE, bytes: 0 },
      { ...PICTURE, picture: "Slept 7 h 12" },
      { ...PICTURE, title: "a field the entry has no place for" },
    ]) {
      expect((await run(post(body))).status).toBe(400);
    }
    expect(rows).toEqual([]);
  });
});

describe("the browser", () => {
  test("sends only the fields the server accepts, to this app", async () => {
    const sent: RequestInit[] = [];
    await recordPicture(PICTURE, async (init) => {
      sent.push(init);
      return new Response(null, { status: 204 });
    });
    expect(recapPictureSchema.parse(JSON.parse(String(sent[0]?.body)))).toEqual(PICTURE);
    // A server that never answers does not hold the button.
    expect(sent[0]?.signal).toBeInstanceOf(AbortSignal);
  });

  test("takes anything but a 204 as not written", async () => {
    for (const status of [200, 401, 423, 500]) {
      expect(
        recordPicture(PICTURE, async () => new Response("{}", { status })),
      ).rejects.toThrow("not recorded");
    }
  });

  test("writes the entry first, then saves", async () => {
    const steps: string[] = [];
    const saved = await savePicture(
      file(),
      async (bytes) => void steps.push(`entry ${String(bytes)}`),
      (one) => void steps.push(one.name),
    );
    expect([saved, steps]).toEqual([true, ["entry 9", "twin-recap-7d-sleep.png"]]);
  });

  test("saves nothing when the entry fails, and writes none without a picture", async () => {
    const steps: string[] = [];
    const download = () => void steps.push("saved");
    expect(savePicture(file(), fails, download)).rejects.toThrow("not recorded");
    expect(await savePicture(null, fails, download)).toBe(false);
    expect(steps).toEqual([]);
  });
});

describe("the share sheet", () => {
  const setup = () => {
    const steps: string[] = [];
    return {
      steps,
      share: createPictureShare(),
      record: async () => void steps.push("entry"),
      open: async () => void steps.push("sheet"),
    };
  };

  test("opens after the entry, with one entry for each share", async () => {
    const { steps, share, record, open } = setup();
    const one = file();
    expect(await share(one, record, open)).toBe("shared");
    expect(await share(one, record, open)).toBe("shared");
    expect(steps).toEqual(["entry", "sheet", "entry", "sheet"]);
  });

  test("stays closed when the entry fails", async () => {
    const { steps, share, open } = setup();
    expect(await share(file(), fails, open)).toBe("again");
    expect(steps).toEqual([]);
  });

  test("a tap the browser calls too old keeps its entry for the next tap only", async () => {
    const { steps, share, record, open } = setup();
    const one = file();
    const tooLate = async () => {
      throw new DOMException("synthetic", "NotAllowedError");
    };
    expect(await share(one, record, tooLate)).toBe("again");
    expect(await share(one, record, open)).toBe("shared");
    expect(steps).toEqual(["entry", "sheet"]);
    expect(await share(one, record, tooLate)).toBe("again");
    // Another picture needs its own entry.
    expect(await share(file(), record, open)).toBe("shared");
    expect(steps).toEqual(["entry", "sheet", "entry", "entry", "sheet"]);
  });

  test("a browser that refuses twice in a row is a failure, with one entry", async () => {
    const { steps, share, record } = setup();
    const one = file();
    const refused = async () => {
      throw new DOMException("synthetic", "NotAllowedError");
    };
    expect(await share(one, record, refused)).toBe("again");
    expect(await share(one, record, refused)).toBe("failed");
    expect(steps).toEqual(["entry"]);
  });

  test("closing it is no failure, and a second tap meanwhile does nothing", async () => {
    const { steps, share, record } = setup();
    const closed = async () => {
      throw new DOMException("synthetic", "AbortError");
    };
    const first = share(file(), record, closed);
    expect(await share(file(), record, closed)).toBe("busy");
    expect(await first).toBe("closed");
    expect(steps).toEqual(["entry"]);
  });
});

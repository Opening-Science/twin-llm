import { describe, expect, test } from "bun:test";

import { VitronicScanKeyConflictError } from "@/packages/vitronic/sync-errors";

import {
  createVitronicImportHandler,
  IMPORT_COPY,
  type VitronicImportDeps,
} from "./import-handler";

const GLB = (() => {
  const bytes = new Uint8Array(16);
  bytes.set([0x67, 0x6c, 0x54, 0x46]);
  return bytes;
})();

type Call = Parameters<VitronicImportDeps["importScannerExport"]>[0];

const setup = (overrides: Partial<VitronicImportDeps> = {}) => {
  const calls: Call[] = [];
  const handler = createVitronicImportHandler({
    vitronicEnv: () => ({}),
    resolveActorId: async () => "actor-1",
    findAppUserId: async () => "user-1",
    requireSubjectForUser: async () => ({}),
    importScannerExport: async (params) => {
      calls.push(params);
      return { viatarId: params.viatar.viatar_id, glbSha256: "a".repeat(64) };
    },
    logError: () => {},
    ...overrides,
  });
  return { handler, calls };
};

const form = (parts: Record<string, string | Blob>) => {
  const body = new FormData();
  for (const [key, value] of Object.entries(parts)) body.set(key, value);
  return body;
};

const scan = JSON.stringify({
  viatar_id: 4242,
  proband_id: 7,
  crtime: "2026-12-01T09:00:00Z",
});
const measurements = JSON.stringify({
  heights: [{ path: "avatar.height", label: "Body height", height: 1.75 }],
  crosssections: [],
});

const post = (handler: ReturnType<typeof setup>["handler"], body: FormData) =>
  handler(
    new Request("http://localhost/api/vitronic/subjects/s1/import", {
      method: "POST",
      body,
    }),
    {
      params: Promise.resolve({ subjectId: "s1" }),
    },
  );

describe("importing one scan of a BodyLoop export", () => {
  test("stores the scan under its viatar id with the sets renamed", async () => {
    const { handler, calls } = setup();
    const response = await post(
      handler,
      form({ scan, measurements, glb: new Blob([GLB]) }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, viatarId: 4242 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      userId: "user-1",
      actor: "actor-1",
      subjectId: "s1",
      viatar: {
        viatar_id: 4242,
        proband_id: 7,
        meta: { crtime: "2026-12-01T09:00:00Z" },
      },
      sets: {
        height: [{ height_path: "avatar.height", label: "Body height", height: 1.75 }],
        cross_section: [],
      },
    });
    expect(calls[0]!.glb).toEqual(GLB);
  });

  test("refuses any field beyond the scan, its sets and its mesh", async () => {
    const { handler, calls } = setup();
    const person = await post(
      handler,
      form({ scan, measurements, glb: new Blob([GLB]), proband: '{"name_given":"x"}' }),
    );
    expect(person.status).toBe(400);
    const extraKey = await post(
      handler,
      form({
        scan: JSON.stringify({ viatar_id: 1, proband_id: 7, name_given: "x" }),
        measurements,
        glb: new Blob([GLB]),
      }),
    );
    expect(extraKey.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  test("refuses a measurement row that is not the export's shape", async () => {
    const { handler, calls } = setup();
    const bad = JSON.stringify({ heights: [{ path: "avatar.height", height: "tall" }] });
    const response = await post(
      handler,
      form({ scan, measurements: bad, glb: new Blob([GLB]) }),
    );
    expect(response.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  test("refuses a mesh that is not a GLB, and a missing part", async () => {
    const { handler, calls } = setup();
    expect(
      (await post(handler, form({ scan, measurements, glb: new Blob(["no"]) }))).status,
    ).toBe(400);
    expect((await post(handler, form({ scan, measurements }))).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  test("an export for another person is refused as a conflict", async () => {
    const { handler } = setup({
      importScannerExport: async () => {
        throw new VitronicScanKeyConflictError();
      },
    });
    const response = await post(
      handler,
      form({ scan, measurements, glb: new Blob([GLB]) }),
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: IMPORT_COPY.otherPerson });
  });

  test("a subject that is not the user's is not found, before anything is read", async () => {
    const { handler, calls } = setup({
      requireSubjectForUser: async () => {
        throw new Error("vitronic-subject-not-found");
      },
    });
    const response = await post(
      handler,
      form({ scan, measurements, glb: new Blob([GLB]) }),
    );
    expect(response.status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  test("signed out is 401", async () => {
    const { handler } = setup({ resolveActorId: async () => null });
    expect((await post(handler, form({ scan }))).status).toBe(401);
  });
});

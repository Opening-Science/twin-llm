import { describe, expect, test } from "bun:test";

import { MAX_GLB_BYTES, readBoundedBytes } from "@/packages/vitronic/glb";
import { VitronicScannerHttpError } from "@/packages/vitronic/sync-errors";

import { fetchScanModel, syncedModel } from "./scan-model";

/** A scanner answer as getAvatarGlb reads it, through the real size check. */
const download = (response: Response) => async () => ({
  chosen: "avatar_3d.glb",
  bytes: await readBoundedBytes(response),
});

describe("a scan's model is fetched apart from its measurements", () => {
  test("a model within the limit is kept", async () => {
    const fetched = await fetchScanModel(
      download(new Response(new Uint8Array([1, 2, 3]))),
    );
    expect(fetched.model).toBe("saved");
    expect(fetched.glb).toEqual(new Uint8Array([1, 2, 3]));
    expect(fetched.glbModelName).toBe("avatar_3d.glb");
  });

  test("a model the scanner declares over the limit is too large, not a failed sync", async () => {
    const response = new Response(new Uint8Array(1), {
      headers: { "content-length": String(MAX_GLB_BYTES + 1) },
    });
    const fetched = await fetchScanModel(download(response));
    expect(fetched).toEqual({
      glb: undefined,
      glbModelName: undefined,
      model: "too-large",
    });
  });

  test("a model that grows over the limit while streaming is too large", async () => {
    const chunk = new Uint8Array(8 * 1024 * 1024);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent > MAX_GLB_BYTES) return controller.close();
        sent += chunk.byteLength;
        controller.enqueue(chunk);
      },
    });
    expect((await fetchScanModel(download(new Response(body)))).model).toBe("too-large");
  });

  test("a broken download is a failed model, and the measurements still go on", async () => {
    const fetched = await fetchScanModel(async () => {
      throw new VitronicScannerHttpError(500);
    });
    expect(fetched.model).toBe("failed");
  });

  test("a scan the scanner has no model for is none", async () => {
    const fetched = await fetchScanModel(async () => ({ chosen: null, bytes: null }));
    expect(fetched.model).toBe("none");
  });
});

describe("what the page is told", () => {
  test("a skipped model says whether an earlier one stays stored", () => {
    expect(syncedModel("too-large", true)).toBe("too-large-kept");
    expect(syncedModel("failed", true)).toBe("failed-kept");
    expect(syncedModel("too-large", false)).toBe("too-large");
    expect(syncedModel("failed", false)).toBe("failed");
    expect(syncedModel("saved", true)).toBe("saved");
    expect(syncedModel("none", true)).toBe("none");
  });
});

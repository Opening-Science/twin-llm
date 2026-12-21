import { openWakeWordAsset } from "@/packages/wake-word/store";

/**
 * The kiosk's wake word models and their runtime (`packages/wake-word`).
 * Public, like the kiosk itself: they are model files, nobody's data.
 */
export const GET = async (
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
): Promise<Response> => {
  const asset = await openWakeWordAsset((await params).file);
  if (asset === null) return new Response(null, { status: 404 });
  return new Response(asset.bytes, {
    headers: {
      "content-type": asset.contentType,
      "cache-control": "public, max-age=86400",
    },
  });
};

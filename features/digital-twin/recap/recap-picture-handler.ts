import type { DataMode } from "@/infrastructure/data-mode-policy";
import {
  CATEGORY,
  type Disclosure,
  type RecordDisclosure,
} from "@/infrastructure/disclosure-ledger";

import { type RecapPicture, recapPictureSchema } from "./recap-record";

/**
 * `POST /api/digital-twin/recap/pictures`: writes one ledger entry for a
 * Twin Recap picture that is about to be saved or shared. 204 only when it is
 * written; on any other answer the browser saves and shares nothing. A
 * factory, so the route wires the real ledger and tests pass fakes.
 */

export type RecapPictureDeps = Readonly<{
  resolveActorId: () => Promise<string | null>;
  recordDisclosure: RecordDisclosure;
  dataMode: () => DataMode;
  newId: () => string;
}>;

export const recapPictureDisclosure = (
  picture: RecapPicture,
  actor: string,
  sessionId: string,
  synthetic: boolean,
): Disclosure => ({
  actor,
  sessionId,
  kind: "recap-picture",
  recipient: picture.way === "share" ? "share menu" : "picture file",
  target: picture.picture,
  // Written before the menu opens, so it cannot say the picture was shared.
  purpose: picture.way === "share" ? "share menu opened" : "saved",
  categories: [
    picture.numbers ? CATEGORY.wearable : CATEGORY.wearableWords,
    ...(picture.route ? [CATEGORY.route] : []),
    ...(picture.otherPerson ? [CATEGORY.otherPerson] : []),
  ],
  refs: [],
  payloadBytes: picture.bytes,
  threadId: null,
  synthetic,
});

const refuse = (status: number, error: string): Response =>
  Response.json({ error }, { status });

export const createRecapPictureHandler =
  (deps: RecapPictureDeps) =>
  async (request: Request): Promise<Response> => {
    const actor = await deps.resolveActorId();
    if (actor === null) return refuse(401, "Sign in to save a picture.");
    const body: unknown = await request.json().catch(() => null);
    const parsed = recapPictureSchema.safeParse(body);
    if (!parsed.success) return refuse(400, "That request didn't look right.");
    try {
      await deps.recordDisclosure(
        recapPictureDisclosure(
          parsed.data,
          actor,
          deps.newId(),
          deps.dataMode() === "synthetic",
        ),
      );
    } catch {
      return refuse(500, "The entry could not be written, so nothing was saved.");
    }
    return new Response(null, { status: 204 });
  };

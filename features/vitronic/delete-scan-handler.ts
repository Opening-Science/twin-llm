import type { ScanDeleteResult, ScanRequest } from "./delete-scan";

/**
 * `DELETE /api/vitronic/subjects/<id>/scans/<scan number>`: deletes one stored
 * body scan. The viewer calls it once its undo time has run out. Someone
 * else's scan and one that is not stored get the same 404. It does not ask
 * whether BodyLoop is configured: a stored scan can be deleted without a scanner.
 */
export type ScanDeleteDeps = Readonly<{
  resolveActorId: () => Promise<string | null>;
  findAppUserId: (actorId: string) => Promise<string | null>;
  deleteScan: (request: ScanRequest) => Promise<ScanDeleteResult>;
}>;

const NO_STORE = { "cache-control": "no-store" } as const;

const refuse = (status: number, reason: string, error: string): Response =>
  Response.json({ error, reason }, { status, headers: NO_STORE });

const notFound = () => refuse(404, "not-found", "This scan is not stored here.");
const failed = () => refuse(500, "server", "Could not delete this scan.");

const REFUSALS = {
  "not-found": notFound,
  "model-left": () =>
    refuse(500, "model-left", "The scan's 3D model file could not be removed."),
  changed: () => refuse(409, "changed", "This scan was synced at the same moment."),
  "model-only": () =>
    refuse(500, "model-only", "The 3D model file is gone, the measurements are not."),
} as const;

export const createScanDeleteHandler =
  (deps: ScanDeleteDeps) =>
  async (
    _request: Request,
    context: Readonly<{
      params: Promise<Readonly<{ subjectId: string; viatarId: string }>>;
    }>,
  ): Promise<Response> => {
    const actor = await deps.resolveActorId();
    if (actor === null)
      return refuse(401, "signed-out", "Sign in to delete a body scan.");
    const userId = await deps.findAppUserId(actor);
    if (userId === null) return notFound();
    const { subjectId, viatarId } = await context.params;
    const number = Number(viatarId);
    if (!/^\d{1,10}$/.test(viatarId) || number > 2_147_483_647) return notFound();
    try {
      const result = await deps.deleteScan({
        userId,
        actor,
        subjectId,
        viatarId: number,
      });
      return result.ok
        ? Response.json({ ok: true, model: result.model }, { headers: NO_STORE })
        : REFUSALS[result.reason]();
    } catch (error) {
      console.error(
        "[vitronic] scan delete failed",
        error instanceof Error ? error.name : "unknown",
      );
      return failed();
    }
  };

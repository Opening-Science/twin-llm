import "server-only";

import { listSnapshotsForSubject } from "@/features/vitronic/connection";
import { database } from "@/infrastructure/database";

/**
 * The person's own scan for Twin Recap's body view, in personal mode: the
 * subject's pinned scan (`defaultViatarId`) when it has a mesh, else the
 * newest snapshot that has one. Self unless a subject is named. Null when
 * there is no such subject or no scan with a mesh; the demo body shows then.
 */
export type RecapSnapshot = Readonly<{
  id: string;
  viatarId: number;
  hasAvatar: boolean;
}>;

/** `snapshots` newest first, as `listSnapshotsForSubject` returns them. */
export const pickRecapSnapshot = (
  snapshots: readonly RecapSnapshot[],
  defaultViatarId: number | null,
): string | null => {
  const withMesh = snapshots.filter((row) => row.hasAvatar);
  return (
    (withMesh.find((row) => row.viatarId === defaultViatarId) ?? withMesh[0])?.id ?? null
  );
};

export const recapScanPath = (snapshotId: string): string =>
  `/api/vitronic/avatar/${encodeURIComponent(snapshotId)}`;

export type RecapScanPorts = Readonly<{
  findSubject: (
    userId: string,
    subjectId: string | null,
  ) => Promise<Readonly<{ id: string; defaultViatarId: number | null }> | null>;
  /** Newest first; audited like every snapshot read. */
  listSnapshots: (
    userId: string,
    subjectId: string,
    actor: string,
  ) => Promise<readonly RecapSnapshot[]>;
}>;

const defaultPorts: RecapScanPorts = {
  findSubject: (userId, subjectId) =>
    database().vitronicSubject.findFirst({
      where: subjectId ? { id: subjectId, userId } : { userId, isSelf: true },
      select: { id: true, defaultViatarId: true },
    }),
  listSnapshots: (userId, subjectId, actor) =>
    listSnapshotsForSubject(userId, subjectId, { actor }),
};

export const recapScanUrl = async (
  params: Readonly<{ userId: string; actor: string; subjectId?: string | null }>,
  ports: RecapScanPorts = defaultPorts,
): Promise<string | null> => {
  const subject = await ports.findSubject(params.userId, params.subjectId ?? null);
  if (!subject) return null;
  const snapshots = await ports.listSnapshots(params.userId, subject.id, params.actor);
  const id = pickRecapSnapshot(snapshots, subject.defaultViatarId);
  return id === null ? null : recapScanPath(id);
};

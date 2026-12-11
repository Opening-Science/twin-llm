import {
  createSubjectWhoopStatusHandler,
  createSubjectWhoopUnlinkHandler,
} from "@/features/whoop/subject-handlers";
import {
  disconnectSubjectWhoop,
  getSubjectWhoopStatus,
  requireOtherSubject,
} from "@/features/whoop/subject-connection";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { findAppUserId } from "@/infrastructure/current-user";
import { withUnlocked } from "@/infrastructure/vault-runtime";

const deps = { resolveActorId, findAppUserId, requireOtherSubject };

export const GET = withUnlocked(
  createSubjectWhoopStatusHandler({ ...deps, getStatus: getSubjectWhoopStatus }),
);

export const DELETE = withUnlocked(
  createSubjectWhoopUnlinkHandler({ ...deps, disconnect: disconnectSubjectWhoop }),
);

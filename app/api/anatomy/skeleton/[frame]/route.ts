import { createSkeletonHandler } from "@/features/digital-twin/anatomy/skeleton-handler";
import { openSkeleton } from "@/packages/anatomy/atlas-store";

export const GET = createSkeletonHandler({ openSkeleton });

import { createSkeletonHandler } from "@/features/digital-twin/anatomy/skeleton-handler";
import {
  openSkeleton,
  readSkeletonStatus,
  skeletonSha256,
} from "@/packages/anatomy/skeleton-store";

export const GET = createSkeletonHandler({
  readSkeleton: readSkeletonStatus,
  skeletonSha256,
  openSkeleton,
});

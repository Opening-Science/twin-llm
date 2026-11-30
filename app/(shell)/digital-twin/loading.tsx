/**
 * Skeleton of /digital-twin in its final layout: the body twin card with its
 * pickers, toolbar, 3D view and rail, then the two sections below. Sizes match
 * digital-twin-screen.tsx and bodyloop-avatar.tsx so nothing jumps on load.
 */
export default function DigitalTwinLoading() {
  return (
    <div>
      <div className="bg-muted mt-6 h-8 w-40 animate-pulse rounded" />
      <div className="bg-muted mt-2 h-5 max-w-xl animate-pulse rounded" />
      <div className="surface mt-4 px-4 py-5">
        <BodyTwinLoading />
      </div>
      <div className="bg-muted mt-12 h-8 w-32 animate-pulse rounded" />
      <div className="bg-muted mt-4 h-24 animate-pulse rounded-xl" />
      <div className="bg-muted mt-12 h-8 w-40 animate-pulse rounded" />
      <div className="bg-muted mt-2 h-5 w-72 max-w-full animate-pulse rounded" />
    </div>
  );
}
import { BodyTwinLoading } from "@/features/digital-twin/body-twin-loading";

import { demoBodyApiUrl, type DemoBodyId } from "@/packages/anatomy/demo-bodies";
import { riggedBodyApiUrl } from "@/packages/anatomy/rigged-bodies";

/**
 * Which body the view loads: the person's scan when given; with a motion
 * clip asked for, the demo body's rigged bake (only it has bones), once the
 * install status has answered (null until then, so the body loads once);
 * otherwise the static demo body.
 */
export const kioskBodyUrl = ({
  bodyUrl,
  moving,
  rigged,
  id,
}: Readonly<{
  bodyUrl: string | null;
  moving: boolean;
  rigged: Readonly<Record<DemoBodyId, boolean>> | null;
  id: DemoBodyId;
}>): string | null =>
  bodyUrl
    ? bodyUrl
    : !moving
      ? demoBodyApiUrl(id)
      : rigged === null
        ? null
        : rigged[id]
          ? riggedBodyApiUrl(id)
          : demoBodyApiUrl(id);

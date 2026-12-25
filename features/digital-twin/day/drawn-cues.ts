import { type AtlasOrganCue } from "../replay/replay-organ-cues";

/**
 * The organ effects the body on screen can draw: none while it is taken
 * apart (they light organs where they sit), before an atlas has loaded or
 * while one loads, fails or has lost its graphics (no groups),
 * and only on organs it has (BodyParts3D has no organ groups, so none).
 * The caption and the cards' dots read these lists, so they show only what
 * is drawn.
 */
export function drawnOrganCueLists<
  T extends Readonly<{ cues: readonly AtlasOrganCue[] }>,
>(lists: readonly T[], groups: ReadonlySet<string> | undefined, apart: boolean): T[] {
  if (apart || !groups) return [];
  return lists.flatMap((list) => {
    const cues = list.cues.filter((cue) => cue.groups.some((group) => groups.has(group)));
    return cues.length ? [{ ...list, cues }] : [];
  });
}

/** The glow waits while the body is apart, so its cards' dots do too. */
export const drawnGlowCueLists = <T>(
  lists: readonly T[],
  apart: boolean,
): readonly T[] => (apart ? [] : lists);

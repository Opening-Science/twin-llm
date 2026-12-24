/**
 * The question before a wearable is unlinked. Unlinking deletes its synced
 * data on this machine and cannot be undone, so it is asked first, in words,
 * wherever the Unlink is: Customize · Connectors, the chip in the ask box,
 * and another person's Whoop on the twin.
 */

export const UNLINK_CONFIRM = "Unlink and delete";
export const UNLINK_CANCEL = "Keep it linked";

/** "Unlink Oura? …" for your own wearable. */
export const unlinkQuestion = (name: string): string =>
  `Unlink ${name}? Its synced data on this machine is deleted, and that can’t be undone. You can link it again later.`;

/** "Unlink Whoop for Ana? …" for another person's; reads well with any label. */
export const unlinkOtherQuestion = (person: string): string =>
  `Unlink Whoop for ${person}? Their synced data on this machine is deleted, and that can’t be undone. It can be linked again later.`;

/** When the ask box's chip could not unlink: it stays, and says so. */
export const unlinkFailed = (name: string): string =>
  `Couldn’t unlink ${name}. It is still linked; try again.`;

/** Which chip's question is open, which unlink is running, which one failed. */
export type UnlinkState = Readonly<{
  asking: string | null;
  running: string | null;
  failed: string | null;
}>;

export type UnlinkEvent =
  | Readonly<{ kind: "ask"; id: string }>
  | Readonly<{ kind: "cancel" }>
  | Readonly<{ kind: "confirm"; id: string }>
  | Readonly<{ kind: "done"; id: string; ok: boolean }>;

export const UNLINK_IDLE: UnlinkState = { asking: null, running: null, failed: null };

/**
 * The steps of one unlink: ask, then confirm, then the answer. While a
 * request runs, every other tap does nothing. A failure closes the question
 * and marks that one as failed; the wearable stays linked.
 */
export const unlinkStep = (state: UnlinkState, event: UnlinkEvent): UnlinkState => {
  if (state.running !== null && event.kind !== "done") return state;
  switch (event.kind) {
    case "ask":
      return { asking: event.id, running: null, failed: null };
    case "cancel":
      return { ...state, asking: null };
    case "confirm":
      return state.asking === event.id ? { ...state, running: event.id } : state;
    case "done":
      return state.running === event.id
        ? { asking: null, running: null, failed: event.ok ? null : event.id }
        : state;
  }
};

/** When another person's Whoop could not be unlinked: the row stays and says so. */
export const unlinkOtherFailed = (person: string): string =>
  `Couldn’t unlink Whoop for ${person}. It is still linked; try again.`;

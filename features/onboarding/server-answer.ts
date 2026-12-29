/**
 * What Get started does when the server gives no answer at all: it is
 * restarting, or the connection dropped. A server action then throws in the
 * browser instead of returning its own sentence. Without this the step would
 * stay busy with nothing said.
 */

export const NO_ANSWER =
  "TwinLLM did not answer, so this may not be saved. Try again in a moment.";

export type NoAnswer = Readonly<{ ok: false; error: string }>;

/** The action's own result, or a sentence when it never came. */
export const answerOrSentence = async <R>(
  action: () => Promise<R>,
): Promise<R | NoAnswer> => {
  try {
    return await action();
  } catch {
    return { ok: false, error: NO_ANSWER };
  }
};

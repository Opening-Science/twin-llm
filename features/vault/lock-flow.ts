/**
 * What a lock does in this browser (#1019): once the server has locked the
 * vault, choices kept in localStorage that the person's data shaped are
 * forgotten. An idle lock happens on the server, so the shell forgets them
 * the first time it is drawn locked.
 */
export const lockVault = async ({
  post,
  forget,
}: Readonly<{
  post: () => Promise<Readonly<{ ok: boolean }>>;
  forget: () => void;
}>): Promise<boolean> => {
  const response = await post();
  if (response.ok) forget();
  return response.ok;
};

export const forgetWhenLocked = ({
  unlocked,
  forget,
}: Readonly<{ unlocked: boolean; forget: () => void }>): void => {
  if (!unlocked) forget();
};

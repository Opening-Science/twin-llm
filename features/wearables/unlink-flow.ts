/**
 * Unlink in this browser (#1019): once the server has deleted the link and
 * its synced data, choices kept in localStorage that the data shaped go too.
 * A failed request counts as not unlinked.
 */
export const unlinkWearable = async ({
  request,
  forget,
}: Readonly<{
  request: () => Promise<Readonly<{ ok: boolean }>>;
  forget: () => void;
}>): Promise<boolean> => {
  const ok = await request().then(
    (response) => response.ok,
    () => false,
  );
  if (ok) forget();
  return ok;
};

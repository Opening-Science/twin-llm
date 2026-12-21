/**
 * A Recap address: the page's base, which may already name a subject
 * (`?subject=`), with more of the query added after it, never a second "?".
 */
export const recapLink = (
  basePath: string,
  query: Readonly<Record<string, string>>,
): string => {
  const [path = "", search = ""] = basePath.split("?");
  const params = new URLSearchParams(search);
  for (const [key, value] of Object.entries(query)) params.set(key, value);
  return `${path}?${params.toString()}`;
};

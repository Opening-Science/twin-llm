/**
 * Markup with every tag dropped, for reading text out of rendered markup. It
 * repeats until nothing changes, so no removal can leave a tag behind; that is
 * also the form code scanning accepts. It does not make HTML safe to insert.
 */
export const withoutTags = (html: string): string => {
  const once = html.replace(/<[^>]+>/g, "");
  return once === html ? once : withoutTags(once);
};

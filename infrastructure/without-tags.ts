/**
 * Markup with every tag dropped, for reading text out of rendered markup. It
 * repeats until nothing changes, so no removal can leave a tag behind; that is
 * also the form code scanning accepts (one `replaceAll` pass is what it flags).
 * It does not make HTML safe to insert.
 */
export const withoutTags = (html: string): string => {
  let text = html;
  let previous: string;
  do {
    previous = text;
    text = text.replaceAll(/<[^>]+>/g, "");
  } while (text !== previous);
  return text;
};

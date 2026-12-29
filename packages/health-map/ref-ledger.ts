import { isSourceRef } from "./shape";

/**
 * The source refs that tools returned in this conversation. Remember it only
 * accepts a source a tool actually returned, so a model cannot put an invented
 * paper or record in front of the person as evidence.
 *
 * `note` reads any tool result and keeps every string under a `ref`, `url` or
 * `doi` key that has a source ref's form. The map tools note their own
 * results; a caller that switches the map on notes the other tools' results
 * (guidelines, papers, the record) as they come back.
 */

const REF_KEYS: ReadonlySet<string> = new Set(["ref", "url", "doi"]);

export type RefLedger = Readonly<{
  note: (result: unknown) => void;
  has: (ref: string) => boolean;
}>;

export const createRefLedger = (initial: readonly string[] = []): RefLedger => {
  const refs = new Set(initial.filter(isSourceRef));
  const walk = (value: unknown, depth: number): void => {
    if (depth > 12 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach((item) => walk(item, depth + 1));
      return;
    }
    for (const [key, item] of Object.entries(value)) {
      if (REF_KEYS.has(key) && typeof item === "string" && isSourceRef(item))
        refs.add(item);
      else walk(item, depth + 1);
    }
  };
  return {
    note: (result) => walk(result, 0),
    has: (ref) => refs.has(ref),
  };
};

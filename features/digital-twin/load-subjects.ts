import { isSubjectsPayload } from "./body-twin-payloads";
import { type BodyTwinSubject } from "./body-twin-types";

/**
 * The body viewer's BodyLoop subjects. With BodyLoop off (the server page
 * knows from the environment) nothing is asked, so the page makes no call
 * that can only answer 503; the demo subject still works. An answer of
 * another shape is no subjects. A refused answer is up to `fetchSubjects`:
 * the body viewer throws on one, so a failed list is said on screen and is
 * never taken for "no people" (bodyloop-avatar.tsx).
 */
export type LoadSubjectsDeps = Readonly<{
  bodyLoopConfigured: boolean;
  /** The subjects route's JSON body; it may throw when the route refused. */
  fetchSubjects: () => Promise<unknown>;
}>;

export const loadSubjects = async (
  deps: LoadSubjectsDeps,
): Promise<readonly BodyTwinSubject[]> => {
  if (!deps.bodyLoopConfigured) return [];
  const body = await deps.fetchSubjects();
  return isSubjectsPayload(body) ? (body.subjects ?? []) : [];
};

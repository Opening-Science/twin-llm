import { type BodySex } from "../anatomy/atlas-sex";
import { type BodyTwinSubject } from "../body-twin-types";
import { defaultSubjectId, demoBodySex, isDemoSubject } from "../demo-subject";

/**
 * The body Your Twin would show on a fresh visit, worked out without it, for
 * a Your Day opened or reloaded directly (#1069): Your Twin is not mounted
 * then, so it cannot share its body. The same choice as Your Twin: the
 * subject picked in this tab, else Self, else the first BodyLoop subject,
 * else the Demo; a scan's sex is not known (null); the Demo follows the
 * synthetic person picked in this tab, else the first listed, and is male
 * when that person's sex is not stored or the list did not load.
 */
export type FreshTwinBody = Readonly<{
  subjects: readonly BodyTwinSubject[];
  /** The subject picked earlier in this tab, if any. */
  subjectId?: string;
  /** The synthetic people; null when the list did not load. */
  people: readonly Readonly<{ ref: string; sex: BodySex | null }>[] | null;
  /** The synthetic person picked earlier in this tab, if any. */
  personRef?: string;
}>;

/**
 * The body sex Your Day's atlas follows: Your Twin's while it is mounted,
 * else Your Day's own reading. Undefined while neither is known: the atlas
 * waits, so a female body does not load HRA male first and then HRA female.
 */
export const stageBodySex = (
  twin: BodySex | null | undefined,
  day: BodySex | null | undefined,
): BodySex | null | undefined => (twin === undefined ? day : twin);

export const freshTwinBodySex = ({
  subjects,
  subjectId,
  people,
  personRef,
}: FreshTwinBody): BodySex | null => {
  const subject =
    subjectId !== undefined &&
    (isDemoSubject(subjectId) || subjects.some(({ id }) => id === subjectId))
      ? subjectId
      : defaultSubjectId(subjects);
  if (!isDemoSubject(subject)) return null;
  const ref = personRef ?? people?.[0]?.ref ?? "";
  const sex = people?.find((person) => person.ref === ref)?.sex ?? null;
  return demoBodySex(null, ref, sex);
};

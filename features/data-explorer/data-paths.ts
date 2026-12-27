/**
 * Where the synthetic cohort explorer lives: under Customize · Data. One
 * place, so a move is one edit; `/data/...` redirects here.
 */
export const COHORT_BASE = "/customize/data/cohort";
export const COHORT_SUBJECTS = `${COHORT_BASE}/subjects`;
export const COHORT_TRAINING = `${COHORT_BASE}/training`;
export const CUSTOMIZE_DATA = "/customize/data";

/** One synthetic person's page. */
export const subjectHref = (ref: string): string =>
  `${COHORT_SUBJECTS}/${encodeURIComponent(ref)}`;

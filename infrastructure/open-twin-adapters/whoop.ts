import {
  buildWhoopBundleFromPayload,
  getWhoopData,
  TokenHandler,
  type WhoopSyncPayload,
  type WhoopWindow,
} from "@open-twin/provider-whoop";
import { SYSTEMS } from "@open-twin/fhir-core";
import type { Bundle } from "fhir/r4";

import { personSubject, withPersonPatient } from "./person-subject";
import { withThirdPartyMarkers } from "./third-party-marker";
import { withWhoopSleepPeriods } from "./whoop-sleep-period";
import {
  fetchWhoopWorkouts,
  withWhoopWorkouts,
  type WhoopWorkout,
} from "./whoop-workout";

export type { WhoopWorkout };
export { fetchWhoopWorkouts, WHOOP_HR_ZONES, whoopSportName } from "./whoop-workout";
export { WHOOP_SLEEP_PERIOD_CODE } from "./whoop-sleep-period";
export {
  carriesVendorScore,
  THIRD_PARTY_MARKER_TAG,
  VENDOR_SCORE_CODES,
  withThirdPartyMarkers,
} from "./third-party-marker";

/** Upstream recovery / cycles / sleep plus the workouts this host fetches itself. */
export type WhoopHostPayload = WhoopSyncPayload & {
  readonly workouts: readonly WhoopWorkout[];
};

/**
 * Fetches recovery / cycle / sleep / workouts for a window using a host-held
 * access token. The host owns refresh (features/whoop/connection.ts), so the
 * TokenHandler only carries a live access token; the placeholder config is never
 * used to refresh because the token is valid for the whole sync.
 */
export const fetchWhoopWindow = async (
  accessToken: string,
  window: WhoopWindow,
): Promise<WhoopHostPayload> => {
  const handler = new TokenHandler(
    {
      clientId: "host",
      clientSecret: "host",
      redirectUri: "https://localhost/callback",
    },
    "",
  );
  handler.setTokens({
    access_token: accessToken,
    refresh_token: "host-held",
    expires_in: 3_600,
    token_type: "bearer",
  });

  const [{ data, issues }, workoutResult] = await Promise.all([
    getWhoopData(window, handler, { subjectKey: "host" }),
    fetchWhoopWorkouts(accessToken, window).then(
      (workouts) => ({ workouts, failed: false }),
      () => ({ workouts: [] as WhoopWorkout[], failed: true }),
    ),
  ]);

  const fetched =
    data.recovery.length +
    data.cycles.length +
    data.sleep.length +
    workoutResult.workouts.length;
  if ((issues !== undefined || workoutResult.failed) && fetched === 0) {
    const messages = [
      ...(issues?.issue ?? []).map((issue) => issue.diagnostics ?? issue.code),
      ...(workoutResult.failed ? ["Failed to fetch workouts"] : []),
    ];
    throw new Error(messages.join("; ") || "Whoop sync failed");
  }
  return { ...data, workouts: workoutResult.workouts };
};

/**
 * Every Observation names the person's shared subject (person-subject.ts), not a
 * WHOOP-only one, and each score is tagged as a third-party marker (third-party-marker.ts).
 */
export const buildWhoopFhirBundle = (
  payload: WhoopHostPayload,
  options: { readonly subjectKey: string; readonly timestamp: string },
): Bundle => {
  const subject = personSubject(options.subjectKey);
  return withPersonPatient(
    withThirdPartyMarkers(
      withWhoopSleepPeriods(
        withWhoopWorkouts(
          buildWhoopBundleFromPayload(
            { recovery: payload.recovery, cycles: payload.cycles, sleep: payload.sleep },
            { subject, subjectKey: options.subjectKey, timestamp: options.timestamp },
          ),
          payload.workouts,
          { ...options, subject },
        ),
        payload.sleep,
        { ...options, subject },
      ),
    ),
    { subjectKey: options.subjectKey, identifierSystem: SYSTEMS.WHOOP_IDENTIFIER },
  );
};

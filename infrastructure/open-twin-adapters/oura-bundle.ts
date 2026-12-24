// The host already holds the parsed data from `getOuraData`, so it calls the pure
// builder the barrel exports. No server-only so tests can build a bundle from a fixture.
import { SYSTEMS } from "@open-twin/fhir-core";
import {
  buildOuraBundle,
  type OuraTypedData,
  type SupportedScope,
} from "@open-twin/provider-oura";
import type { Bundle } from "fhir/r4";

import { personSubject, withPersonPatient } from "./person-subject";
import { withThirdPartyMarkers } from "./third-party-marker";

/**
 * Every Observation names the person's shared subject (person-subject.ts), not an
 * Oura-only one, and each score is tagged as a third-party marker (third-party-marker.ts).
 */
export const buildOuraFhirBundle = (
  data: readonly OuraTypedData[],
  request: {
    readonly types: readonly SupportedScope[];
    readonly start_date: string;
    readonly end_date: string;
  },
  options: { readonly subjectKey: string; readonly timestamp: string },
): Bundle =>
  withPersonPatient(
    withThirdPartyMarkers(
      buildOuraBundle(
        [...data],
        {
          types: [...request.types],
          start_date: request.start_date,
          end_date: request.end_date,
        },
        {
          subject: personSubject(options.subjectKey),
          subjectKey: options.subjectKey,
          timestamp: options.timestamp,
        },
      ),
    ),
    { subjectKey: options.subjectKey, identifierSystem: SYSTEMS.OURA_IDENTIFIER },
  );

export const PRIVACY_COPY = {
  synthetic: "This install holds synthetic data only, so there's nothing to consent to.",
  signIn: "Sign in to choose what TwinLLM may learn from.",
  /**
   * True while no command builds a personal row for the consent gate
   * (`tests/learning-consent/pipelines.test.ts` holds it).
   */
  noPersonalRunYet:
    "For now, none of these runs uses personal data, even with your consent.",
  noSources: "Choose at least one kind of data first.",
  alreadyGranted: "This use is already on. Withdraw it first to change what it covers.",
  unknownScope: "That choice is no longer here. Reload the page.",
  granted: "Consent given. TwinLLM may now use the data you chose for this.",
  withdrawn: "Withdrawn. TwinLLM may no longer use your data for this.",
  notActive: "This consent was already withdrawn.",
  failed: "Your change wasn't saved. Try again.",
  withdrawHold: "Hold to withdraw consent",
  withdrawing: "Withdrawing…",
} as const;

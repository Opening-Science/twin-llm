import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { glucoseEffectApiUrl } from "@/packages/anatomy/effects";

/** The parsed companion, or null when the route says it is not installed. */
export async function loadGlucoseEffect(signal?: AbortSignal) {
  const response = await fetch(glucoseEffectApiUrl(), { signal });
  if (response.status === 404) {
    const body: unknown = await response.json().catch(() => null);
    if (
      typeof body === "object" &&
      body !== null &&
      "installed" in body &&
      body.installed === false
    )
      return null;
  }
  if (!response.ok) throw new Error(`Glucose effect answered ${response.status}`);
  return new GLTFLoader().parseAsync(await response.arrayBuffer(), "");
}

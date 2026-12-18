import { createNervesHandler } from "@/features/digital-twin/anatomy/nerves-handler";
import { openNerves } from "@/packages/anatomy/nerves-store";

export const GET = createNervesHandler({ openNerves });

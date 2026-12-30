import { createBrainHandler } from "@/features/digital-twin/anatomy/brain-handler";
import { openBrain } from "@/packages/anatomy/brain-store";

export const GET = createBrainHandler({ openBrain });

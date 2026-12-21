import { createCtReferenceHandler } from "@/features/digital-twin/anatomy/ct-reference-handler";
import { openCtReference } from "@/packages/anatomy/atlas-store";

export const GET = createCtReferenceHandler({ openCtReference });

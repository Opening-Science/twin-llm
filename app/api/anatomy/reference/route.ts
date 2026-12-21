import { createCtReferenceHandler } from "@/features/digital-twin/anatomy/ct-reference-handler";
import { openCtReference, statCtReference } from "@/packages/anatomy/atlas-store";

export const GET = createCtReferenceHandler({ openCtReference, statCtReference });

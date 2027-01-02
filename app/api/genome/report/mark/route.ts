import { postGenomeMarkResponse } from "@/features/digital-twin/genome-run";
import { withUnlocked } from "@/infrastructure/vault-runtime";

/** Marks one stored genome report as the person's own DNA or a test genome. */
export const POST = withUnlocked((request: Request): Promise<Response> =>
  postGenomeMarkResponse(request),
);

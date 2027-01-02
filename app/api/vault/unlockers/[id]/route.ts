import { unlockerHandlers } from "@/features/vault/vault-ports";

type RouteContext = { params: Promise<{ id: string }> };

/** Removes one; the passphrase and the recovery code stay as they are. */
export const DELETE = async (
  request: Request,
  { params }: RouteContext,
): Promise<Response> => unlockerHandlers.remove(request, (await params).id);

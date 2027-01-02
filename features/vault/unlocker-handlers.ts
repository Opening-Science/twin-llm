import { z } from "zod";

import { PASSKEY_RP_ID } from "@/infrastructure/vault-passkey";
import { tokenToCheck, unlockTokens } from "@/infrastructure/vault-gate";
import { MAX_PASSPHRASE_LENGTH } from "@/infrastructure/vault-passphrase-policy";

import {
  addDevice,
  addPasskey,
  beginAddUnlocker,
  beginDeviceUnlock,
  beginPasskeyUnlock,
  listUnlockers,
  removeUnlocker,
  type UnlockerDeps,
  unlockWithDevice,
  unlockWithPasskey,
} from "./unlocker-service";
import { VAULT_COPY } from "./vault-copy";
import {
  errorName,
  personalActor,
  readVaultJson,
  refusedResponse,
  unlockCookie,
  unlockCookieSecure,
  type VaultHandlerDeps,
  vaultJson,
} from "./vault-handlers";
import { refused, type Refused } from "./vault-service";

/**
 * The routes for the extra unlockers (docs/privacy-design.md 2.2): list, add
 * and remove behind an open vault, and unlock while it is locked. Personal
 * mode only, like the passphrase routes, and no answer or log line holds a
 * secret. An app's unlock answers with a sealed token instead of a cookie.
 */

export type UnlockerHandlerDeps = Omit<VaultHandlerDeps, "service"> &
  Readonly<{ service: () => UnlockerDeps }>;

/**
 * The one origin a passkey's answer may come from, or null when a passkey
 * cannot work for this request. Browsers bind a passkey to a name and refuse
 * an address in numbers, so the person has to open TwinLLM at `localhost`.
 *
 * It is made from the port this server listens on, never from the request:
 * whoever sends a request writes its Host and forwarding headers. Another
 * program on `localhost:4000` could show a copy of the lock page, take the
 * person's touch there and pass the answer on with its own address as the
 * Host. The browser signs the address it was really on, and that is not ours.
 */
export const passkeyOrigin = (
  host: string | null,
  port: number | null,
): string | null => {
  if (port === null) return null;
  const own = port === 80 ? PASSKEY_RP_ID : `${PASSKEY_RP_ID}:${port}`;
  return host?.toLowerCase() === own ? `http://${own}` : null;
};

const b64 = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+$/);

const secret = b64(64);
const name = z.string().min(1).max(200);
const entryId = z.string().regex(/^[0-9a-f]{16}$/);

const beginBody = z.object({
  kind: z.enum(["passkey", "device"]),
  passphrase: z
    .string()
    .min(1)
    .max(MAX_PASSPHRASE_LENGTH * 4)
    .optional(),
});

const addBody = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("passkey"),
    name,
    credentialId: b64(1400),
    publicKey: b64(1400),
    algorithm: z.union([z.literal(-7), z.literal(-257)]),
    clientDataJSON: b64(4000),
    authenticatorData: b64(8000),
    prf: secret,
  }),
  z.object({ kind: z.literal("device"), name, challenge: b64(64), secret }),
]);

const passkeyBody = z.object({
  credentialId: b64(1400),
  clientDataJSON: b64(4000),
  authenticatorData: b64(8000),
  signature: b64(1400),
  prf: secret,
});

const deviceBody = z.object({
  id: entryId,
  challenge: b64(64),
  sealed: z.object({ iv: b64(32), data: b64(200) }),
});

const badRequest = (): Response =>
  refusedResponse(refused(400, VAULT_COPY.badRequest, "failed"));

const notHere = (): Response =>
  refusedResponse(refused(404, VAULT_COPY.noUnlocker, "none"));

export const createUnlockerHandlers = (deps: UnlockerHandlerDeps) => {
  const originOf = (request: Request): string | null =>
    passkeyOrigin(request.headers.get("host"), deps.service().port);

  type Run = (request: Request, actorId: string) => Promise<Response>;

  const personal =
    (label: string, run: Run) =>
    async (request: Request): Promise<Response> => {
      try {
        const who = await personalActor(deps);
        return who.ok ? await run(request, who.actorId) : who.response;
      } catch (error) {
        deps.logError(`[vault] ${label} failed`, errorName(error));
        return vaultJson({ error: VAULT_COPY.failed, code: "failed" }, 500);
      }
    };

  /** Also needs this browser's own open session, and counts as use of it. */
  const unlocked = (label: string, run: Run) =>
    personal(label, async (request, actorId) => {
      const sessions = deps.sessions();
      const tokens = unlockTokens(request.headers.get("cookie"));
      const token = tokenToCheck(sessions, actorId, tokens, deps.idleMs());
      const check = sessions.check(actorId, token, deps.idleMs());
      if (check.kind === "idle-locked") await deps.onIdleLock(actorId);
      return check.kind === "unlocked"
        ? run(request, actorId)
        : refusedResponse(refused(423, VAULT_COPY.lockedMeanwhile, "locked"));
    });

  const answer = <T extends Readonly<{ kind: string }>>(
    result: T | Refused,
    body: (done: T) => unknown,
  ): Response =>
    result.kind === "refused"
      ? refusedResponse(result as Refused)
      : vaultJson(body(result as T));

  const list = unlocked("list unlockers", async (_request, actorId) => {
    const found = await listUnlockers(deps.service(), actorId);
    return "kind" in found ? refusedResponse(found) : vaultJson({ unlockers: found });
  });

  const beginAdd = unlocked("begin adding an unlocker", async (request, actorId) => {
    const body = await readVaultJson(request, beginBody);
    if (body === null) return badRequest();
    if (body.kind === "passkey" && originOf(request) === null) return notHere();
    const result = await beginAddUnlocker(
      deps.service(),
      actorId,
      body.kind,
      body.passphrase ?? null,
    );
    return answer(result, ({ challenge, id, prfInput, known }) =>
      body.kind === "passkey" ? { challenge, prfInput, known } : { challenge, id },
    );
  });

  const add = unlocked("add an unlocker", async (request, actorId) => {
    const body = await readVaultJson(request, addBody);
    if (body === null) return badRequest();
    if (body.kind === "device") {
      const result = await addDevice(deps.service(), actorId, body);
      return answer(result, ({ unlocker, channelKey }) => ({ unlocker, channelKey }));
    }
    const origin = originOf(request);
    if (origin === null) return notHere();
    const result = await addPasskey(deps.service(), actorId, body, origin);
    return answer(result, ({ unlocker }) => ({ unlocker }));
  });

  const remove = (request: Request, id: string): Promise<Response> =>
    unlocked("remove an unlocker", async (_request, actorId) => {
      if (!entryId.safeParse(id).success) return badRequest();
      const result = await removeUnlocker(deps.service(), actorId, id);
      return answer(result, () => ({ status: "removed" }));
    })(request);

  const beginPasskey = personal("begin passkey unlock", async (request, actorId) => {
    if (originOf(request) === null) return notHere();
    const result = await beginPasskeyUnlock(deps.service(), actorId);
    return answer(result, ({ challenge, prfInput, credentialIds }) => ({
      challenge,
      prfInput,
      credentialIds,
    }));
  });

  const passkey = personal("passkey unlock", async (request, actorId) => {
    const origin = originOf(request);
    if (origin === null) return notHere();
    const body = await readVaultJson(request, passkeyBody);
    if (body === null) return badRequest();
    const result = await unlockWithPasskey(deps.service(), actorId, body, origin);
    return result.kind === "refused"
      ? refusedResponse(result)
      : vaultJson({ status: "unlocked" }, 200, {
          "set-cookie": unlockCookie(
            result.token,
            unlockCookieSecure(request, deps.signedIn()),
          ),
        });
  });

  const beginDevice = personal("begin app unlock", async (request, actorId) => {
    const body = await readVaultJson(request, z.object({ id: entryId }));
    if (body === null) return badRequest();
    const result = await beginDeviceUnlock(deps.service(), actorId, body.id);
    return answer(result, ({ challenge }) => ({ challenge }));
  });

  const device = personal("app unlock", async (request, actorId) => {
    const body = await readVaultJson(request, deviceBody);
    if (body === null) return badRequest();
    const result = await unlockWithDevice(deps.service(), actorId, body);
    return answer(result, ({ sealed }) => ({ sealed }));
  });

  return {
    list,
    beginAdd,
    add,
    remove,
    beginPasskey,
    passkey,
    beginDevice,
    device,
  };
};

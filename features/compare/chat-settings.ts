import "server-only";

import { cookies } from "next/headers";

import { serverEnv, vitronicEnv } from "@/infrastructure/env";

import type { ChatSettings } from "./conversation";
import {
  UNCHECKED_ANSWERS_COOKIE,
  type UncheckedAnswers,
  uncheckedAnswersFromCookie,
} from "./unchecked-answers";

/**
 * The environment the chat pages need (SERVER-SPEC 3.11), as plain values:
 * which twin `/twin` shows, and whether BodyLoop is configured so the twins
 * skip its subjects call when it is not. Never the key or the folder.
 */
export const chatSettings = (): ChatSettings => ({
  dataMode: serverEnv().DATA_MODE,
  bodyLoopConfigured: vitronicEnv() !== null,
});

/** This browser's choice for answers without a source (`unchecked-answers.ts`). */
export const uncheckedAnswersSetting = async (): Promise<UncheckedAnswers> =>
  uncheckedAnswersFromCookie((await cookies()).get(UNCHECKED_ANSWERS_COOKIE)?.value);

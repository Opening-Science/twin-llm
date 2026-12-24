import { kioskSpeechHandlers } from "@/features/digital-twin/kiosk/kiosk-speech-runtime";

/** One of the kiosk's fixed answers read aloud: no sign-in, off unless KIOSK_VOICE=true. */
export const POST = (request: Request): Promise<Response> =>
  kioskSpeechHandlers.speak(request);

import { kioskSpeechHandlers } from "@/features/digital-twin/kiosk/kiosk-speech-runtime";

/** The kiosk's own speech to text: no sign-in, off unless KIOSK_VOICE=true (docs/kiosk.md). */
export const POST = (request: Request): Promise<Response> =>
  kioskSpeechHandlers.transcribe(request);

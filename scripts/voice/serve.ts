import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { localPiper, speechEngines, voiceSetupSchema } from "./engines";
import { localKokoro, startKokoro, withKokoro } from "./kokoro";
import { sidecarListener } from "./listener";
import { createSpeechSidecar } from "./speech-sidecar";

/**
 * `bun run voice:serve`: the speech sidecar on 127.0.0.1 (docs/voice.md).
 * The host is fixed; only the port can change. It reads the `voice.json` that
 * `bun run voice:setup` wrote and stops with a plain message when the setup
 * or a file it names is missing. It only listens unless a person named their
 * own voice: Piper in `VOICE_PIPER_BIN`, `VOICE_PIPER_EN` and `VOICE_PIPER_DE`,
 * or Kokoro in `VOICE_KOKORO_PYTHON`, `VOICE_KOKORO_EN` and `VOICE_KOKORO_DE`.
 * It downloads nothing.
 */

const DEFAULT_HOME = join(homedir(), ".local/share/twinllm-voice");

const { values } = parseArgs({
  options: {
    home: { type: "string", default: process.env.VOICE_HOME ?? DEFAULT_HOME },
    port: { type: "string", default: "8095" },
  },
});

const home = values.home;
const configPath = join(home, "voice.json");
if (!existsSync(configPath)) {
  console.error(`No voice setup at ${configPath}. Run bun run voice:setup first.`);
  process.exit(1);
}
const setup = voiceSetupSchema.parse(JSON.parse(readFileSync(configPath, "utf8")));
const ownVoice = localPiper(process.env);
if (!ownVoice.ok) {
  console.error(
    `A local Piper needs all three settings; missing: ${ownVoice.missing.join(", ")}`,
  );
  process.exit(1);
}
const piper = ownVoice.piper;
const ownKokoro = localKokoro(process.env);
if (!ownKokoro.ok) {
  console.error(
    `A local Kokoro needs all three settings; missing: ${ownKokoro.missing.join(", ")}`,
  );
  process.exit(1);
}
const kokoro = ownKokoro.kokoro;
if (piper !== null && kokoro !== null) {
  console.error("Piper and Kokoro are both set; keep the settings of one.");
  process.exit(1);
}
const missing = [
  setup.whisper.bin,
  setup.whisper.model,
  ...(piper === null
    ? []
    : [
        ...(piper.bin.includes("/") ? [piper.bin] : []),
        piper.voices.en,
        piper.voices.de,
      ]),
  ...(kokoro === null
    ? []
    : [
        ...(kokoro.python.includes("/") ? [kokoro.python] : []),
        kokoro.voices.en,
        kokoro.voices.de,
      ]),
].filter((path) => !existsSync(path));
if (missing.length > 0) {
  console.error(`The voice setup names files that are not there:\n${missing.join("\n")}`);
  process.exit(1);
}

const workDir = join(home, "work");
mkdirSync(workDir, { recursive: true, mode: 0o700 });

const engines = speechEngines(setup, piper);
if (kokoro !== null) console.log("loading Kokoro's voices…");
const kokoroVoice =
  kokoro === null
    ? null
    : await startKokoro(kokoro).catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : String(error));
        return process.exit(1);
      });

const handle = createSpeechSidecar({
  engines:
    kokoro === null || kokoroVoice === null
      ? engines
      : withKokoro(engines, kokoro, kokoroVoice.speak),
  workDir,
  log: (line) => console.log(`${new Date().toISOString()} ${line}`),
});

const engineName = piper !== null ? "Piper" : kokoro !== null ? "Kokoro" : null;

const server = createServer(sidecarListener(handle));

server.listen(Number(values.port), "127.0.0.1", () => {
  const { port } = server.address() as AddressInfo;
  console.log(`speech sidecar on http://127.0.0.1:${port}`);
  console.log(
    engineName === null
      ? "listening only; answers are read aloud in the browser"
      : `listening, and speaking with the local ${engineName} you set up`,
  );
  console.log(`set VOICE_SIDECAR_URL=http://127.0.0.1:${port} in .env.local`);
});

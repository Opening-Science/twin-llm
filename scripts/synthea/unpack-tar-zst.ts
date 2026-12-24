/**
 * Unpacks a `.tar.zst` into `dest` with no shell: `zstd -dc <path>` piped
 * straight into `tar -xf - -C <dest>`, each run as its own program with its
 * arguments as given. Resolves to null when both end cleanly, else to the
 * last of what they wrote on stderr.
 */
import { spawn } from "node:child_process";

const tail = (text: string): string => text.trim().slice(-300);

export const unpackTarZst = (path: string, dest: string): Promise<string | null> =>
  new Promise((resolve) => {
    const zstd = spawn("zstd", ["-dc", "--", path], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    const tar = spawn("tar", ["-xf", "-", "-C", dest], {
      stdio: ["pipe", "ignore", "pipe"],
    });
    let errors = "";
    const note = (chunk: Buffer) => {
      errors += chunk.toString("utf8");
    };
    zstd.stderr.on("data", note);
    tar.stderr.on("data", note);
    zstd.stdout.pipe(tar.stdin);
    // tar stopping early closes the pipe; that is reported by tar's own exit.
    tar.stdin.on("error", () => undefined);
    let zstdCode: number | null = null;
    let failedToStart: string | null = null;
    zstd.on("error", (error) => {
      failedToStart = `zstd: ${error.message}`;
      tar.stdin.end();
    });
    tar.on("error", (error) => {
      failedToStart = `tar: ${error.message}`;
    });
    zstd.on("close", (code) => {
      zstdCode = code;
    });
    tar.on("close", (code) => {
      const finish = () => {
        if (failedToStart !== null) resolve(failedToStart);
        else if (code === 0 && zstdCode === 0) resolve(null);
        else resolve(tail(errors) || `zstd ${String(zstdCode)}, tar ${String(code)}`);
      };
      if (zstd.exitCode === null && zstd.signalCode === null && failedToStart === null)
        zstd.once("close", finish);
      else finish();
    });
  });

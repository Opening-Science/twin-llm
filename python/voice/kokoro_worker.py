"""Kokoro worker for the speech sidecar (docs/voice.md): reads answers aloud on the CPU.

    python -I -u kokoro_worker.py --en <voice.pt> --de <voice.pt>

`voice:serve` starts it with the Python a person installed Kokoro into, and keeps it
running, because loading the models takes longer than speaking. Each voice is a file in
Kokoro's own layout: `<model>/voices/<voice>.pt`, with `config.json` and one `.pth` file
in `<model>`.

It reads one JSON object per line on stdin, `{"id", "text", "language", "out"}`, writes
the speech to `out` as a 16-bit mono WAV and answers `{"id", "ok"}` on stdout. The first
line it writes is `{"ready": true}`. A failure carries the kind of error only, never its
message, which could quote the text. It ends when stdin closes.

It never goes online: the model files must be there, Hugging Face is set to offline, and
a missing spaCy model stops it, where Kokoro would download one.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import wave
from collections.abc import Callable, Iterable
from pathlib import Path
from typing import Any, TextIO

SAMPLE_RATE = 24_000
THREADS = 4
# Kokoro reads at most 510 phonemes at a time and drops the rest without an error.
MAX_PHONEMES = 510
# Short enough that a piece full of numbers, which are spelled out, stays under that.
MAX_PIECE_CHARS = 200

Speak = Callable[[str, str], bytes]


class SetupError(Exception):
    """Something the person has to put right; the message is safe to show."""


class PieceTooLong(Exception):
    """A piece Kokoro would have cut short."""


class NothingSaid(Exception):
    """No sound came out."""


def model_files(voice: Path) -> tuple[Path, Path]:
    """The config and the weights that belong to a voice file."""
    folder = voice.parent.parent
    config = folder / "config.json"
    weights = sorted(folder.glob("*.pth"))
    if not voice.is_file() or not config.is_file():
        raise SetupError(f"{voice} is not a voice in a Kokoro model folder")
    if len(weights) != 1:
        raise SetupError(f"{folder} must hold one .pth file; it holds {len(weights)}")
    return config, weights[0]


def pieces(text: str, limit: int = MAX_PIECE_CHARS) -> list[str]:
    """The text in pieces of whole sentences, a long sentence cut between words."""
    done: list[str] = []
    current = ""
    for sentence in re.split(r"(?<=[.!?])\s+|\s*\n+\s*", text.strip()):
        # A sentence that fits is one part; one that does not is taken word by word.
        for part in [sentence] if len(sentence) <= limit else sentence.split():
            joined = f"{current} {part}".strip()
            if current and len(joined) > limit:
                done.append(current)
                joined = part
            current = joined
    if current:
        done.append(current)
    return done


def write_wav(path: str, pcm: bytes) -> None:
    with wave.open(path, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(SAMPLE_RATE)
        out.writeframes(pcm)


def serve(lines: Iterable[str], replies: TextIO, speak: Speak) -> None:
    """Answer each request in turn until the input ends."""

    def reply(body: dict[str, Any]) -> None:
        replies.write(json.dumps(body) + "\n")
        replies.flush()

    reply({"ready": True})
    for line in lines:
        if not line.strip():
            continue
        request_id = None
        try:
            request = json.loads(line)
            request_id = request["id"]
            pcm = speak(request["text"], request["language"])
            if not pcm:
                raise NothingSaid
            write_wav(request["out"], pcm)
            reply({"id": request_id, "ok": True})
        except Exception as error:  # noqa: BLE001 one bad request must not end the worker
            reply({"id": request_id, "ok": False, "error": type(error).__name__})


def kokoro_speak(voices: dict[str, Path]) -> Speak:
    """Load Kokoro once per language and return what speaks with it."""
    files = {language: model_files(voice) for language, voice in voices.items()}
    try:
        import numpy as np
        import spacy
        import torch
        from kokoro import KModel, KPipeline
    except ImportError as error:
        raise SetupError(f"this Python has no {error.name}") from error
    if not spacy.util.is_package("en_core_web_sm"):
        raise SetupError("this Python has no en_core_web_sm, the spaCy model Kokoro needs")

    torch.set_num_threads(THREADS)
    repo = "hexgrad/Kokoro-82M"  # Only a name here: every file is given.
    loaded = {}
    for language, voice in voices.items():
        config, weights = files[language]
        model = KModel(repo_id=repo, config=str(config), model=str(weights)).eval()
        # Kokoro's voice names start with "b" for British English.
        british = voice.stem.startswith("b")
        code = "d" if language == "de" else "b" if british else "a"
        pipeline = KPipeline(lang_code=code, repo_id=repo, model=model)
        if language == "de" and "ʏ" not in model.vocab:
            # A sound the model has no sign for is dropped, so "fünf" loses its vowel.
            to_phonemes = pipeline.g2p

            def with_known_sounds(text: str, g2p: Any = to_phonemes) -> Any:
                phonemes, tokens = g2p(text)
                return phonemes.replace("ʏ", "y"), tokens

            pipeline.g2p = with_known_sounds
        loaded[language] = (pipeline, torch.load(voice, weights_only=True))

    def speak(text: str, language: str) -> bytes:
        pipeline, voice = loaded[language]
        sound = []
        for result in pipeline(pieces(text), voice=voice):
            if len(result.phonemes) >= MAX_PHONEMES:
                raise PieceTooLong
            if result.audio is not None:
                sound.append(result.audio.numpy())
        if not sound:
            return b""
        samples = np.clip(np.concatenate(sound), -1.0, 1.0)
        return (samples * 32767).astype("<i2").tobytes()

    return speak


def main() -> int:
    parser = argparse.ArgumentParser(description="Kokoro worker for voice:serve")
    parser.add_argument("--en", type=Path, required=True)
    parser.add_argument("--de", type=Path, required=True)
    args = parser.parse_args()

    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    # Libraries print to stdout; keep it for the replies and send theirs to stderr.
    replies = os.fdopen(os.dup(sys.stdout.fileno()), "w", encoding="utf-8")
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    sys.stdin.reconfigure(encoding="utf-8")
    try:
        speak = kokoro_speak({"en": args.en, "de": args.de})
    except SetupError as error:
        print(f"{error}.", file=sys.stderr)
        return 1
    serve(sys.stdin, replies, speak)
    return 0


if __name__ == "__main__":
    sys.exit(main())

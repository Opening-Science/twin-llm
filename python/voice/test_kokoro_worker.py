"""The Kokoro worker with a stand-in voice: no Kokoro, no torch, no model files."""

import io
import json
import tempfile
import unittest
import wave
from pathlib import Path

from kokoro_worker import SAMPLE_RATE, SetupError, model_files, pieces, serve


def run(lines: list[str], speak) -> list[dict]:
    replies = io.StringIO()
    serve(lines, replies, speak)
    return [json.loads(line) for line in replies.getvalue().splitlines()]


def request(out: str, text: str = "Hallo.", request_id: int = 1) -> str:
    return json.dumps({"id": request_id, "text": text, "language": "de", "out": out})


class Serve(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def test_says_ready_then_writes_the_speech_as_a_wav(self) -> None:
        seen = []

        def speak(text: str, language: str) -> bytes:
            seen.append((text, language))
            return b"\x01\x00" * 240

        out = self.folder / "answer.wav"
        replies = run([request(str(out), "Grüße.")], speak)
        self.assertEqual(replies, [{"ready": True}, {"id": 1, "ok": True}])
        self.assertEqual(seen, [("Grüße.", "de")])
        with wave.open(str(out)) as wav:
            shape = (wav.getnchannels(), wav.getsampwidth(), wav.getframerate(), wav.getnframes())
        self.assertEqual(shape, (1, 2, SAMPLE_RATE, 240))

    def test_a_failure_names_its_kind_only_and_the_next_request_still_works(self) -> None:
        def speak(text: str, language: str) -> bytes:
            if "heart" in text:
                raise ValueError(text)
            return b"\x00\x00"

        out = str(self.folder / "a.wav")
        replies = run([request(out, "Your heart."), request(out, request_id=2)], speak)
        self.assertEqual(replies[1], {"id": 1, "ok": False, "error": "ValueError"})
        self.assertEqual(replies[2], {"id": 2, "ok": True})

    def test_silence_and_a_broken_line_are_failures(self) -> None:
        out = self.folder / "a.wav"
        replies = run([request(str(out)), "not json", "\n"], lambda *_: b"")
        self.assertEqual(replies[1]["error"], "NothingSaid")
        self.assertEqual(replies[2], {"id": None, "ok": False, "error": "JSONDecodeError"})
        self.assertEqual(len(replies), 3)
        self.assertFalse(out.exists())


class Pieces(unittest.TestCase):
    def test_keeps_whole_sentences_together_up_to_the_limit(self) -> None:
        self.assertEqual(
            pieces("One two. Three four! Five?", limit=20), ["One two. Three four!", "Five?"]
        )

    def test_a_decimal_is_not_the_end_of_a_sentence(self) -> None:
        self.assertEqual(pieces("It was 5.4 today.", limit=10), ["It was 5.4", "today."])

    def test_loses_no_word_of_a_long_sentence(self) -> None:
        text = " ".join(f"word{n}" for n in range(200)) + ". Short one.\nLast line"
        parts = pieces(text)
        self.assertTrue(all(len(part) <= 200 for part in parts))
        self.assertEqual(" ".join(parts).split(), text.split())

    def test_no_words_no_pieces(self) -> None:
        self.assertEqual(pieces(" \n "), [])


class ModelFiles(unittest.TestCase):
    def test_finds_the_model_above_the_voice_and_refuses_anything_else(self) -> None:
        with tempfile.TemporaryDirectory() as name:
            folder = Path(name)
            voice = folder / "voices" / "thorsten.pt"
            voice.parent.mkdir()
            voice.touch()
            with self.assertRaises(SetupError):
                model_files(voice)
            (folder / "config.json").touch()
            with self.assertRaises(SetupError):
                model_files(voice)
            (folder / "model.pth").touch()
            self.assertEqual(model_files(voice), (folder / "config.json", folder / "model.pth"))
            (folder / "other.pth").touch()
            with self.assertRaises(SetupError):
                model_files(voice)


if __name__ == "__main__":
    unittest.main()

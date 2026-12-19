"""Plan A2 scorer helpers (scripts/score_speech_set.py). No Whisper needed.

Run from Backend/:  .venv\\Scripts\\python -m unittest tests.test_score_speech_set
"""

import json
import tempfile
import unittest
from pathlib import Path

from scripts import score_speech_set as s


class ScoreSpeechSetTest(unittest.TestCase):
    def test_normalize_drops_case_punctuation_and_accents(self):
        self.assertEqual(s.normalize("Good morning, how can I HELP you?"),
                         ["good", "morning", "how", "can", "i", "help", "you"])
        self.assertEqual(s.normalize("Apatnapu’t dalawa. Ika-labinlima"), ["apatnapu't", "dalawa", "ika", "labinlima"])
        self.assertEqual(s.normalize("Señor"), ["senor"])

    def test_word_errors(self):
        self.assertEqual(s.word_errors("Thank you.", "thank you"), (0, 2))
        self.assertEqual(s.word_errors("What is your name?", "what your game"), (2, 4))
        self.assertEqual(s.word_errors("Yes.", ""), (1, 1))
        self.assertEqual(s.word_errors("Yes.", "yes yes"), (1, 1))

    def test_summarize_per_engine_and_language(self):
        rows = [
            {"engine": "whisper-base", "language": "en", "errors": 1, "words": 4, "waitMs": 300},
            {"engine": "whisper-base", "language": "en", "errors": 0, "words": 6, "waitMs": 500},
            {"engine": "browser", "language": "fil", "errors": 0, "words": 3, "waitMs": None},
        ]
        table = s.summarize(rows)
        self.assertEqual(table[0]["engine"], "browser")
        self.assertIsNone(table[0]["waitMedianMs"])
        base = table[1]
        self.assertEqual((base["wer"], base["exact"], base["waitMedianMs"], base["waitP90Ms"]), (10.0, 1, 400, 500))

    def test_browser_rows_accept_text_or_object(self):
        clips = [{"id": "en15", "language": "en", "text": "Thank you."},
                 {"id": "fil15", "language": "fil", "text": "Salamat po."},
                 {"id": "en13", "language": "en", "text": "Yes."}]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "b.json"
            path.write_text(json.dumps({"en15": "Thank you", "fil15": {"text": "salamat", "waitMs": 120}}))
            rows = s.browser_rows(path, clips)
        self.assertEqual([(r["id"], r["errors"], r["waitMs"]) for r in rows], [("en15", 0, None), ("fil15", 1, 120)])

    def test_phrase_set_is_20_per_language_with_unique_ids(self):
        clips = json.loads((s.HERE / "phrases.json").read_text(encoding="utf-8"))["clips"]
        self.assertEqual(len({c["id"] for c in clips}), 40)
        self.assertEqual(sum(c["language"] == "en" for c in clips), 20)
        self.assertEqual(sum(c["language"] == "fil" for c in clips), 20)


if __name__ == "__main__":
    unittest.main()

"""Plan A2: score the speech test set through Whisper, per model, language and hint setting.

Run from Backend/ with the backend venv (faster-whisper and the models installed):

    .venv\\Scripts\\python -m scripts.score_speech_set --folder <clips> [--models base,small] [--hint on,off]
        [--set scripts/speech_test_set/phrases.json] [--words scripts/speech_test_set/hint_words.json]
        [--browser browser.json] [--out results.json]

<clips> holds one recording per phrase, named <id>.webm / .wav / .m4a / .ogg / .mp3 (ids in the set file).
Each clip goes through Whisper as Live's final pass does: beam search, voice filter, the E2 hint when it is on.
"wait" is the time from handing over the finished clip to getting the text: the wait after speech ends.

--browser: the browser engine can't be scripted. Say each phrase once in Live with the browser engine and save
{"<id>": "<text it wrote>"} (or {"<id>": {"text": ..., "waitMs": ...}}); the script scores it in the same table.
--words: the sign words Live sends with each request; regenerate with Frontend/scripts/dumpWhisperHint.cjs.
"""

from __future__ import annotations

import argparse
import json
import re
import statistics
import sys
import time
import unicodedata
from pathlib import Path

AUDIO_TYPES = (".webm", ".wav", ".m4a", ".ogg", ".mp3")
HERE = Path(__file__).resolve().parent / "speech_test_set"


def normalize(text: str) -> list[str]:
    """Lowercase words without punctuation or accents; apostrophes inside words kept (don't, apatnapu't)."""
    text = unicodedata.normalize("NFKD", text.lower())
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = text.replace("’", "'").replace("-", " ")
    text = re.sub(r"[^\w' ]+", " ", text)
    return [w.strip("'") for w in text.split() if w.strip("'")]


def word_errors(expected: str, heard: str) -> tuple[int, int]:
    """(substitutions + deletions + insertions, words expected): word-level edit distance."""
    ref, hyp = normalize(expected), normalize(heard)
    row = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        prev, row[0] = row[0], i
        for j, h in enumerate(hyp, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (r != h))
    return row[-1], len(ref)


def summarize(rows: list[dict]) -> list[dict]:
    """One line per engine and language: WER over all words, exact matches, median and p90 wait."""
    groups: dict[tuple, list[dict]] = {}
    for row in rows:
        groups.setdefault((row["engine"], row["language"]), []).append(row)
    table = []
    for (engine, language), items in sorted(groups.items()):
        errors = sum(r["errors"] for r in items)
        words = sum(r["words"] for r in items)
        waits = sorted(r["waitMs"] for r in items if r.get("waitMs") is not None)
        table.append({
            "engine": engine, "language": language, "clips": len(items),
            "wer": round(100 * errors / words, 1) if words else None,
            "exact": sum(r["errors"] == 0 for r in items),
            "waitMedianMs": round(statistics.median(waits)) if waits else None,
            "waitP90Ms": round(waits[min(len(waits) - 1, int(0.9 * len(waits)))]) if waits else None,
        })
    return table


def print_table(table: list[dict]) -> None:
    print(f"{'engine':<16}{'lang':<6}{'clips':>6}{'WER %':>8}{'exact':>7}{'wait med':>10}{'wait p90':>10}")
    for t in table:
        fmt = lambda v, s="": "—" if v is None else f"{v}{s}"
        print(f"{t['engine']:<16}{t['language']:<6}{t['clips']:>6}{fmt(t['wer']):>8}"
              f"{str(t['exact']) + '/' + str(t['clips']):>7}{fmt(t['waitMedianMs'], ' ms'):>10}{fmt(t['waitP90Ms'], ' ms'):>10}")


def find_clip(folder: Path, clip_id: str) -> Path | None:
    return next((folder / (clip_id + ext) for ext in AUDIO_TYPES if (folder / (clip_id + ext)).exists()), None)


def browser_rows(path: Path, clips: list[dict]) -> list[dict]:
    answers = json.loads(path.read_text(encoding="utf-8"))
    rows = []
    for clip in clips:
        if clip["id"] not in answers:
            continue
        answer = answers[clip["id"]]
        text, wait = (answer, None) if isinstance(answer, str) else (answer.get("text", ""), answer.get("waitMs"))
        errors, words = word_errors(clip["text"], text)
        rows.append({"id": clip["id"], "language": clip["language"], "engine": "browser", "heard": text,
                     "errors": errors, "words": words, "waitMs": wait})
    return rows


def whisper_rows(folder: Path, clips: list[dict], models: list[str], hints: list[str], words: dict) -> list[dict]:
    from app import speech  # imported here so the scoring helpers work without faster-whisper

    if not speech._engine_installed():
        sys.exit("faster-whisper is not installed in this Python; use the backend venv.")
    rows, missing = [], [c["id"] for c in clips if not find_clip(folder, c["id"])]
    if missing:
        print(f"No recording for {len(missing)} clip(s): {', '.join(missing)}")
    for name in models:
        with speech._lock:
            model = speech._open(name)
        # Plan E1: the GPU run on the deployment PC must show cuda here, or its times are CPU times.
        print(f"Whisper {name} loaded on {speech._device} ({speech.settings.whisper_compute_type})")
        for hint in hints:
            speech.settings.whisper_vocabulary_hint = hint == "on"
            engine = f"whisper-{name}" + ("" if len(hints) == 1 else f"-hint-{hint}")
            for clip in clips:
                path = find_clip(folder, clip["id"])
                if not path:
                    continue
                code = speech.WHISPER_LANGUAGES.get(clip["language"], "en")
                started = time.perf_counter()
                segments, _ = model.transcribe(
                    str(path), language=code, vad_filter=True, beam_size=5, condition_on_previous_text=False,
                    initial_prompt=speech.vocabulary_prompt(clip["language"], words.get(clip["language"], [])))
                text = " ".join(s.text.strip() for s in segments if s.text.strip())
                wait = (time.perf_counter() - started) * 1000
                errors, count = word_errors(clip["text"], text)
                rows.append({"id": clip["id"], "language": clip["language"], "engine": engine, "heard": text,
                             "errors": errors, "words": count, "waitMs": round(wait)})
                print(f"  {engine} {clip['id']}: {errors}/{count} wrong — {text}")
    return rows


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--folder", type=Path, help="recordings named <id>.webm/.wav/...")
    parser.add_argument("--set", type=Path, default=HERE / "phrases.json")
    parser.add_argument("--words", type=Path, default=HERE / "hint_words.json")
    parser.add_argument("--models", default="base,small")
    parser.add_argument("--hint", default="on,off", help="on, off or on,off (E2 comparison)")
    parser.add_argument("--browser", type=Path, help="JSON of the browser engine's texts from one Live run")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)

    clips = json.loads(args.set.read_text(encoding="utf-8"))["clips"]
    rows = []
    if args.folder:
        words = json.loads(args.words.read_text(encoding="utf-8")) if args.words.exists() else {}
        rows += whisper_rows(args.folder, clips, [m for m in args.models.split(",") if m],
                             [h for h in args.hint.split(",") if h in ("on", "off")] or ["on"], words)
    if args.browser:
        rows += browser_rows(args.browser, clips)
    if not rows:
        sys.exit("Nothing scored: give --folder with recordings and/or --browser.")
    table = summarize(rows)
    print()
    print_table(table)
    if args.out:
        args.out.write_text(json.dumps({"table": table, "clips": rows}, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\nSaved {args.out}")


if __name__ == "__main__":
    main()

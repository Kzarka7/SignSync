"""Offline recognition worker for replay and scoring scripts (no web server).

Reads one JSON request per line on stdin: {"id": ..., "model": "<Lab mode>", "request": <SignRequest payload>}
and writes one JSON line per request on stdout: {"id": ..., "payload": <prediction>} or {"id": ..., "error": "..."}.
The prediction is exactly what /ws/translate?diagnostics=1 sends (the same get_diagnostic_recognizer().predict), so
Frontend/scripts/replayCameraDiagnostics.cjs --local and scoreRecognition.cjs give the same readings as the running
backend, for code that is not merged or served yet (a worktree) and without touching the dev server.

Usage: <SignSync>/.venv-gru/Scripts/python.exe Backend/scripts/predict_worker.py
Dataset: SIGNSYNC_DATASET_ROOT, else the SignSync Dataset folder next to the main SignSync checkout.
"""
import json
import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(BACKEND.parent / 'scripts'))


def default_dataset_root() -> Path:
    # A worktree lives in <SignSync>/.claude/worktrees/<name>; the dataset sits next to the main checkout.
    for parent in BACKEND.parents:
        candidate = parent / 'SignSync Dataset'
        if candidate.is_dir():
            return candidate
    raise SystemExit('SignSync Dataset folder not found: set SIGNSYNC_DATASET_ROOT.')


def main() -> None:
    os.environ.setdefault('SIGNSYNC_DATASET_ROOT', str(default_dataset_root()))
    os.environ.setdefault('TF_CPP_MIN_LOG_LEVEL', '2')
    from app.recognition import LAB_EXPERIMENTS, SignRequest, get_diagnostic_recognizer
    out = sys.stdout
    sys.stdout = sys.stderr  # library prints must not corrupt the protocol
    for line in sys.stdin:
        if not line.strip():
            continue
        message = json.loads(line)
        try:
            model = message['model']
            if model not in LAB_EXPERIMENTS:
                raise ValueError('Unknown diagnostic model: ' + model)
            result = get_diagnostic_recognizer(model).predict(SignRequest.model_validate(message['request']))
            reply = {'id': message['id'], 'payload': result}
        except Exception as error:  # reported to the caller, which stops the replay
            reply = {'id': message.get('id'), 'error': f'{type(error).__name__}: {error}'}
        out.write(json.dumps(reply) + '\n')
        out.flush()


if __name__ == '__main__':
    main()

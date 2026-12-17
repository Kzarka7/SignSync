"""Recognition Lab: joint v3 "matched", 100 signs + 12 IX/POSS + A-Z + IDLE_MOVEMENT (139 outputs). EXPERIMENTAL, Lab only.

Joint v2 trained the way 100 Signs v1 and Alphabet v3 are trained (owner 2026-12-13): recipe E only (sign-motion-cues-v1,
205 channels, no IX/POSS block), BiGRU 64 -> Dense 32, and Alphabet v3's non-emitting IDLE_MOVEMENT output (synthetic
letter-to-letter idle splices + REST/IDLE_MOVEMENT background crops). Labels 0-111 are signs (the 100 signs sorted, then
the 12 IX/POSS sorted), 112-137 are A-Z, 138 is IDLE_MOVEMENT. No hands is IDLE by the no-hands rule; frames are not
swapped (joint v2's convention).

Three Lab modes share one loaded model, as joint v2 (app/joint_v2_recognition.py): 'lab-joint-v3-signs' scores outputs
0-111, 'lab-joint-v3-letters' 112-137, 'lab-joint-v3-all' all of them; the other family is set to 0, not renormalised.
IDLE_MOVEMENT competes in every mode and never emits. All mode returns `familyBest` for the Lab's letter hold gate
(Frontend jointV2Gates.ts). A top letter gets the handshape tiebreaks (app/fingerspelling_handshape.py).

Held-out people (four person folds, masked, full clips), joint v2 -> v3: 100 signs 84.2% -> 82.0%, IX/POSS 79.4% ->
75.6%, letters 93.1% -> 96.2%, background clips accepted at .75 73.9% -> 10.5%. Owner live attempts (P1 held out):
Signs mode 364 -> 373 of 472, All mode 351 -> 350. Threshold 0.56 (four-fold calibration). Not gated; Live keeps the
parent models. See SignSync Dataset/experiments/joint_v3_matched_p1/README.md.

Feature code: scripts/sign_motion_cues_features.py must equal the model's training_source/features.py byte for byte
(line endings aside); training_source is pinned by the SHA-256 in the checksummed metadata.json.
"""
import hashlib
import json
from pathlib import Path
from threading import Lock
from time import perf_counter

import numpy as np

import sign_motion_cues_features
from sign_motion_cues_features import CUES_CHANNELS, sign_motion_cues_features as cues_features
from app.ix_poss_recognition import LABELS as IX_POSS_LABELS, hands_visible
from app.recognition import FEATURE_ORDER, SignRequest, validate_capture
from app.sign_motion_e74_recognition import LABELS_100, LABELS_ALPHABET

MODEL_GROUP = 'signs112_alphabet26_motion_e_v3m'
MODEL_NAME = 'sign_motion_cues_v1_139_joint_v3_matched_all_clips_seed42'
IDLE = 'IDLE_MOVEMENT'
LABELS = LABELS_100 + IX_POSS_LABELS + LABELS_ALPHABET + [IDLE]
SIGN_COUNT, IDLE_INDEX = 112, 138
FAMILY_SLICES = {'sign': slice(0, SIGN_COUNT), 'letter': slice(SIGN_COUNT, IDLE_INDEX), 'all': slice(0, IDLE_INDEX)}
MODES = {'lab-joint-v3-signs': 'sign', 'lab-joint-v3-letters': 'letter', 'lab-joint-v3-all': 'all'}
FEATURE_VARIANT = 'sign-motion-cues-v1'
WIDTH = len(CUES_CHANNELS)


def _source(data: bytes) -> bytes:
    return data.replace(b'\r\n', b'\n')


class JointV3Model:
    """The checked artifact and its graph-traced scorer; shared by the three modes."""

    def __init__(self, dataset_root: Path):
        import tensorflow as tf
        folder = dataset_root / 'models' / 'candidates' / MODEL_GROUP / MODEL_NAME
        checksums = json.loads((folder / 'artifact_checksums.json').read_text(encoding='utf-8'))
        for filename in ('best_model.keras', 'scalers.npz', 'metadata.json', 'labels.json'):
            if hashlib.sha256((folder / filename).read_bytes()).hexdigest() != checksums[filename]:
                raise ValueError('Joint v3 artifact checksum mismatch: ' + filename)
        metadata = json.loads((folder / 'metadata.json').read_text(encoding='utf-8'))
        if (metadata['featureVariant'] != FEATURE_VARIANT or metadata['featureChannels'] != list(CUES_CHANNELS)
                or metadata['featureCount'] != WIDTH or metadata['sequenceLength'] != 40
                or metadata['labels'] != LABELS
                or metadata['labelToIndex'] != {label: i for i, label in enumerate(LABELS)}
                or json.loads((folder / 'labels.json').read_bytes()) != metadata['labelToIndex']
                or metadata['labelFamilies'] != {'sign': LABELS[FAMILY_SLICES['sign']],
                                                 'letter': LABELS[FAMILY_SLICES['letter']], 'idle': [IDLE]}
                or metadata['nonEmittingLabels'] != [IDLE]):
            raise ValueError('Joint v3 metadata mismatch.')
        trained = (folder / 'training_source' / 'features.py').read_bytes()
        if hashlib.sha256(trained).hexdigest() != metadata['featureModuleSha256']:
            raise ValueError('Joint v3 training_source differs from metadata.')
        if _source(Path(sign_motion_cues_features.__file__).read_bytes()) != _source(trained):
            raise ValueError('Joint v3 feature code differs from training_source.')
        self.threshold = float(metadata['acceptanceThreshold'])
        if not 0 < self.threshold < 1:
            raise ValueError('Invalid joint v3 acceptance threshold.')
        with np.load(folder / 'scalers.npz', allow_pickle=False) as arrays:
            self.mean, self.std = arrays['feature_mean'].copy(), arrays['feature_std'].copy()
        if (self.mean.shape != (WIDTH,) or self.std.shape != (WIDTH,) or not np.isfinite(self.mean).all()
                or not np.isfinite(self.std).all() or np.any(self.std <= 0)):
            raise ValueError('Invalid joint v3 scalers.')
        model = tf.keras.models.load_model(folder / 'best_model.keras', compile=False)
        if tuple(model.input_shape[1:]) != (40, WIDTH) or model.output_shape[-1] != len(LABELS):
            raise ValueError('Joint v3 checkpoint shape mismatch.')
        self.infer = tf.function(lambda features: model(features, training=False),
                                 input_signature=[tf.TensorSpec((1, 40, WIDTH), tf.float32)], autograph=False)
        probe = np.zeros((1, 40, WIDTH), dtype=np.float32)
        np.testing.assert_allclose(np.asarray(self.infer(probe)), np.asarray(model(probe, training=False)),
                                   rtol=1e-4, atol=1e-5)
        self.model = model
        self.lock = Lock()

    def probabilities(self, features: np.ndarray) -> np.ndarray:
        standardized = ((features - self.mean) / self.std).astype(np.float32)[None]
        with self.lock:
            probabilities = np.asarray(self.infer(standardized))[0]
        if (probabilities.shape != (len(LABELS),) or not np.isfinite(probabilities).all()
                or not np.isclose(probabilities.sum(), 1, atol=1e-5)):
            raise ValueError('Model returned invalid probabilities.')
        return probabilities


class JointV3Recognizer:
    supports_short_preview = True
    swap_hand_slots = False
    idle_without_hands = True
    margin_threshold = 0.

    def __init__(self, model: JointV3Model, mode: str):
        self.family = MODES[mode]
        self.model_id = mode + '-seed42-graph-diagnostics'
        self.shared = model
        self.labels = LABELS
        self.confidence_threshold = model.threshold
        self.lock = model.lock
        self.members = [(MODEL_NAME, model.model, model.mean, model.std)]

    def _base(self, request: SignRequest) -> dict:
        return {'requestId': request.requestId, 'frameCount': len(request.frames), 'model': self.model_id}

    def masked(self, probabilities: np.ndarray) -> np.ndarray:
        """The other family's outputs set to 0, not renormalised; IDLE_MOVEMENT is always kept."""
        kept = np.zeros_like(probabilities)
        family = FAMILY_SLICES[self.family]
        kept[family] = probabilities[family]
        kept[IDLE_INDEX] = probabilities[IDLE_INDEX]
        return kept

    def predict(self, request: SignRequest) -> dict:
        validate_capture(request, allow_no_hands=True, supports_short_preview=self.supports_short_preview)
        started = perf_counter()
        visible = hands_visible(request.frames)
        if visible == 0:
            return {**self._base(request), 'label': 'IDLE', 'score': 1.0, 'accepted': False, 'inferenceMs': 0,
                    'top3': [], 'rejectionReason': 'no_hands_idle_rule'}
        try:
            features = cues_features([frame.model_dump() for frame in request.frames], FEATURE_ORDER)
        except ValueError:
            return {**self._base(request), 'label': 'UNKNOWN', 'score': 0., 'accepted': False, 'inferenceMs': 0,
                    'top3': [], 'rejectionReason': 'insufficient_hand_visibility'}
        probabilities = self.masked(self.shared.probabilities(features))
        family = FAMILY_SLICES[self.family]
        candidates = np.r_[np.arange(family.start, family.stop), IDLE_INDEX]
        ranked = candidates[np.argsort(probabilities[candidates])[::-1]]
        score = float(probabilities[ranked[0]])
        result = {**self._base(request), 'label': LABELS[ranked[0]], 'score': score,
                  'accepted': bool(score >= self.confidence_threshold and ranked[0] != IDLE_INDEX),  # plain bool for JSON
                  'inferenceMs': round((perf_counter() - started) * 1000),
                  'top3': [{'label': LABELS[i], 'score': float(probabilities[i])} for i in ranked[:3]],
                  'family': self.family}
        if visible < .5:
            result['accepted'] = False
            result['rejectionReason'] = 'insufficient_hand_visibility'
        if self.family == 'all':
            # For the Lab's letter hold gate (Frontend jointV2Gates.ts), as joint v2.
            result['familyBest'] = {
                name: {'label': LABELS[best], 'score': float(probabilities[best]),
                       'accepted': float(probabilities[best]) >= self.confidence_threshold and visible >= .5}
                for name in ('sign', 'letter')
                for best in [FAMILY_SLICES[name].start + int(np.argmax(probabilities[FAMILY_SLICES[name]]))]}
        if SIGN_COUNT <= ranked[0] < IDLE_INDEX:
            self._handshape_rules(result, request)
        return result

    def _handshape_rules(self, result: dict, request: SignRequest) -> None:
        """Same tiebreaks as Alphabet v3 (SignMotionAlphabetV3Recognizer.predict)."""
        from app.fingerspelling_handshape import RULE_LABELS, family_of, resolve
        if result['label'] not in RULE_LABELS:
            return
        members = family_of(result['label'])
        label, measure = resolve(result['label'], request.frames)
        result['handshapeRule'] = {'modelLabel': result['label'], 'measure': measure}
        if label != result['label']:
            score = sum(t['score'] for t in result['top3'] if t['label'] in members)
            result.update(label=label, score=score,
                          accepted=score >= self.confidence_threshold and result.get('rejectionReason') is None)


class JointV3HeldOutModel:
    """A joint v3 person-fold checkpoint: the same recipe trained without one person (fold k = person P(k+1): P1 owner,
    P2 Joem, P3 Almari, P4 reference). Used only to score recordings as a signer the model never saw ("2026-12-17 Sign
    Recognition Improvement Plan", the new-signer scoreboard); never in Live. Its own scalers come from the fold's
    predictions file; the acceptance threshold is the deployed model's, so both scoreboards use the same bar."""

    def __init__(self, dataset_root: Path, fold: int, threshold: float):
        import tensorflow as tf
        folder = dataset_root / 'experiments' / 'joint_v3_matched_p1' / 'results' / 'v3m'
        record = json.loads((folder / f'seed42_fold{fold}.json').read_text(encoding='utf-8'))
        if record['labelNames'] != LABELS or record['fold'] != fold:
            raise ValueError('Joint v3 held-out fold metadata mismatch.')
        if (folder.parent.parent / 'features.py').read_bytes().replace(b'\r\n', b'\n') != \
                _source(Path(sign_motion_cues_features.__file__).read_bytes()):
            raise ValueError('Joint v3 held-out feature code differs from the deployed feature code.')
        with np.load(folder / f'seed42_fold{fold}_predictions.npz', allow_pickle=False) as arrays:
            self.mean, self.std = arrays['mean'].astype(np.float64), arrays['std'].astype(np.float64)
        if self.mean.shape != (WIDTH,) or self.std.shape != (WIDTH,) or np.any(self.std <= 0):
            raise ValueError('Invalid joint v3 held-out scalers.')
        model = tf.keras.models.load_model(folder / f'seed42_fold{fold}.keras', compile=False)
        if tuple(model.input_shape[1:]) != (40, WIDTH) or model.output_shape[-1] != len(LABELS):
            raise ValueError('Joint v3 held-out checkpoint shape mismatch.')
        self.infer = tf.function(lambda features: model(features, training=False),
                                 input_signature=[tf.TensorSpec((1, 40, WIDTH), tf.float32)], autograph=False)
        self.model = model
        self.threshold = threshold
        self.lock = Lock()

    probabilities = JointV3Model.probabilities


# Hidden Lab modes for the new-signer scoreboard: All mode on the fold that left that person out.
HELD_OUT_MODES = {'lab-joint-v3-all-heldout-p1': 0, 'lab-joint-v3-all-heldout-p2': 1,
                  'lab-joint-v3-all-heldout-p3': 2, 'lab-joint-v3-all-heldout-p4': 3}

_model = None
_model_lock = Lock()
_held_out = {}


def joint_v3_recognizer(dataset_root: Path, mode: str) -> JointV3Recognizer:
    """All three modes share one loaded model; each held-out mode loads its fold once."""
    global _model
    if mode not in MODES and mode not in HELD_OUT_MODES:
        raise ValueError('Unknown joint v3 mode.')
    with _model_lock:
        if _model is None:
            _model = JointV3Model(dataset_root)
        if mode in MODES:
            return JointV3Recognizer(_model, mode)
        fold = HELD_OUT_MODES[mode]
        if fold not in _held_out:
            _held_out[fold] = JointV3HeldOutModel(dataset_root, fold, _model.threshold)
    recognizer = JointV3Recognizer(_held_out[fold], 'lab-joint-v3-all')
    recognizer.model_id = mode + '-seed42-graph-diagnostics'
    recognizer.members = [(f'joint_v3_matched_fold{fold}_seed42', _held_out[fold].model, _held_out[fold].mean,
                           _held_out[fold].std)]
    return recognizer

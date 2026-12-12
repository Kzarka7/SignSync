"""Recognition Lab: joint v2, one model for 100 signs + 12 IX/POSS + A-Z (138 outputs). EXPERIMENTAL, Lab only.

One recipe-E+C model (bidirectional GRU) on 237 channels: sign-motion-cues-v1 (first 205, recipe E) beside
ix-poss-motion-v1 (last 32, recipe C; all zeros when the dominant hand is tracked in fewer than 2 frames). Labels
0-111 are signs (the 100 signs sorted, then the 12 IX/POSS sorted), 112-137 are A-Z. There is no idle output: no
hands is IDLE by the no-hands rule. Training clips had their video-import hand swaps undone, so frames are not
swapped here.

The model needs family masking (metadata `familyMasking`). Three Lab modes share one loaded model:
'lab-joint-v2-signs' scores only outputs 0-111 and 'lab-joint-v2-letters' only 112-137; the other family's outputs
are set to 0, not renormalised, as in the offline evaluation (summarize.py `mask`), so the 0.69 threshold applies to
the raw probability. 'lab-joint-v2-all' (owner 2026-12-10) is UNMASKED: top label over all 138 outputs, same 0.69
threshold; held out, 7.8% of letters (122/1560) were read as signs and 170/7841 signs as letters. A top letter (in
Letters or All mode) then gets the handshape tiebreaks (app/fingerspelling_handshape.py) like Alphabet v3; the offline
'letters (rules)' gate measured that on masked letters. All mode also returns `familyBest` (the best sign and the best
letter, each with its own unrenormalised score) for the Lab's letter hold gate, which runs in the frontend
(Frontend/src/services/landmarks/jointV2Gates.ts) because it needs the raw window frames.

It passed 4 of 7 offline gates and failed 3 (signs26 0.879, IX/POSS 0.794 with POSS-3 mostly read as POSS-3pl,
letters by the model alone 0.931); the owner asked for the all-signers model in the Lab for the 2026-12-09+ demos. Live keeps the
parent models. See SignSync Dataset/experiments/signs112_alphabet26_motion_e_v2/REPORT.md.

Feature code: scripts/sign_motion_cues_features.py must equal the model's training_source/features.py byte for byte
(line endings aside), and scripts/ix_poss_motion.py must equal training_source/ix_poss_features.py apart from the
module docstring (their first docstring lines differ). training_source is pinned by the SHA-256 values in the
checksummed metadata.json. The 205 + 32 composition mirrors training_source/joint_features.py make('ec').
"""
import ast
import hashlib
import json
from pathlib import Path
from threading import Lock
from time import perf_counter

import numpy as np

import ix_poss_motion
import sign_motion_cues_features
from ix_poss_motion import CHANNELS as C_CHANNELS, motion_features
from sign_motion_cues_features import CUES_CHANNELS, sign_motion_cues_features as cues_features
from app.ix_poss_recognition import LABELS as IX_POSS_LABELS, hands_visible
from app.recognition import FEATURE_ORDER, SignRequest, validate_capture
from app.sign_motion_e74_recognition import LABELS_100, LABELS_ALPHABET

MODEL_GROUP = 'signs112_alphabet26_motion_e_v2'
MODEL_NAME = 'sign_motion_cues_ixposs_v1_138_joint_v2_all_clips_seed42'
LABELS = LABELS_100 + IX_POSS_LABELS + LABELS_ALPHABET
SIGN_COUNT = 112
# 'all' is the unmasked mode: every output competes.
FAMILY_SLICES = {'sign': slice(0, SIGN_COUNT), 'letter': slice(SIGN_COUNT, len(LABELS)), 'all': slice(0, len(LABELS))}
MODES = {'lab-joint-v2-signs': 'sign', 'lab-joint-v2-letters': 'letter', 'lab-joint-v2-all': 'all'}
FEATURE_VARIANT = 'sign-motion-cues-v1+ix-poss-motion-v1'
WIDTH = len(CUES_CHANNELS) + len(C_CHANNELS)


def _source(data: bytes) -> bytes:
    return data.replace(b'\r\n', b'\n')


def _code_without_docstring(data: bytes) -> str:
    tree = ast.parse(_source(data))
    body = tree.body
    if body and isinstance(body[0], ast.Expr) and isinstance(getattr(body[0], 'value', None), ast.Constant) \
            and isinstance(body[0].value.value, str):
        tree.body = body[1:]
    return ast.dump(tree)


def joint_features(frames: list) -> np.ndarray:
    """training_source/joint_features.py make('ec', FEATURE_ORDER): E features, then the C block or zeros."""
    try:
        c_block = motion_features(frames, FEATURE_ORDER)
    except ValueError:
        c_block = np.zeros((40, len(C_CHANNELS)))
    return np.concatenate([cues_features(frames, FEATURE_ORDER), c_block], axis=1)


class JointV2Model:
    """The checked artifact and its graph-traced scorer; shared by both family modes."""

    def __init__(self, dataset_root: Path):
        import tensorflow as tf
        folder = dataset_root / 'models' / 'candidates' / MODEL_GROUP / MODEL_NAME
        checksums = json.loads((folder / 'artifact_checksums.json').read_text(encoding='utf-8'))
        for filename in ('best_model.keras', 'scalers.npz', 'metadata.json', 'labels.json'):
            if hashlib.sha256((folder / filename).read_bytes()).hexdigest() != checksums[filename]:
                raise ValueError('Joint v2 artifact checksum mismatch: ' + filename)
        metadata = json.loads((folder / 'metadata.json').read_text(encoding='utf-8'))
        expected_channels = list(CUES_CHANNELS) + ['ixposs.' + name for name in C_CHANNELS]
        if (metadata['featureVariant'] != FEATURE_VARIANT or metadata['featureChannels'] != expected_channels
                or metadata['featureCount'] != WIDTH or metadata['sequenceLength'] != 40
                or metadata['labels'] != LABELS
                or metadata['labelToIndex'] != {label: i for i, label in enumerate(LABELS)}
                or json.loads((folder / 'labels.json').read_bytes()) != metadata['labelToIndex']
                or sorted(metadata['labelFamilies']) != ['letter', 'sign']
                or metadata['labelFamilies']['sign'] != LABELS[FAMILY_SLICES['sign']]
                or metadata['labelFamilies']['letter'] != LABELS[FAMILY_SLICES['letter']]
                or metadata['nonEmittingLabels'] != []):
            raise ValueError('Joint v2 metadata mismatch.')
        source = folder / 'training_source'
        trained_e, trained_c = (source / 'features.py').read_bytes(), (source / 'ix_poss_features.py').read_bytes()
        if (hashlib.sha256(trained_e).hexdigest() != metadata['featureModuleSha256']
                or hashlib.sha256(trained_c).hexdigest() != metadata['ixPossFeatureModuleSha256']):
            raise ValueError('Joint v2 training_source differs from metadata.')
        if (_source(Path(sign_motion_cues_features.__file__).read_bytes()) != _source(trained_e)
                or _code_without_docstring(Path(ix_poss_motion.__file__).read_bytes())
                != _code_without_docstring(trained_c)):
            raise ValueError('Joint v2 feature code differs from training_source.')
        self.threshold = float(metadata['acceptanceThreshold'])
        if not 0 < self.threshold < 1:
            raise ValueError('Invalid joint v2 acceptance threshold.')
        with np.load(folder / 'scalers.npz', allow_pickle=False) as arrays:
            self.mean, self.std = arrays['feature_mean'].copy(), arrays['feature_std'].copy()
        if (self.mean.shape != (WIDTH,) or self.std.shape != (WIDTH,) or not np.isfinite(self.mean).all()
                or not np.isfinite(self.std).all() or np.any(self.std <= 0)):
            raise ValueError('Invalid joint v2 scalers.')
        model = tf.keras.models.load_model(folder / 'best_model.keras', compile=False)
        if tuple(model.input_shape[1:]) != (40, WIDTH) or model.output_shape[-1] != len(LABELS):
            raise ValueError('Joint v2 checkpoint shape mismatch.')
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


class JointV2Recognizer:
    supports_short_preview = True
    swap_hand_slots = False
    idle_without_hands = True
    margin_threshold = 0.

    def __init__(self, model: JointV2Model, mode: str):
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
        """The other family's outputs set to 0, not renormalised (summarize.py `mask`); unchanged in 'all'."""
        kept = np.zeros_like(probabilities)
        family = FAMILY_SLICES[self.family]
        kept[family] = probabilities[family]
        return kept

    def predict(self, request: SignRequest) -> dict:
        validate_capture(request, allow_no_hands=True, supports_short_preview=self.supports_short_preview)
        started = perf_counter()
        visible = hands_visible(request.frames)
        if visible == 0:
            return {**self._base(request), 'label': 'IDLE', 'score': 1.0, 'accepted': False, 'inferenceMs': 0,
                    'top3': [], 'rejectionReason': 'no_hands_idle_rule'}
        frames = [frame.model_dump() for frame in request.frames]
        try:
            features = joint_features(frames)
        except ValueError:
            return {**self._base(request), 'label': 'UNKNOWN', 'score': 0., 'accepted': False, 'inferenceMs': 0,
                    'top3': [], 'rejectionReason': 'insufficient_hand_visibility'}
        probabilities = self.masked(self.shared.probabilities(features))
        family = FAMILY_SLICES[self.family]
        ranked = family.start + np.argsort(probabilities[family])[::-1]
        score = float(probabilities[ranked[0]])
        result = {**self._base(request), 'label': LABELS[ranked[0]], 'score': score,
                  'accepted': score >= self.confidence_threshold,
                  'inferenceMs': round((perf_counter() - started) * 1000),
                  'top3': [{'label': LABELS[i], 'score': float(probabilities[i])} for i in ranked[:3]],
                  'family': self.family}
        if visible < .5:
            result['accepted'] = False
            result['rejectionReason'] = 'insufficient_hand_visibility'
        if self.family == 'all':
            # For the Lab's letter hold gate (Frontend jointV2Gates.ts): each family's best label with its own
            # score, as the masked modes would report it, so the gate can swap families without renormalising.
            result['familyBest'] = {
                family: {'label': LABELS[best], 'score': float(probabilities[best]),
                         'accepted': float(probabilities[best]) >= self.confidence_threshold and visible >= .5}
                for family in ('sign', 'letter')
                for best in [FAMILY_SLICES[family].start + int(np.argmax(probabilities[FAMILY_SLICES[family]]))]}
        if self.family == 'letter' or (self.family == 'all' and ranked[0] >= SIGN_COUNT):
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


_model = None
_model_lock = Lock()


def joint_v2_recognizer(dataset_root: Path, mode: str) -> JointV2Recognizer:
    """All three modes share one loaded model."""
    global _model
    if mode not in MODES:
        raise ValueError('Unknown joint v2 mode.')
    with _model_lock:
        if _model is None:
            _model = JointV2Model(dataset_root)
    return JointV2Recognizer(_model, mode)

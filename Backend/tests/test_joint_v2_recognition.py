"""Joint v2 (100 signs + 12 IX/POSS + A-Z, 138 outputs) Lab modes.

The artifact test needs the local SignSync Dataset folder: run with SIGNSYNC_TEST_ARTIFACTS=1.
"""
import importlib
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.recognition import FEATURE_ORDER, HAND_SWAPPED_TRAINING, LAB_EXPERIMENTS, REPO, SignRequest  # noqa: E402
from app import joint_v2_recognition as joint  # noqa: E402

HANDS = slice(36, 100), slice(100, 164)


def dataset_root() -> Path:
    from app.core.config import settings
    if settings.dataset_root:
        return Path(settings.dataset_root)
    # A worktree sits under SignSync/.claude/worktrees/<name>; the dataset is beside the main SignSync folder.
    return next((parent / 'SignSync Dataset' for parent in REPO.parents if (parent / 'SignSync Dataset').is_dir()),
                REPO.parent / 'SignSync Dataset')


def training_frames(doc: dict) -> list:
    """Frames as the training loaders read them (data74._frames): video-import hand swaps undone."""
    sequence = doc['sequences'][0]
    assert doc['featureSchema']['order'] == FEATURE_ORDER
    swapped = ((sequence.get('videoImport') or {}).get('handAssignment') or {}).get('swapped') is True
    raw = np.asarray([frame['features'] for frame in sequence['frames']], dtype=np.float64)
    if swapped:
        raw[:, HANDS[0]], raw[:, HANDS[1]] = raw[:, HANDS[1]].copy(), raw[:, HANDS[0]].copy()
    return [{'timestamp': float(frame['timestamp']), 'valid': bool(frame['valid']), 'features': row.tolist()}
            for frame, row in zip(sequence['frames'], raw)]


def request_for(frames: list, request_id: str) -> SignRequest:
    start = frames[0]['timestamp']
    return SignRequest(requestId=request_id, featureOrder=FEATURE_ORDER,
                       frames=[{**frame, 'timestamp': frame['timestamp'] - start} for frame in frames])


class JointV2ModeTests(unittest.TestCase):
    def test_labels_and_families(self):
        self.assertEqual(len(joint.LABELS), 138)
        self.assertEqual(joint.LABELS[100:112], ['IX-1', 'IX-1pl', 'IX-2', 'IX-2pl', 'IX-3', 'IX-3pl',
                                                 'POSS-1', 'POSS-1pl', 'POSS-2', 'POSS-2pl', 'POSS-3', 'POSS-3pl'])
        self.assertEqual(joint.LABELS[joint.FAMILY_SLICES['letter']], list('ABCDEFGHIJKLMNOPQRSTUVWXYZ'))
        self.assertEqual(len(joint.LABELS[joint.FAMILY_SLICES['sign']]), 112)
        self.assertEqual(joint.WIDTH, 237)

    def test_modes_are_lab_only_and_unswapped(self):
        self.assertEqual(joint.MODES['lab-joint-v2-all'], 'all')
        for mode in joint.MODES:
            self.assertEqual(LAB_EXPERIMENTS[mode], joint.MODEL_GROUP)
            self.assertNotIn(mode, HAND_SWAPPED_TRAINING)
        from app.ws import translate
        source = Path(translate.__file__).read_text(encoding='utf-8')
        self.assertIn("'lab-joint-v2-signs': 'Joint v2 experimental (signs)'", source)

    def test_mask_hides_the_other_family_without_renormalising(self):
        model = type('Model', (), {'threshold': .69, 'lock': None, 'model': None, 'mean': None, 'std': None})()
        probabilities = np.full(138, 1 / 138)
        probabilities[5], probabilities[120] = .2, .3
        signs = joint.JointV2Recognizer(model, 'lab-joint-v2-signs').masked(probabilities)
        letters = joint.JointV2Recognizer(model, 'lab-joint-v2-letters').masked(probabilities)
        self.assertTrue(np.all(signs[112:] == 0) and np.all(letters[:112] == 0))
        self.assertEqual(signs[5], .2)
        self.assertEqual(letters[120], .3)
        self.assertEqual(int(signs.argmax()), 5)
        self.assertEqual(int(letters.argmax()), 120)
        everything = joint.JointV2Recognizer(model, 'lab-joint-v2-all').masked(probabilities)
        np.testing.assert_array_equal(everything, probabilities)
        self.assertEqual(int(everything.argmax()), 120)

    def test_all_mode_is_unmasked_and_ranks_across_families(self):
        class Shared:
            threshold, lock, model, mean, std = .69, None, None, None, None

            def probabilities(self, features):
                p = np.full(138, .1 / 135)
                p[3], p[112 + 1], p[110] = .5, .3, .1  # CAN (sign), B (letter), POSS-3 (sign)
                return p
        frames = [{'timestamp': i * 33.3, 'valid': True, 'features': [0.] * 36 + [1.] + [0.] * 127} for i in range(40)]
        request = request_for(frames, 'unmasked')
        with patch.object(joint, 'joint_features', lambda frames: np.zeros((40, 237))):
            result = joint.JointV2Recognizer(Shared(), 'lab-joint-v2-all').predict(request)
            letters = joint.JointV2Recognizer(Shared(), 'lab-joint-v2-letters').predict(request)
        self.assertEqual(result['family'], 'all')
        self.assertEqual([t['label'] for t in result['top3']], ['CAN', 'B', 'POSS-3'])
        self.assertAlmostEqual(result['score'], .5)
        self.assertFalse(result['accepted'])  # .5 < .69: same threshold, unmasked score
        self.assertNotIn('handshapeRule', result)  # rules only when the top label is a letter
        self.assertEqual(letters['top3'][0]['label'], 'B')
        # For the Lab's letter hold gate: each family's best with its own (unrenormalised) score.
        self.assertEqual(result['familyBest']['sign'], {'label': 'CAN', 'score': .5, 'accepted': False})
        self.assertEqual(result['familyBest']['letter']['label'], 'B')
        self.assertAlmostEqual(result['familyBest']['letter']['score'], .3)
        self.assertNotIn('familyBest', letters)

    def test_missing_dominant_hand_gives_a_zero_ix_poss_block(self):
        def untracked(frames, order):
            raise ValueError('dominant hand tracked in fewer than two frames')
        with patch.object(joint, 'motion_features', untracked), \
                patch.object(joint, 'cues_features', lambda frames, order: np.ones((40, 205))):
            features = joint.joint_features([])
        self.assertEqual(features.shape, (40, 237))
        self.assertTrue(np.all(features[:, :205] == 1) and np.all(features[:, 205:] == 0))


@unittest.skipUnless(os.environ.get('SIGNSYNC_TEST_ARTIFACTS') == '1', 'Requires the local SignSync Dataset and models')
class JointV2ArtifactTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = dataset_root()
        cls.folder = cls.root / 'models' / 'candidates' / joint.MODEL_GROUP / joint.MODEL_NAME
        cls.metadata = json.loads((cls.folder / 'metadata.json').read_text(encoding='utf-8'))
        cls.signs = joint.joint_v2_recognizer(cls.root, 'lab-joint-v2-signs')
        cls.letters = joint.joint_v2_recognizer(cls.root, 'lab-joint-v2-letters')
        cls.all = joint.joint_v2_recognizer(cls.root, 'lab-joint-v2-all')

    def training_source_features(self, frames: list) -> np.ndarray:
        """training_source/joint_features.py make('ec', order), imported from the model folder."""
        names = ('features', 'ix_poss_features', 'joint_features')
        saved = {name: sys.modules.pop(name) for name in names if name in sys.modules}
        sys.path.insert(0, str(self.folder / 'training_source'))
        try:
            module = importlib.import_module('joint_features')
            return module.make('ec', FEATURE_ORDER)(frames)
        finally:
            sys.path.remove(str(self.folder / 'training_source'))
            for name in names:
                sys.modules.pop(name, None)
            sys.modules.update(saved)

    def ix_poss_clip(self) -> tuple[str, list]:
        intake = self.root / 'experiments' / 'samples_12_signs_ix_poss_v2_intake' / 'intake.json'
        record = next(r for r in json.loads(intake.read_text(encoding='utf-8'))['samples']
                      if r['label'] == 'POSS-2' and r['sequence_id'] in self.metadata['trainingSequenceIds'])
        doc = json.loads((self.root / record['sample_path']).read_text(encoding='utf-8-sig'))
        return record['label'], training_frames(doc)

    def letter_clip(self, letter: str) -> list:
        archive_path = sorted((self.root / 'raw' / 'processed-samples' / 'ALPHABETS' / letter).glob('*.zip'))[0]
        with ZipFile(archive_path) as archive:
            for member in sorted(m.filename for m in archive.infolist() if not m.is_dir()):
                doc = json.loads(archive.read(member).decode('utf-8-sig'))
                if doc['sequences'][0]['id'] in self.metadata['trainingSequenceIds']:
                    return training_frames(doc)
        raise AssertionError('no training clip for ' + letter)

    def test_both_modes_share_one_checked_model(self):
        self.assertIs(self.signs.shared, self.letters.shared)
        self.assertIs(self.signs.shared, self.all.shared)
        self.assertAlmostEqual(self.signs.confidence_threshold, .69)
        self.assertEqual(self.signs.model_id, 'lab-joint-v2-signs-seed42-graph-diagnostics')

    def test_ix_poss_clip_matches_training_features_and_reads_as_a_sign(self):
        label, frames = self.ix_poss_clip()
        features = joint.joint_features(frames)
        np.testing.assert_array_equal(features, self.training_source_features(frames))
        self.assertTrue(np.any(features[:, 205:] != 0), 'IX/POSS block should be present on a tracked clip')
        result = self.signs.predict(request_for(frames, 'ixposs'))
        self.assertEqual(result['family'], 'sign')
        self.assertEqual(result['label'], label)
        self.assertTrue(all(joint.LABELS.index(t['label']) < 112 for t in result['top3']))
        self.assertTrue(result['accepted'])
        letters = self.letters.predict(request_for(frames, 'ixposs-as-letter'))
        self.assertIn(letters['label'], joint.LABELS[112:])
        unmasked = self.all.predict(request_for(frames, 'ixposs-unmasked'))
        self.assertEqual(unmasked['label'], label)
        self.assertGreaterEqual(unmasked['score'], result['score'] - 1e-6)

    def test_letter_clip_matches_training_features_and_reads_as_its_letter(self):
        frames = self.letter_clip('B')
        np.testing.assert_array_equal(joint.joint_features(frames), self.training_source_features(frames))
        result = self.letters.predict(request_for(frames, 'letter-b'))
        self.assertEqual(result['family'], 'letter')
        self.assertEqual(result['label'], 'B')
        self.assertTrue(all(t['label'] in joint.LABELS[112:] for t in result['top3']))
        signs = self.signs.predict(request_for(frames, 'letter-as-sign'))
        self.assertLess(joint.LABELS.index(signs['label']), 112)
        unmasked = self.all.predict(request_for(frames, 'letter-unmasked'))
        self.assertEqual(unmasked['label'], 'B')
        self.assertEqual(unmasked['family'], 'all')


if __name__ == '__main__':
    unittest.main()

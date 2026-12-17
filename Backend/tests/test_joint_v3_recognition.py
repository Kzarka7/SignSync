"""Joint v3 "matched" (100 signs + 12 IX/POSS + A-Z + IDLE_MOVEMENT, 139 outputs) Lab modes.

The artifact test needs the local SignSync Dataset folder: run with SIGNSYNC_TEST_ARTIFACTS=1.
"""
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.recognition import FEATURE_ORDER, HAND_SWAPPED_TRAINING, LAB_EXPERIMENTS  # noqa: E402
from app import joint_v3_recognition as joint  # noqa: E402
sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_joint_v2_recognition import dataset_root, request_for  # noqa: E402  (shared helpers)

FRAMES = [{'timestamp': i * 33.3, 'valid': True, 'features': [0.] * 36 + [1.] + [0.] * 127} for i in range(40)]


def shared(probabilities):
    class Shared:
        threshold, lock, model, mean, std = .56, None, None, None, None

        def probabilities(self, features):
            return probabilities.copy()
    return Shared()


def predict(mode, probabilities):
    with patch.object(joint, 'cues_features', lambda frames, order: np.zeros((40, 205))):
        return joint.JointV3Recognizer(shared(probabilities), mode).predict(request_for(FRAMES, mode))


class JointV3ModeTests(unittest.TestCase):
    def test_labels_and_families(self):
        self.assertEqual(len(joint.LABELS), 139)
        self.assertEqual(joint.LABELS[joint.IDLE_INDEX], 'IDLE_MOVEMENT')
        self.assertEqual(joint.LABELS[joint.FAMILY_SLICES['letter']], list('ABCDEFGHIJKLMNOPQRSTUVWXYZ'))
        self.assertEqual(len(joint.LABELS[joint.FAMILY_SLICES['sign']]), 112)
        self.assertEqual(joint.LABELS[100], 'IX-1')
        self.assertEqual(joint.WIDTH, 205)

    def test_modes_are_lab_only_and_unswapped(self):
        for mode in joint.MODES:
            self.assertEqual(LAB_EXPERIMENTS[mode], joint.MODEL_GROUP)
            self.assertNotIn(mode, HAND_SWAPPED_TRAINING)
        from app.ws import translate
        self.assertIn("'lab-joint-v3-all': 'Joint v3 experimental (all, unmasked)'",
                      Path(translate.__file__).read_text(encoding='utf-8'))

    def test_mask_keeps_idle_and_hides_the_other_family(self):
        p = np.full(139, 1 / 139)
        signs = joint.JointV3Recognizer(shared(p), 'lab-joint-v3-signs').masked(p)
        letters = joint.JointV3Recognizer(shared(p), 'lab-joint-v3-letters').masked(p)
        self.assertTrue(np.all(signs[112:138] == 0) and signs[138] == p[138])
        self.assertTrue(np.all(letters[:112] == 0) and letters[138] == p[138])
        np.testing.assert_array_equal(joint.JointV3Recognizer(shared(p), 'lab-joint-v3-all').masked(p), p)

    def test_idle_on_top_never_emits(self):
        p = np.full(139, .1 / 137); p[138], p[3] = .8, .1
        for mode in joint.MODES:
            result = predict(mode, p)
            self.assertEqual(result['label'], 'IDLE_MOVEMENT')
            self.assertIs(result['accepted'], False)
            json.dumps(result)

    def test_all_mode_ranks_across_families_with_family_best(self):
        p = np.full(139, .1 / 136); p[3], p[114], p[110] = .6, .3, .0  # CAN (sign), C (letter, no handshape rule)
        result = predict('lab-joint-v3-all', p)
        json.dumps(result)  # the websocket sends it with send_json: no numpy types
        self.assertIs(result['accepted'], True)
        self.assertEqual(result['label'], 'CAN')
        self.assertTrue(result['accepted'])  # .6 >= .56
        self.assertEqual(result['familyBest']['sign']['label'], 'CAN')
        self.assertEqual(result['familyBest']['letter']['label'], 'C')
        self.assertNotIn('handshapeRule', result)
        letters = predict('lab-joint-v3-letters', p)
        self.assertEqual(letters['label'], 'C')
        self.assertNotIn('familyBest', letters)

    def test_held_out_modes_are_hidden_scoring_modes(self):
        self.assertEqual(joint.HELD_OUT_MODES, {'lab-joint-v3-all-heldout-p1': 0, 'lab-joint-v3-all-heldout-p2': 1,
                                                'lab-joint-v3-all-heldout-p3': 2, 'lab-joint-v3-all-heldout-p4': 3})
        for mode in joint.HELD_OUT_MODES:
            self.assertEqual(LAB_EXPERIMENTS[mode], joint.MODEL_GROUP)
            self.assertNotIn(mode, HAND_SWAPPED_TRAINING)
        frontend = Path(__file__).resolve().parents[2] / 'Frontend' / 'src'
        shown = [p for p in frontend.rglob('*.ts*') if 'heldout' in p.read_text(encoding='utf-8')]
        self.assertEqual(shown, [])  # never offered in the Lab's or Live's model lists

    def test_no_hands_is_idle(self):
        frames = [{**f, 'features': [0.] * 164} for f in FRAMES]
        result = joint.JointV3Recognizer(shared(np.full(139, 1 / 139)), 'lab-joint-v3-signs').predict(
            request_for(frames, 'nohands'))
        self.assertEqual(result['rejectionReason'], 'no_hands_idle_rule')


@unittest.skipUnless(os.environ.get('SIGNSYNC_TEST_ARTIFACTS') == '1', 'Requires the local SignSync Dataset and models')
class JointV3ArtifactTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = dataset_root()
        cls.signs = joint.joint_v3_recognizer(cls.root, 'lab-joint-v3-signs')
        cls.letters = joint.joint_v3_recognizer(cls.root, 'lab-joint-v3-letters')
        cls.all = joint.joint_v3_recognizer(cls.root, 'lab-joint-v3-all')

    def test_modes_share_one_checked_model(self):
        self.assertIs(self.signs.shared, self.letters.shared)
        self.assertIs(self.signs.shared, self.all.shared)
        self.assertAlmostEqual(self.signs.confidence_threshold, .56)
        self.assertEqual(self.all.model_id, 'lab-joint-v3-all-seed42-graph-diagnostics')

    def test_training_clips_read_correctly(self):
        from test_joint_v2_recognition import JointV2ArtifactTests
        helper = JointV2ArtifactTests.__new__(JointV2ArtifactTests)
        helper.root = self.root
        folder = self.root / 'models' / 'candidates' / joint.MODEL_GROUP / joint.MODEL_NAME
        helper.metadata = json.loads((folder / 'metadata.json').read_text(encoding='utf-8'))
        label, frames = helper.ix_poss_clip()
        self.assertEqual(self.signs.predict(request_for(frames, 'ixposs'))['label'], label)
        frames = helper.letter_clip('B')
        self.assertEqual(self.letters.predict(request_for(frames, 'letter-b'))['label'], 'B')
        self.assertEqual(self.all.predict(request_for(frames, 'letter-b-all'))['label'], 'B')

    def test_held_out_fold_scores_like_all_mode(self):
        held = joint.joint_v3_recognizer(self.root, 'lab-joint-v3-all-heldout-p1')
        self.assertIsNot(held.shared, self.all.shared)
        self.assertEqual(held.family, 'all')
        self.assertAlmostEqual(held.confidence_threshold, self.all.confidence_threshold)
        self.assertEqual(held.model_id, 'lab-joint-v3-all-heldout-p1-seed42-graph-diagnostics')
        from test_joint_v2_recognition import JointV2ArtifactTests
        helper = JointV2ArtifactTests.__new__(JointV2ArtifactTests)
        helper.root = self.root
        folder = self.root / 'models' / 'candidates' / joint.MODEL_GROUP / joint.MODEL_NAME
        helper.metadata = json.loads((folder / 'metadata.json').read_text(encoding='utf-8'))
        result = held.predict(request_for(helper.letter_clip('B'), 'held-letter-b'))
        json.dumps(result)
        self.assertIn('familyBest', result)
        self.assertIs(joint.joint_v3_recognizer(self.root, 'lab-joint-v3-all-heldout-p1').shared, held.shared)


if __name__ == '__main__':
    unittest.main()

import sys
import unittest
from pathlib import Path
from threading import Lock
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.main import app
from app.recognition import (FEATURE_ORDER, HAND_SWAPPED_TRAINING, GraphP4DiagnosticRecognizer, SignRequest,
                             V5Recognizer, swap_hand_slots)
from app.alphabet_recognition import AlphabetDiagnosticRecognizer
from app.stage2_recognition import Stage2DiagnosticRecognizer
from shape_motion_sequence import raw_shape_motion_features


class DiagnosticRecognitionTests(unittest.TestCase):
    def test_standalone_no_hands_returns_idle_without_inference(self):
        graph = GraphP4DiagnosticRecognizer.__new__(GraphP4DiagnosticRecognizer)
        graph.idle_without_hands = True
        request = SignRequest.model_validate({
            "requestId": "empty-hands", "featureOrder": FEATURE_ORDER,
            "frames": [{"timestamp": 50 * i, "features": [0.0] * 164, "valid": True}
                       for i in range(12)],
        })
        with patch.object(V5Recognizer, 'predict') as classify:
            result = graph.predict(request)
        classify.assert_not_called()
        self.assertEqual(result['label'], 'IDLE')
        self.assertEqual(result['rejectionReason'], 'no_hands_idle_rule')
        self.assertFalse(result['accepted'])
        self.assertEqual(result['top3'], [])

    def test_uniform_live_grid_keeps_real_pose_samples_beside_invalid_steps(self):
        valid = np.arange(40) % 3 != 0
        frames = [
            {"timestamp": 2501 - (39 - i) * 1000 / 30,
             "features": [0.1 + i / 40] + [0.] * 163, "valid": bool(valid[i])}
            for i in range(40)
        ]
        raw = raw_shape_motion_features({"frames": frames}, FEATURE_ORDER, 40)
        self.assertEqual(raw.shape, (40, 238))
        np.testing.assert_allclose(raw[:, 0], np.where(valid, .1 + np.arange(40) / 40, 0))

    def test_lab_models_route_to_the_selected_diagnostic_checkpoint(self):
        for mode in ('lab-grouped', 'lab-clip', 'lab-alphabet', 'lab-stage2', 'lab-signs38',
                     'lab-signs38-clip', 'lab-signs33', 'lab-signs43-numbers', 'lab-signs43-shape-motion',
                     'lab-signs43-similarity', 'lab-signs43-similarity-v2', 'lab-signs43-motion-e',
                     'lab-signs74-motion-e', 'lab-signs74-motion-e-v2', 'lab-signs74-motion-e-v2-fusion', 'lab-signs74-motion-e-v4', 'lab-signs100-motion-e-v1', 'lab-alphabet-motion-e-v3', 'lab-signs32-similarity',
                     'lab-signs32-standalone-v4', 'lab-signs32-standalone-v5', 'lab-signs32-standalone-v5-motion',
                     'lab-ix-poss-pilot', 'lab-ix-poss-motion', 'lab-joint-v2-signs', 'lab-joint-v2-letters',
                     'lab-joint-v2-all', 'lab-joint-v3-signs', 'lab-joint-v3-letters', 'lab-joint-v3-all'):
            recognizer_id = {'lab-alphabet': AlphabetDiagnosticRecognizer.model_id,
                             'lab-stage2': Stage2DiagnosticRecognizer.model_id}.get(mode, mode + '-seed42-graph-diagnostics')
            members = [(f'seed{s}',) for s in (42, 43, 44)] if mode == 'lab-stage2' else [('seed42',)]
            supports_short_preview = mode in ('lab-signs43-shape-motion', 'lab-signs43-similarity',
                                              'lab-signs43-similarity-v2', 'lab-signs43-motion-e',
                                              'lab-signs74-motion-e', 'lab-signs74-motion-e-v2', 'lab-signs74-motion-e-v2-fusion', 'lab-signs74-motion-e-v4', 'lab-signs100-motion-e-v1', 'lab-alphabet-motion-e-v3', 'lab-signs32-similarity',
                                              'lab-signs32-standalone-v4', 'lab-signs32-standalone-v5',
                                              'lab-signs32-standalone-v5-motion',
                                              'lab-ix-poss-pilot', 'lab-ix-poss-motion',
                                              'lab-joint-v2-signs', 'lab-joint-v2-letters', 'lab-joint-v2-all', 'lab-joint-v3-signs', 'lab-joint-v3-letters', 'lab-joint-v3-all')
            recognizer = SimpleNamespace(members=members, model_id=recognizer_id, supports_short_preview=supports_short_preview)
            with patch('app.ws.translate.get_diagnostic_recognizer', return_value=recognizer) as load, TestClient(app) as client:
                with client.websocket_connect('/ws/translate?model=' + mode + '&diagnostics=1') as socket:
                    self.assertEqual(socket.receive_json()['payload']['state'], 'loading')
                    ready = socket.receive_json()['payload']
                    self.assertEqual(ready['model'], mode)
                    self.assertEqual(ready['recognizerId'], recognizer.model_id)
                    self.assertEqual(ready['execution'], 'graph')
                    self.assertEqual(ready['runs'], [member[0] for member in members])
                    self.assertEqual(ready.get('supportsShortPreview', False), supports_short_preview)
                load.assert_called_once_with(mode)
                with client.websocket_connect('/ws/translate?model=' + mode) as socket:
                    self.assertEqual(socket.receive_json()['type'], 'error')
                load.assert_called_once_with(mode)

    def test_graph_wrapper_shares_weights_scalers_and_lock(self):
        calls = []
        def model(features, training=False):
            calls.append(training)
            return np.array([[.2, .8]], dtype=np.float32)
        candidate = SimpleNamespace(labels=['REST', 'YES'], lock=Lock(),
                                    members=[('same-checkpoint', model, 'same-mean', 'same-std')])
        fake_tf = SimpleNamespace(function=lambda fn, **kwargs: fn,
                                  TensorSpec=lambda *args: None, float32=np.float32,
                                  convert_to_tensor=lambda x, dtype: np.asarray(x, dtype=dtype))
        with patch.dict(sys.modules, {'tensorflow': fake_tf}):
            graph = GraphP4DiagnosticRecognizer(candidate)
            output = graph.members[0][1](np.zeros((1, 40, 238)))
        self.assertIs(graph.lock, candidate.lock)
        self.assertIs(graph.labels, candidate.labels)
        self.assertEqual(graph.members[0][0], 'same-checkpoint')
        self.assertEqual(graph.members[0][2:], ('same-mean', 'same-std'))
        self.assertTrue(all(call is False for call in calls))
        np.testing.assert_allclose(output, [[.2, .8]])

    def test_graph_mismatch_fails_loading(self):
        candidate = SimpleNamespace(labels=['REST', 'YES'], lock=Lock(),
                                    members=[('checkpoint', lambda x, training=False: np.array([[.2, .8]]), None, None)])
        fake_tf = SimpleNamespace(function=lambda fn, **kwargs: lambda x: np.array([[.8, .2]]),
                                  TensorSpec=lambda *args: None, float32=np.float32,
                                  convert_to_tensor=lambda x, dtype: x)
        with patch.dict(sys.modules, {'tensorflow': fake_tf}), self.assertRaises(AssertionError):
            GraphP4DiagnosticRecognizer(candidate)

    def test_socket_diagnostics_are_explicit_and_do_not_route_v5(self):
        recognizer = SimpleNamespace(members=[('same-checkpoint',)], model_id=GraphP4DiagnosticRecognizer.model_id)
        with patch('app.ws.translate.get_diagnostic_recognizer', return_value=recognizer) as graph, \
             patch('app.ws.translate.get_recognizer', return_value=recognizer) as default, TestClient(app) as client:
            with client.websocket_connect('/ws/translate?model=p4-candidate&diagnostics=1') as socket:
                self.assertEqual(socket.receive_json()['payload']['state'], 'loading')
                ready = socket.receive_json()['payload']
                self.assertEqual(ready['state'], 'ready')
                self.assertEqual(ready['diagnosticsProtocol'], 1)
                self.assertEqual(ready['execution'], 'graph')
                self.assertEqual(ready['recognizerId'], GraphP4DiagnosticRecognizer.model_id)
            graph.assert_called_once()
            default.assert_not_called()
            with client.websocket_connect('/ws/translate?model=v5&diagnostics=1') as socket:
                self.assertEqual(socket.receive_json()['type'], 'error')
            graph.assert_called_once()
            default.assert_not_called()


class HandSlotConventionTests(unittest.TestCase):
    """Models trained on Collector video imports (swapHandSides) need swapped inference input."""

    @staticmethod
    def frame(i):
        features = [0.0] * 164
        features[36], features[37] = 1.0, 0.25    # leftHand.present, leftHand.wrist.x
        features[100], features[101] = 0.0, 0.0   # rightHand absent
        return {"timestamp": 50 * i, "features": features, "valid": True}

    def run_predict(self, swap):
        seen = {}
        recognizer = V5Recognizer.__new__(V5Recognizer)
        recognizer.swap_hand_slots = swap
        recognizer.lock = Lock()
        recognizer.labels = ['A', 'B']
        recognizer.members = [('m', lambda x, training=False: np.array([[.9, .1]], dtype=np.float32),
                               np.zeros((1, 1, 238)), np.ones((1, 1, 238)))]
        def raw(sequence, order, length):
            seen['frames'] = sequence['frames']
            return np.zeros((40, 238))
        recognizer.raw_features = raw
        request = SignRequest.model_validate({"requestId": "r", "featureOrder": FEATURE_ORDER,
                                              "frames": [self.frame(i) for i in range(12)]})
        recognizer.predict(request)
        return seen['frames'][0]['features']

    def test_swap_moves_whole_hand_blocks(self):
        frame = self.frame(0)
        swapped = swap_hand_slots(frame)['features']
        self.assertEqual(swapped[:36], frame['features'][:36])
        self.assertEqual(swapped[100:164], frame['features'][36:100])
        self.assertEqual(swapped[36:100], frame['features'][100:164])
        self.assertEqual(swap_hand_slots(swap_hand_slots(frame))['features'], frame['features'])

    def test_predict_swaps_only_when_flagged(self):
        unswapped, swapped = self.run_predict(False), self.run_predict(True)
        self.assertEqual((unswapped[36], unswapped[100]), (1.0, 0.0))
        self.assertEqual((swapped[36], swapped[100], swapped[101]), (0.0, 1.0, .25))

    def test_only_mostly_swapped_training_sets_are_flagged(self):
        self.assertEqual(HAND_SWAPPED_TRAINING, {'lab-signs32-standalone', 'lab-signs32-standalone-v4',
                                                 'lab-signs32-standalone-v5', 'lab-signs32-similarity',
                                                 'lab-ix-poss-pilot'})

    def test_standalone_versions_sit_side_by_side(self):
        from app.recognition import LAB_EXPERIMENTS, STANDALONE_MODES
        self.assertEqual(LAB_EXPERIMENTS['lab-signs32-standalone'], 'samples_32_signs_standalone_v3')
        self.assertEqual(LAB_EXPERIMENTS['lab-signs32-standalone-v4'], 'samples_32_signs_standalone_v4')
        self.assertEqual(LAB_EXPERIMENTS['lab-signs32-standalone-v5'], 'samples_32_signs_standalone_v5')
        self.assertEqual(STANDALONE_MODES, {'lab-signs32-standalone', 'lab-signs32-standalone-v4',
                                            'lab-signs32-standalone-v5'})

    def test_combined_model_uses_live_hand_order(self):
        # Its training clips were rebuilt in the live order, so no inference swap.
        from app.recognition import LAB_EXPERIMENTS
        self.assertEqual(LAB_EXPERIMENTS['lab-signs74-combined'], 'samples_74_signs_combined_v3')
        self.assertNotIn('lab-signs74-combined', HAND_SWAPPED_TRAINING)


class IxPossMotionRecognizerTests(unittest.TestCase):
    """Rules around the model call; the checkpoint itself is not loaded."""

    @staticmethod
    def recognizer(seen):
        from app.ix_poss_recognition import IxPossMotionRecognizer, LABELS
        recognizer = IxPossMotionRecognizer.__new__(IxPossMotionRecognizer)
        recognizer.labels, recognizer.lock, recognizer.confidence_threshold = LABELS, Lock(), .5
        recognizer.mean, recognizer.std = np.zeros(32), np.ones(32)
        def infer(features):
            seen['features'] = features
            out = np.full((1, 12), .01, dtype=np.float32); out[0, 4] = .89
            return out
        recognizer.infer = infer
        return recognizer

    @staticmethod
    def request(hand_frames, total=12):
        frames = []
        for i in range(total):
            features = [0.0] * 164
            if i < hand_frames:
                features[36] = 1.0
                features[37:100] = [0.1 + 0.001 * j + 0.01 * i for j in range(63)]
            frames.append({"timestamp": 50 * i, "features": features, "valid": True})
        return SignRequest.model_validate({"requestId": "ix", "featureOrder": FEATURE_ORDER, "frames": frames})

    def test_no_hands_is_idle_without_inference(self):
        seen = {}
        result = self.recognizer(seen).predict(self.request(0))
        self.assertEqual((result['label'], result['accepted'], result['rejectionReason']),
                         ('IDLE', False, 'no_hands_idle_rule'))
        self.assertNotIn('features', seen)

    def test_tracked_hand_uses_32_channel_features(self):
        seen = {}
        result = self.recognizer(seen).predict(self.request(12))
        self.assertEqual(seen['features'].shape, (1, 40, 32))
        self.assertEqual((result['label'], result['accepted']), ('IX-3', True))

    def test_low_hand_visibility_is_not_accepted(self):
        result = self.recognizer({}).predict(self.request(5))
        self.assertEqual((result['accepted'], result['rejectionReason']), (False, 'insufficient_hand_visibility'))


class SignMotionV5RecognizerTests(unittest.TestCase):
    """Rules around the model call; the checkpoint itself is not loaded."""

    @staticmethod
    def recognizer(seen, top=.89):
        from app.sign_motion_recognition import LAB_ACCEPTANCE_THRESHOLD, LABELS, SignMotionV5Recognizer
        recognizer = SignMotionV5Recognizer.__new__(SignMotionV5Recognizer)
        recognizer.labels, recognizer.lock = LABELS, Lock()
        recognizer.confidence_threshold = LAB_ACCEPTANCE_THRESHOLD
        recognizer.mean, recognizer.std = np.zeros(64), np.ones(64)
        def infer(features):
            seen['features'] = features
            out = np.full((1, 32), (1 - top) / 31, dtype=np.float32); out[0, 18] = top
            return out
        recognizer.infer = infer
        return recognizer

    request = staticmethod(IxPossMotionRecognizerTests.request)

    def test_mode_routes_to_its_own_recognizer(self):
        from app.recognition import LAB_EXPERIMENTS
        from app.sign_motion_recognition import MODEL_GROUP, SignMotionV5Recognizer
        self.assertEqual(LAB_EXPERIMENTS['lab-signs32-standalone-v5-motion'], MODEL_GROUP)
        self.assertEqual(SignMotionV5Recognizer.model_id, 'lab-signs32-standalone-v5-motion-seed42-graph-diagnostics')

    def test_no_hands_is_idle_without_inference(self):
        seen = {}
        result = self.recognizer(seen).predict(self.request(0))
        self.assertEqual((result['label'], result['accepted'], result['rejectionReason']),
                         ('IDLE', False, 'no_hands_idle_rule'))
        self.assertNotIn('features', seen)

    def test_tracked_hand_uses_64_channel_features_and_lab_threshold(self):
        seen = {}
        result = self.recognizer(seen).predict(self.request(12))
        self.assertEqual(seen['features'].shape, (1, 40, 64))
        self.assertEqual((result['label'], result['accepted']), ('PARENTS', True))
        self.assertFalse(self.recognizer({}, top=.5).predict(self.request(12))['accepted'])

    def test_low_hand_visibility_is_not_accepted(self):
        result = self.recognizer({}).predict(self.request(5))
        self.assertEqual((result['accepted'], result['rejectionReason']), (False, 'insufficient_hand_visibility'))


class SignMotionERecognizerTests(unittest.TestCase):
    """Rules around the model call; the checkpoint itself is not loaded."""

    @staticmethod
    def recognizer(seen, top=.89):
        from app.sign_motion_e_recognition import LABELS, SignMotionERecognizer
        recognizer = SignMotionERecognizer.__new__(SignMotionERecognizer)
        recognizer.labels, recognizer.lock, recognizer.confidence_threshold = LABELS, Lock(), .57
        recognizer.mean, recognizer.std = np.zeros(205), np.ones(205)
        def infer(features):
            seen['features'] = features
            out = np.full((1, 43), (1 - top) / 42, dtype=np.float32); out[0, 35] = top
            return out
        recognizer.infer = infer
        return recognizer

    request = staticmethod(IxPossMotionRecognizerTests.request)

    def test_mode_routes_to_its_own_recognizer(self):
        from app.recognition import LAB_EXPERIMENTS
        from app.sign_motion_e_recognition import LABELS, MODEL_GROUP, SignMotionERecognizer
        self.assertEqual(LAB_EXPERIMENTS['lab-signs43-motion-e'], MODEL_GROUP)
        self.assertEqual(SignMotionERecognizer.model_id, 'lab-signs43-motion-e-seed42-graph-diagnostics')
        self.assertNotIn('lab-signs43-motion-e', HAND_SWAPPED_TRAINING)
        self.assertFalse(SignMotionERecognizer.swap_hand_slots)
        self.assertEqual((len(LABELS), LABELS, LABELS[35]), (43, sorted(LABELS), 'WHAT'))

    def test_feature_module_is_the_training_copy(self):
        import sign_motion_cues_features
        from sign_motion_cues_features import CUES_CHANNELS, CUES_VARIANT
        self.assertEqual((CUES_VARIANT, len(CUES_CHANNELS)), ('sign-motion-cues-v1', 205))
        self.assertEqual(Path(sign_motion_cues_features.__file__).name, 'sign_motion_cues_features.py')

    def test_no_hands_is_idle_without_inference(self):
        seen = {}
        result = self.recognizer(seen).predict(self.request(0))
        self.assertEqual((result['label'], result['accepted'], result['rejectionReason']),
                         ('IDLE', False, 'no_hands_idle_rule'))
        self.assertNotIn('features', seen)

    def test_tracked_hand_uses_205_channel_features_and_saved_threshold(self):
        seen = {}
        result = self.recognizer(seen).predict(self.request(12))
        self.assertEqual(seen['features'].shape, (1, 40, 205))
        self.assertTrue(np.isfinite(seen['features']).all())
        self.assertEqual((result['label'], result['accepted'], result['model']),
                         ('WHAT', True, 'lab-signs43-motion-e-seed42-graph-diagnostics'))
        self.assertFalse(self.recognizer({}, top=.5).predict(self.request(12))['accepted'])

    def test_low_hand_visibility_is_not_accepted(self):
        result = self.recognizer({}).predict(self.request(5))
        self.assertEqual((result['accepted'], result['rejectionReason']), (False, 'insufficient_hand_visibility'))


class SignMotionE74RecognizerTests(unittest.TestCase):
    """Combined 74-sign recipe-E candidate: Motion E's loader and rules on a 76-output checkpoint."""

    @staticmethod
    def recognizer(seen, label='PERSON', top=.9):
        from app.sign_motion_e74_recognition import LABELS, SignMotionE74Recognizer
        recognizer = SignMotionE74Recognizer.__new__(SignMotionE74Recognizer)
        recognizer.labels, recognizer.lock, recognizer.confidence_threshold = LABELS, Lock(), .5
        recognizer.mean, recognizer.std = np.zeros(205), np.ones(205)
        def infer(features):
            seen['features'] = features
            out = np.full((1, 76), (1 - top) / 75, dtype=np.float32); out[0, LABELS.index(label)] = top
            return out
        recognizer.infer = infer
        return recognizer

    request = staticmethod(IxPossMotionRecognizerTests.request)

    def test_mode_routes_to_its_own_recognizer_and_checkpoint(self):
        from app.recognition import LAB_EXPERIMENTS
        from app.sign_motion_e_recognition import LABELS as LABELS_43
        from app.sign_motion_e74_recognition import LABELS, LABELS_31, MODEL_GROUP, MODEL_NAME, SignMotionE74Recognizer
        self.assertEqual(LAB_EXPERIMENTS['lab-signs74-motion-e'], MODEL_GROUP)
        self.assertEqual(SignMotionE74Recognizer.model_id, 'lab-signs74-motion-e-seed42-graph-diagnostics')
        self.assertEqual(SignMotionE74Recognizer.model_location, ('candidates', MODEL_GROUP, MODEL_NAME))
        self.assertNotIn('lab-signs74-motion-e', HAND_SWAPPED_TRAINING)
        self.assertFalse(SignMotionE74Recognizer.swap_hand_slots)
        self.assertEqual(len(LABELS), 76)
        self.assertEqual(LABELS[:74], sorted(LABELS_43 + LABELS_31))
        self.assertEqual(LABELS[74:], ['IDLE_MOVEMENT', 'REST'])
        self.assertNotIn('PARENTS', LABELS)

    def test_v2_mode_loads_the_live_crop_checkpoint_beside_v1(self):
        from app.recognition import LAB_EXPERIMENTS
        from app.sign_motion_e74_recognition import (LABELS, MODEL_GROUP, MODEL_GROUP_V2, MODEL_NAME_V2,
                                                     SignMotionE74Recognizer, SignMotionE74V2Recognizer)
        self.assertEqual(LAB_EXPERIMENTS['lab-signs74-motion-e'], MODEL_GROUP)
        self.assertEqual(LAB_EXPERIMENTS['lab-signs74-motion-e-v2'], MODEL_GROUP_V2)
        self.assertEqual(SignMotionE74V2Recognizer.model_id, 'lab-signs74-motion-e-v2-seed42-graph-diagnostics')
        self.assertEqual(SignMotionE74V2Recognizer.model_location, ('candidates', MODEL_GROUP_V2, MODEL_NAME_V2))
        self.assertNotEqual(SignMotionE74V2Recognizer.model_location, SignMotionE74Recognizer.model_location)
        self.assertIs(SignMotionE74V2Recognizer.expected_labels, LABELS)
        self.assertNotIn('lab-signs74-motion-e-v2', HAND_SWAPPED_TRAINING)

    def test_v4_mode_loads_the_refreshed_checkpoint_beside_v2(self):
        from app.recognition import LAB_EXPERIMENTS
        from app.sign_motion_e74_recognition import (LABELS, MODEL_GROUP_V4, MODEL_NAME_V4, SignMotionE74V2Recognizer,
                                                     SignMotionE74V4Recognizer)
        self.assertEqual(LAB_EXPERIMENTS['lab-signs74-motion-e-v4'], MODEL_GROUP_V4)
        self.assertEqual(SignMotionE74V4Recognizer.model_id, 'lab-signs74-motion-e-v4-seed42-graph-diagnostics')
        self.assertEqual(SignMotionE74V4Recognizer.model_location, ('candidates', MODEL_GROUP_V4, MODEL_NAME_V4))
        self.assertNotEqual(SignMotionE74V4Recognizer.model_location, SignMotionE74V2Recognizer.model_location)
        self.assertIs(SignMotionE74V4Recognizer.expected_labels, LABELS)
        self.assertNotIn('lab-signs74-motion-e-v4', HAND_SWAPPED_TRAINING)

    def test_100_sign_mode_has_no_background_outputs(self):
        from app.recognition import LAB_EXPERIMENTS
        from app.sign_motion_e74_recognition import (LABELS, LABELS_100, LABELS_NEW_26, MODEL_GROUP_100, MODEL_NAME_100,
                                                     SignMotion100V1Recognizer)
        self.assertEqual(LAB_EXPERIMENTS['lab-signs100-motion-e-v1'], MODEL_GROUP_100)
        self.assertEqual(SignMotion100V1Recognizer.model_id, 'lab-signs100-motion-e-v1-seed42-graph-diagnostics')
        self.assertEqual(SignMotion100V1Recognizer.model_location, ('candidates', MODEL_GROUP_100, MODEL_NAME_100))
        self.assertEqual(SignMotion100V1Recognizer.display_name, '100 Signs v1')
        self.assertEqual(len(LABELS_100), 100)
        self.assertEqual(len(LABELS_NEW_26), 26)
        self.assertEqual(set(LABELS_100), set(LABELS) - {'IDLE_MOVEMENT', 'REST'} | set(LABELS_NEW_26))
        self.assertNotIn('REST', LABELS_100)
        self.assertTrue(SignMotion100V1Recognizer.idle_without_hands)
        self.assertNotIn('lab-signs100-motion-e-v1', HAND_SWAPPED_TRAINING)

    def test_alphabet_motion_e_v3_mode(self):
        from app.recognition import LAB_EXPERIMENTS
        from app.sign_motion_e74_recognition import (LABELS_ALPHABET, MODEL_GROUP_ALPHABET_V3, MODEL_NAME_ALPHABET_V3,
                                                     SignMotionAlphabetV3Recognizer)
        self.assertEqual(LAB_EXPERIMENTS['lab-alphabet-motion-e-v3'], MODEL_GROUP_ALPHABET_V3)
        self.assertEqual(SignMotionAlphabetV3Recognizer.model_id, 'lab-alphabet-motion-e-v3-seed42-graph-diagnostics')
        self.assertEqual(SignMotionAlphabetV3Recognizer.model_location,
                         ('candidates', MODEL_GROUP_ALPHABET_V3, MODEL_NAME_ALPHABET_V3))
        self.assertEqual(SignMotionAlphabetV3Recognizer.expected_labels, LABELS_ALPHABET + ['IDLE_MOVEMENT'])
        self.assertTrue(SignMotionAlphabetV3Recognizer.idle_without_hands)
        self.assertNotIn('lab-alphabet-motion-e-v3', HAND_SWAPPED_TRAINING)
        self.assertNotIn('lab-alphabet-motion-e-v2', LAB_EXPERIMENTS)

    def test_alphabet_r_u_v_crossing_rule(self):
        from app.fingerspelling_handshape import resolve

        def frames(tip_gap, pip_gap, hand=100):
            joints = {0: (0, 0), 5: (-.3, -1), 9: (0, -1), 17: (.3, -1), 6: (-.1, -1.5), 10: (-.1 + pip_gap, -1.5),
                      8: (-.1, -2), 12: (-.1 + tip_gap, -2)}
            row = [0.] * 164
            row[hand] = 1.
            for j, (x, y) in joints.items():
                row[hand + 1 + 3 * j], row[hand + 2 + 3 * j] = x, y
            return [{'timestamp': 50. * i, 'valid': True, 'features': row} for i in range(10)]

        self.assertEqual(resolve('U', frames(-.1, 0))[0], 'R')      # crossed
        self.assertEqual(resolve('R', frames(.05, .05))[0], 'U')    # side by side
        self.assertEqual(resolve('U', frames(.3, .1))[0], 'V')      # spread
        self.assertEqual(resolve('R', frames(.02, 0))[0], 'R')      # ambiguous band: the model decides
        self.assertEqual(resolve('U', frames(-.1, 0, hand=36))[0], 'R')  # left hand slot
        self.assertEqual(resolve('Y', frames(-.1, 0)), ('Y', None))  # letters without a rule untouched

    def test_alphabet_b_f_rule(self):
        from app.fingerspelling_handshape import resolve

        def frames(thumb_tip, index_tip):
            joints = {0: (0, 0), 9: (0, -1), 4: thumb_tip, 8: index_tip}
            row = [0.] * 164
            row[100] = 1.
            for j, (x, y) in joints.items():
                row[101 + 3 * j], row[102 + 3 * j] = x, y
            return [{'timestamp': 50. * i, 'valid': True, 'features': row} for i in range(10)]

        self.assertEqual(resolve('F', frames((-.3, -.9), (-.2, -1.75)))[0], 'B')  # loose-thumb B, straight index
        self.assertEqual(resolve('B', frames((-.2, -1.0), (-.2, -1.1)))[0], 'F')  # index curled onto the thumb
        self.assertEqual(resolve('F', frames((-.2, -1.6), (-.2, -1.75)))[0], 'F')  # thumb on a straight index: model decides
        self.assertEqual(resolve('C', frames((-.3, -.9), (-.2, -1.75))), ('C', None))

    def test_alphabet_pair_rules(self):
        from app.fingerspelling_handshape import family_of, resolve

        def frames(**joints):
            base = {0: (0, 0), 9: (0, -1), 5: (-.3, -1), 6: (-.3, -1.3), 18: (.3, -1.3)}
            row = [0.] * 164
            row[100] = 1.
            for j, (x, y) in {**base, **{int(k[1:]): v for k, v in joints.items()}}.items():
                row[101 + 3 * j], row[102 + 3 * j] = x, y
            return [{'timestamp': 50. * i, 'valid': True, 'features': row} for i in range(10)]

        # thumb_across: index PIP x=-.3 -> 0, pinky PIP x=.3 -> 1
        self.assertEqual(resolve('S', frames(j4=(-.45, -1.3)))[0], 'A')   # thumb beside the index
        self.assertEqual(resolve('A', frames(j4=(0., -1.3)))[0], 'S')     # thumb across the fingers (0.5)
        self.assertEqual(resolve('A', frames(j4=(-.2, -1.3)))[0], 'A')    # band (0.17): the model decides
        self.assertEqual(resolve('M', frames(j4=(-.06, -1.3)))[0], 'N')   # 0.4
        self.assertEqual(resolve('N', frames(j4=(.18, -1.3)))[0], 'M')    # 0.8
        self.assertEqual(resolve('K', frames(j8=(-.3, -.4)))[0], 'P')     # index points down
        self.assertEqual(resolve('P', frames(j8=(-.3, -1.8)))[0], 'K')    # index points up
        self.assertEqual(family_of('S'), ('A', 'S'))
        self.assertEqual(family_of('Y'), ())

    def test_fusion_mode_routes_to_v2_plus_motion_e(self):
        from app.recognition import LAB_EXPERIMENTS
        from app.sign_motion_e74_fusion_recognition import SignMotionE74FusionRecognizer
        from app.sign_motion_e74_recognition import MODEL_GROUP_V2, SignMotionE74V2Recognizer
        self.assertEqual(LAB_EXPERIMENTS['lab-signs74-motion-e-v2-fusion'], MODEL_GROUP_V2)
        self.assertEqual(SignMotionE74FusionRecognizer.model_id, 'lab-signs74-motion-e-v2-fusion-seed42-graph-diagnostics')
        self.assertEqual(SignMotionE74FusionRecognizer.model_location, SignMotionE74V2Recognizer.model_location)
        self.assertNotIn('lab-signs74-motion-e-v2-fusion', HAND_SWAPPED_TRAINING)

    def test_fusion_lets_motion_e_pick_inside_the_43_signs(self):
        from app.sign_motion_e_recognition import LABELS as LABELS_43
        from app.sign_motion_e74_fusion_recognition import SignMotionE74FusionRecognizer
        from app.sign_motion_e74_recognition import LABELS
        seen = {}
        fusion = SignMotionE74FusionRecognizer.__new__(SignMotionE74FusionRecognizer)
        fusion.labels, fusion.lock, fusion.confidence_threshold, fusion.members = LABELS, Lock(), .5, []
        fusion.mean, fusion.std = np.full(205, 2.), np.full(205, 4.)
        def v2_infer(x):   # v2: 0.8 on YES (a 43-sign), 0.1 on FAST (31-sign), 0.1 on REST
            out = np.zeros((1, 76), dtype=np.float32)
            out[0, LABELS.index('YES')], out[0, LABELS.index('FAST')], out[0, LABELS.index('REST')] = .8, .1, .1
            return out
        def e_infer(x):    # Motion E: MONDAY inside the 43; sees raw features through its own scalers
            seen['e_input'] = np.asarray(x)
            out = np.zeros((1, 43), dtype=np.float32); out[0, LABELS_43.index('MONDAY')] = .9; out[0, LABELS_43.index('YES')] = .1
            return out
        fusion.infer = v2_infer
        fusion.attach_motion_e(SimpleNamespace(labels=LABELS_43, infer=e_infer, mean=np.full(205, 1.), std=np.full(205, 2.),
                                               members=[]))
        p = fusion.infer(np.zeros((1, 40, 205), dtype=np.float32))[0]
        self.assertAlmostEqual(float(p.sum()), 1., places=5)
        self.assertAlmostEqual(float(p[LABELS.index('MONDAY')]), .72, places=5)
        self.assertAlmostEqual(float(p[LABELS.index('YES')]), .08, places=5)
        self.assertAlmostEqual(float(p[LABELS.index('FAST')]), .1, places=5)
        self.assertAlmostEqual(float(p[LABELS.index('REST')]), .1, places=5)
        # v2-standardized 0 -> raw 2 -> Motion E standardized (2 - 1) / 2 = 0.5
        np.testing.assert_allclose(seen['e_input'], .5)
        result = fusion.predict(self.request(12))
        self.assertEqual((result['label'], result['model']), ('MONDAY', 'lab-signs74-motion-e-v2-fusion-seed42-graph-diagnostics'))

    def test_motion_e_still_loads_its_own_checkpoint(self):
        from app.sign_motion_e_recognition import LABELS, MODEL_GROUP, MODEL_NAME, SignMotionERecognizer
        self.assertEqual(SignMotionERecognizer.model_location, ('current', MODEL_GROUP, MODEL_NAME))
        self.assertIs(SignMotionERecognizer.expected_labels, LABELS)

    def test_signs_from_both_vocabularies_use_205_channel_features(self):
        for label in ('WHAT', 'PERSON'):
            seen = {}
            result = self.recognizer(seen, label).predict(self.request(12))
            self.assertEqual(seen['features'].shape, (1, 40, 205))
            self.assertEqual((result['label'], result['accepted'], result['model']),
                             (label, True, 'lab-signs74-motion-e-seed42-graph-diagnostics'))

    def test_background_is_returned_as_its_own_label(self):
        result = self.recognizer({}, 'REST').predict(self.request(12))
        self.assertEqual(result['label'], 'REST')

    def test_no_hands_is_idle_without_inference(self):
        seen = {}
        result = self.recognizer(seen).predict(self.request(0))
        self.assertEqual((result['label'], result['accepted']), ('IDLE', False))
        self.assertNotIn('features', seen)


if __name__ == '__main__':
    unittest.main()

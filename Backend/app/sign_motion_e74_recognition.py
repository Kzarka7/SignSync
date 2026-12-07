"""Recognition Lab: combined 74 signs on recipe E (43 Similar Signs + 31 standalone v5 signs, REST/IDLE_MOVEMENT).

One recipe-E model (sign-motion-cues-v1 features, bidirectional GRU) with 76 outputs: the 43 Motion E signs,
the 31 standalone v5 signs without PARENTS, and the non-emitting REST and IDLE_MOVEMENT classes. PARENTS is
composed in the Lab from FATHER + MOTHER (COMPOSING_MODELS in the frontend). Every training clip was rebuilt
in the live hand-slot order, so frames are not swapped. Feature code, scalers, labels and checksums are
checked exactly as for Motion E (this class only points the Motion E loader at another checkpoint).

Replaceable candidate: to try a retrained combined model, write it with the same artifact layout
(SignSync Dataset/experiments/samples_74_signs_motion_e_v1/train_final74.py) and change MODEL_GROUP /
MODEL_NAME below. The label list is fixed here on purpose; a checkpoint with other outputs is refused.

Held-out-person estimate (seed 42, epochs by validation accuracy): 89.7% on the 43 signs (Motion E 91.3% on
the same clips), 76.9% on the 31 signs (recipe E alone 78.0%); 9/153 background clips accepted at 0.75.
It misses its promotion gates; it is a Lab candidate only. See
SignSync Dataset/experiments/samples_74_signs_motion_e_v1/REPORT.md.
"""
from app.sign_motion_e_recognition import LABELS as LABELS_43, SignMotionERecognizer

MODEL_GROUP = 'samples_74_signs_motion_e_v1'
MODEL_NAME = 'sign_motion_cues_v1_74_aug_all_clips_seed42'
LABELS_31 = ['AGAIN', 'BAD', 'CORRECT', 'DAY', 'DEAF', 'DONT_UNDERSTAND', 'DRINK', 'EAT', 'FAST', 'FATHER', 'FINE',
             'GOOD', 'GRANDFATHER', 'GRANDMOTHER', 'HAPPY', 'MAYBE', 'MONEY', 'MOTHER', 'PERSON', 'ROOM', 'SAD',
             'SCHOOL', 'SICK', 'SLOW', 'STUDENT', 'TEACHER', 'TIRED', 'UNDERSTAND', 'WATER', 'WEEK', 'WRONG']
BACKGROUND = ['IDLE_MOVEMENT', 'REST']
LABELS = sorted(LABELS_43 + LABELS_31) + BACKGROUND


class SignMotionE74Recognizer(SignMotionERecognizer):
    model_id = 'lab-signs74-motion-e-seed42-graph-diagnostics'
    model_location = ('candidates', MODEL_GROUP, MODEL_NAME)
    expected_labels = LABELS
    display_name = '74-sign combined motion E'


MODEL_GROUP_V2 = 'samples_74_signs_motion_e_v2'
MODEL_NAME_V2 = 'sign_motion_cues_v1_74_livecrop_all_clips_seed42'


class SignMotionE74V2Recognizer(SignMotionE74Recognizer):
    """Same features, network and labels as v1, plus 3 live-crop training views per clip (clips trimmed like the
    Lab segmenter). Held-out people on live-style crops: 88.4% (43 signs) / 80.3% (31 signs) vs v1 81.7% / 73.4%;
    429 recorded live segments: 75.8% vs v1 72.7%. TUESDAY still reads as FAST. Lab candidate kept beside v1.
    See SignSync Dataset/experiments/samples_74_signs_motion_e_v2/REPORT.md."""
    model_id = 'lab-signs74-motion-e-v2-seed42-graph-diagnostics'
    model_location = ('candidates', MODEL_GROUP_V2, MODEL_NAME_V2)
    display_name = '74-sign combined motion E v2 (live-crop)'


MODEL_GROUP_V4 = 'samples_74_signs_motion_e_v4'
MODEL_NAME_V4 = 'sign_motion_cues_v1_74_livecrop_v4_all_clips_seed42'


class SignMotionE74V4Recognizer(SignMotionE74Recognizer):
    """v2 recipe retrained with the refreshed TUESDAY/THURSDAY clips (75 each) and person-level folds for every clip.
    429 recorded live segments: 76.7% vs v2 75.8%, TUESDAY 6/7 vs 0/7. Held-out idle clips accepted as signs at .75:
    9 full / 11 crop of 153 vs v2 7 / 10, so it failed its background gate. Lab-only, kept beside v2.
    See SignSync Dataset/experiments/samples_74_signs_motion_e_v4/REPORT.md."""
    model_id = 'lab-signs74-motion-e-v4-seed42-graph-diagnostics'
    model_location = ('candidates', MODEL_GROUP_V4, MODEL_NAME_V4)
    display_name = '74-sign combined motion E v4 (refreshed TUESDAY/THURSDAY)'


MODEL_GROUP_100 = 'samples_100_signs_motion_e_v1'
MODEL_NAME_100 = 'sign_motion_cues_v1_100_livecrop_v1_all_clips_seed42'
LABELS_NEW_26 = ['BOY', 'CAN', 'CANT', 'COME', 'COMMUNICATION', 'DONT_KNOW', 'DOWN', 'GIRL', 'GO', 'HARD_OF_HEARING',
                 'HAVE', 'HEARING', 'KNOW', 'LEARN', 'LEFT', 'NAME', 'NEED', 'NOT_FINE', 'NUMBER', 'RIGHT', 'SIGN',
                 'STOP', 'UP', 'WANT', 'WITH', 'WITHOUT']
LABELS_100 = sorted(LABELS_43 + LABELS_31 + LABELS_NEW_26)


class SignMotion100V1Recognizer(SignMotionE74Recognizer):
    """The v4 recipe on 74 + 26 new signs, 100 outputs and NO REST/IDLE_MOVEMENT outputs (owner 2026-12-02): idle is
    only the no-hands rule (idle_without_hands). Threshold 0.67. Held-out people: 43 signs 86.9%, 31 signs 76.4%,
    new 26 89.1%; 429 recorded live segments 325 (v4 329), so it missed its live gate; hand-present idle clips
    accepted at .75: 86/153. Lab-only, added on the owner's request 2026-12-03 for live testing.
    See SignSync Dataset/experiments/samples_100_signs_motion_e_v1/REPORT.md."""
    model_id = 'lab-signs100-motion-e-v1-seed42-graph-diagnostics'
    model_location = ('candidates', MODEL_GROUP_100, MODEL_NAME_100)
    expected_labels = LABELS_100
    display_name = '100 Signs v1'


LABELS_ALPHABET = list('ABCDEFGHIJKLMNOPQRSTUVWXYZ')
# Alphabet v2 ('lab-alphabet-motion-e-v2', models/candidates/alphabet_26_motion_e_v1/..._v2_...) was removed from the
# Lab on 2026-12-07 (owner); its model files are kept. v3 below replaces it.


MODEL_GROUP_ALPHABET_V3 = 'alphabet_26_motion_e_v3'
MODEL_NAME_ALPHABET_V3 = 'sign_motion_cues_v1_alphabet26_transitions_v3_all_clips_seed42'


class SignMotionAlphabetV3Recognizer(SignMotionE74Recognizer):
    """A-Z on the 100-sign recipe E (sign-motion-cues-v1, BiGRU, live-crop views; 1,560 collector clips, 60 per letter,
    20 per person) plus a non-emitting IDLE_MOVEMENT output (synthetic letter-to-letter transitions + the approved
    REST/IDLE_MOVEMENT background clips) and letter views with entry/exit movement, so the move between two letters
    is no longer read as J or Z. 27 outputs, threshold 0.75; no hands is still IDLE by the no-hands rule.
    Recognition Lab and Live Conversation fingerspelling (owner 2026-12-07).
    See SignSync Dataset/experiments/alphabet_26_motion_e_v3/REPORT.md."""
    model_id = 'lab-alphabet-motion-e-v3-seed42-graph-diagnostics'
    model_location = ('candidates', MODEL_GROUP_ALPHABET_V3, MODEL_NAME_ALPHABET_V3)
    expected_labels = LABELS_ALPHABET + ['IDLE_MOVEMENT']
    display_name = 'Alphabet A–Z v3 (motion E, transitions)'

    def predict(self, request):
        """Model prediction, then the handshape tiebreaks (app/fingerspelling_handshape.py) when the top label is
        in a ruled family: R/U/V (finger crossing), B/F (thumb-index distance, index extension), A/S and N/M (thumb
        position across the fingers), K/P (index direction). A changed label takes the
        model's combined probability for that family as its score (the model is sure of the family, the handshape
        decides the member); `handshapeRule` records the original label and the measurement."""
        from app.fingerspelling_handshape import RULE_LABELS, family_of, resolve
        result = super().predict(request)
        if result.get('label') not in RULE_LABELS:
            return result
        family = family_of(result['label'])
        label, measure = resolve(result['label'], request.frames)
        result['handshapeRule'] = {'modelLabel': result['label'], 'measure': measure}
        if label != result['label']:
            score = sum(t['score'] for t in result['top3'] if t['label'] in family)
            result.update(label=label, score=score,
                          accepted=score >= self.confidence_threshold and result.get('rejectionReason') is None)
        return result

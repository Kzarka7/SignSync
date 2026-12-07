"""Handshape tiebreaks for the recipe-E alphabet Lab model v3 (owner requests 2026-12-07: fix R/U, B/F, then all).

Every rule fires only when the model's top label is in that rule's family; it can only swap labels inside the
family, and a measurement in the band between its thresholds leaves the model's label. Thresholds were checked
leave-one-person-out on v3's held-out folds (SignSync Dataset/experiments/alphabet_26_motion_e_v3/REPORT.md).

R/U/V (FAMILY):

R, U and V all extend the index and middle fingers: crossed (R), side by side (U) or spread (V). The alphabet models
confuse them (held-out v3: V->U 10, U->R 23 / R->U 13 after a move; the owner's 14:39 trace read ~20 s of R attempts as
U), although the landmarks show the difference clearly (trace: R attempts -0.06..-0.27, U +0.06).

crossing(frames): over the last WINDOW_MS of frames with the signing hand, the median signed lateral offset of the
middle finger from the index finger, at the tips (8 -> 12) plus at the PIP joints (6 -> 10), along the hand's own
index-MCP -> pinky-MCP axis (left/right hands and mirroring don't matter), in palm lengths (wrist -> middle MCP).
Training clips (600 ms, per person p1..p99): R P1 -0.20..-0.05, P2 -0.07..+0.06, P3 -0.09..+0.02;
U +0.01..+0.14; V +0.17..+0.48.

resolve(label, frames): applied only when the model's top label is R, U or V:
  crossing > V_MIN -> V;  else (top R/U) crossing < R_MAX -> R, crossing > U_MIN -> U;  otherwise the model's label.
The band R_MAX..U_MIN is left to the model: P2/P3's R is only lightly crossed and overlaps U there.
Thresholds chosen leave-one-person-out on v3's held-out folds (windows the model called R/U/V, full + live crop):
P1 109 -> 119/120, P2 99 -> 112/116, P3 119 -> 119/119 (SignSync Dataset/experiments/alphabet_26_motion_e_v3/
ru_rule_eval.py, REPORT.md).

B/F (BF_FAMILY): B is four straight fingers with the thumb folded; in F the index curls down onto the thumb tip.
Held-out v3 read 38/40 of Almari's (P3) B windows as F: her B thumb sits looser (tip 0.31 palm lengths from the pinky
MCP vs 0.07-0.13), close to F's. bf_shape(frames): over the last WINDOW_MS, median thumb-tip <-> index-tip distance and
index-tip <-> wrist distance, in palm lengths. Training clips p5..p95: B 0.69-1.00 / 1.73-1.82, F 0.05-0.33 / 0.96-1.50.
resolve, when the model's top label is B or F: both above (THUMB_INDEX_MIN, INDEX_EXT_MIN) -> B, both below -> F,
mixed -> the model's label. Held-out windows the model called B/F: P1 74 -> 80/80, P2 77 -> 78/79, P3 42 -> 80/80
(leave-one-person-out thresholds give the same; bf_rule_eval.py).

Pair rules (PAIR_RULES; pair_rule_eval.py), each "low letter if measure < lo, high letter if measure > hi":
  A/S  thumb_across: thumb tip along the index-PIP -> pinky-PIP row (0 = index PIP, 1 = pinky PIP). A's thumb sits
       beside the index (<= -0.14 at p95), S's across the fingers (>= +0.32 at p5). Joem's A read as S 18 times.
       A < 0.05, S > 0.30. Held out: P1 80 -> 80/80, P2 62 -> 78/80, P3 71 -> 71/71.
  N/M  thumb_across again: the thumb tip comes out between middle and ring (N 0.18-0.59) or ring and pinky
       (M 0.58-0.96). N < 0.50, M > 0.70. Held out: P1 73 -> 76/76, P2 74 -> 76/80, P3 80 -> 80/80.
  K/P  index_down: the y part of the index MCP -> tip direction (image y grows downward). K points up (<= -0.06),
       P down (P1/P2 >= +0.67; Almari's P is nearly level, -0.09..+0.57). K < -0.40, P > 0.00.
       Held out: P1 79 -> 79/79, P2 76 -> 76/76, P3 56 -> 61/65 (leave-one-person-out thresholds: 57).
Not ruled: letters the model calls IDLE_MOVEMENT (45 held-out windows; they emit nothing). A steadiness override
recovered at most 4 of them while turning 8-14 of 1,866 held-out idle windows into letters.
"""
import numpy as np

HAND_OFFSET = (36, 100)  # left, right: presence flag, then 21 joints x (x, y, z)
WINDOW_MS = 600
MIN_FRAMES = 3
R_MAX, U_MIN, V_MIN = -.05, .08, .20
FAMILY = ('R', 'U', 'V')
THUMB_INDEX_MIN, INDEX_EXT_MIN = .5, 1.6
BF_FAMILY = ('B', 'F')
# name -> (low letter, high letter, measure, lo, hi)
PAIR_RULES = {
    'A/S': ('A', 'S', 'thumb_across', .05, .30),
    'N/M': ('N', 'M', 'thumb_across', .50, .70),
    'K/P': ('K', 'P', 'index_down', -.40, .00),
}
RULE_LABELS = FAMILY + BF_FAMILY + tuple(x for low, high, *_ in PAIR_RULES.values() for x in (low, high))


def family_of(label):
    """The letters a rule may swap `label` with (empty if no rule covers it)."""
    if label in FAMILY:
        return FAMILY
    if label in BF_FAMILY:
        return BF_FAMILY
    for low, high, *_ in PAIR_RULES.values():
        if label in (low, high):
            return (low, high)
    return ()


def _features(frame):
    return frame['features'] if isinstance(frame, dict) else frame.features


def _timestamp(frame):
    return frame['timestamp'] if isinstance(frame, dict) else frame.timestamp


def _recent_joints(frames, window_ms):
    """(joints x/y of the signing hand over the last window_ms, palm lengths), or None if the hand is not seen enough."""
    raw = np.asarray([_features(f) for f in frames], dtype=float)
    t = np.asarray([_timestamp(f) for f in frames], dtype=float)
    present = {o: raw[:, o] > .5 for o in HAND_OFFSET}
    o = max(HAND_OFFSET, key=lambda k: int(present[k].sum()))
    keep = present[o] & (t >= t[-1] - window_ms)
    if keep.sum() < MIN_FRAMES:
        return None
    j = raw[keep, o + 1:o + 64].reshape(-1, 21, 3)[:, :, :2]
    return j, np.linalg.norm(j[:, 9] - j[:, 0], axis=1) + 1e-6


def crossing(frames, window_ms=WINDOW_MS):
    """Median crossing measure over the recent signing-hand frames, or None if the hand is not seen enough."""
    recent = _recent_joints(frames, window_ms)
    if recent is None:
        return None
    j, palm = recent
    lateral = j[:, 17] - j[:, 5]
    lateral /= np.linalg.norm(lateral, axis=1, keepdims=True) + 1e-9
    tips = ((j[:, 12] - j[:, 8]) * lateral).sum(1)
    pips = ((j[:, 10] - j[:, 6]) * lateral).sum(1)
    return float(np.median((tips + pips) / palm))


def bf_shape(frames, window_ms=WINDOW_MS):
    """(thumb-tip <-> index-tip, index-tip <-> wrist) medians in palm lengths, or None."""
    recent = _recent_joints(frames, window_ms)
    if recent is None:
        return None
    j, palm = recent
    return (float(np.median(np.linalg.norm(j[:, 4] - j[:, 8], axis=1) / palm)),
            float(np.median(np.linalg.norm(j[:, 8] - j[:, 0], axis=1) / palm)))


def thumb_across(frames, window_ms=WINDOW_MS):
    """Thumb tip position along the index-PIP -> pinky-PIP row (0 index PIP, 1 pinky PIP), median, or None."""
    recent = _recent_joints(frames, window_ms)
    if recent is None:
        return None
    j, _ = recent
    row = j[:, 18] - j[:, 6]
    return float(np.median(((j[:, 4] - j[:, 6]) * row).sum(1) / ((row ** 2).sum(1) + 1e-9)))


def index_down(frames, window_ms=WINDOW_MS):
    """Downward part of the unit index MCP -> tip direction in the image (+1 straight down), median, or None."""
    recent = _recent_joints(frames, window_ms)
    if recent is None:
        return None
    j, _ = recent
    v = j[:, 8] - j[:, 5]
    return float(np.median(v[:, 1] / (np.linalg.norm(v, axis=1) + 1e-6)))


MEASURES = {'thumb_across': thumb_across, 'index_down': index_down}


def decide_pair(label, measure, rule):
    low, high, _, lo, hi = PAIR_RULES[rule]
    if label not in (low, high) or measure is None:
        return label
    if measure < lo:
        return low
    if measure > hi:
        return high
    return label


def decide_bf(label, shape):
    if label not in BF_FAMILY or shape is None:
        return label
    tip, ext = shape
    if tip > THUMB_INDEX_MIN and ext > INDEX_EXT_MIN:
        return 'B'
    if tip < THUMB_INDEX_MIN and ext < INDEX_EXT_MIN:
        return 'F'
    return label


def decide(label, c):
    """The rule on a precomputed crossing value (None keeps the model's label)."""
    if label not in FAMILY or c is None:
        return label
    if c > V_MIN:
        return 'V'
    if label == 'V':
        return label
    if c < R_MAX:
        return 'R'
    if c > U_MIN:
        return 'U'
    return label


def resolve(label, frames):
    """(label, measure): R/U/V by the crossing, B/F by bf_shape, A/S, N/M and K/P by PAIR_RULES; other labels
    unchanged (measure None)."""
    if label in FAMILY:
        c = crossing(frames)
        return decide(label, c), c
    if label in BF_FAMILY:
        shape = bf_shape(frames)
        return decide_bf(label, shape), shape
    for name, (low, high, measure, _, _) in PAIR_RULES.items():
        if label in (low, high):
            m = MEASURES[measure](frames)
            return decide_pair(label, m, name), m
    return label, None

"""SignSync - extract MediaPipe landmarks from a video clip into a retarget sample JSON.

The output has the same shape as a SignSync Dataset sample (sequences[0].frames[].raw with
pose / leftHand / rightHand), so retarget_landmarks.bake_sample() can bake it directly.
It is written outside SignSync Dataset/samples on purpose: these clips are retarget
references, not training data.

Needs Python 3.12 with numpy plus the vendored MediaPipe/OpenCV in SignSync/.tmp/vision-check
(same models and settings as .tmp/extract_one_landmarks.py):

    py -3.12 -I extract_clip_landmarks.py VIDEO LABEL OUT_JSON [EXTRA_SITE_PACKAGES]
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]           # SignSync/
VISION = ROOT / '.tmp' / 'vision-check'
if len(sys.argv) > 4:
    sys.path.insert(0, sys.argv[4])                   # e.g. a folder holding numpy
sys.path.insert(0, str(VISION))

import cv2                                            # noqa: E402
import mediapipe as mp                                # noqa: E402
from mediapipe.tasks import python                    # noqa: E402
from mediapipe.tasks.python import vision             # noqa: E402

MAX_DIM = 640        # same as the collector's video import
POSE_NAMES = {'nose': 0, 'leftShoulder': 11, 'rightShoulder': 12, 'leftElbow': 13, 'rightElbow': 14,
              'leftWrist': 15, 'rightWrist': 16, 'leftHip': 23, 'rightHip': 24}


def _pt(p):
    return {'x': p.x, 'y': p.y, 'z': p.z, 'visibility': getattr(p, 'visibility', None) or 0.0}


def extract(video, label, out):
    hands = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_path=str(VISION / 'hand.task')),
        running_mode=vision.RunningMode.VIDEO, num_hands=2, min_hand_detection_confidence=.5,
        min_hand_presence_confidence=.4, min_tracking_confidence=.4))
    pose = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_path=str(VISION / 'pose.task')),
        running_mode=vision.RunningMode.VIDEO, num_poses=1, min_pose_detection_confidence=.5,
        min_pose_presence_confidence=.5, min_tracking_confidence=.5))
    cap = cv2.VideoCapture(str(video))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    frames, W, H, n = [], 0, 0, 0
    while True:
        ok, bgr = cap.read()
        if not ok:
            break
        H, W = bgr.shape[:2]
        k = MAX_DIM / max(W, H)
        if k < 1:
            bgr = cv2.resize(bgr, (round(W * k), round(H * k)), interpolation=cv2.INTER_AREA)
        # Frame time from the container: WebM files report a bogus 1000 fps, so a frame
        # count / fps clock would squeeze the clip. Fall back to 30 fps if POS_MSEC is unusable.
        pos = cap.get(cv2.CAP_PROP_POS_MSEC)
        t = round(pos) if pos and pos > 0 else round(n * 1000 / (fps if fps < 240 else 30.0))
        if frames and t <= frames[-1]['timestamp']:
            t = frames[-1]['timestamp'] + round(1000 / (fps if fps < 240 else 30.0))
        n += 1
        img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
        h = hands.detect_for_video(img, t)
        p = pose.detect_for_video(img, t)
        raw = {'timestamp': t, 'leftHand': None, 'rightHand': None,
               'pose': {nm: _pt(p.pose_landmarks[0][i]) for nm, i in POSE_NAMES.items()} if p.pose_landmarks else None}
        for side, lms in zip(h.handedness, h.hand_landmarks):
            raw[side[0].category_name.lower() + 'Hand'] = [_pt(x) for x in lms]
        frames.append({'timestamp': t, 'raw': raw})
    cap.release()
    hands.close()
    pose.close()
    t0 = frames[0]['timestamp'] if frames else 0
    for f in frames:                                  # sample timestamps start at zero
        f['timestamp'] -= t0
        f['raw']['timestamp'] = f['timestamp']
    if len(frames) > 1:
        fps = (len(frames) - 1) * 1000.0 / max(1, frames[-1]['timestamp'])
    data = {'schemaVersion': 1, 'labels': [label], 'sequences': [{
        'label': label, 'frameCount': len(frames),
        'videoImport': {'kind': 'retarget-clip', 'filename': Path(video).name, 'width': W, 'height': H,
                        'sampleFps': fps},
        'frames': frames}]}
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_text(json.dumps(data), encoding='utf-8')
    both = sum(1 for f in frames if f['raw']['pose'] and f['raw']['leftHand'] and f['raw']['rightHand'])
    one = sum(1 for f in frames if f['raw']['pose'] and (f['raw']['leftHand'] or f['raw']['rightHand']))
    print('%s: %d frames at %.2f fps, %dx%d, pose+both hands %d, pose+any hand %d -> %s'
          % (label, len(frames), fps, W, H, both, one, out))


if __name__ == '__main__':
    extract(sys.argv[1], sys.argv[2], sys.argv[3])

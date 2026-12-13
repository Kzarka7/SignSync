r"""Compare participant recordings or archived sign batches side by side.

--batches covers every sign in the 100-sign vocabulary (plus PARENTS): it shows each archive in
SignSync Dataset/raw/processed-samples/<category>/<SIGN>/. Participants are named for the 32
batch-expansion signs (inferred from batch sources) and for the 26 signs added in the 100-sign
expansion (owner-confirmed, looked up by take id in experiments/samples_26_signs_new_v1/intake.json:
P1 owner, P2 Joem, P3 Almari, P4 reference MOV). Archives whose file name carries the person
(-p1-, -p2-, -p3-, e.g. the ALPHABETS letters) are named from it. Other signs are labelled by source
(Live capture, WEBM, MOV, WIN MP4, Named MP4). The IX/POSS signs open with --processed-samples.

Examples (run from the SignSync project folder):

    python scripts/compare_landmarks.py --label FRIEND
    python scripts/compare_landmarks.py --label HELP --participants 1 3 --samples 3 7
    python scripts/compare_landmarks.py --label SORRY --sample-a 3 --sample-b 7 --sample-c 2
    python scripts/compare_landmarks.py --label FAMILY --label-c HELP --sample-a 2 --sample-b 5 --sample-c 3
    python scripts/compare_landmarks.py --label PLEASE --label-b SORRY --samples 1 1 1
    python .\scripts\compare_landmarks.py --label HELP --sample-a 6 --sample-b 6 --label-c FAMILY --sample-c 6
    python scripts/compare_landmarks.py --label HELP --id-c 015e578e-6e63-4f96-b204-97f66bfd4e4d
    python scripts/compare_landmarks.py --label SORRY --raw-frames
    python scripts/compare_landmarks.py --label WHICH --save-gif which-comparison.gif
    python scripts/compare_landmarks.py --label SORRY --samples 1 1 1
    python scripts/compare_landmarks.py --dataset-version v2 --participants 3 --id-c d63561e7 --raw-frames
    python scripts/compare_landmarks.py --dataset-version v5 --raw-frames --label STAY --samples 1 1 1
    python scripts/compare_landmarks.py --batches --label PERSON --raw-frames
    python scripts/compare_landmarks.py --batches --label STUDENT --samples 7
    python scripts/compare_landmarks.py --batches --label STUDENT --raw-frames --samples 1 1 1
    .\.venv-gru\Scripts\python.exe scripts/compare_landmarks.py --batches --label FAST
    python scripts/compare_landmarks.py --batches --label THANK_YOU --samples 3
    python scripts/compare_landmarks.py --batches --label MONDAY --raw-frames
    python scripts/compare_landmarks.py --batches --label DONT_KNOW --raw-frames
    python scripts/compare_landmarks.py --batches --label HARD_OF_HEARING --samples 1 2 3 4
    python scripts/compare_landmarks.py --batches --label KNOW --save-gif know-comparison.gif

Alphabet letters (SignSync Dataset/raw/processed-samples/ALPHABETS/<LETTER>, one archive per person):
    python scripts/compare_landmarks.py --batches --label A
    python scripts/compare_landmarks.py --batches --label R --samples 3 --raw-frames
    python scripts/compare_landmarks.py --list ALPHABETS
    python scripts/compare_landmarks.py --processed-samples --labels R U V --recording 1

Review the INDEXING / POSSESSIVES samples (SignSync Dataset/raw/processed-samples):
    python scripts/compare_landmarks.py --list INDEXING
    python scripts/compare_landmarks.py --list POSSESSIVES
    python scripts/compare_landmarks.py --processed-samples --labels IX-1 --samples 1
    python scripts/compare_landmarks.py --processed-samples --labels IX-1 IX-1pl --recording 1 --samples 3
    python scripts/compare_landmarks.py --processed-samples --labels POSS-2 --samples 5 12 --raw-frames

Controls:
    Space       pause/resume
    Left/Right step backward/forward and pause
    Shift+Left/Right jump ten display frames and pause
    Up/Down     increase/decrease playback speed
    Home/End    first/last display frame
    Escape      close the viewer
"""

from __future__ import annotations
from processed_paths import processed_artifact_path

import argparse
import json
from math import ceil
from pathlib import Path
import re
from time import perf_counter
from zipfile import BadZipFile, ZipFile

import matplotlib.pyplot as plt
import numpy as np
from matplotlib.animation import FuncAnimation, PillowWriter
from matplotlib.transforms import Bbox


DEFAULT_PLAYBACK_FPS = 120
DEFAULT_GIF_FPS = 60
DEFAULT_DISPLAY_FRAMES = 240
MAX_REFRESH_FPS = 120


HAND_CONNECTIONS = (
    (0, 1), (1, 2), (2, 3), (3, 4),
    (0, 5), (5, 6), (6, 7), (7, 8),
    (5, 9), (9, 10), (10, 11), (11, 12),
    (9, 13), (13, 14), (14, 15), (15, 16),
    (13, 17), (17, 18), (18, 19), (19, 20),
    (0, 17),
)

POSE_CONNECTIONS = (
    ("nose", "leftShoulder"),
    ("nose", "rightShoulder"),
    ("leftShoulder", "rightShoulder"),
    ("leftShoulder", "leftElbow"),
    ("leftElbow", "leftWrist"),
    ("rightShoulder", "rightElbow"),
    ("rightElbow", "rightWrist"),
    ("leftShoulder", "leftHip"),
    ("rightShoulder", "rightHip"),
    ("leftHip", "rightHip"),
)

def load_dataset(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as file:
        dataset = json.load(file)

    if dataset.get("schemaVersion") != 1:
        raise ValueError(f"{path.name}: expected schemaVersion 1")
    return dataset


def select_sequence(dataset: dict, label: str, sample_number: int) -> dict:
    matches = [
        sequence
        for sequence in dataset["sequences"]
        if sequence["label"] == label
    ]

    if not matches:
        raise ValueError(f"Label {label!r} was not found")
    if sample_number < 1 or sample_number > len(matches):
        raise ValueError(
            f"{label} has {len(matches)} samples; "
            f"choose --sample between 1 and {len(matches)}"
        )
    sequence = matches[sample_number - 1]
    if not sequence.get("frames"):
        raise ValueError(f"{sequence.get('id')}: no frames to display")
    return sequence


def aligned_frame_index(
    sequence: dict,
    display_index: int,
    display_frames: int,
) -> int:
    progress = display_index / (display_frames - 1)
    return round(progress * (len(sequence["frames"]) - 1))


def select_sequence_by_id(dataset: dict, sequence_id: str) -> tuple[dict, int]:
    """Resolve a full ID or unique prefix, returning its within-label sample number."""
    sequence_id = sequence_id.strip()
    if not sequence_id:
        raise ValueError("Sequence ID must not be empty")
    matches = [s for s in dataset["sequences"] if s["id"] == sequence_id]
    if not matches:
        matches = [s for s in dataset["sequences"] if s["id"].startswith(sequence_id)]
    if not matches:
        raise ValueError(f"Sequence ID {sequence_id!r} was not found in this participant's dataset")
    if len(matches) != 1:
        raise ValueError(f"Sequence ID {sequence_id!r} is ambiguous; use the full ID")
    sequence = matches[0]
    if not sequence.get("frames"):
        raise ValueError(f"{sequence['id']}: no frames to display")
    same_label = [s for s in dataset["sequences"] if s["label"] == sequence["label"]]
    number = next(i for i, s in enumerate(same_label, 1) if s["id"] == sequence["id"])
    return sequence, number


def landmark_xy(point: dict, mirror: bool) -> tuple[float, float]:
    x = float(point["x"])
    return (1.0 - x if mirror else x, float(point["y"]))


def landmark_arrays(sequence: dict, mirror: bool) -> dict[str, np.ndarray]:
    """Keep missing detections as NaN, never fill tracking gaps."""
    pose_names = tuple(dict.fromkeys(name for edge in POSE_CONNECTIONS for name in edge))
    arrays = {
        "leftHand": np.full((len(sequence["frames"]), 21, 2), np.nan),
        "rightHand": np.full((len(sequence["frames"]), 21, 2), np.nan),
        "pose": np.full((len(sequence["frames"]), len(pose_names), 2), np.nan),
    }
    for index, frame in enumerate(sequence["frames"]):
        raw = frame.get("raw") or {}
        for name in ("leftHand", "rightHand"):
            hand = raw.get(name)
            if hand:
                if len(hand) != 21:
                    raise ValueError(f"{sequence['id']}: expected 21 {name} landmarks")
                arrays[name][index] = [landmark_xy(point, mirror) for point in hand]
        for j, name in enumerate(pose_names):
            point = (raw.get("pose") or {}).get(name)
            if point:
                arrays["pose"][index, j] = landmark_xy(point, mirror)
    return arrays


def display_points(points: np.ndarray, progress: float, smooth: bool) -> np.ndarray:
    position = progress * (len(points) - 1)
    nearest = points[round(position)].copy()
    if not smooth:
        return nearest
    low, high = int(np.floor(position)), int(np.ceil(position))
    fraction = position - low
    valid = np.isfinite(points[low]).all(axis=1) & np.isfinite(points[high]).all(axis=1)
    # Interpolate only where both neighboring frames have a detected landmark.
    nearest[valid] = points[low, valid] * (1 - fraction) + points[high, valid] * fraction
    return nearest


def create_artists(axis):
    groups = {}
    pose_names = tuple(dict.fromkeys(name for edge in POSE_CONNECTIONS for name in edge))
    pose_edges = [(pose_names.index(a), pose_names.index(b)) for a, b in POSE_CONNECTIONS]
    for name, color, label, edges in (
        ("pose", "0.45", "Pose", pose_edges),
        ("leftHand", "tab:blue", "Left hand", HAND_CONNECTIONS),
        ("rightHand", "tab:orange", "Right hand", HAND_CONNECTIONS),
    ):
        lines, = axis.plot([], [], color=color, linewidth=1.5, alpha=0.85, solid_capstyle="butt")
        dots, = axis.plot([], [], color=color, marker="o", markersize=18 ** 0.5,
                          markeredgewidth=plt.rcParams["patch.linewidth"], linestyle="none", label=label, zorder=3)
        groups[name] = (lines, dots, np.asarray(edges))
    return groups


def presence_summary(sequence: dict) -> str:
    frames = sequence["frames"]
    left = sum(bool((frame.get("raw") or {}).get("leftHand")) for frame in frames)
    right = sum(bool((frame.get("raw") or {}).get("rightHand")) for frame in frames)
    pose = sum(bool((frame.get("raw") or {}).get("pose")) for frame in frames)
    total = len(frames)
    return (
        f"{total} frames | left {left / total:.0%} | "
        f"right {right / total:.0%} | pose {pose / total:.0%}"
    )


def maximize_window(canvas):
    if not canvas.required_interactive_framework or canvas.manager is None:
        return

    manager = canvas.manager
    window = getattr(manager, "window", None)
    for method in ("showMaximized", "Maximize"):
        maximize = getattr(window, method, None)
        if callable(maximize):
            maximize()
            return
    if hasattr(window, "wm_state"):
        from tkinter import TclError

        try:
            window.wm_state("zoomed")
            return
        except TclError:
            pass
    manager.full_screen_toggle()


def play_interactive(figure, artists, statuses, draw_frame, frame_count, fps):
    canvas = figure.canvas
    timer = canvas.new_timer()
    frame = start_frame = 0
    start_time = None
    next_status_update = 0.0
    plot_background = status_background = None
    plot_region = status_region = None
    artists = sorted(artists, key=lambda artist: artist.get_zorder())
    if canvas.supports_blit:
        for artist in (*artists, *statuses):
            artist.set_animated(True)

    def blit_region(region, background, animated):
        canvas.restore_region(background)
        renderer = canvas.get_renderer()
        for artist in animated:
            artist.draw(renderer)
        canvas.blit(region)

    def render(index, update_status=False):
        nonlocal frame, next_status_update
        frame = index
        now = perf_counter()
        update_status = update_status or now >= next_status_update
        if update_status:
            next_status_update = now + 0.2
        draw_frame(frame, fps, update_status)
        if plot_background is None:
            canvas.draw_idle()
        else:
            blit_region(plot_region, plot_background, artists)
            if update_status and status_background is not None:
                blit_region(status_region, status_background, statuses)

    def start():
        nonlocal start_frame, start_time
        start_frame = frame
        start_time = perf_counter()
        timer.interval = ceil(1000 * min(1.0, 1 / min(fps, MAX_REFRESH_FPS)))
        timer.start()

    def pause():
        nonlocal start_time
        timer.stop()
        start_time = None

    def tick():
        if start_time is None or not plt.fignum_exists(figure.number):
            pause()
            return
        # Select the frame due now and schedule against the next deadline.
        # Slow draws can skip frames without stretching the aligned loop.
        now = perf_counter()
        loop_elapsed = (now - start_time) % (frame_count / fps)
        steps = int(loop_elapsed * fps)
        index = (start_frame + steps) % frame_count
        if index != frame:
            render(index)
        next_frame_delay = (steps + 1) / fps - loop_elapsed
        remaining = max(next_frame_delay, 1 / MAX_REFRESH_FPS) - (perf_counter() - now)
        timer.interval = max(1, ceil(1000 * min(1.0, remaining)))

    def on_draw(event):
        nonlocal plot_background, plot_region, status_background, status_region
        if event.canvas.is_saving():
            # Saving can replace the renderer, especially with a different DPI.
            plot_background = status_background = None
            return
        if not canvas.supports_blit:
            return
        # A full redraw replaces the backgrounds after resizing or toolbar use.
        plot_region = Bbox.intersection(Bbox.union([axis.bbox for axis in figure.axes]).padded(1), figure.bbox)
        text_box = Bbox.union([status.get_window_extent(event.renderer) for status in statuses]).padded(2)
        # Leave room for counters with additional digits in later frames.
        status_region = Bbox.intersection(Bbox.from_extents(0, text_box.y0, figure.bbox.x1, text_box.y1), figure.bbox)
        plot_background = canvas.copy_from_bbox(plot_region) if plot_region is not None else None
        status_background = canvas.copy_from_bbox(status_region) if status_region is not None else None
        for artist in (*artists, *statuses):
            artist.draw(event.renderer)

    def on_resize(event):
        nonlocal plot_background, status_background
        plot_background = status_background = None

    def on_key(event):
        nonlocal fps
        if event.key == " ":
            if start_time is None:
                start()
            else:
                pause()
                render(frame, update_status=True)
        elif event.key in ("left", "right", "shift+left", "shift+right", "home", "end"):
            pause()
            if event.key in ("home", "end"):
                index = 0 if event.key == "home" else frame_count - 1
            else:
                step = (10 if event.key.startswith("shift+") else 1) * (-1 if event.key.endswith("left") else 1)
                index = (frame + step) % frame_count
            render(index, update_status=True)
        elif event.key in ("up", "down"):
            fps = min(MAX_REFRESH_FPS, max(1.0, fps * (1.25 if event.key == "up" else 0.8)))
            render(frame, update_status=True)
            if start_time is not None:
                start()
        elif event.key == "escape":
            pause()
            plt.close(figure)

    timer.add_callback(tick)
    canvas.mpl_connect("draw_event", on_draw)
    canvas.mpl_connect("resize_event", on_resize)
    canvas.mpl_connect("key_press_event", on_key)
    canvas.mpl_connect("close_event", lambda event: pause())
    draw_frame(0, fps, True)
    maximize_window(canvas)
    canvas.draw_idle()
    start()
    plt.show()


BATCH_INTAKE_PARTS = ("experiments", "samples_75_signs_batch_expansion_v1", "intake.json")


def batch_folders(dataset_root):
    """Map each sign to its archive folder(s): processed-samples/<category>/<SIGN>/*.zip.

    Covers every sign filed under a category folder (the full 74-sign vocabulary, PARENTS,
    and the alphabet, number, IX and POSS folders), not only the 32-sign intake list.
    """
    root = dataset_root.joinpath(*PROCESSED_SAMPLES_PARTS)
    folders = {}
    for archive in root.glob("*/*/*.zip"):
        label = archive.parent.name.strip().upper().replace(" ", "_")
        folders.setdefault(label, set()).add(archive.parent)
    return folders


NEW26_INTAKE_PARTS = ("experiments", "samples_26_signs_new_v1", "intake.json")
NEW26_PARTICIPANTS = {"P1": "P1 owner", "P2": "P2 Joem", "P3": "P3 Almari", "P4": "P4 reference MOV"}


def new26_persons(dataset_root):
    """Take id -> person (P1-P4) for the 26 signs of the 100-sign expansion (owner-confirmed)."""
    try:
        clips = json.loads(dataset_root.joinpath(*NEW26_INTAKE_PARTS).read_text(encoding="utf-8"))["clips"]
    except (OSError, KeyError, ValueError):
        return {}
    return {clip["sequence_id"]: clip["person"] for clip in clips}


def new26_participant(sequences, persons):
    found = {persons.get(take.get("id")) for take in sequences} - {None}
    if len(found) == 1:
        return NEW26_PARTICIPANTS.get(*found, *found)
    return " + ".join(sorted(found)) + " (mixed batch)" if found else "Unassigned (not in intake)"


def intake_labels(dataset_root):
    """Signs of the 32-sign batch expansion, whose batch sources map to participants P1-P4."""
    try:
        rows = json.loads(dataset_root.joinpath(*BATCH_INTAKE_PARTS).read_text(encoding="utf-8"))["samples"]
    except (OSError, KeyError, ValueError):
        return set()
    return {row["label"] for row in rows}


def archive_takes(archive, label):
    with ZipFile(archive) as bundle:
        return [
            sequence
            for member in sorted(bundle.namelist()) if member.lower().endswith(".json")
            for sequence in json.loads(bundle.read(member))["sequences"]
            if sequence["label"] == label
        ]


def take_source(take):
    filename = Path((take.get("videoImport") or {}).get("filename", ""))
    if not filename.name:
        return "Live capture"
    if filename.suffix.lower() == ".mp4":
        return "WIN MP4" if filename.name.upper().startswith("WIN_") else "Named MP4"
    return filename.suffix.lower()


def source_description(sources):
    """Neutral source label for signs outside the 32-sign intake (no participant inference)."""
    names = {".webm": "WEBM", ".mov": "MOV"}
    return " + ".join(names.get(source, source) for source in sorted(sources)) or "Unknown source"


def batch_participant(archive, sources):
    if sources == {"Named MP4"}:
        if archive.name == "signsync-dataset-fast-20x-2026-11-14_20-56-07-samples.zip":
            return "P2 Joem"
        if archive.name == "signsync-dataset-fast-20x-2026-11-15_02-49-30-samples.zip":
            return "P3 Almari"
    if sources == {".webm"}:
        return "P1"
    if sources == {".mov"}:
        return "P4"
    if archive.name == "signsync-dataset-student-20x-2026-11-14_18-43-50-samples.zip" and sources == {"WIN MP4"}:
        return "P2 Joem"
    if sources == {"WIN MP4"}:
        return "P2 Joem (inferred)"
    if sources == {"Named MP4"}:
        return "P3 Almari (inferred)"
    if sources == {"WIN MP4", "Named MP4"}:
        return "Mixed MP4"
    return "Unassigned"


ARCHIVE_PERSON = re.compile(r"-p(?P<number>[1-4])(?:-[a-z]+)?-samples\.zip$", re.IGNORECASE)


def filename_participant(archive):
    """Person named in the archive file name (e.g. ...-p2-live-samples.zip, the ALPHABETS letters), or None."""
    match = ARCHIVE_PERSON.search(archive.name)
    return NEW26_PARTICIPANTS[f"P{match['number']}"] if match else None


def batch_panels(dataset_root, label, samples):
    label = label.strip().upper().replace(" ", "_")
    all_folders = batch_folders(dataset_root)
    folders = all_folders.get(label, ())
    archives = sorted(path for folder in folders for path in folder.glob("*.zip"))
    if not archives:
        raise ValueError(f"No batch archives found for {label!r} in processed-samples. "
                         f"Available signs: {' '.join(sorted(all_folders))}")
    infer_participants = label in intake_labels(dataset_root)
    persons = {} if infer_participants else new26_persons(dataset_root)
    numbers = samples or [1]
    if len(numbers) == 1:
        numbers = numbers * len(archives)
    if len(numbers) != len(archives):
        raise ValueError(f"Provide one --samples number for all batches or one for each of the {len(archives)} batches")

    batches = []
    slots = {"P1": 1, "P2": 2, "P3": 3, "Mixed": 3, "P4": 4}
    for index, archive in enumerate(archives, 1):
        try:
            sequences = archive_takes(archive, label)
        except (KeyError, BadZipFile, OSError, ValueError) as error:
            raise ValueError(f"{archive.name}: {error}") from error
        sources = {take_source(take) for take in sequences}
        if filename_participant(archive):
            source = filename_participant(archive)
            slot = slots[source.split()[0]]
        elif infer_participants:
            source = batch_participant(archive, sources)
            slot = slots.get(source.split()[0], 5)
        elif any(take.get("id") in persons for take in sequences):
            source = new26_participant(sequences, persons)
            slot = slots.get(source.split()[0], 5)
        else:
            source, slot = source_description(sources), 0
        batches.append((slot, index, archive, source, sequences))
    batches.sort(key=lambda batch: (batch[0], batch[1]))

    panels = []
    for (_, index, archive, source, sequences), number in zip(batches, numbers):
        try:
            sequence = select_sequence({"sequences": sequences}, label, number)
            if not any(any((frame.get("raw") or {}).get(group) for group in ("pose", "leftHand", "rightHand"))
                       for frame in sequence["frames"]):
                raise ValueError(f"sample {number} contains no raw landmarks")
        except ValueError as error:
            raise ValueError(f"{archive.name}: {error}") from error
        if source == "Mixed MP4":
            source = ("P3 Almari (inferred, mixed batch)" if take_source(sequence) == "Named MP4"
                      else "Unassigned (mixed batch)")
        elif not infer_participants and "+" in source:
            source = f"{source_description({take_source(sequence)})} (mixed batch)"
        heading = f"{source} | Batch {index:02d} | {label} | sample {number}/{len(sequences)}"
        panels.append((heading, archive.name, sequence))
    return panels


PROCESSED_SAMPLES_PARTS = ("raw", "processed-samples")
MAX_REVIEW_PANELS = 4
ARCHIVE_NAME = re.compile(
    r"signsync-dataset-(?P<label>.+)-\d+x-(?P<date>\d{4}-\d{2}-\d{2})_(?P<time>\d{2}-\d{2}-\d{2})"
    r"(?:-p(?P<person>[1-4])(?:-[a-z]+)?)?-samples\.zip",
    re.IGNORECASE,
)


def normalize_sample_label(label: str) -> str:
    return re.sub(r"[\s_]+", "-", label.strip()).casefold()


def processed_sample_archives(dataset_root: Path) -> dict[str, list[Path]]:
    """Map each label to its sample archives (oldest recording first)."""
    root = dataset_root.joinpath(*PROCESSED_SAMPLES_PARTS)
    if not root.is_dir():
        raise ValueError(f"Processed samples folder was not found: {root}")
    found: dict[str, list[tuple[str, Path]]] = {}
    for archive in root.rglob("*-samples.zip"):
        match = ARCHIVE_NAME.fullmatch(archive.name)
        if match:
            stamp = f"{match['date']}_{match['time']}"
            found.setdefault(normalize_sample_label(match["label"]), []).append((stamp, archive))
    return {label: [path for _, path in sorted(items)] for label, items in found.items()}


def list_processed_samples(dataset_root: Path, folder: str = "") -> None:
    root = dataset_root.joinpath(*PROCESSED_SAMPLES_PARTS)
    rows = []
    for label, archives in processed_sample_archives(dataset_root).items():
        group = archives[0].relative_to(root).parts[0]
        if folder.casefold() not in group.casefold():
            continue
        for number, archive in enumerate(archives, 1):
            with ZipFile(archive) as bundle:
                takes = sum(name.lower().endswith(".json") for name in bundle.namelist())
            match = ARCHIVE_NAME.fullmatch(archive.name)
            when = f"{match['date']} {match['time'].replace('-', ':')}" if match else "unknown time"
            rows.append((group, label, number, len(archives), when, takes))
    print(f"{'Folder':<28} {'Label':<14} Recording  Recorded             Takes")
    for group, label, number, total, when, takes in sorted(rows):
        print(f"{group:<28} {label:<14} {number}/{total:<8} {when:<20} {takes}")
    print("\nReview with: python scripts/compare_landmarks.py --processed-samples --labels IX-1 IX-1pl --samples 1")


def processed_sample_panels(dataset_root, labels, samples, recording):
    archives_by_label = processed_sample_archives(dataset_root)
    selected = []
    for raw_label in labels:
        key = normalize_sample_label(raw_label)
        archives = archives_by_label.get(key)
        if not archives:
            raise ValueError(f"No processed-sample archives found for {raw_label!r}; run with --list to see the available labels")
        if recording is not None and not 1 <= recording <= len(archives):
            raise ValueError(f"{raw_label} has {len(archives)} recordings; choose --recording between 1 and {len(archives)}")
        for number, archive in enumerate(archives, 1):
            if recording in (None, number):
                selected.append((key, number, len(archives), archive))
    if len(selected) > MAX_REVIEW_PANELS:
        raise ValueError(
            f"{len(selected)} panels selected; at most {MAX_REVIEW_PANELS} fit on screen. "
            "Pick fewer labels or choose one recording with --recording"
        )
    numbers = samples or [1]
    if len(numbers) == 1:
        numbers = numbers * len(selected)
    if len(numbers) != len(selected):
        raise ValueError(f"Provide one --samples number for all panels or one for each of the {len(selected)} panels")

    panels = []
    for (key, recording_number, total, archive), number in zip(selected, numbers):
        try:
            with ZipFile(archive) as bundle:
                takes = [
                    sequence
                    for member in sorted(bundle.namelist()) if member.lower().endswith(".json")
                    for sequence in json.loads(bundle.read(member))["sequences"]
                    if normalize_sample_label(sequence["label"]) == key
                ]
            if not takes:
                raise ValueError("no takes with this label")
            sequence = select_sequence({"sequences": takes}, takes[0]["label"], number)
            if not any(any((frame.get("raw") or {}).get(group) for group in ("pose", "leftHand", "rightHand"))
                       for frame in sequence["frames"]):
                raise ValueError(f"sample {number} contains no raw landmarks")
        except (KeyError, BadZipFile, OSError, ValueError) as error:
            raise ValueError(f"{archive.name}: {error}") from error
        match = ARCHIVE_NAME.fullmatch(archive.name)
        when = f" {match['date']} {match['time'][:5].replace('-', ':')}" if match else ""
        person = f" | P{match['person']}" if match and match['person'] else ""
        heading = f"{takes[0]['label']} | Recording {recording_number}/{total}{when}{person} | sample {number}/{len(takes)}"
        panels.append((heading, archive.name, sequence))
    return panels


def participant_panels(parser, arguments, dataset_folder):
    if arguments.dataset_version != "baseline" and not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]*", arguments.dataset_version):
        parser.error("--dataset-version must be baseline or a simple version suffix such as v2")
    if len(set(arguments.participants)) != len(arguments.participants):
        parser.error("Choose each participant only once")
    if arguments.samples is not None and len(arguments.samples) != len(arguments.participants):
        parser.error("Provide one --samples number per selected participant")
    defaults = {1: arguments.sample_a, 2: arguments.sample_b, 3: arguments.sample_c}
    samples = arguments.samples or [defaults[p] for p in arguments.participants]
    participant_labels = {
        participant: (getattr(arguments, f"label_{letter}") or arguments.label).strip().upper().replace(" ", "_")
        for letter, participant in zip("abc", (1, 2, 3))
    }
    panels = []
    for letter, participant in zip("abc", (1, 2, 3)):
        if getattr(arguments, f"id_{letter}") is not None and participant not in arguments.participants:
            parser.error(f"--id-{letter} requires participant {participant} in --participants")
    for participant, sample in zip(arguments.participants, samples):
        label = participant_labels[participant]
        suffix = "" if arguments.dataset_version == "baseline" else f"-{arguments.dataset_version}"
        path = processed_artifact_path(dataset_folder, f"participant_{participant:02d}-dataset{suffix}.json")
        if not path.is_file():
            parser.error(f"Participant {participant:02d} dataset was not found: {path}")
        dataset = load_dataset(path)
        sequence_id = getattr(arguments, f"id_{'abc'[participant - 1]}")
        try:
            if sequence_id is not None:
                sequence, sample = select_sequence_by_id(dataset, sequence_id)
                label = sequence["label"]
            else:
                sequence = select_sequence(dataset, label, sample)
        except ValueError as error:
            parser.error(f"Participant {participant:02d}: {error}")
        panels.append((f"Participant {participant:02d} | {label} | sample {sample}", path.name, sequence))
    return panels


def main() -> None:
    # The dataset sits beside the SignSync folder; walk up so this also works from a worktree.
    dataset_root = next((parent / "SignSync Dataset" for parent in Path(__file__).resolve().parents
                         if (parent / "SignSync Dataset").is_dir()),
                        Path(__file__).resolve().parent.parent.parent / "SignSync Dataset")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--batches", action="store_true", help="Compare all batch archives for any sign of the 100-sign vocabulary; P1-P4 named for the 32 batch-expansion and 26 newest signs (processed-samples/<category>/<SIGN>)")
    parser.add_argument("--processed-samples", action="store_true", help="Review takes from SignSync Dataset/raw/processed-samples (e.g. INDEXING, POSSESSIVES); one panel per recording of each label in --labels")
    parser.add_argument("--labels", nargs="+", help="Labels to review with --processed-samples, e.g. IX-1 IX-1pl POSS-2")
    parser.add_argument("--recording", type=int, help="With --processed-samples, show only this recording (1 = oldest) of each label")
    parser.add_argument("--list", nargs="?", const="", metavar="FOLDER", help="List labels, recordings and take counts in processed-samples (optionally only folders matching FOLDER, e.g. INDEXING), then exit")
    parser.add_argument("--dataset-version", default="baseline", help="Participant dataset version: baseline (default) or a saved suffix such as v2")
    parser.add_argument("--label", default="FRIEND", help="Sign to compare; --label-a/b/c override it in participant mode")
    parser.add_argument("--participants", nargs="+", type=int, choices=(1, 2, 3), default=[1, 2, 3], help="Participants in display order (default: 1 2 3)")
    parser.add_argument("--samples", nargs="+", type=int, help="One number per participant; in batch mode, one for all batches or one per displayed panel in P1–P4 order")
    for letter, participant in zip("abc", (1, 2, 3)):
        parser.add_argument(f"--sample-{letter}", f"--samples-{letter}", type=int, default=1, help=f"Participant {participant:02d} sample number within its selected sign")
        parser.add_argument(f"--label-{letter}", help=f"Sign for Participant {participant:02d} (overrides --label)")
        parser.add_argument(f"--id-{letter}", help=f"Full sequence ID or unique prefix for Participant {participant:02d}; overrides its label and sample number")
    parser.add_argument("--fps", type=float, help=f"Frames per second (default: {DEFAULT_PLAYBACK_FPS} for the viewer, {DEFAULT_GIF_FPS} for GIF export)")
    parser.add_argument("--display-frames", type=int, default=DEFAULT_DISPLAY_FRAMES, help="Frames per aligned loop (default: %(default)s)")
    parser.add_argument("--raw-frames", action="store_true", help="Show nearest recorded frames without interpolation")
    parser.add_argument("--mirror", action="store_true")
    parser.add_argument("--save-gif", type=Path)
    arguments = parser.parse_args()
    if arguments.fps is None:
        arguments.fps = DEFAULT_GIF_FPS if arguments.save_gif else DEFAULT_PLAYBACK_FPS
    if arguments.display_frames < 2:
        parser.error("--display-frames must be at least 2")
    if not np.isfinite(arguments.fps) or arguments.fps <= 0:
        parser.error("--fps must be a positive finite number")
    if arguments.list is not None:
        try:
            list_processed_samples(dataset_root, arguments.list)
        except (OSError, ValueError, BadZipFile) as error:
            parser.error(str(error))
        return
    if arguments.batches and arguments.processed_samples:
        parser.error("Choose either --batches or --processed-samples, not both")
    if arguments.batches:
        try:
            panels = batch_panels(dataset_root, arguments.label, arguments.samples)
        except (OSError, ValueError) as error:
            parser.error(str(error))
    elif arguments.processed_samples:
        if not arguments.labels:
            parser.error("--processed-samples needs --labels, e.g. --labels IX-1 IX-1pl (run with --list to see them)")
        try:
            panels = processed_sample_panels(dataset_root, arguments.labels, arguments.samples, arguments.recording)
        except (OSError, ValueError) as error:
            parser.error(str(error))
    else:
        panels = participant_panels(parser, arguments, dataset_root / "processed")
    sequences = []
    for heading, filename, sequence in panels:
        sequences.append(sequence)
        print(f"{heading} | {filename}")
        print(f"  Sequence ID: {sequence['id']}")
        print(f"  {presence_summary(sequence)}")

    arrays = [landmark_arrays(s, arguments.mirror) for s in sequences]
    points = np.concatenate([v.reshape(-1, 2) for a in arrays for v in a.values()])
    points = points[np.isfinite(points).all(axis=1)]
    if not len(points):
        parser.error("Selected samples contain no visible landmarks")
    minimum, maximum = points.min(axis=0), points.max(axis=0)
    padding = np.maximum(maximum - minimum, 0.1) * 0.08
    minimum, maximum = minimum - padding, maximum + padding
    count = len(sequences)
    figure, grid = plt.subplots(1, count, figsize=(6 * count, 7), sharex=True, sharey=True, squeeze=False)
    axes = grid[0]
    mode = "Recorded frames" if arguments.raw_frames else "Interpolated playback (display only)"
    compared_labels = " / ".join(dict.fromkeys(sequence["label"] for sequence in sequences))
    source_name = ("Batch archives" if arguments.batches
                   else "Processed samples" if arguments.processed_samples else arguments.dataset_version)
    title = f"{compared_labels}: normalized-time comparison | {mode} | {source_name}"
    if not arguments.save_gif:
        title += f" | {MAX_REFRESH_FPS} FPS refresh limit"
    figure.suptitle(title)
    figure.text(0.5, 0.025, "Space: pause/play | Left/Right: step | Shift+Left/Right: jump 10 | Up/Down: speed | Home/End: endpoints | Esc: close", ha="center", fontsize=9)
    figure.subplots_adjust(top=0.82, bottom=0.13, wspace=0.15)
    groups = []
    statuses = []
    for axis, (heading, _, sequence) in zip(axes, panels):
        axis.set_xlim(minimum[0], maximum[0])
        axis.set_ylim(maximum[1], minimum[1])
        axis.set_aspect("equal", adjustable="box")
        title = f"{heading}\nID: {sequence['id']}"
        if arguments.batches or arguments.processed_samples:
            filename = (sequence.get("videoImport") or {}).get("filename") or "Source filename unavailable"
            title = f"{heading}\n{filename}\nID: {sequence['id']}"
        axis.set_title(title, fontsize=9, pad=24)
        axis.set_xlabel("Camera x")
        axis.grid(alpha=0.15)
        groups.append(create_artists(axis))
        statuses.append(axis.annotate("", (0.02, 1), xycoords="axes fraction", xytext=(0, 4),
                                      textcoords="offset points", va="bottom", fontsize=9))
    axes[0].set_ylabel("Camera y")
    handles, labels = axes[-1].get_legend_handles_labels()
    figure.legend(handles, labels, loc="upper center", bbox_to_anchor=(0.5, 0.945), ncols=3)
    cache = []
    for data, group in zip(arrays, groups):
        display_data = {}
        for key, (_, _, edges) in group.items():
            xy = np.stack([display_points(data[key], i / (arguments.display_frames - 1), not arguments.raw_frames)
                           for i in range(arguments.display_frames)])
            xy[~np.isfinite(xy).all(axis=2)] = np.nan
            # A NaN separates each bone so one path can draw every segment.
            segments = np.full((arguments.display_frames, len(edges), 3, 2), np.nan)
            segments[:, :, :2] = xy[:, edges]
            display_data[key] = (xy, segments.reshape(arguments.display_frames, -1, 2))
        cache.append(display_data)

    def draw(index, fps, update_status):
        progress = index / (arguments.display_frames - 1)
        for sequence, data, group, status in zip(sequences, cache, groups, statuses):
            for key, (lines, dots, _) in group.items():
                xy, segments = data[key]
                lines.set_data(*segments[index].T)
                dots.set_data(*xy[index].T)
            if update_status:
                source = aligned_frame_index(sequence, index, arguments.display_frames) + 1
                status.set_text(f"Source frame ~{source}/{len(sequence['frames'])} | {progress:.0%} | {fps:g} FPS target")

    if arguments.save_gif:
        output = arguments.save_gif.resolve()
        output.parent.mkdir(parents=True, exist_ok=True)
        animation = FuncAnimation(
            figure, lambda index: draw(index, arguments.fps, True),
            frames=range(arguments.display_frames), cache_frame_data=False,
        )
        animation.save(output, writer=PillowWriter(fps=arguments.fps))
        plt.close(figure)
        print("Saved:", output)
    else:
        artists = [artist for group in groups for lines, dots, _ in group.values() for artist in (lines, dots)]
        play_interactive(figure, artists, statuses, draw, arguments.display_frames, arguments.fps)


if __name__ == "__main__":
    main()

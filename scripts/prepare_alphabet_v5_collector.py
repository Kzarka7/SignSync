"""Build alphabet-v5 from the 26 x 60 collector samples in raw/processed-samples/ALPHABETS.

Each letter folder holds three 20-sample batch zips (P1 WEBM, P2 MP4, P3 WIN_ or
live-webcam batches). Static letters keep one stable observed frame. J/Z keep a
40-frame hand sequence. Every batch is split 12/3/5 (60/15/25). Writes the
unscaled package and a frozen prepared copy. Does not train.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import random
import shutil
from zipfile import ZipFile

import numpy as np

from prepare_alphabet_video_replacements import representative_frame
from sample_pipeline import canonical, raw_groups
from train_alphabet import digest, load_prepared, prepare_dataset, write

LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
TEMPORAL = 'JZ'
PER_LETTER, PER_BATCH, SPLIT = 60, 20, (('training', 12), ('validation', 3), ('test', 5))
SIGNER_TAGS = {'-p1-webm-': 'P1', '-p2-': 'P2', '-p3-win-': 'P3'}


def hand_input(frames):
    """Copied from alphabet-v2-j460 so J/Z inputs match earlier packages."""
    vectors = np.asarray([f['features'] for f in frames], dtype=np.float64)
    values = np.zeros((len(vectors), 128))
    for source, target in ((36, 0), (100, 64)):
        points = vectors[:, source + 1:source + 64].reshape((-1, 21, 3))
        scale = np.linalg.norm(points[:, 9] - points[:, 0], axis=1)
        valid = (vectors[:, source] == 1) & (scale > 1e-6)
        values[valid, target] = 1
        values[valid, target + 1:target + 64] = ((points[valid] - points[valid, :1]) / scale[valid, None, None]).reshape((-1, 63))
    positions = np.linspace(0, len(values) - 1, 40)
    result = np.stack([np.interp(positions, np.arange(len(values)), values[:, i]) for i in range(128)], axis=1)
    for target in (0, 64):
        result[result[:, target] < .999999, target:target + 64] = 0
    return result.astype(np.float32)


def signer_of(name):
    return next((tag for key, tag in SIGNER_TAGS.items() if key in name), None)


def check_temporal(frames):
    vectors = np.asarray([f['features'] for f in frames], dtype=float)
    times = np.asarray([f['timestamp'] for f in frames])
    assert len(frames) >= 8 and np.isfinite(vectors).all() and np.isfinite(times).all()
    assert (np.diff(times) > 0).all() and times[-1] - times[0] >= 400
    assert np.isin(vectors[:, [36, 100]], [0, 1]).all()
    assert np.mean([f['valid'] for f in frames]) >= .8
    assert np.mean(vectors[:, [36, 100]].max(axis=1)) >= .5
    return 'left' if vectors[:, 36].sum() > vectors[:, 100].sum() else 'right'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--samples', type=Path, required=True, help='raw/processed-samples/ALPHABETS')
    parser.add_argument('--schema-base', type=Path, required=True, help='alphabet-v4 package for schema files')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--seed', type=int, default=43)
    args = parser.parse_args()
    samples, base, output = (p.resolve() for p in (args.samples, args.schema_base, args.output))
    if output.exists():
        raise FileExistsError(output)
    schema = json.loads((base / 'temporal-jz/collector_feature_schema.json').read_bytes())
    rng = random.Random(args.seed)
    static_rows, static_x, temporal_rows, geometry, hands = [], [], [], [], []
    archives, splits, failures = {}, {name: [] for name, _ in SPLIT}, []
    for label in LETTERS:
        zips = sorted((samples / label).glob('*.zip'))
        assert len(zips) == 3, (label, [z.name for z in zips])
        for path in zips:
            archives[str(path)] = digest(path)
            batch_ids = []
            with ZipFile(path) as archive:
                members = [m for m in archive.infolist() if not m.is_dir()]
                assert len(members) == PER_BATCH and all(m.filename.endswith('.json') for m in members), path
                for member in members:
                    payload = archive.read(member)
                    doc = json.loads(payload)
                    sequence, = doc['sequences']
                    assert doc['schemaVersion'] == doc['sequenceCount'] == 1 and doc['featureSchema'] == schema
                    assert doc['labels'] == [label] and sequence['label'] == label
                    frames = sequence['frames']
                    assert len(frames) == sequence['frameCount']
                    source = sequence.get('videoImport')
                    if source:
                        review = source['review']
                        assert review['label'] == label and source['reviewedAt']
                        assert review['completeSign'] and review['qualityFindingsAccepted']
                        assert source['quality']['result'] in ('Pass', 'Review')
                    content = [{k: f[k] for k in ('timestamp', 'features', 'valid')} for f in frames]
                    sid = sequence['id']
                    common = dict(label=label, source_kind='video', capture_kind='video-import' if source else 'live-camera',
                                  source_archive=str(path), archive_sha256=archives[str(path)], member=member.filename,
                                  sample_sha256=hashlib.sha256(payload).hexdigest(),
                                  content_sha256=hashlib.sha256(canonical(content)).hexdigest(),
                                  source_recording=source['fingerprint'] if source else 'live:' + sid,
                                  source_filename=source['filename'] if source else None,
                                  signer_id=signer_of(path.name), session_id=None, collection_batch=path.stem,
                                  created_at=sequence['createdAt'], reviewed_at=source['reviewedAt'] if source else None,
                                  collector_quality=source['quality']['result'] if source else None,
                                  frame_count=len(frames))
                    try:
                        if label in TEMPORAL:
                            hand = check_temporal(frames)
                            temporal_rows.append(dict(sequence_id=sid, **common, dominant_tracked_hand=hand,
                                                      timestamps='original collector timestamps'))
                            geometry.append(np.concatenate(raw_groups(sequence, schema['order']), axis=1).astype(np.float32))
                            hands.append(hand_input(frames))
                        else:
                            index, values, variation = representative_frame(frames)
                            static_rows.append(dict(id=sid, kind='static', included=True, **common,
                                                    selected_frame_index=int(index),
                                                    selected_timestamp_ms=frames[index]['timestamp'],
                                                    local_handshape_rms=variation))
                            static_x.append(values)
                    except (AssertionError, ValueError) as error:
                        failures.append(dict(label=label, archive=path.name, id=sid, error=repr(error)))
                        continue
                    batch_ids.append(sid)
            if failures:
                continue
            rng.shuffle(batch_ids)
            start = 0
            for name, count in SPLIT:
                splits[name].extend(batch_ids[start:start + count])
                start += count
        print('Verified', label, flush=True)
    if failures:
        raise SystemExit('Samples failed technical checks:\n' + json.dumps(failures, indent=2))
    all_rows = static_rows + temporal_rows
    identities = {'id': [r.get('id') or r['sequence_id'] for r in all_rows]}
    identities.update({f: [r[f] for r in all_rows] for f in ('content_sha256', 'source_recording')})
    for field, values in identities.items():
        duplicates = [v for v, n in Counter(values).items() if n > 1]
        assert all(values) and not duplicates, (field, duplicates[:5])
    counts = Counter(r['label'] for r in static_rows + temporal_rows)
    assert counts == {l: PER_LETTER for l in LETTERS}, counts
    split_of = {sid: name for name, ids in splits.items() for sid in ids}
    for row in static_rows:
        row['split'] = split_of[row['id']]
    for row in temporal_rows:
        row['split'] = split_of[row['sequence_id']]

    (output / 'static-24').mkdir(parents=True)
    (output / 'temporal-jz').mkdir()
    for name in ('static-24/feature_schema.json', 'static-24/labels.json', 'temporal-jz/feature_schema.json',
                 'temporal-jz/collector_feature_schema.json'):
        shutil.copy2(base / name, output / name)
    static_labels = json.loads((base / 'static-24/labels.json').read_bytes())
    static_labels = static_labels['labels'] if isinstance(static_labels, dict) else static_labels
    assert ''.join(static_labels) == ''.join(l for l in LETTERS if l not in TEMPORAL), static_labels
    np.savez_compressed(output / 'static-24/raw_static_features.npz', X=np.stack(static_x),
                        y=np.asarray([static_labels.index(r['label']) for r in static_rows]),
                        sample_ids=np.asarray([r['id'] for r in static_rows]), labels=np.asarray(static_labels))
    (output / 'static-24/manifest.jsonl').write_text(''.join(json.dumps(r, allow_nan=False) + '\n' for r in static_rows), encoding='utf-8')
    np.savez_compressed(output / 'temporal-jz/raw_sequences.npz', X_geometry=np.stack(geometry), X_hand=np.stack(hands),
                        y=np.asarray([TEMPORAL.index(r['label']) for r in temporal_rows]),
                        sample_ids=np.asarray([r['sequence_id'] for r in temporal_rows]), labels=np.asarray(list(TEMPORAL)))
    (output / 'temporal-jz/manifest.jsonl').write_text(''.join(json.dumps(r, allow_nan=False) + '\n' for r in temporal_rows), encoding='utf-8')
    write(output / 'temporal-jz/archive_checksums.json', archives)
    write(output / 'labels.json', {l: i for i, l in enumerate(LETTERS)})
    write(output / 'split_assignments.json',
          dict(method='each 20-sample batch zip split 12/3/5 (60/15/25) by shuffled clip', keepVideoBatchesTogether=False,
               assignmentSeed=args.seed, sequenceIds=splits))
    rows = static_rows + temporal_rows
    write(output / 'dataset_receipt.json', dict(
        source=str(samples), schemaBase=str(base), counts=dict(sorted(counts.items())), total=len(rows),
        splitCounts={k: len(v) for k, v in splits.items()},
        signerCounts=dict(Counter(r['signer_id'] or 'unknown-live' for r in rows)),
        captureKinds=dict(Counter(r['capture_kind'] for r in rows)),
        collectorReviewWarnings=dict(Counter(r['label'] for r in rows if r['collector_quality'] == 'Review')),
        frameSelection='Static letters: lowest local landmark variation frame in the central 60% (representative_frame). J/Z: full sequence resampled to 40 frames.',
        limitations=['All previous image samples are excluded; every letter now comes from 60 collector clips.',
                     'Live-webcam batches carry no signer id, source filename or collector review; their signer is unknown.',
                     'Each batch contributes to every split, so this is not an unseen-signer evaluation.',
                     'Static letters use one frame; J/Z use 40-frame sequences, so modality correlates with label.']))
    shutil.copy2(__file__, output / Path(__file__).name)
    write(output / 'artifact_checksums.json',
          {p.relative_to(output).as_posix(): digest(p) for p in output.rglob('*') if p.is_file()})
    prepare_dataset(output, output / 'frozen', seed=args.seed)
    load_prepared(output / 'frozen')
    print('Prepared', output, {k: len(v) for k, v in splits.items()}, flush=True)


if __name__ == '__main__':
    main()

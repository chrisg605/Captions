"""Finds the scene changes in a video and prints them as JSON.

PySceneDetect finds hard cuts. It misses most soft transitions, so a second pass looks for
dissolves, fades and wipes. Used by scenes.mjs: python3 detect_scenes.py video.mp4
"""
import json
import sys
from collections import deque

try:
    import cv2
    import numpy as np
    import scenedetect
    from scenedetect import AdaptiveDetector, SceneManager, open_video
except ImportError as err:
    print(err, file=sys.stderr)
    sys.exit(3)  # tells scenes.mjs the packages aren't installed


def find_cuts(path, fps):
    manager = SceneManager()
    manager.add_detector(AdaptiveDetector(min_scene_len=max(2, round(fps / 5))))
    manager.detect_scenes(open_video(path))
    return [start.frame_num for start, _ in manager.get_scene_list(start_in_scene=True)][1:]


def classify(a, m, b):
    """Is the middle frame a mix of the frames either side of it?"""
    changed = np.abs(b - a).mean(axis=2) > 25
    if changed.mean() < 0.45:  # captions, overlays and most motion only change part of the picture
        return None
    step, part = b[changed] - a[changed], m[changed] - a[changed]
    size = np.abs(step).mean()
    alpha = (part * step).sum() / (step * step).sum()
    if 0.1 < alpha < 0.9 and np.abs(part - alpha * step).mean() < 0.15 * size:
        return "dissolve"
    # a wipe: each pixel is old or new, and one straight line separates the two
    to_a, to_b = np.abs(m - a).mean(axis=2), np.abs(m - b).mean(axis=2)
    if np.minimum(to_a, to_b)[changed].mean() > 0.1 * size:
        return None
    new = (to_b < to_a) & changed
    if not 0.15 < new.sum() / changed.sum() < 0.85:
        return None
    for axis in (0, 1):
        new_before = np.concatenate([[0], np.cumsum(new.sum(axis=axis))])
        all_before = np.concatenate([[0], np.cumsum(changed.sum(axis=axis))])
        right = (all_before - new_before) + (new_before[-1] - new_before)
        best = max(right.max(), (changed.sum() - right).max())
        if best > 0.95 * changed.sum():
            return "wipe"
    return None


def small(frame):
    return cv2.resize(frame, (64, 64), interpolation=cv2.INTER_AREA).astype(np.float32)


def frames_at(path, wanted):
    capture, found, n = cv2.VideoCapture(path), {}, 0
    while len(found) < len(wanted) and capture.grab():
        if n in wanted:
            found[n] = small(capture.retrieve()[1])
        n += 1
    return found


def steady_around(path, wipes, half, total):
    """A real wipe goes between two fairly steady shots. A fast pan looks like one, but keeps moving."""
    wipes = [w for w in wipes if w["first"] >= half and w["last"] + half < total]
    spots = [(w["first"] - half, w["first"], w["last"], w["last"] + half) for w in wipes]
    frames = frames_at(path, {i for spot in spots for i in spot})
    keep = []
    for wipe, (before, start, end, after) in zip(wipes, spots):
        change = np.abs(frames[end] - frames[start]).mean()
        moving = max(np.abs(frames[start] - frames[before]).mean(), np.abs(frames[after] - frames[end]).mean())
        if moving < 0.5 * change:
            keep.append(wipe)
    return keep


def find_soft(path, fps):
    """Compares each frame with the ones a quarter second before and after it."""
    half = max(2, round(fps / 4))
    window, hits, brightness = deque(maxlen=2 * half + 1), [], []
    capture = cv2.VideoCapture(path)
    while True:
        ok, frame = capture.read()
        if not ok:
            break
        window.append(small(frame))
        brightness.append(window[-1].mean())
        if len(window) == window.maxlen:
            a, m, b = window[0], window[half], window[-1]
            kind = classify(a, m, b)
            if kind:
                edge = min(a.mean(), b.mean()) < 25 or max(a.mean(), b.mean()) > 230
                hits.append((len(brightness) - 1 - half, "fade" if edge and kind == "dissolve" else kind))
    runs = []
    for frame, kind in hits:
        if runs and frame - runs[-1][-1][0] <= 2:
            runs[-1].append((frame, kind))
        else:
            runs.append([(frame, kind)])
    soft = []
    for run in runs:
        if len(run) >= 3:
            kinds = [k for _, k in run]
            soft.append({"first": run[0][0] - half, "last": run[-1][0] + half,
                         "frame": (run[0][0] + run[-1][0]) // 2, "type": max(set(kinds), key=kinds.count)})
    wipes = steady_around(path, [s for s in soft if s["type"] == "wipe"], half, len(brightness))
    return [s for s in soft if s["type"] != "wipe" or s in wipes], brightness


def detect(path):
    fps = cv2.VideoCapture(path).get(cv2.CAP_PROP_FPS)
    cuts = find_cuts(path, fps)
    soft, brightness = find_soft(path, fps)
    total = len(brightness)

    def intro_or_outro(frame):  # a smooth fade up from black, or down to it, is not a new scene
        jumps = np.abs(np.diff(brightness))
        rising = brightness[0] < 25 and frame < 3 * fps and jumps[:frame].max(initial=0) < 20
        falling = brightness[-1] < 25 and frame > total - 3 * fps and jumps[frame:].max(initial=0) < 20
        return rising or falling

    # fading out and back in is one transition
    merged = []
    for s in soft:
        if merged and s["type"] == merged[-1]["type"] == "fade" and s["first"] - merged[-1]["last"] < fps:
            merged[-1].update(last=s["last"], frame=(merged[-1]["frame"] + s["frame"]) // 2)
        else:
            merged.append(s)
    for s in merged:
        if s["type"] == "fade":  # the boundary is the darkest (or brightest) point
            span = range(max(s["first"], 0), min(s["last"] + 1, total))
            s["frame"] = max(span, key=lambda i: abs(brightness[i] - 128))
    found = [{"frame": s["frame"], "type": s["type"]} for s in merged]
    found += [{"frame": c, "type": "cut"} for c in cuts if not any(s["first"] <= c <= s["last"] for s in merged)]
    found.sort(key=lambda t: t["frame"])
    kept = []
    for t in found:
        if 0 < t["frame"] < total and not intro_or_outro(t["frame"]) and (not kept or t["frame"] - kept[-1]["frame"] >= fps / 5):
            kept.append(t)
    return {"fps": fps, "frames": total, "transitions": kept, "version": scenedetect.__version__}


if __name__ == "__main__":
    result = detect(sys.argv[1])
    if not result["frames"]:
        sys.exit("no frames could be read")
    print(json.dumps(result))

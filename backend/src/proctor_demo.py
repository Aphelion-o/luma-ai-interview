"""Local proctoring demo: webcam (or a video file) with a live overlay.

    cd backend
    uv run python src/proctor_demo.py            # default webcam
    uv run python src/proctor_demo.py --source clip.mp4

Look at the screen for ~2s to calibrate, then turn your head, look down at
your phone, leave the frame, or bring someone in. Keys: q quit, c recalibrate.
"""

import argparse
import json
import time

import cv2

from proctoring import VisionProctor, draw


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", default="0", help="webcam index or video path")
    args = ap.parse_args()
    src = int(args.source) if args.source.isdigit() else args.source

    cap = cv2.VideoCapture(src)
    if not cap.isOpened():
        raise SystemExit(f"Could not open video source {args.source!r}")
    proctor = VisionProctor()
    is_file = not isinstance(src, int)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    frame_i = 0
    start = time.time()

    while True:
        ok, frame = cap.read()
        if not ok:
            break
        frame_i += 1
        # Video files use their own clock so results don't depend on decode speed.
        now = frame_i / fps if is_file else time.time() - start
        result, events = proctor.process(frame, now)
        for e in events:
            state = "END  " if e.ended_at else "START"
            print(f"[{now:6.1f}s] {state} {e.kind:<18} {e.detail} {e.duration:.1f}s")
        cv2.imshow("proctor", draw(frame, result))
        key = cv2.waitKey(1) & 0xFF
        if key == ord("q"):
            break
        if key == ord("c"):
            proctor.recalibrate()

    proctor.close(now if frame_i else 0)
    cap.release()
    cv2.destroyAllWindows()
    print(json.dumps(proctor.summary(), indent=2))


if __name__ == "__main__":
    main()

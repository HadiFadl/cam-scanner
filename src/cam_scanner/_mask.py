"""Private one-shot inference. The caller verifies the model bytes before launch."""

import sys

import cv2
import numpy as np


def infer(n: int) -> None:
    if not 64 <= n <= 1024:
        raise ValueError
    cv2.setNumThreads(1)
    rgb = np.frombuffer(sys.stdin.buffer.read(3 * n * n), np.uint8).reshape(n, n, 3)
    weights = np.frombuffer(sys.stdin.buffer.read(32 * 1024 * 1024), np.uint8)
    net = cv2.dnn.readNetFromONNX(weights)
    net.setPreferableTarget(cv2.dnn.DNN_TARGET_CPU)
    net.setInput(cv2.dnn.blobFromImage(rgb, 1 / 255))
    mask = net.forward()
    if (
        mask.shape != (1, 1, n, n)
        or not np.isfinite(mask).all()
        or mask.min() < 0
        or mask.max() > 1
    ):
        raise ValueError
    sys.stdout.buffer.write(((mask > 0.5).astype(np.uint8) * 255).tobytes())


if __name__ == "__main__":
    infer(int(sys.argv[1]))

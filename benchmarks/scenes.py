import cv2
import numpy as np
from PIL import Image


def scene(
    seed: int = 0,
    width: int = 800,
    *,
    complex_bg: bool = False,
    background: int = 52,
    quad: np.ndarray | None = None,
) -> tuple[Image.Image, np.ndarray]:
    rng = np.random.default_rng(seed)
    h = round(width * 0.8)
    if quad is None:
        quad = np.array(
            [[0.19, 0.10], [0.81, 0.12], [0.85, 0.90], [0.15, 0.88]]
        ) + rng.uniform(-0.04, 0.04, (4, 2))
    p = np.float32(quad * [width, h])
    paper = np.full((600, 600, 3), 245, np.uint8)
    for y in range(55, 560, 38):
        cv2.putText(
            paper,
            "Local document 12345",
            (40, y),
            cv2.FONT_HERSHEY_SIMPLEX,
            1,
            (20, 20, 20),
            2,
        )
    for x, y in [(10, 10), (589, 10), (589, 589), (10, 589)]:
        cv2.circle(paper, (x, y), 5, (230, 10, 10), -1)
    canvas = np.full((h, width, 3), background, np.uint8)
    if complex_bg:
        canvas[:] = rng.integers(0, 140, canvas.shape, dtype=np.uint8)
    m = cv2.getPerspectiveTransform(
        np.float32([[0, 0], [599, 0], [599, 599], [0, 599]]), p
    )
    cv2.warpPerspective(
        paper, m, (width, h), dst=canvas, borderMode=cv2.BORDER_TRANSPARENT
    )
    return Image.fromarray(canvas), p

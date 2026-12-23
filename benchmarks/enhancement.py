"""Synthetic paired references and a reproducible Markdown contact sheet."""

import resource
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from cam_scanner.models import Options
from cam_scanner.presets import Enhancement
from cam_scanner.quality import gray
from cam_scanner.scanner import scan


def fixture(case: str) -> tuple[np.ndarray, np.ndarray]:
    clean = np.full((800, 640, 3), 245, np.uint8)
    cv2.putText(clean, "FIELD NOTES", (104, 155), 0, 1.4, (22, 38, 68), 3)
    cv2.line(clean, (100, 179), (540, 179), (16, 110, 145), 3)
    cv2.rectangle(clean, (100, 284), (412, 313), (250, 233, 132), -1)
    for i in range(9):
        cv2.putText(
            clean,
            f"{i + 1:02}     Reference   sample",
            (104, 245 + i * 42),
            0,
            0.78,
            (50, 50, 50),
            2,
        )
    cv2.ellipse(clean, (460, 640), (54, 41), -20, 0, 360, (196, 37, 34), 4)
    cv2.putText(clean, "OK", (430, 654), 0, 1.2, (196, 37, 34), 2)
    cv2.polylines(
        clean,
        [
            np.int32(
                [[105, 655], [185, 604], [161, 657], [229, 620], [195, 660], [287, 639]]
            )
        ],
        False,
        (24, 70, 186),
        3,
    )
    cv2.putText(clean, "1 / 1", (298, 698), 0, 0.5, (155, 155, 155), 1)
    y, x = np.mgrid[:800, :640]
    light = np.ones(x.shape)
    if case == "gradient":
        light = 0.65 + 0.35 * x / 640
    elif case == "soft":
        light -= 0.40 * np.exp(-((x - 175) ** 2 + (y - 330) ** 2) / 65000)
    elif case == "hard":
        light[x + y < 600] = 0.62
    elif case == "colored":
        clean[(clean == 245).all(axis=2)] = (210, 232, 187)
    return clean, (clean * light[:, :, None]).astype(np.uint8)


def measure(ref: np.ndarray, frame: np.ndarray) -> list[float]:
    x, y = gray(ref).astype(np.float32), gray(frame).astype(np.float32)

    def blur(a: np.ndarray) -> np.ndarray:
        return cv2.GaussianBlur(a, (11, 11), 1.5)

    a, b = blur(x), blur(y)
    ssim = (
        (2 * a * b + 6.5025)
        * (2 * (blur(x * y) - a * b) + 58.5225)
        / (
            (a * a + b * b + 6.5025)
            * (blur(x * x) + blur(y * y) - a * a - b * b + 58.5225)
        )
    )
    blank = (ref == ref[0, 0]).all(axis=2)
    ink = x < 170
    color = np.ptp(ref, axis=2) > 30
    edges = cv2.Canny(gray(ref), 40, 100) > 0
    near = cv2.dilate(cv2.Canny(gray(frame), 30, 80), np.ones((3, 3), np.uint8))
    return [
        y[blank].std(),
        y[blank].mean() - y[ink].mean(),
        (y[ink] < 190).mean() * 100,
        (near[edges] > 0).mean() * 100,
        cv2.absdiff(ref, frame)[color].mean(),
        (y >= 254).mean() * 100,
        10 * np.log10(255**2 / max(1e-8, ((x - y) ** 2).mean())),
        ssim.mean(),
    ]


def alternatives() -> list[str]:
    """Compare operators on the same small luminance reference."""
    from time import perf_counter

    from cam_scanner.quality import illumination

    clean, shadow = fixture("hard")
    y = gray(shadow)
    ref = gray(clean)
    noisy = np.clip(
        ref + np.random.default_rng(34).normal(0, 6, y.shape), 0, 255
    ).astype(np.uint8)
    rows = [
        "",
        "## Operator comparison",
        "",
        "Single calls on 640×800 luminance. Noise MAE uses all pixels against the clean page. Field MAE compares the estimated light to known hard-shadow paper levels, including positions under ink.",
        "",
    ]
    yy, xx = np.indices(y.shape)
    field = np.where(xx + yy < 600, 151, 245)
    for label, operation in [
        ("Noise median", lambda: cv2.medianBlur(noisy, 3)),
        ("Noise bilateral", lambda: cv2.bilateralFilter(noisy, 5, 16, 2)),
        (
            "Noise nonlocal means",
            lambda: cv2.fastNlMeansDenoising(noisy, None, 6, 7, 21),
        ),
        ("Field Gaussian", lambda: cv2.GaussianBlur(y, (45, 45), 10)),
        ("Field median", lambda: cv2.medianBlur(y, 31)),
        ("Field closing with smoothing", lambda: illumination(y)),
        (
            "Field multiscale",
            lambda: cv2.addWeighted(
                illumination(y),
                0.5,
                cv2.resize(illumination(cv2.resize(y, (320, 400))), (640, 800)),
                0.5,
                0,
            ),
        ),
    ]:
        start = perf_counter()
        value = operation()
        ms = (perf_counter() - start) * 1000
        mae = abs(
            value.astype(float) - (ref if label.startswith("Noise") else field)
        ).mean()
        rows.append(f"- {label} MAE {mae:.2f}, {ms:.1f} ms")
    return rows


def main() -> None:
    cv2.setNumThreads(1)
    root = Path("docs/samples")
    root.mkdir(exist_ok=True)
    lines = [
        "# Phase 3 synthetic comparisons",
        "",
        "The gallery uses a projected synthetic sheet and manual correction. Metrics below use aligned pairs without geometric resampling.",
        "",
    ]
    _, paper = fixture("soft")
    p = np.float32([[80, 38], [695, 98], [735, 877], [30, 821]])
    transform = cv2.getPerspectiveTransform(
        np.float32([[0, 0], [639, 0], [639, 799], [0, 799]]), p
    )
    image = Image.fromarray(
        cv2.warpPerspective(paper, transform, (770, 920), borderValue=(42, 52, 62))
    )
    image.save(root / "input.png")
    lines += [
        "| Input | Corrected | Auto | Magic Color |",
        "|---|---|---|---|",
        "| ![Input](samples/input.png) | ![Geometry](samples/original.png) | ![Auto](samples/auto.png) | ![Magic](samples/magic_color.png) |",
        "",
        "| Gray | Binary | Photo | Trim |",
        "|---|---|---|---|",
        "| ![Gray](samples/grayscale.png) | ![Binary](samples/black_white.png) | ![Photo](samples/photo.png) | ![Trim](samples/trim.png) |",
        "",
    ]
    presets = ["original", "auto", "magic_color", "grayscale", "black_white", "photo"]
    for name in presets + ["trim"]:
        cfg = Enhancement(
            preset=name if name != "trim" else "auto", trim_whitespace=name == "trim"
        )
        result, r = scan(image, Options(enhancement=cfg), corners=p)
        assert not r.errors, r.errors
        result.save(root / f"{name}.png")
        lines.append(
            f"- {name} took {r.duration_ms:.1f} ms including geometry. {r.enhancement.fallback or r.enhancement.cropped or r.status}"
        )
    lines += [
        "",
        "| Input | Preset | BG SD | Contrast | Ink % | Edges % | Color MAE | Highlight % | PSNR dB | SSIM | ms | Fallback |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for case in ("gradient", "soft", "hard", "colored"):
        ref, im = fixture(case)
        for preset in presets:
            out, r = scan(
                Image.fromarray(im),
                Options(document_type="scan", enhancement=Enhancement(preset=preset)),
            )
            assert not r.errors, r.errors
            row = " | ".join(f"{v:.3f}" for v in measure(ref, np.asarray(out)))
            a = r.enhancement
            lines.append(
                f"| {case} | {preset} | {row} | {a.timings_ms['total']:.1f} | {bool(a.fallback)} |"
            )
    lines += ["", "## Trim against known content bounds", ""]
    for case in ("clean", "gradient", "soft", "hard"):
        ref, im = fixture(case)
        _, r = scan(
            Image.fromarray(im),
            Options(
                document_type="scan", enhancement=Enhancement(trim_whitespace=True)
            ),
        )
        mask = (ref != 245).any(axis=2)
        x, y, w, h = cv2.boundingRect(mask.astype(np.uint8))
        assert not r.errors, r.errors
        left, top, right, bottom = r.enhancement.cropped or (0, 0, 640, 800)
        lost = mask.sum() - mask[top:bottom, left:right].sum()
        dx, dy = round(640 * 0.03), round(800 * 0.03)
        target = np.float32(
            [
                [x - dx, y - dy],
                [x + w + dx, y - dy],
                [x + w + dx, y + h + dy],
                [x - dx, y + h + dy],
            ]
        )
        actual = np.float32(
            [[left, top], [right, top], [right, bottom], [left, bottom]]
        )
        from .run import iou

        lines.append(
            f"- {case} IoU {iou(target, actual):.3f}, {lost} missing foreground pixels"
        )
    large = Image.fromarray(fixture("gradient")[1]).resize((3000, 4000))
    _, r = scan(large, Options(document_type="scan", enhancement=Enhancement()))
    assert not r.errors, r.errors
    lines += [
        "",
        "## 12 MP Auto timing",
        "",
        f"Peak process RSS {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024:.1f} MiB. Scan {r.duration_ms:.1f} ms including conversions.",
        "",
    ]
    lines.extend(
        f"- {name} {ms:.1f} ms" for name, ms in r.enhancement.timings_ms.items()
    )
    lines.extend(alternatives())
    (root.parent / "COMPARISON.md").write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()

"""Post-geometry orchestration. Validation compares aligned images before trimming."""

from collections.abc import Callable
from time import perf_counter

import cv2
import numpy as np

from . import photometry as ops
from .detection import Debug, resize
from .models import Report, Transform
from .presets import PAPER_MODES, Assessment, resolve
from .quality import analyze, bend, chroma, compare, gray, illumination, paper_light
from .whitespace import content_mask, propose


def enhance(rgb: np.ndarray, r: Report, debug: Debug = None) -> np.ndarray:
    req = r.settings.enhancement
    if req is None:
        return rgb

    start = perf_counter()
    original = rgb
    # A confirmed page boundary provides the context needed to estimate paper color.
    if r.perspective and req.preset in ("auto", "optical", "book"):
        rgb = ops.neutralize_warm_paper(rgb)
    neutralized = rgb is not original
    requested = (
        req.model_copy(update={"preset": "optical"})
        if neutralized and req.preset == "auto"
        else req
    )
    before, field = analyze(rgb)
    protected = r.classification in ("portrait", "print") or req.preset == "photo"
    unsafe = (
        before["paper"] < 0.62
        or before["background"] < 135
        or before["cast"] > 14
        or before["graphics"] > 0.18
        or min(rgb.shape[:2]) < 24
    )
    cfg = resolve(requested, before, protected, unsafe)
    if cfg.relative_trim and cfg.trim_whitespace:
        h, w = rgb.shape[:2]
        cfg = cfg.model_copy(
            update={
                "manual_trim": tuple(
                    round(v * d)
                    for v, d in zip(cfg.relative_trim, (w, h, w, h), strict=True)
                )
            }
        )
    a = Assessment(effective=cfg, before=before)
    r.enhancement = a
    if neutralized:
        a.applied.append("paper-color-correction")
    paper = cfg.preset in PAPER_MODES
    if protected:
        a.route = "natural photo"
        a.reasons.append("Photographic protection")
    elif paper:
        a.route = cfg.preset.replace("_", " ")
        a.reasons.append("User preset with mandatory color and detail checks")
        if unsafe or (before["ink"] < 0.001 and before["graphics"] < 0.001):
            a.route = "unchanged"
            a.reasons.append("Uncertain paper or no reliable ink")
            a.fallback.append("Kept enhancement input")
            a.after = analyze(original)[0] if neutralized else before.copy()
            r.warnings.append("Uncertain paper or blank page. Original tones retained.")
            r.review_required = True
            r.status = "review"
            return original
        if cfg.shadow_strength:
            field = paper_light(rgb, field)
            a.reasons.append("Edge-aware lighting correction")
        if cfg.preset == "book":
            a.before["bend"] = bend(rgb)
            if a.before["bend"] > 0.005:
                r.warnings.append("Possible curved text lines. Inspect the gutter.")
            r.warnings.append(
                "No verified dewarping model. Geometry retained. Flatten the page and recapture if text curves."
            )
            a.skipped.append("dewarping")
        if before["blur"] > 0.8:
            r.warnings.append("Low detail. Refocus and hold the camera steady.")
    else:
        a.route = cfg.preset
    a.timings_ms["analysis"] = (perf_counter() - start) * 1000
    if debug:
        debug("enhancement-input", rgb)
        debug("illumination", field)
        debug("shadow-mask", cv2.subtract(np.full_like(field, field.max()), field))
    if unsafe and not protected and req.preset != "original":
        r.warnings.append(
            "Uncertain paper model. Shadow correction and whitening skipped"
        )
    if before["blur"] > 0.94 and req.preset != "original":
        r.warnings.append("Low detail or severe blur. Sharpening skipped")
    if protected and req.preset not in ("original", "auto", "photo"):
        r.warnings.append("Photographic protection selected photo processing")
    if (req.trim_whitespace or req.manual_trim) and not (
        cfg.trim_whitespace or cfg.manual_trim
    ):
        r.warnings.append("Protected or uncertain page. Trim skipped")

    def step(
        name: str, enabled: bool, source: np.ndarray, fn: Callable[[], np.ndarray]
    ) -> np.ndarray:
        if not enabled:
            a.skipped.append(name)
            return source
        tick = perf_counter()
        output = fn()
        a.timings_ms[name] = (perf_counter() - tick) * 1000
        a.applied.append(name)
        if debug:
            debug(name, output)
        return output

    tick = perf_counter()
    base = gray(rgb)
    needs_mask = (
        debug
        or cfg.preset == "official"
        or cfg.whitening
        or cfg.white_balance
        or cfg.trim_whitespace
        or cfg.manual_trim
    )
    mask = content_mask(rgb, base) if needs_mask else None
    a.timings_ms["mask"] = (perf_counter() - tick) * 1000
    if debug:
        debug("foreground", mask)
        debug("background", cv2.bitwise_not(mask))
    y = step(
        "illumination-corrected",
        bool(cfg.shadow_strength),
        base,
        lambda: ops.shadows(base, field, cfg.shadow_strength),
    )
    pre = y
    y = step(
        "whitened",
        bool(cfg.whitening),
        pre,
        lambda: ops.whiten(pre, mask, cfg.whitening),
    )
    a.lighting = {
        "minimum": float(field.min()),
        "maximum": float(field.max()),
        "shadow_before": before["shadow"],
        "whitening_mean_gain": float(cv2.mean(y)[0] - cv2.mean(pre)[0]),
        "background_fraction": 1 - cv2.countNonZero(mask) / mask.size
        if mask is not None
        else before["paper"],
    }
    balanced = step(
        "white-balance",
        bool(cfg.white_balance),
        rgb,
        lambda: ops.balance(rgb, mask, cfg.white_balance),
    )
    if balanced is not rgb and cfg.preserve_colors and not protected:
        colored = chroma(rgb) > 20
        balanced[colored] = rgb[colored]
    y = step("denoised", bool(cfg.denoise), y, lambda: ops.denoise(y, cfg.denoise))
    y = step(
        "contrast",
        bool(
            cfg.contrast or cfg.brightness or cfg.gamma != 1 or cfg.stretch or cfg.clahe
        ),
        y,
        lambda: ops.tone(y, cfg),
    )
    y = step("sharpened", bool(cfg.sharpness), y, lambda: ops.sharpen(y, cfg.sharpness))
    optical_base = None
    if r.perspective and cfg.preset == "optical" and not unsafe:
        optical_base = y
        y = step(
            "scan-levels",
            True,
            y,
            lambda: ops.scan_levels(y, illumination(resize(y, 800))),
        )
    binary = cfg.preset == "black_white"
    if binary:
        r.warnings.append(
            "Binary conversion may discard color, faint strokes and tones"
        )
    mono = binary or cfg.preset == "grayscale"
    y = step("binary", binary, y, lambda: ops.binary(y, cfg))
    if mono:
        result = step(
            "monochrome", True, y, lambda: cv2.cvtColor(y, cv2.COLOR_GRAY2RGB)
        )
    elif y is base:
        result = balanced
    else:
        result = step(
            "recolor",
            True,
            balanced,
            lambda: ops.recolor(
                balanced, base, y, cfg.preserve_colors and not protected
            ),
        )
    tick = perf_counter()
    if paper and result is not rgb:
        # Preserve colored, faint and fine official marks at native resolution.
        for top in range(0, len(rgb), 256):
            rows = slice(top, top + 256)
            lock = chroma(rgb[rows]) >= 12
            if cfg.preset == "official":
                lock |= mask[rows] != 0
            cv2.copyTo(rgb[rows], lock.astype(np.uint8), result[rows])

    def assess(candidate: np.ndarray) -> list[str]:
        a.after = analyze(candidate)[0] if candidate is not rgb else before.copy()
        a.preservation, risks = compare(
            rgb, candidate, binary, not mono, local_ink=paper
        )
        if paper and (
            a.preservation["foreground"] < 0.985 or a.preservation["edges"] < 0.96
        ):
            risks.append("Fine detail at risk. Review the original.")
        if not binary and a.after["noise"] > max(5, before["noise"] * 2):
            risks.append("Noise amplified")
        if not protected and not binary and a.after["shadow"] > before["shadow"] + 0.12:
            risks.append("Illumination variation increased")
        return risks

    if cfg.quality_validation and (paper or result is not rgb):
        risks = assess(result)
        if risks and optical_base is not None:
            gentler = ops.recolor(rgb, base, optical_base, True)
            for strength in (0.5, 0.25, 0):
                candidate = cv2.addWeighted(result, strength, gentler, 1 - strength, 0)
                risks = assess(candidate)
                if not risks:
                    result = candidate
                    a.applied.remove("scan-levels")
                    if strength:
                        a.applied.append("reduced-scan-levels")
                    a.reasons.append("Reduced whitening to protect fine text")
                    break
        if risks:
            r.warnings.extend(risks)
            a.fallback.append("Restored enhancement input and skipped trim")
            r.review_required = True
            r.status = "review"
            result = original
            a.after = analyze(original)[0] if neutralized else before.copy()
    else:
        a.after = analyze(result)[0] if result is not rgb else before.copy()
        a.skipped.append("validation")
    a.timings_ms["validation"] = (perf_counter() - tick) * 1000
    a.lighting["shadow_after"] = a.after["shadow"]
    tick = perf_counter()
    matrix = np.eye(3)
    for transform in (r.perspective, r.orientation, r.deskew):
        if transform:
            matrix = np.asarray(transform.forward) @ matrix
    if (cfg.trim_whitespace or cfg.manual_trim) and not a.fallback:
        a.cropped = propose(mask, a, r.warnings)
        if debug:
            overlay = rgb.copy()
            if a.proposed:
                x, t, right, b = a.proposed
                cv2.rectangle(overlay, (x, t), (right - 1, b - 1), (255, 0, 0), 2)
            debug("trim-proposal", overlay)
        if a.cropped:
            x, t, right, b = a.cropped
            result = result[t:b, x:right]
            matrix[:2] -= np.array([[x], [t]]) * matrix[2]
            a.applied.append("trim")
            a.after = analyze(result)[0]
    if not a.cropped:
        a.skipped.append("trim")
    r.cumulative = Transform(
        forward=matrix.tolist(),
        inverse=np.linalg.inv(matrix).tolist(),
        size=result.shape[1::-1],
    )
    if r.paper_edges_refined:
        r.cumulative = None  # The edge warp has no single projective matrix.
    a.timings_ms["trim"] = (perf_counter() - tick) * 1000
    if debug:
        debug("final", result)
    a.timings_ms["total"] = (perf_counter() - start) * 1000
    if result is not rgb:
        r.status = "processed"
    return result

import argparse
import json
import logging
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

from .engine import Settings, ingest, resized
from .models import Options
from .presets import Enhancement
from .scanner import scan


def main() -> int:
    if sys.argv[1:2] and sys.argv[1] in (
        "ocr",
        "ocr-languages",
        "scan",
        "batch",
        "search",
    ):
        from .ocr.cli import main as recognize

        return recognize()
    from .pdf.cli import COMMANDS
    from .pdf.cli import main as document_main

    if sys.argv[1:2] and sys.argv[1] in COMMANDS:
        return document_main()
    parser = argparse.ArgumentParser(
        description="Create previews or scan pages into a new directory",
        epilog="Document commands: cam-scanner {inspect,export,merge,extract,split} --help",
    )
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--dpi", type=int, default=144)
    parser.add_argument(
        "--scan",
        action="store_true",
        help="Save full PNG and JSON per page (auto-crop by default)",
    )
    parser.add_argument(
        "--debug", action="store_true", help="Save intermediate images inside output"
    )
    parser.add_argument("--corners", type=float, nargs=8, metavar="XY")
    parser.add_argument("--normalized", action="store_true")
    parser.add_argument(
        "--auto-crop", action=argparse.BooleanOptionalAction, default=None
    )
    parser.add_argument("--deskew", action="store_true", default=None)
    parser.add_argument(
        "--document-type",
        choices=["auto", "document", "scan", "portrait", "print", "unknown"],
    )
    parser.add_argument("--rotation", choices=["auto", "0", "90", "180", "270"])
    for name in ("accept", "review", "margin", "aspect", "min-area", "max-area"):
        parser.add_argument("--" + name, type=float)
    parser.add_argument(
        "--preset",
        choices=[
            "original",
            "auto",
            "magic_color",
            "grayscale",
            "black_white",
            "photo",
        ],
    )
    for name in (
        "brightness",
        "contrast",
        "gamma",
        "sharpness",
        "denoise",
        "shadow-strength",
        "whitening",
        "white-balance",
        "stretch",
        "clahe",
        "padding",
        "max-trim",
        "offset",
        "sauvola-k",
        "sauvola-r",
    ):
        parser.add_argument("--" + name, type=float)
    parser.add_argument("--trim-whitespace", action="store_true", default=None)
    parser.add_argument("--manual-trim", type=int, nargs=4)
    parser.add_argument("--margins", type=float, nargs=4)
    parser.add_argument("--threshold", choices=["mean", "gaussian", "otsu", "sauvola"])
    parser.add_argument("--window", type=int)
    parser.add_argument("--remove-shadows", action=argparse.BooleanOptionalAction)
    parser.add_argument("--preserve-colors", action=argparse.BooleanOptionalAction)
    args = parser.parse_args()
    logging.basicConfig(format="%(message)s")
    options = {
        k: v
        for k, v in vars(args).items()
        if k in Options.model_fields and v is not None
    }
    if args.rotation and args.rotation != "auto":
        options["rotation"] = int(args.rotation)
    if args.normalized and not args.corners:
        parser.error("--normalized requires --corners")
    corners = (
        list(zip(args.corners[::2], args.corners[1::2], strict=True))
        if args.corners
        else None
    )
    controls = {
        k: v
        for k, v in vars(args).items()
        if k in Enhancement.model_fields and v is not None
    }
    if args.remove_shadows is False:
        controls["shadow_strength"] = 0
    elif args.remove_shadows:
        controls.setdefault("shadow_strength", 0.65)
    scanning = args.scan or args.debug or corners or options or controls
    try:
        cfg = Settings(dpi=args.dpi)
        if controls:
            options["enhancement"] = Enhancement(**controls)
        policy = Options(**options)
        remaining = cfg.max_total_pixels
        reviews = []
        with TemporaryDirectory(dir=args.output.parent) as tmp:

            def save(number: int, image: Image.Image) -> None:
                nonlocal remaining
                stem = f"page-{number:04}"
                if not scanning:
                    for name, edge in (
                        ("preview", cfg.preview_edge),
                        ("thumbnail", cfg.thumbnail_edge),
                    ):
                        resized(image, edge).save(Path(tmp) / f"{stem}-{name}.png")
                    return

                def debug(name: str, frame: np.ndarray) -> None:
                    Image.fromarray(frame).save(Path(tmp) / f"{stem}-debug-{name}.png")

                if remaining < 1:
                    raise ValueError("Total output pixel limit exceeded")
                page_cfg = policy.model_copy(
                    update={
                        "max_output_pixels": min(policy.max_output_pixels, remaining)
                    }
                )
                result, report = scan(
                    image,
                    page_cfg,
                    corners=corners,
                    normalized=args.normalized,
                    debug=debug if args.debug else None,
                )
                if report.errors:
                    raise ValueError(" ".join(report.errors))
                if report.review_required:
                    reviews.append(number)
                remaining -= result.width * result.height
                result.save(Path(tmp) / f"{stem}.png")
                (Path(tmp) / f"{stem}.json").write_text(
                    report.model_dump_json(indent=2)
                )

            count = ingest(args.source, save, cfg)
            args.output.mkdir()
            for file in Path(tmp).iterdir():
                file.rename(args.output / file.name)
    except (OSError, ValueError) as exc:
        logging.getLogger(__name__).error(
            json.dumps({"event": "failed", "error": str(exc)})
        )
        return 1
    print(
        json.dumps(
            {"event": "completed", "pages": count, "review": reviews}
            if scanning
            else {"event": "completed", "pages": count}
        )
    )
    return 0

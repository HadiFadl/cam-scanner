import argparse
import json
import logging
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

from .engine import Settings, ingest, resized
from .models import Options
from .scanner import scan


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Create previews or scan pages into a new directory"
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
    scanning = args.scan or args.debug or corners or options
    try:
        cfg = Settings(dpi=args.dpi)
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

import argparse
import json
import logging
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from .engine import InputError, Settings, ingest, resized


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Generate local page previews and thumbnails"
    )
    parser.add_argument("source", type=Path)
    parser.add_argument(
        "output", type=Path, help="new directory under an existing parent"
    )
    parser.add_argument("--dpi", type=int, default=144)
    args = parser.parse_args()
    logging.basicConfig(format="%(message)s")
    try:
        cfg = Settings(dpi=args.dpi)
        with TemporaryDirectory(dir=args.output.parent) as tmp:

            def save(number: int, image: Image.Image) -> None:
                for name, edge in (
                    ("preview", cfg.preview_edge),
                    ("thumbnail", cfg.thumbnail_edge),
                ):
                    resized(image, edge).save(
                        Path(tmp) / f"page-{number:04}-{name}.png"
                    )

            count = ingest(args.source, save, cfg)
            args.output.mkdir()
            for file in Path(tmp).iterdir():
                file.rename(args.output / file.name)
    except (InputError, OSError, ValueError) as exc:
        logging.getLogger(__name__).error(
            json.dumps({"event": "failed", "error": str(exc)})
        )
        return 1
    print(json.dumps({"event": "completed", "pages": count}))
    return 0

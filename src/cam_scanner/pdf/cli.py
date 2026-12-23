"""Document commands share a single export policy."""

import argparse
import getpass
import json
import sys
from pathlib import Path

import pypdfium2
from PIL import Image
from pydantic import ValidationError
from pypdf.errors import PyPdfError

from ..models import Options
from ..presets import Enhancement
from .export import export
from .settings import PROFILES, Edit, Export

COMMANDS = ("inspect", "export", "merge", "extract", "split")


def main() -> int:
    parser = argparse.ArgumentParser(
        prog="cam-scanner", description="Local PDF and image export"
    )
    parser.add_argument("command", choices=COMMANDS)
    parser.add_argument("inputs", type=Path, nargs="+")
    parser.add_argument("-o", "--output", "--output-dir", type=Path, required=True)
    parser.add_argument("--pages")
    parser.add_argument(
        "--groups", nargs="+", help="One page range expression per split file"
    )
    parser.add_argument(
        "--format", choices=["pdf", "jpeg", "png", "tiff"], default="pdf"
    )
    parser.add_argument("--export-profile", choices=list(PROFILES), default="balanced")
    parser.add_argument("--dpi")
    parser.add_argument("--source-dpi", type=int, default=300)
    parser.add_argument("--jpeg-quality", type=int)
    parser.add_argument("--encoding", default="auto")
    parser.add_argument("--color", default="auto")
    parser.add_argument("--paper-size", default="original")
    parser.add_argument("--custom", nargs=2, type=float)
    parser.add_argument("--unit", default="mm")
    parser.add_argument("--margins", nargs=4, type=float)
    parser.add_argument("--margin", type=float, default=0)
    parser.add_argument("--orientation", default="auto")
    parser.add_argument("--horizontal", default="center")
    parser.add_argument("--vertical", default="center")
    parser.add_argument("--rotate", type=int, default=0)
    parser.add_argument("--crop", type=float, nargs=4)
    parser.add_argument("--padding", type=float, default=0.03)
    parser.add_argument("--side-padding", type=float, nargs=4)
    parser.add_argument("--min-points", type=float, default=36)
    parser.add_argument("--max-trim", type=float, default=0.25)
    parser.add_argument("--preset")
    parser.add_argument("--document-type", default=None)
    routes = parser.add_mutually_exclusive_group()
    routes.add_argument("--rasterize", action="store_true")
    routes.add_argument("--preserve", action="store_true")
    for key in (
        "actual-size",
        "debug",
        "overwrite",
        "ask-password",
        "allow-signed",
        "allow-ocr-loss",
        "allow-feature-loss",
        "trim-whitespace",
        "deskew",
        "auto-crop",
        "keep-metadata",
    ):
        parser.add_argument("--" + key, action="store_true")
    keys = {
        "title": "Title",
        "author": "Author",
        "subject": "Subject",
        "keywords": "Keywords",
        "creator": "Creator",
        "created": "CreationDate",
        "modified": "ModDate",
    }
    for key in keys:
        parser.add_argument("--" + key)
    args = parser.parse_args()
    try:
        policy = None
        if args.preset or args.deskew or args.auto_crop or args.document_type:
            policy = Options(
                document_type=args.document_type
                or ("auto" if args.auto_crop or args.preset == "photo" else "scan"),
                auto_crop=args.auto_crop,
                deskew=args.deskew,
                enhancement=Enhancement(preset=args.preset) if args.preset else None,
            )
        edit = Edit(
            route="raster"
            if args.rasterize
            else ("preserve" if args.preserve else "auto"),
            processing=policy,
            trim=args.trim_whitespace,
            crop=args.crop,
            rotation=args.rotate,
        )
        cfg = Export(
            edit=edit,
            format=args.format,
            profile=args.export_profile,
            dpi=args.dpi,
            source_dpi=args.source_dpi,
            jpeg_quality=args.jpeg_quality,
            encoding=args.encoding,
            color=args.color,
            paper=args.paper_size,
            custom=args.custom,
            unit=args.unit,
            margins=args.margins or (args.margin,) * 4,
            orientation=args.orientation,
            horizontal=args.horizontal,
            vertical=args.vertical,
            actual_size=args.actual_size,
            padding=args.side_padding or (args.padding,) * 4,
            min_points=args.min_points,
            max_trim=args.max_trim,
            allow_signed=args.allow_signed,
            allow_ocr_loss=args.allow_ocr_loss,
            allow_feature_loss=args.allow_feature_loss,
            strip_metadata=not args.keep_metadata,
            metadata={
                value: getattr(args, key)
                for key, value in keys.items()
                if getattr(args, key)
            },
            overwrite=args.overwrite,
        )
        if args.groups and args.command != "split":
            raise ValueError("Use split with --groups")
        if args.command == "extract" and not args.pages:
            raise ValueError("Specify --pages for extraction")
        if args.ask_password and not sys.stdin.isatty():
            raise ValueError("Password entry requires an interactive terminal")
        password = getpass.getpass("PDF password: ") if args.ask_password else None
        report = export(
            args.inputs,
            args.output,
            cfg,
            pages=args.pages,
            split=args.command == "split",
            groups=args.groups,
            inspect_only=args.command == "inspect",
            debug=args.debug,
            password=password,
        )
    except ValidationError as exc:
        error = "Invalid settings: " + ", ".join(str(e["loc"]) for e in exc.errors())
    except (
        PyPdfError,
        pypdfium2.PdfiumError,
        KeyError,
        IndexError,
        TypeError,
        OverflowError,
        RecursionError,
        NotImplementedError,
        Image.DecompressionBombError,
    ):
        error = "Malformed, encrypted or unsupported document"
    except (OSError, ValueError) as exc:
        error = str(exc)
    else:
        print(json.dumps(report, allow_nan=False))
        return 0
    print(json.dumps({"event": "failed", "errors": [error]}), file=sys.stderr)
    return 1

import argparse
import json
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from ..pdf.analysis import inventory
from ..web.batches import apply, presets
from ..web.processing import final
from ..web.recognition import search
from ..web.schemas import Controls
from ..web.storage import db
from .document import process, serialize
from .provider import Config, RecognitionError, Tesseract


def main() -> int:
    command = sys.argv[1]
    parser = argparse.ArgumentParser(prog="cam-scanner " + command)
    if command == "ocr-languages":
        parser.parse_args(sys.argv[2:])
        status = Tesseract().status()
        print(json.dumps(status))
        return int(not status["available"])
    if command == "search":
        parser.add_argument("query")
        root = Path(os.getenv("SMARTSCAN_DATA", "data"))
        if not (root / "projects.sqlite").exists():
            parser.error("Open the application to initialize the local library first.")
        with db(root) as c:
            print(
                json.dumps(
                    search(c, parser.parse_args(sys.argv[2:]).query), ensure_ascii=False
                )
            )
        return 0
    parser.add_argument("inputs", type=Path, nargs="+")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--output-dir", type=Path)
    parser.add_argument("--combine", action="store_true")
    parser.add_argument("--ocr", action="store_true")
    parser.add_argument("--languages")
    parser.add_argument("--dpi", type=int, default=300)
    parser.add_argument("--psm", type=int, default=3)
    options = presets()
    parser.add_argument("--profile", choices=options, default="saved")
    parser.add_argument(
        "--preset",
        choices=[
            "original",
            "auto",
            "magic_color",
            "photo",
            "grayscale",
            "black_white",
        ],
    )
    args = parser.parse_args(sys.argv[2:])
    paths = []
    for path in args.inputs:
        if any(p.is_symlink() for p in [path, *path.parents]):
            parser.error("Symbolic links are unsupported.")
        if path.is_dir() and command == "batch":
            paths.extend(
                sorted(
                    p
                    for p in path.iterdir()
                    if not p.is_symlink()
                    and p.is_file()
                    and p.suffix.lower() in (".pdf", ".png", ".jpg", ".jpeg")
                )
            )
        else:
            paths.append(path)
    if not 1 <= len(paths) <= 50:
        parser.error("Choose 1–50 inputs.")
    if args.output_dir and args.output:
        parser.error("Choose one output mode.")
    if command == "batch" and not args.combine and not args.output_dir:
        parser.error("Use --output-dir or --combine --output.")
    if command != "ocr" and not (args.output_dir or args.output):
        parser.error("Choose an output file.")
    profile = options[args.profile]
    if args.preset:
        profile = profile.model_copy(
            update={"controls": Controls(enhancement={"preset": args.preset})}
        )
    try:
        cfg = Config(
            languages=args.languages
            or (profile.ocr.languages if profile.ocr else "eng"),
            dpi=args.dpi,
            psm=args.psm,
        )
    except ValueError:
        parser.error("Invalid OCR settings.")
    if args.output_dir:
        args.output_dir.mkdir(exist_ok=True)
    failed = False
    groups = [[p] for p in paths] if args.output_dir else [paths]
    for n, group in enumerate(groups, 1):
        output = (
            args.output_dir / f"{n:03}-{group[0].stem}.pdf"
            if args.output_dir
            else args.output
        )
        fmt = output.suffix[1:].lower() if output else "txt"
        if fmt not in ("pdf", "json", "txt", "tsv"):
            parser.error("Use PDF, JSON, TXT or TSV.")
        try:
            with TemporaryDirectory(dir=output.parent if output else None) as tmp:
                path = Path(tmp) / "visible.pdf"
                rows = []
                with inventory(group) as (sources, refs):
                    for p in refs:
                        info = sources[p.source].info["pages"][p.index]
                        rows.append(
                            {
                                "id": p.id,
                                "source": p.source,
                                "idx": p.index,
                                "info": {
                                    **info,
                                    "native": info["kind"] not in ("image", "scan"),
                                },
                                "settings": Controls().model_dump(),
                            }
                        )
                report = final(
                    dict(enumerate(group)),
                    apply(rows, profile),
                    path,
                    profile.config,
                    None,
                )
                if command == "ocr" or args.ocr or profile.ocr or fmt != "pdf":
                    results = process(
                        path,
                        report["outputs"][0]["pages"],
                        cfg,
                        rows=rows,
                        write=fmt == "pdf",
                    )
                    for result in results:
                        for warning in result["warnings"]:
                            print(warning, file=sys.stderr)
                if output:
                    if fmt != "pdf":
                        path.write_text(serialize(results, fmt), encoding="utf8")
                    os.link(path, output)
                else:
                    print(serialize(results, fmt))
        except RecognitionError as exc:
            print(str(exc), file=sys.stderr)
            failed = True
        except (OSError, ValueError, RuntimeError):
            print(
                f"Item {n} failed. Check input, permissions, limits and output conflicts.",
                file=sys.stderr,
            )
            failed = True
    return int(failed)

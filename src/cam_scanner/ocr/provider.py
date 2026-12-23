import os
import re
import shutil
import subprocess
import unicodedata
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal, Protocol

from PIL import Image, ImageFilter, ImageOps
from pydantic import BaseModel, ConfigDict, Field


class RecognitionError(ValueError):
    """Safe for local UI display."""


class Config(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    languages: str = Field(
        default="eng", pattern=r"^[A-Za-z0-9_]{2,32}(\+[A-Za-z0-9_]{2,32}){0,4}$"
    )
    dpi: int = Field(default=300, ge=70, le=600)
    psm: Literal[3, 4, 6, 7, 11, 12] = 3
    oem: Literal[1, 3] = 1
    timeout: int = Field(default=60, ge=1, le=180)
    preprocess: Literal["gray", "contrast", "denoise", "original"] = "gray"
    orientation: bool = False
    photos: bool = False


def normalize(text: str) -> str:
    chars = unicodedata.normalize("NFD", text.casefold())
    return " ".join(
        "".join(c for c in chars if unicodedata.category(c) not in ("Mn", "Cf")).split()
    )


class Provider(Protocol):
    def status(self) -> dict: ...
    def recognize(self, image: Image.Image, config: Config) -> tuple[dict, bytes]: ...
    def orientation(self, path: Path, timeout: int) -> dict: ...


def layout(tsv: str, size: tuple[int, int]) -> dict:
    levels = {"blocks": [], "paragraphs": [], "lines": [], "words": []}
    w, h = size
    for line in tsv.splitlines()[1:]:
        row = line.split("\t", 11)
        if len(row) != 12 or row[0] not in ("2", "3", "4", "5"):
            continue
        level = int(row[0])
        x, y, a, b = map(int, row[6:10])
        if not (0 <= x < x + a <= w and 0 <= y < y + b <= h):
            continue
        region = {
            "box": [x, y, x + a, y + b],
            "path": list(map(int, row[2 : level + 1])),
        }
        if level == 5:
            if not row[-1].strip():
                continue
            region.update(text=row[-1], confidence=round(float(row[10]), 2))
        levels[list(levels)[level - 2]].append(region)
    words = levels["words"]
    if len(words) > 20000:
        raise RecognitionError("Too many text regions. Split the page.")
    score = (
        round(sum(w["confidence"] for w in words) / len(words), 2) if words else None
    )
    return {
        **levels,
        "confidence": score,
        "low": sum(w["confidence"] < 65 for w in words),
    }


class Tesseract:
    def call(self, args: list[str], timeout: int) -> str:
        exe = shutil.which(os.getenv("SMARTSCAN_TESSERACT", "tesseract"))
        if not exe:
            raise RecognitionError("Install Tesseract or set SMARTSCAN_TESSERACT.")
        try:
            return subprocess.run(
                [exe, *args],
                capture_output=True,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                timeout=timeout,
                check=True,
                env={**os.environ, "OMP_THREAD_LIMIT": "1"},
            ).stdout.decode("utf8", "replace")
        except subprocess.TimeoutExpired:
            raise RecognitionError(
                "Recognition timed out. Reduce DPI or split the document."
            ) from None
        except (OSError, subprocess.CalledProcessError):
            raise RecognitionError(
                "Tesseract failed. Check installed models and layout."
            ) from None

    def status(self) -> dict:
        try:
            version = self.call(["--version"], 5).splitlines()[0]
            lines = self.call(["--list-langs"], 5).splitlines()
            languages = [v for v in lines[1:] if re.fullmatch(r"\w+", v)]
            directory = Path(lines[0].split('"')[1]) if '"' in lines[0] else None
            models = {}
            if directory:
                for lang in languages:
                    file = directory / (lang + ".traineddata")
                    if file.is_file():
                        models[lang] = [file.stat().st_size, file.stat().st_mtime_ns]
            return {
                "available": True,
                "version": version,
                "languages": languages,
                "models": models,
                "missing": sorted({"eng", "ara", "fra", "osd"} - set(languages)),
            }
        except (RecognitionError, IndexError) as e:
            return {"available": False, "version": "", "languages": [], "error": str(e)}

    def orientation(self, path: Path, timeout: int) -> dict:
        try:
            out = self.call([str(path), "stdout", "-l", "osd", "--psm", "0"], timeout)
            return dict(
                line.split(": ", 1) for line in out.splitlines() if ": " in line
            )
        except RecognitionError:
            return {}

    def recognize(self, image: Image.Image, config: Config) -> tuple[dict, bytes]:
        status = self.status()
        if not status["available"]:
            raise RecognitionError(status["error"])
        missing = set(config.languages.split("+")) - (
            set(status["languages"]) - {"osd"}
        )
        if missing:
            raise RecognitionError(
                "Install missing OCR models or change languages: "
                + ", ".join(sorted(missing))
            )
        if config.preprocess != "original":
            image = image.convert("L")
        if config.preprocess == "contrast":
            image = ImageOps.autocontrast(image, cutoff=1)
        if config.preprocess == "denoise":
            image = image.filter(ImageFilter.MedianFilter(3))
        with TemporaryDirectory() as tmp:
            source = Path(tmp) / "input.png"
            output = Path(tmp) / "text"
            image.save(source, compress_level=1)
            warnings = []
            osd = self.orientation(source, config.timeout) if config.orientation else {}
            if config.orientation:
                if float(osd.get("Script confidence", 0)) < 2:
                    warnings.append("Script uncertain. Kept the selected languages.")
                elif osd.get(
                    "Script"
                ) == "Arabic" and "ara" not in config.languages.split("+"):
                    warnings.append(
                        "Arabic script detected. Consider selecting Arabic."
                    )
                if float(osd.get("Orientation confidence", 0)) < 8:
                    warnings.append("Orientation uncertain. Check rotation manually.")
                elif osd.get("Rotate") != "0":
                    warnings.append(
                        "Check rotation. Suggested clockwise degrees: " + osd["Rotate"]
                    )
            self.call(
                [
                    str(source),
                    str(output),
                    "-l",
                    config.languages,
                    "--dpi",
                    str(config.dpi),
                    "--psm",
                    str(config.psm),
                    "--oem",
                    str(config.oem),
                    "-c",
                    "textonly_pdf=1",
                    "pdf",
                    "txt",
                    "tsv",
                ],
                config.timeout,
            )

            def read(ext: str) -> bytes:
                file = output.with_suffix(ext)
                if not file.exists() or file.stat().st_size > 8 * 1024**2:
                    raise RecognitionError(
                        "Missing or oversized OCR output. Check Tesseract configs."
                    )
                return file.read_bytes()

            text = read(".txt").decode().rstrip("\n")
            regions = layout(read(".tsv").decode(), image.size)
            if regions["low"]:
                warnings.append("Review highlighted words. Confidence is an estimate.")
            if not text.strip():
                warnings.append(
                    "No readable text found. Check language, orientation and segmentation."
                )
            return dict(raw=text, orientation=osd, warnings=warnings, **regions), read(
                ".pdf"
            ) if text.strip() else b""

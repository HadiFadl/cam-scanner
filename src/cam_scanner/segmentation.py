"""Optional, developer-approved local CPU mask providers. No discovery or downloads."""

import subprocess
import sys
from hashlib import sha256
from pathlib import Path
from typing import Literal

import cv2
import numpy as np
from pydantic import BaseModel, ConfigDict, Field


class Model(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")
    identifier: str
    version: str
    source: str
    license: str
    weight_license: str
    download: str
    checksum: str = Field(pattern=r"^[a-f0-9]{64}$")
    edge: int = Field(ge=64, le=1024)
    capability: Literal["paper-mask"] = "paper-mask"
    execution: Literal["opencv-cpu"] = "opencv-cpu"
    limitations: str
    timeout: float = Field(default=5, gt=0, le=15, allow_inf_nan=False)


# Entries are pinned in reviewed source, never supplied by document or HTTP clients.
MANIFEST: tuple[Model, ...] = ()
LIMIT = 32 * 1024 * 1024


def verified(model: Model, path: Path) -> bytes | None:
    if (
        model not in MANIFEST
        or path.suffix != ".onnx"
        or path.is_symlink()
        or not path.is_file()
    ):
        return None
    with path.open("rb") as f:
        data = f.read(LIMIT + 1)
    return (
        data
        if 0 < len(data) <= LIMIT and sha256(data).hexdigest() == model.checksum
        else None
    )


def segment(model: Model, path: Path, rgb: np.ndarray) -> np.ndarray | None:
    try:
        data = verified(model, path)
        if data is None:
            return None
        n = model.edge
        sample = cv2.resize(rgb, (n, n), interpolation=cv2.INTER_AREA)
        raw = subprocess.run(
            [sys.executable, "-I", str(Path(__file__).with_name("_mask.py")), str(n)],
            input=sample.tobytes() + data,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            check=True,
            timeout=model.timeout,
        ).stdout
        if len(raw) != n * n or not set(raw) <= {0, 255}:
            return None
        mask = np.frombuffer(raw, np.uint8).reshape(n, n)
        return cv2.resize(mask, rgb.shape[1::-1], interpolation=cv2.INTER_NEAREST)
    except (OSError, subprocess.SubprocessError, cv2.error):
        return None

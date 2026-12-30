"""Validated controls. None selects a preset value, zero disables a strength."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

type Preset = Literal[
    "original",
    "auto",
    "magic_color",
    "grayscale",
    "black_white",
    "photo",
    "optical",
    "official",
    "book",
    "receipt",
    "high_contrast",
]
type Rect = tuple[int, int, int, int]
Strength = Annotated[float, Field(ge=0, le=1)]
Padding = Annotated[float, Field(ge=0, le=0.45)]


class Enhancement(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, allow_inf_nan=False)
    preset: Preset = "auto"
    shadow_strength: Strength | None = None
    whitening: Strength | None = None
    white_balance: Strength | None = None
    brightness: float | None = Field(None, ge=-1, le=1)
    contrast: float | None = Field(None, ge=-0.9, le=1)
    gamma: float = Field(1, ge=0.2, le=5)
    stretch: Strength = 0
    clahe: Strength | None = None
    sharpness: Strength | None = None
    denoise: Strength | None = None
    preserve_colors: bool = True
    threshold: Literal["otsu", "mean", "gaussian", "sauvola"] = "mean"
    window: int | None = Field(None, ge=3, le=255)
    offset: float = Field(7, ge=-64, le=64)
    sauvola_k: Strength = 0.2
    sauvola_r: float = Field(128, ge=1, le=255)
    trim_whitespace: bool = False
    padding: Padding = 0.03
    margins: tuple[Padding, Padding, Padding, Padding] | None = None
    max_trim: Padding = 0.25
    min_dimension: int = Field(64, ge=2, le=32766)
    trim_confidence: Strength = 0.8
    manual_trim: Rect | None = None
    relative_trim: tuple[Strength, Strength, Strength, Strength] | None = None
    quality_validation: bool = True

    @field_validator("window")
    @classmethod
    def odd(cls, value: int | None) -> int | None:
        if value is not None and value % 2 == 0:
            raise ValueError("Window must be odd")
        return value


PAPER_MODES = {"optical", "official", "book", "receipt", "high_contrast"}


class Assessment(BaseModel):
    route: str = "standard"
    reasons: list[str] = []
    effective: Enhancement
    applied: list[str] = []
    skipped: list[str] = []
    fallback: list[str] = []
    before: dict[str, float] = {}
    after: dict[str, float] = {}
    preservation: dict[str, float] = {}
    lighting: dict[str, float] = {}
    proposed: Rect | None = None
    cropped: Rect | None = None
    confidence: float = 0
    timings_ms: dict[str, float] = {}


def resolve(
    req: Enhancement, metrics: dict[str, float], protected: bool, unsafe: bool
) -> Enhancement:
    photo = protected or req.preset == "photo"
    magic = req.preset == "magic_color"
    preset = "photo" if protected and req.preset != "original" else req.preset
    values = {
        "shadow_strength": 0.65 if metrics["shadow"] > 0.035 else 0,
        "whitening": 0.38 if magic else 0.16,
        "white_balance": 0.35 if metrics["cast"] > 2 else 0,
        "contrast": 0.05
        if photo
        else (0.2 if magic or metrics["contrast"] < 55 else 0.08),
        "brightness": 0.035 if photo and metrics["brightness"] < 105 else 0,
        "clahe": 0.12 if magic else 0,
        "sharpness": 0.15,
        "denoise": 0.1 if metrics["noise"] > 1 else 0,
    }
    if preset in PAPER_MODES:
        official = preset == "official"
        values.update(
            shadow_strength=(0.58 if official else 0.86)
            if metrics["shadow"] > 0.035
            or (preset == "optical" and metrics["background"] < 230)
            else 0,
            whitening=0 if official or preset == "book" else 0.22,
            white_balance=0,
            contrast=0.16 if preset == "high_contrast" else 0.0,
            sharpness=0 if official else 0.08,
            denoise=0 if official or preset == "receipt" else values["denoise"],
        )
    values.update(req.model_dump(exclude_none=True))
    values["preset"] = preset
    if preset in PAPER_MODES:
        values.update(preserve_colors=True, quality_validation=True)
        if preset in {"official", "book", "receipt"}:
            values.update(trim_whitespace=False, manual_trim=None, relative_trim=None)
    if photo or unsafe:
        values.update(
            shadow_strength=0,
            whitening=0,
            trim_whitespace=False,
            manual_trim=None,
            relative_trim=None,
        )
        if not photo:
            values["white_balance"] = 0
    if metrics["blur"] > 0.94:
        values["sharpness"] = 0
    if preset == "original":
        values.update(
            shadow_strength=0,
            whitening=0,
            white_balance=0,
            contrast=0,
            brightness=0,
            clahe=0,
            sharpness=0,
            denoise=0,
            gamma=1,
            stretch=0,
        )
    return Enhancement(**values)

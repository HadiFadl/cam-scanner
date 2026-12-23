from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from ..models import Options

PROFILES = {
    "maximum": (600, 98),
    "high": (300, 95),
    "balanced": (300, 85),
    "compact": (200, 75),
    "minimum": (150, 60),
    "lossless": (None, 95),
    "custom": (300, 85),
}
PAPER = {
    "A3": (297, 420),
    "A4": (210, 297),
    "A5": (148, 210),
    "letter": (215.9, 279.4),
    "legal": (215.9, 355.6),
}
type Route = Literal["auto", "preserve", "raster"]
type Box = tuple[float, float, float, float]
type Rotation = Literal[0, 90, 180, 270]
Length = Annotated[float, Field(ge=0, le=14400)]
Fraction = Annotated[float, Field(ge=0, le=0.45)]


class Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid", allow_inf_nan=False)


class Edit(Frozen):
    route: Route = "auto"
    rotation: Rotation = 0
    crop: Box | None = None
    trim: bool = False
    trim_padding: Fraction | None = None
    trim_limit: Fraction | None = None
    processing: Options | None = None
    corners: list[tuple[float, float]] | None = None


class Export(Frozen):
    format: Literal["pdf", "png", "jpeg", "tiff"] = "pdf"
    profile: Literal[
        "maximum", "high", "balanced", "compact", "minimum", "lossless", "custom"
    ] = "balanced"
    dpi: Annotated[int, Field(ge=36, le=600)] | Literal["source"] | None = None
    source_dpi: int = Field(300, ge=36, le=1200)
    jpeg_quality: int | None = Field(None, ge=1, le=100)
    encoding: Literal["auto", "jpeg", "flate"] = "auto"
    color: Literal["auto", "rgb", "gray", "binary"] = "auto"
    paper: Literal[
        "original", "auto", "fit", "A3", "A4", "A5", "letter", "legal", "custom"
    ] = "original"
    custom: tuple[Length, Length] | None = None
    unit: Literal["mm", "in", "pt"] = "mm"
    margins: tuple[Length, Length, Length, Length] = (0, 0, 0, 0)
    orientation: Literal["auto", "portrait", "landscape"] = "auto"
    horizontal: Literal["left", "center", "right"] = "center"
    vertical: Literal["top", "center", "bottom"] = "center"
    actual_size: bool = False
    padding: tuple[Fraction, Fraction, Fraction, Fraction] = (0.03,) * 4
    max_trim: Fraction = 0.25
    min_points: float = Field(36, gt=0, le=14400)
    edit: Edit = Edit()
    allow_ocr_loss: bool = False
    allow_signed: bool = False
    allow_feature_loss: bool = False
    strip_metadata: bool = True
    metadata: dict[
        Literal[
            "Title",
            "Author",
            "Subject",
            "Keywords",
            "Creator",
            "CreationDate",
            "ModDate",
        ],
        Annotated[str, Field(max_length=1024)],
    ] = {}
    overwrite: bool = False

    @model_validator(mode="after")
    def validate_paper(self) -> Self:
        if self.paper == "custom" and (not self.custom or not min(self.custom)):
            raise ValueError("Custom size requires positive width and height")
        return self

    @property
    def resolution(self) -> int | None:
        if self.dpi == "source":
            return None
        return self.dpi or PROFILES[self.profile][0]

    @property
    def quality(self) -> int:
        return self.jpeg_quality or PROFILES[self.profile][1]


def layout(
    size: tuple[float, float], natural: tuple[float, float], cfg: Export
) -> tuple[Box, tuple[float, float]]:
    """Return PDF placement (x, y, width, height) and physical sheet in points."""
    factor = {"mm": 72 / 25.4, "in": 72, "pt": 1}[cfg.unit]
    l, t, r, b = [v * factor for v in cfg.margins]
    if cfg.paper in PAPER:
        w, h = [v * 72 / 25.4 for v in PAPER[cfg.paper]]
    elif cfg.paper == "custom":
        w, h = [v * factor for v in cfg.custom]
    else:
        w, h = natural
        if cfg.paper == "fit":
            w += l + r
            h += t + b
    landscape = cfg.orientation == "landscape" or (
        cfg.orientation == "auto" and size[0] > size[1]
    )
    if (cfg.orientation != "auto" or cfg.paper in PAPER) and landscape != (w > h):
        w, h = h, w
    if min(w - l - r, h - t - b) < 1 or max(w, h) > 14400:
        raise ValueError("Invalid physical size or margins")
    scale = min((w - l - r) / size[0], (h - t - b) / size[1])
    if cfg.actual_size:
        scale = min(scale, natural[0] / size[0], natural[1] / size[1])
    iw, ih = size[0] * scale, size[1] * scale
    x = l + (w - l - r - iw) * {"left": 0, "center": 0.5, "right": 1}[cfg.horizontal]
    y = b + (h - t - b - ih) * {"bottom": 0, "center": 0.5, "top": 1}[cfg.vertical]
    return (x, y, iw, ih), (w, h)

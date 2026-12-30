from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from ..geometry import order
from ..ocr.provider import Config
from ..pdf.settings import Export, Rotation
from ..presets import Enhancement, Preset


class Strict(BaseModel):
    model_config = ConfigDict(
        extra="forbid", allow_inf_nan=False, str_strip_whitespace=True
    )


class Prefs(Strict):
    recognition: Config = Config()
    theme: Literal["light", "dark"] = "light"
    locale: Literal["en", "fr", "ar"] = "en"
    preset: Preset = "auto"
    profile: Literal[
        "maximum", "high", "balanced", "compact", "minimum", "lossless", "custom"
    ] = "balanced"
    dpi: int | None = Field(None, ge=36, le=600)
    edge: int = Field(1200, ge=480, le=1800)
    automatic: bool = True
    allow_clipped_crop: bool = False
    trim: bool = False
    concurrency: int = Field(2, ge=1, le=4)


class Controls(Strict):
    enhancement: Enhancement = Enhancement(preset="original")
    rotation: Rotation = 0
    deskew: bool = False
    automatic: bool = False
    allow_clipped_crop: bool = False
    rasterize: bool = False
    corners: list[tuple[float, float]] | None = None

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.corners is not None:
            order(self.corners, (1001, 1001), True)
        rect = self.enhancement.relative_trim
        if rect and not (rect[0] < rect[2] and rect[1] < rect[3]):
            raise ValueError("Invalid trim rectangle")
        if self.enhancement.manual_trim or not self.enhancement.quality_validation:
            raise ValueError("Use normalized margins and safety checks")
        return self


class Name(Strict):
    name: str = Field(min_length=1, max_length=120)
    settings: Controls | None = None


class Revision(Strict):
    revision: int = Field(ge=0)
    settings: Controls


class Selection(Strict):
    ids: list[str] | None = Field(None, max_length=100)
    revision: int | None = None
    settings: Controls | None = None


class Output(Selection):
    include_text: bool = False
    saved_ocr: bool = False
    ocr: Config | None = None
    filename: str = Field(default="Scan", min_length=1, max_length=100)
    config: Export = Export()


class Job(BaseModel):
    id: str
    doc: str
    kind: str
    state: Literal[
        "queued", "running", "completed", "failed", "interrupted", "cancelled", "review"
    ]
    progress: int
    total: int
    revision: int
    cancel: bool = False
    error: str | None = None
    output: dict | None = None


class Page(BaseModel):
    id: str
    doc: str
    source: str
    idx: int
    pos: int
    info: dict
    revision: int
    status: str
    settings: Controls
    result: dict | None = None


class Project(BaseModel):
    local_crop_review: bool = False
    id: str
    name: str
    modified: float
    revision: int
    pages: list[Page]
    settings: dict

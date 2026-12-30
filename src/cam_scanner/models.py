from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .presets import Assessment, Enhancement

type Kind = Literal["document", "scan", "print", "portrait", "unknown"]
type Points = list[tuple[float, float]]
type Size = tuple[int, int]
type Matrix = list[list[float]]
Unit = Annotated[float, Field(ge=0, le=1)]


class Factors(BaseModel):
    model_config = ConfigDict(frozen=True, allow_inf_nan=False)
    area: Unit = 0.25
    edge: Unit = 0.25
    geometry: Unit = 0.20
    content: Unit = 0.20
    aspect: Unit = 0.10

    def score(self, weights: Self) -> float:
        w = weights.model_dump()
        return sum(v * w[k] for k, v in self.model_dump().items()) / sum(w.values())


class Options(BaseModel):
    enhancement: Enhancement | None = None
    model_config = ConfigDict(frozen=True, extra="forbid", allow_inf_nan=False)
    document_type: Kind | Literal["auto"] = "auto"
    auto_crop: bool = True
    allow_clipped_crop: bool = False
    deskew: bool = False
    rotation: Literal[0, 90, 180, 270, "auto"] = 0
    detection_edge: int = Field(1600, ge=128, le=2400)
    canny_low: int = Field(40, ge=0, le=255)
    canny_high: int = Field(120, ge=1, le=255)
    min_area: Unit = 0.06
    max_area: Unit = 0.98
    review: Unit = 0.6
    accept: Unit = 0.85
    weights: Factors = Factors()
    margin: float = Field(0.005, ge=0, le=0.1)
    aspect: float | None = Field(None, ge=0.01, le=100)
    interpolation: Literal["linear", "cubic", "nearest"] = "linear"
    max_output_pixels: int = Field(25_000_000, gt=0, le=25_000_000)
    max_skew: float = Field(8, gt=0, le=20)
    skew_confidence: Unit = 0.65

    @model_validator(mode="after")
    def check(self) -> Self:
        if (
            self.min_area >= self.max_area
            or self.review >= self.accept
            or self.canny_low >= self.canny_high
            or not sum(self.weights.model_dump().values())
        ):
            raise ValueError("Invalid area, score, Canny range or zero weights")
        return self


DEFAULT = Options()


class Candidate(BaseModel):
    corners: Points
    score: float
    components: Factors
    risks: list[str]
    path: str


class Transform(BaseModel):
    forward: Matrix
    inverse: Matrix
    size: Size


class Report(BaseModel):
    enhancement: Assessment | None = None
    cumulative: Transform | None = None
    paper_edges_refined: bool = False
    model_config = ConfigDict(validate_assignment=True)
    settings: Options
    original: Size
    output: Size
    status: Literal["unchanged", "processed", "review", "failed", "error"] = "unchanged"
    classification: Kind = "unknown"
    candidates: list[Candidate] = []
    selected: Points | None = None
    confidence: float | None = None
    review_required: bool = False
    perspective: Transform | None = None
    rotation: int = 0
    orientation: Transform | None = None
    estimated_angle: float = 0
    applied_angle: float = 0
    skew_confidence: float = 0
    deskew: Transform | None = None
    duration_ms: float = 0
    warnings: list[str] = []
    errors: list[str] = []

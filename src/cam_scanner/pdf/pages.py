import re
from dataclasses import dataclass, replace

from .settings import Edit


@dataclass(frozen=True)
class Page:
    id: str
    source: int
    index: int
    edit: Edit | None = None

    def __post_init__(self) -> None:
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,95}", self.id):
            raise ValueError("Unsafe page identifier")


def select(pages: list[Page], ranges: str | None) -> list[Page]:
    if ranges is None:
        return list(pages)
    output = []
    for token in ranges.split(","):
        bounds = token.split("-")
        if len(bounds) > 2 or not all(x.isdecimal() for x in bounds):
            raise ValueError("Invalid page range")
        first, last = int(bounds[0]), int(bounds[-1])
        if not 1 <= first <= last <= len(pages) or len(output) + last - first >= 100:
            raise ValueError("Invalid range or page limit exceeded")
        output.extend(pages[first - 1 : last])
    return output


class Plan:
    """Immutable source references with occurrence IDs stable across edits."""

    def __init__(self, pages: list[Page]):
        self.serial = 0
        self.pages: list[Page] = []
        for p in pages:
            self.insert(len(self.pages), p)

    def insert(self, position: int, page: Page) -> None:
        if len(self.pages) >= 100 or not 0 <= position <= len(self.pages):
            raise ValueError("Invalid insertion or page limit exceeded")
        if any(p.id == page.id for p in self.pages):
            self.serial += 1
            page = replace(page, id=f"{page.id}.{self.serial}")
        self.pages.insert(position, page)

    def change(self, identifier: str, edit: Edit) -> None:
        ids = [p.id for p in self.pages]
        index = ids.index(identifier)
        self.pages[index] = replace(self.pages[index], edit=edit)

    def delete(self, identifier: str) -> None:
        self.pages.pop([p.id for p in self.pages].index(identifier))

    def reorder(self, ids: list[str]) -> None:
        by_id = {p.id: p for p in self.pages}
        if sorted(ids) != sorted(by_id):
            raise ValueError("Expected a permutation of page IDs")
        self.pages = [by_id[i] for i in ids]

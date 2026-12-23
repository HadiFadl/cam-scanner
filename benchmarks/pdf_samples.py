"""Deterministic test pages with visible page numbers and optional hidden text."""

from pathlib import Path

from PIL import Image, ImageDraw
from pypdf import PdfWriter
from pypdf.annotations import Link
from pypdf.generic import (
    ArrayObject,
    DecodedStreamObject,
    NumberObject,
    RectangleObject,
)
from pypdf.generic import DictionaryObject as D
from pypdf.generic import NameObject as N

from cam_scanner.pdf.encoding import embed
from cam_scanner.pdf.settings import Export


def sheet(index: int = 0) -> Image.Image:
    im = Image.new("RGB", (600, 800), "white")
    draw = ImageDraw.Draw(im)
    for y in range(800):
        v = 195 + y * 50 // 800
        draw.line((0, y, 600, y), fill=(v, v, v))
    for y in range(70, 730, 42):
        draw.text(
            (45, y),
            f"Page {index + 1}     Sample text    123456",
            font_size=24,
            fill="black",
        )
    draw.ellipse((425, 660, 545, 770), outline="red", width=4)
    return im


def document(
    path: Path,
    kinds: list[str],
    *,
    extras: bool = False,
    password: str | None = None,
    signed: bool = False,
    restricted: bool = False,
) -> None:
    with PdfWriter() as writer:
        font = writer._add_object(
            D(
                {
                    N("/Type"): N("/Font"),
                    N("/Subtype"): N("/Type1"),
                    N("/BaseFont"): N("/Helvetica"),
                }
            )
        )
        for i, kind in enumerate(kinds):
            if kind in ("scan", "mixed", "ocr"):
                page = embed(writer, sheet(i), (144, 192), Export(), {}, None)
            else:
                page = writer.add_blank_page(320 + i, 450)
            if kind == "scaled":
                page.mediabox = RectangleObject((10, 20, 330, 470))
                page.cropbox = RectangleObject((20, 30, 320, 460))
                page[N("/UserUnit")] = NumberObject(2)
                page.rotate(90)
            if kind in ("digital", "mixed", "ocr", "scaled", "vector"):
                page["/Resources"][N("/Font")] = D({N("/F1"): font})
                commands = DecodedStreamObject()
                mode = 3 if kind == "ocr" else 0
                content = page.get_contents()
                data = content.get_data() if content is not None else b""
                if kind != "vector":
                    data += f"\nBT /F1 12 Tf {mode} Tr 55 115 Td (Sample {i + 1}) Tj ET".encode()
                if kind != "ocr":
                    data += b"\n1 0 0 RG 45 85 90 55 re S"
                commands.set_data(data)
                page[N("/Contents")] = writer._add_object(commands)
        writer.add_metadata({"/Author": "Synthetic Author"})
        if extras:
            writer.add_outline_item(title="First", page_number=0)
            writer.add_annotation(
                0, Link(rect=(30, 250, 140, 270), url="https://example.invalid/")
            )
            writer.add_attachment("fixture.txt", b"Test")
        if signed or extras:
            form = D({N("/Fields"): ArrayObject()})
            if signed:
                form[N("/SigFlags")] = NumberObject(3)
            writer.root_object[N("/AcroForm")] = writer._add_object(form)
        if password:
            kwargs = {"permissions_flag": 0} if restricted else {}
            writer.encrypt(password, "synthetic-owner", algorithm="AES-256", **kwargs)
        writer.write(path)

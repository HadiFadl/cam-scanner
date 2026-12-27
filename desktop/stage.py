"""Assemble a native desktop tree. Network access is explicit and build-only."""

import argparse
import json
import os
import platform
import shutil
import subprocess
import sys
import tomllib
import zipfile
from hashlib import file_digest
from importlib import metadata
from pathlib import Path
from urllib.request import urlopen

from PIL import Image, ImageDraw

WIN = sys.platform == "win32"
MAC = sys.platform == "darwin"
TARGET = (
    "win32-x64"
    if WIN
    else "darwin-" + ("arm64" if platform.machine() == "arm64" else "x64")
    if MAC
    else "linux-x64"
)
ELECTRON = "45.8.2"
REV = "87416418657359cb625c412a48b6e1d6d41c29bd"
TESS = "https://github.com/tesseract-ocr/tesseract/releases/download/5.5.0/tesseract-ocr-w64-setup-5.5.0.20241111.exe"
VERSION = json.loads(Path("desktop/app/package.json").read_text())["version"]
HASHES = {
    name.lstrip("*"): sha
    for sha, name in (
        row.split() for row in Path("desktop/checksums.txt").read_text().splitlines()
    )
}


def sha(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def resource(kit, name, url, fetch):
    path = kit / name
    if not path.exists() and fetch:
        with urlopen(url, timeout=120) as resp, path.open("xb") as dest:
            shutil.copyfileobj(resp, dest)
    if not path.is_file() or sha(path) != HASHES[name]:
        raise ValueError("Missing or invalid build resource: " + name)
    return path


def icon(folder):
    image = Image.new("RGBA", (512, 512))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((8, 8, 504, 504), 112, "#066d69")
    draw.rounded_rectangle((122, 86, 390, 424), 24, "white")
    for i, end in enumerate((333, 285, 328, 268)):
        draw.rounded_rectangle((170, 156 + i * 52, end, 172 + i * 52), 6, "#22404a")
    draw.rounded_rectangle((56, 242, 456, 274), 14, "#24e4bf")
    image.save(folder / "icon.png")
    image.save(folder / "icon.ico", sizes=[(n, n) for n in (16, 32, 48, 64, 128, 256)])


def ocr(folder, kit, fetch):
    folder.mkdir()
    if WIN:
        exe = resource(kit, "tess.exe", TESS, fetch)
        subprocess.run(
            [
                "7z",
                "x",
                "-y",
                str(exe),
                "-o" + str(folder),
                "tesseract.exe",
                "*.dll",
                "tessdata/configs/*",
                "tessdata/pdf.ttf",
                "doc/LICENSE",
            ],
            check=True,
        )
    elif MAC:
        # A native relocatable macOS Tesseract tree must be supplied by the builder.
        shutil.copytree(kit / "ocr-macos", folder, dirs_exist_ok=True)
    else:
        binary = Path(shutil.which("tesseract"))
        shutil.copy2(binary, folder / "tesseract")
        libs = subprocess.check_output(["ldd", str(binary)], text=True)
        for line in libs.splitlines():
            if "=> /" in line:
                name, _, path, *_ = line.split()
                if name not in {
                    "libc.so.6",
                    "libm.so.6",
                    "libpthread.so.0",
                    "libdl.so.2",
                    "librt.so.1",
                    "libresolv.so.2",
                }:
                    shutil.copy2(path, folder / name)
        data = Path(
            os.environ.get("TESSDATA_PREFIX", "/usr/share/tesseract-ocr/5/tessdata")
        )
        shutil.copytree(data / "configs", folder / "tessdata/configs")
        shutil.copy2(data / "pdf.ttf", folder / "tessdata")
    for lang in ("eng", "ara", "fra", "osd"):
        name = lang + ".traineddata"
        src = resource(
            kit,
            name,
            f"https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/{REV}/{name}",
            fetch,
        )
        shutil.copy2(src, folder / "tessdata" / name)
    for key in ("configs/txt", "configs/pdf", "configs/tsv", "pdf.ttf"):
        if not (folder / "tessdata" / key).is_file():
            raise ValueError(key)


def notices(root):
    out = root / "licenses"
    out.mkdir()
    shutil.copy2("LICENSE", out / "SmartScan-MIT.txt")
    for d in metadata.distributions():
        for f in d.files or []:
            if (
                any(s in f.name.upper() for s in ("LICENSE", "COPYING", "NOTICE"))
                and f.suffix not in (".py", ".pyc")
                and d.locate_file(f).is_file()
            ):
                dest = out / d.name / f.name
                dest.parent.mkdir(exist_ok=True)
                shutil.copy2(d.locate_file(f), dest)
    for pkg in (
        "react",
        "react-dom",
        "scheduler",
        "@fontsource-variable/inter",
        "lucide-react",
    ):
        for f in Path("frontend/node_modules", pkg).glob("LICENSE*"):
            shutil.copy2(f, out / (pkg.replace("/", "-") + "-" + f.name))
    if sys.platform == "linux":
        for file in (root / "ocr").iterdir():
            if not file.is_file():
                continue
            system = Path("/usr/lib/x86_64-linux-gnu", file.name)
            if file.name == "tesseract":
                system = Path("/usr/bin/tesseract")
            result = subprocess.run(
                ["dpkg-query", "-S", str(system)],
                check=False,
                capture_output=True,
                text=True,
            )
            if result.returncode == 0:
                package = result.stdout.partition(":")[0]
                notice = Path("/usr/share/doc", package, "copyright")
                if notice.is_file():
                    shutil.copy2(notice, out / (package + "-copyright.txt"))
    for f in ("python.cdx.json", "frontend.json"):
        shutil.copy2(Path("docs/measurements", f), out / f)
    shutil.copy2("desktop/THIRD_PARTY_LICENSES.txt", out)
    shutil.copy2("desktop/Apache-2.0.txt", out)
    lic = Path(sys.base_prefix) / "LICENSE.txt"
    if not lic.exists():
        lic = Path(os.__file__).parent / "LICENSE.txt"
    if lic.is_file():
        shutil.copy2(lic, out / "Python-LICENSE.txt")


def sign(file):
    if WIN and os.environ.get("SMARTSCAN_CERT_SHA1"):
        subprocess.run(
            [
                "pwsh",
                "-NoProfile",
                "-File",
                "desktop/sign-windows.ps1",
                "-File",
                str(file),
            ],
            check=True,
        )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--kit", type=Path, default=Path("build/kit"))
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    kit = args.kit.resolve()
    kit.mkdir(exist_ok=True, parents=True)
    if not MAC and platform.machine().lower() not in ("amd64", "x86_64"):
        raise ValueError("Expected x64")
    if (
        VERSION != json.loads(Path("frontend/package.json").read_text())["version"]
        or VERSION.replace("-rc.", "rc")
        != tomllib.loads(Path("pyproject.toml").read_text())["project"]["version"]
    ):
        raise ValueError("Versions disagree")
    name = f"electron-v{ELECTRON}-{TARGET}.zip"
    archive = resource(
        kit,
        name,
        f"https://github.com/electron/electron/releases/download/v{ELECTRON}/{name}",
        args.fetch,
    )
    tree = Path("build/SmartScan")
    tree.mkdir()
    if WIN:
        with zipfile.ZipFile(archive) as source:
            source.extractall(tree)
        (tree / "electron.exe").rename(tree / "SmartScan.exe")
    elif MAC:
        subprocess.run(["ditto", "-x", "-k", archive, tree], check=True)
        (tree / "Electron.app").rename(tree / "SmartScan.app")
    else:
        subprocess.run(["unzip", "-q", archive, "-d", tree], check=True)
        (tree / "electron").rename(tree / "SmartScan")
    root = tree / ("SmartScan.app/Contents/Resources" if MAC else "resources")
    (root / "default_app.asar").unlink(missing_ok=True)
    app = root / "app"
    shutil.copytree("desktop/app", app)
    shutil.copy2("ui/messages.json", app / "messages.json")
    icon(app)
    shutil.copytree("build/frozen/backend", root / "backend", symlinks=not WIN)
    shutil.copytree("frontend/dist", root / "frontend")
    ocr(root / "ocr", kit, args.fetch)
    helpdir = root / "help"
    helpdir.mkdir()
    for doc in Path("docs").glob("*.md"):
        shutil.copy2(doc, helpdir / doc.name)
    guide = (
        Path("docs/USER_GUIDE.md")
        .read_text(encoding="utf8")
        .replace(
            "Start the [local app](../README.md) and open http://127.0.0.1:8000/.",
            "Launch SmartScan.",
        )
    )
    (helpdir / "Guide.txt").write_text(
        Path("desktop/Guide.txt").read_text(encoding="utf8") + "\n" + guide,
        encoding="utf8",
    )
    notices(root)
    if WIN:
        sign(tree / "SmartScan.exe")
        sign(root / "backend/backend.exe")
    files = [
        {
            "file": file.relative_to(root).as_posix(),
            "size": file.lstat().st_size,
            "sha256": sha(file),
        }
        for file in sorted(root.rglob("*"))
        if file.is_file()
    ]
    manifest = {
        "version": VERSION,
        "backend": metadata.version("cam-scanner"),
        "frontend": VERSION,
        "schema": 2,
        "platform": TARGET,
        "electron": ELECTRON,
        "tesseract": "5.5.0",
        "tessdata_fast": REV,
        "vision_models": [],
        "files": files,
    }
    (root / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf8")
    print(TARGET, len(files), "resources")


if __name__ == "__main__":
    main()

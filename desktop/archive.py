"""Build distribution files from the staged tree. Always use an empty dist."""

import shutil
import subprocess
import sys
from pathlib import Path

from stage import TARGET, VERSION, sha, sign

tree = Path("build/SmartScan")
out = Path("dist")
out.mkdir(exist_ok=True)
if any(out.iterdir()):
    raise ValueError("Use a clean dist directory")
name = "SmartScan-" + VERSION
if sys.platform == "win32":
    with Path("build/remove.nsh").open("w", encoding="utf-8-sig") as stream:
        for f in sorted(tree.rglob("*"), reverse=True):
            rel = str(f.relative_to(tree)).replace("$", "$$")
            if rel != "SmartScan.exe":
                print(
                    ("RMDir" if f.is_dir() else "Delete") + ' "$INSTDIR\\' + rel + '"',
                    file=stream,
                )
    subprocess.run(
        ["makensis", "/DVERSION=" + VERSION, "desktop/setup.nsi"], check=True
    )
    sign(next(out.glob("*Setup.exe")))
    shutil.make_archive(str(out / (name + "-Windows-x64-Portable")), "zip", tree)
elif sys.platform == "darwin":
    subprocess.run(
        [
            "hdiutil",
            "create",
            "-srcfolder",
            tree / "SmartScan.app",
            out / (name + "-" + TARGET + ".dmg"),
        ],
        check=True,
    )
else:
    shutil.make_archive(
        str(out / (name + "-Linux-x64-Portable")), "gztar", tree.parent, tree.name
    )
shutil.copy2("desktop/THIRD_PARTY_LICENSES.txt", out)
shutil.copy2("docs/measurements/python.cdx.json", out / "SBOM.json")
shutil.copy2("docs/PACKAGING_INVENTORY.md", out)
with (out / "SHA256SUMS.txt").open("x", encoding="utf8") as sums:
    for f in sorted(out.iterdir()):
        if f.name != "SHA256SUMS.txt":
            print(sha(f), f.name, sep="  ", file=sums)
            print(f.name, f.stat().st_size)

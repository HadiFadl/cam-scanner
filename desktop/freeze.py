"""Run from the checkout with the clean packaging environment."""

import subprocess
import sys
from pathlib import Path

command = [
    sys.executable,
    "-m",
    "PyInstaller",
    "--onedir",
    "--noupx",
    "--noconfirm",
    "--clean",
    "--name",
    "backend",
    "--distpath",
    "build/frozen",
    "--workpath",
    "build/work",
    "--specpath",
    "build",
    "--paths",
    str(Path("src").resolve()),
    "--collect-all",
    "pypdfium2_raw",
    "--collect-submodules",
    "uvicorn",
    "--collect-submodules",
    "cam_scanner",
    "--hidden-import",
    "multiprocessing.popen_spawn_win32"
    if sys.platform == "win32"
    else "multiprocessing.popen_spawn_posix",
    "desktop/service.py",
]
subprocess.run(command, check=True)

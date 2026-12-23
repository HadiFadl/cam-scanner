"""Dispatch Windows frozen jobs via private pipes to isolated one-shot processes."""

import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


def operations():
    from .batches import bundle, execute
    from .workers import run

    return {"run": run, "execute": execute, "bundle": bundle}


def dispatch(data: bytes):
    action, args = json.loads(data)
    operation = operations()[action]
    if action == "bundle":
        args[0] = [(Path(source), name) for source, name in args[0]]
        args[1] = Path(args[1])
    else:
        args[0] = Path(args[0])
    operation(*args)


def invoke(action, args):
    # Passwords and library paths stay off the process command line.
    result = subprocess.run(
        [sys.executable, "--smartscan-worker"],
        input=json.dumps([action, args], default=str).encode(),
        stdout=subprocess.DEVNULL,
        creationflags=subprocess.CREATE_NO_WINDOW,
        check=False,
    )
    if result.returncode:
        raise OSError("Frozen worker stopped")


class FrozenPool(ThreadPoolExecutor):
    def submit(self, fn, /, *args):
        if operations().get(fn.__name__) is not fn:
            raise ValueError("Unknown job")
        return super().submit(invoke, fn.__name__, args)

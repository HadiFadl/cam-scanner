"""Frozen entry point. The parent owns the two anonymous control pipes."""

import multiprocessing

if __name__ == "__main__":
    multiprocessing.freeze_support()

import json
import os
import socket
import sys
import threading
from pathlib import Path


def main():
    import cv2
    import uvicorn

    from cam_scanner.ocr.provider import Tesseract
    from cam_scanner.web.app import create_app

    bundle = Path(sys.executable).parent.parent
    ocr = bundle / "ocr"
    os.environ["TESSDATA_PREFIX"] = str(ocr / "tessdata")
    os.environ["SMARTSCAN_TESSERACT"] = str(
        ocr / ("tesseract.exe" if os.name == "nt" else "tesseract")
    )
    if sys.platform == "linux":
        os.environ["LD_LIBRARY_PATH"] = str(ocr)
    config = json.loads(sys.stdin.buffer.readline(32768))
    secret = config["token"]
    if len(secret) != 64 or not secret.isascii():
        raise ValueError("Invalid session")
    library = Path(config["library"])
    status = Tesseract().status()
    if not status["available"] or status.get("missing"):
        raise RuntimeError("OCR unavailable")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        app = create_app(
            library,
            session=secret,
            authority=f"127.0.0.1:{port}",
            frontend=bundle / "frontend",
        )
        server = uvicorn.Server(
            uvicorn.Config(
                app,
                access_log=False,
                log_config=None,
                log_level="critical",
                proxy_headers=False,
                loop="asyncio",
                http="h11",
                ws="none",
            )
        )

        def watch():
            # Either normal close or parent crash closes stdin.
            sys.stdin.buffer.read(1)
            server.should_exit = True

        threading.Thread(target=watch, daemon=True).start()
        print(
            json.dumps(
                {
                    "port": port,
                    "python": sys.version.split()[0],
                    "opencv": cv2.__version__,
                    "ocr": status["version"],
                    "languages": status["languages"],
                }
            ),
            flush=True,
        )
        server.run(sockets=[sock])


if __name__ == "__main__":
    if sys.argv[1:] == ["--smartscan-worker"]:
        from cam_scanner.web.frozen_pool import dispatch

        dispatch(sys.stdin.buffer.read())
    else:
        main()

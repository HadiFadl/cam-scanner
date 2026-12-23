# Phase 8 validation record

SmartScan 1.0.0-rc.1 is unsigned and under test. No clean Windows 11 offline installation has been verified. Follow [installer testing](INSTALLER_TESTING.md) before deployment. See the source repository for subsequent run results and the accompanying SHA256SUMS.txt for exact artifact hashes.

## Development and isolated tests

229 Python tests passed with one Starlette warning. Ten frontend tests and 25 browser checks passed. The Node backup test exercised closed-library backup, restoration and rollback protection. Development tests do not demonstrate clean installation.

On Debian 13 x64 an extracted application tree ran in a network namespace with only loopback. The Electron shell displayed the document library under Xvfb. The frozen service ran with no usable system PATH. Four synthetic image cases exercised Optical Scan, OCR and searchable PDF export. The test checked recognized keywords and nonempty PDF extraction, indexed search after service restart and a four-entry ZIP. It also rejected unauthenticated requests, the wrong Host and a foreign Origin.

Startup tracing saw failed non-loopback address probes. No successful external connection was observed in that trace. This does not establish zero attempts or cover every processing and crash path. The machine has development tools and OS libraries. No OS reboot or disconnected Windows installation occurred.

## Outstanding gates

Confirm all scenarios A–O, including visual RTL and text alignment, source preservation, digital PDFs, reboot, offline help, upgrade and retained data after uninstall on a fresh disconnected Windows 11 machine. Assess low disk, interrupted installs, repair, screen scaling, user acceptance, signing and redistribution rights. No production vision model is advertised. Windows 10, clean Linux and macOS installations remain unverified.

## Debian 13 x64 archive

SmartScan-1.0.0-rc.1-Linux-x64-Portable.tar.gz measured 256,606,066 bytes, with a 631,599,239-byte extracted tree by du -sb. SHA-256 was `cd5e770f58aa8504506f8c622a18455b9a50f6d79044314d00751f975783feac`. The four distribution checksums passed. This evaluation build used the local verified kit. It carries an earlier copy of this report.

[Desktop screenshot](screenshots/desktop-linux.png) from the extracted archive. The shell reported 5,371 ms to its rendered-library check including a deliberate 1,800 ms delay. Service startup measured separately took 1,859 ms and restart took 1,652 ms. One synthetic page per case, including upload, Optical Scan, OCR, export, download and PDF parsing, took 2,736 ms English, 1,345 ms Arabic, 1,465 ms French and 1,784 ms mixed. These single observations are not throughput guarantees.

Reproduce inside a disposable network namespace with only loopback enabled, no default routes, Xvfb and iproute2. Use the development venv for the test driver. Set TRACE_STARTUP=1 with strace installed for the second pass.

```sh
desktop/test-isolated.sh "/workspace/Offline test/SmartScan"
```

The repeated startup trace passed in 14,286 ms with tracing and the same deliberate delay. Two IPv6 port 443 probes and two IPv4 port 0 probes returned ENETUNREACH. Loopback used an ephemeral port. These connect calls alone do not establish a DNS query or HTTP transfer. The isolated processing checks passed again. [Engine and application CI](https://github.com/HadiFadl/cam-scanner/actions/runs/51411631669) passed on 5d480ea.

## Windows builds

The [first attempt](https://github.com/HadiFadl/cam-scanner/actions/runs/51356044871) failed its installed smoke test. The [instrumented attempt](https://github.com/HadiFadl/cam-scanner/actions/runs/51411631555) installed silently in 6.904 seconds on Windows Server 2025 but the first image import timed out. Reject those artifacts. A subsequent intermediate commit failed lint due to a missing explicit subprocess check argument. Commit 7867ec7 corrected the lint issue and includes the dedicated Windows worker dispatcher. A Linux source test driving the JSON worker through the four synthetic cases and batch archive passed. This does not substitute for native tests.

### Passing Windows Server 2025 x64 candidate

[Run 51413037766](https://github.com/HadiFadl/cam-scanner/actions/runs/51413037766) at 7867ec7 passed. The [seven-day artifact](https://github.com/HadiFadl/cam-scanner/actions/runs/51413037766/artifacts/17696407429) contains dist and build/windows.png. Both outputs are unsigned. These measurements come from the builder. The cloud workspace received HTTP Forbidden when downloading the artifact for independent readback.

| File | Bytes | SHA-256 |
|---|---:|---|
| SmartScan-1.0.0-rc.1-Windows-x64-Full-Offline-Setup.exe | 278448439 | `ef164fe4e2002d60db735d37d98198463e49bf6e97ab6795da2e9d225ec89b5a` |
| SmartScan-1.0.0-rc.1-Windows-x64-Portable.zip | 279113779 | `07174cddb90eed611f6bbba197a6ea874748a8d80873a8bef1e65978444d6c40` |

Silent per-user setup took 6,956 ms. The installed service started in 1,578 ms and restarted in 1,515 ms. English, Arabic, French and mixed single-page cases took 5,500, 4,797, 4,843 and 5,047 ms respectively using Tesseract 5.5.0.20241111. The service checks included batch ZIP integrity and persisted search. The Electron library check took 4,296 ms including the screenshot delay. The shell exited, the process check passed and silent uninstall removed SmartScan.exe. The installer UI was not captured. The portable ZIP was generated without a separate launch test. The hosted runner had network access and build tools. No offline Windows certification, complete removal audit, upgrade proof or uninstall data retention test is implied.

# Optional vision providers

SmartScan ships no new vision weights. Its default detector runs locally with OpenCV. The model status in Quality and processing refers to vision only. OCR uses separately installed Tesseract language data.

The trusted development interface is detect(rgb, options, provider=(model, path)). The immutable model entries in src/cam_scanner/segmentation.py form an empty allowlist until approval. Each entry requires source, code and weight licenses, version, download location, SHA-256, input edge, limitations and timeout. There is no HTTP path, upload handler, network fetch or model installer. A verified file is read once, capped at 32 MiB and sent as bytes to an isolated Python invocation. The OpenCV CPU worker accepts normalized RGB NCHW with a square edge of 64–1024 and expects one matching probability channel. It rejects nonfinite or out-of-range values. The parent enforces a deadline up to 15 seconds and checks binary output size and values.

With a provider supplied, the detector tries it only after unsuccessful traditional detection without a bright-paper proposal. A model contour must pass the same geometric and text checks and can only suggest a manual crop. Missing files, bad checksums, errors and timeouts return to the existing review path. Tests exercise rejection and failure paths. Successful inference, memory use of actual networks and GPU execution are unverified. A subprocess is not a security sandbox.

## Selection review

A learned page mask could improve textured scenes, but median ordinary IoU already reached 0.99624 and all textured cases had proposals. The main unresolved questions are how to establish safe acceptance on real clutter and how to avoid cutting off marginal notes. A foreground saliency model may select individual objects instead of the sheet. No representative held-out photographs or approved weights were provided. No neural accuracy or speed results are available.

DocUNet-style grids and DewarpNet-style mappings need real paired pages, licensed checkpoints and checks for folds, Jacobian sign, clipping and coordinate alignment. Book Scan therefore measures line curvature and adjusts illumination only. No generative restoration, page splitting or inferred handwriting is used.

Tesseract met the individual clean-language targets. ArabicOcr delegates to EasyOCR and can fetch models and print sensitive text. Neither it nor PaddleOCR ran in this comparison. No new model downloads were authorized or performed. The multilingual and column issues remain open. See [license review](MODEL_LICENSES.md).

## Experimental desktop crop review

On an image whose traditional scan returns candidate outlines, open Crop and
choose **Compare outlines with local model**. SmartScan sends a bounded montage
of the original preview with labeled outlines to Ollama on the same machine.
The model can choose an existing outline or abstain. Inspect all four edges,
keep the previous outline or adjust the handles. Only **Apply crop** saves it.

An operator can enable the experiment by running Ollama on
`127.0.0.1:11434` with cloud features disabled (`OLLAMA_NO_CLOUD=1`) and
launching the packaged SmartScan desktop app with `SMARTSCAN_OLLAMA_DIGEST`
set to the exact 64-character digest of an already installed vision model
reported by Ollama's `GET /api/tags`. Use a trusted local runtime and verify
the installation with internet access blocked. The experiment requires the
authenticated desktop service. It does not install models or access the
browser library. Cancelling discards the suggestion in SmartScan. The
local runtime may finish an in-flight comparison before becoming available again.

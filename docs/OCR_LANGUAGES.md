# Offline language setup

SmartScan uses Tesseract 5 through its executable. The application never downloads models. Standard scanning, PDF preservation and the library can run without Tesseract. Install the desired language files explicitly. Use a complete tessdata directory including the configs for pdf, txt and tsv, and pdf.ttf. Restart the backend after changing the environment.

## Debian or Ubuntu

```sh
sudo apt-get update
sudo apt-get install tesseract-ocr tesseract-ocr-eng tesseract-ocr-ara tesseract-ocr-fra tesseract-ocr-osd poppler-utils fonts-dejavu-core
```

## macOS

```sh
brew install tesseract tesseract-lang poppler
```

Install DejaVu Sans or set SMARTSCAN_FONT to its absolute path for the synthetic fixtures.

## Windows

Use the [Tesseract installation guide](https://tesseract-ocr.github.io/tessdoc/Installation.html) to choose a trusted Windows build. Include Arabic and French in the optional language packs. If necessary, copy ara.traineddata and fra.traineddata from [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast) into a writable copy of the full tessdata directory. In PowerShell, adapt the following to your installation.

```powershell
$env:SMARTSCAN_TESSERACT = 'C:\Program Files\Tesseract-OCR\tesseract.exe'
$env:TESSDATA_PREFIX = 'C:\Program Files\Tesseract-OCR\tessdata'
& $env:SMARTSCAN_TESSERACT --list-langs
.\scripts\start-dev.ps1
```

## Verification

```sh
tesseract --version
tesseract --list-langs
uv run --locked cam-scanner ocr-languages
```

eng recognizes English, ara Arabic and fra French. osd supplies script and orientation evidence. Choose installed language codes joined with +, for example eng+ara+fra. The API accepts up to five model identifiers. The preferences screen stores defaults, and the editor can request a different set for individual pages. Script evidence is advisory. Latin letters alone cannot distinguish French from English.

On the development Cloud machine the complete local data directory is /workspace/tessdata. Set `export TESSDATA_PREFIX=/workspace/tessdata` in the launching shell. This directory is outside Git. Only the Linux setup was exercised. The installed English and OSD packs were reused. The authorized Arabic and French test packs came from the official tessdata_fast repository. Tesseract and tessdata_fast declare Apache-2.0. Check each distribution's notices, model licenses, fonts and binary dependencies before shipping. No executable or model is bundled.

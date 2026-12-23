# Installing the release candidate

This unsigned candidate is for testing. Windows 11 x64 is the primary target. A clean disconnected Windows 11 installation remains a release gate. Windows 10 is unverified and ordinary Home and Pro editions reached end of support in October 2025. Only use a maintained OS. No stable release or minimum hardware certification is available.

1. On a connected machine obtain the complete Full Offline Setup and SHA256SUMS.txt. Transfer them on trusted media. Verify the hash against a trusted copy using Get-FileHash in PowerShell. Do not bypass SmartScreen or organizational restrictions.
2. Close SmartScan and back up your library before upgrading. Run Setup as the intended user. Choose a new empty folder, select shortcuts, complete installation and launch SmartScan. No developer tools, internet, accounts or separate OCR installation should be needed.
3. In Help → Diagnostics verify resources, space, English, Arabic, French and orientation detection. Use F1 for the bundled guide. If a file is missing, reinstall from the complete verified package. No online repair is attempted.
4. Use Apps → Installed apps to uninstall the version you no longer need. Your managed data, backups and separately saved exports are retained. Do not remove a library unless you have independently verified your backup.

Portable Windows builds should be fully extracted to a short local path before launching SmartScan.exe. They use the same user profile, not the USB drive. Linux evaluation archives use tar -xzf followed by ./SmartScan/SmartScan in a supported desktop session. Removing the extracted program folder leaves the separate profile intact. Reserve space for the unpacked application plus working data, previews and backups. The default managed data budget is 4 GiB.

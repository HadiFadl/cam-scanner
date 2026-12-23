# Offline troubleshooting

- If Setup fails, check the trusted checksum, user permissions, available space and whether the destination is empty. Stop if signature or security policy checks fail.
- If launch fails, close other instances, allow local loopback under your administrator’s policy and check profile permissions. Preserve the library before repairs. Never delete the database to bypass a schema warning.
- If recognition fails, open Help → Diagnostics and verify the installed resources and languages. Restore damaged files by reinstalling the same verified complete package. For poor Arabic results check orientation, language selection and the original image.
- For interrupted processing restart and review affected pages before retrying. If output is missing, verify the export destination is writable and has enough space.
- For recovery follow [Backup and restore](BACKUP_RESTORE.md). Keep a copy of the affected profile. Review local diagnostics before sharing. Never send documents or recognition results with a support request.

## Windows shows menus and an empty window

Quit all instances. On RC1 try launching SmartScan.exe with --disable-gpu from the program directory. RC2 uses software rendering by default and explicitly serves JavaScript modules with the correct MIME type. Use the SmartScan menu to back up first, then install in a new empty program directory. Keep the existing profile. Confirm the version in Help → Diagnostics. If the problem persists, export diagnostics and check desktop.log in the profile for interface startup errors. Omit personal paths and never share the library itself.

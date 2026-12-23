@echo off
powershell.exe -NoProfile -File "%~dp0start-dev.ps1"
exit /b %errorlevel%

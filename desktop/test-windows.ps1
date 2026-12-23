$ErrorActionPreference = 'Stop'
$target = Join-Path $env:RUNNER_TEMP "SmartScan test $([guid]::NewGuid())"
$installer = (Get-ChildItem dist/*Setup.exe).FullName
$elapsed = Measure-Command {
    $run = Start-Process $installer -ArgumentList "/S /D=$target" -PassThru -Wait
    if ($run.ExitCode -ne 0) { throw "Setup failed" }
}
Write-Host "Setup duration $($elapsed.TotalMilliseconds) ms"
uv run --locked python desktop/smoke.py $target
if ($LASTEXITCODE) { throw "Installed backend failed" }
$env:SMARTSCAN_SMOKE='1'
$ui = Start-Process "$target/SmartScan.exe" -PassThru -RedirectStandardOutput "$env:RUNNER_TEMP/desktop.log"
if (!$ui.WaitForExit(90000) -or $ui.ExitCode -ne 0) { throw "Desktop did not start and exit" }
Get-Content "$env:RUNNER_TEMP/desktop.log"
$screen = Get-ChildItem "$env:TEMP/SmartScan-smoke-*/screen.png" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$screen) {throw "Missing screenshot"}
Copy-Item $screen.FullName build/windows.png
if (Get-Process | Where-Object { $_.Path -like "$target\*" }) { throw "Orphan process" }
$uninstall = Start-Process "$target/Uninstall.exe" -ArgumentList '/S' -PassThru -Wait
Start-Sleep -Seconds 3
if ($uninstall.ExitCode -ne 0 -or (Test-Path "$target/SmartScan.exe")) { throw "Uninstall failed" }

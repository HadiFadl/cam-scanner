$ErrorActionPreference = 'Stop'
$target = Join-Path $env:RUNNER_TEMP "SmartScan test $([guid]::NewGuid())"
$installer = (Get-ChildItem dist/*Setup.exe).FullName
$elapsed = Measure-Command {
    $run = Start-Process $installer -ArgumentList "/S /D=$target" -PassThru -Wait
    if ($run.ExitCode -ne 0) { throw "Setup failed" }
}
Write-Host "::notice::Setup duration $($elapsed.TotalMilliseconds) ms"
$env:PYTHONUTF8='1'
uv run --locked python desktop/smoke.py $target 2>&1 | Tee-Object "$env:RUNNER_TEMP/service.log"
Write-Host "::notice::Service $((Get-Content "$env:RUNNER_TEMP/service.log" -Tail 22) -join ' ')"
if ($LASTEXITCODE) { throw "Installed backend failed" }
$env:SMARTSCAN_SMOKE='1'
$ui = Start-Process "$target/SmartScan.exe" -PassThru -RedirectStandardError "$env:RUNNER_TEMP/ui.err" -RedirectStandardOutput "$env:RUNNER_TEMP/desktop.log"
if (!$ui.WaitForExit(90000) -or $ui.ExitCode -ne 0) { Write-Host "::error::UI $($ui.ExitCode) $((Get-Content "$env:RUNNER_TEMP/ui.err" -Tail 8) -join ' ')"
    throw "Desktop did not start and exit" }
Write-Host "::notice::UI $((Get-Content "$env:RUNNER_TEMP/desktop.log") -join ' ')"
$screen = Get-ChildItem "$env:TEMP/SmartScan-smoke-*/screen.png" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$screen) {throw "Missing screenshot"}
Copy-Item $screen.FullName build/windows.png
if (Get-Process | Where-Object { $_.Path -like "$target\*" }) { throw "Orphan process" }
node desktop/test-import.cjs "$target/SmartScan.exe"
if ($LASTEXITCODE) { throw "Installed UI import failed" }
$uninstall = Start-Process "$target/Uninstall.exe" -ArgumentList '/S' -PassThru -Wait
Start-Sleep -Seconds 3
if ($uninstall.ExitCode -ne 0 -or (Test-Path "$target/SmartScan.exe")) { throw "Uninstall failed" }

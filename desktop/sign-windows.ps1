# Use only on a controlled build machine with an approved code-signing certificate.
param([Parameter(Mandatory)][string]$File)
$ErrorActionPreference = 'Stop'
if ($env:SMARTSCAN_CERT_SHA1 -notmatch '^[a-fA-F0-9]{40}$') {throw 'Missing certificate thumbprint'}
if ($env:SMARTSCAN_TIMESTAMP_URL -notmatch '^https?://') {throw 'Missing timestamp authority'}
& signtool.exe sign /sha1 $env:SMARTSCAN_CERT_SHA1 /fd SHA256 /tr $env:SMARTSCAN_TIMESTAMP_URL /td SHA256 $File
if ($LASTEXITCODE) {throw 'Signing failed'}
& signtool.exe verify /pa $File
if ($LASTEXITCODE) {throw 'Signature verification failed'}

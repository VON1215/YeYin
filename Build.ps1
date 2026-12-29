$ErrorActionPreference = 'Stop'
# Run from a DevEco CLI environment with ohpm and hvigorw on PATH.
Push-Location -LiteralPath $PSScriptRoot
try {
    if (-not (Test-Path -LiteralPath 'build-profile.json5')) {
        Copy-Item -LiteralPath 'build-profile.example.json5' -Destination 'build-profile.json5'
    }
    & ohpm install
    if ($LASTEXITCODE -ne 0) { throw 'OHPM failed.' }
    & hvigorw --mode module -p product=default -p module=entry@default -p buildMode=debug assembleHap --no-daemon
    if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }
    Get-ChildItem -LiteralPath 'entry\build\default\outputs\default' -Filter '*.hap'
} finally { Pop-Location }

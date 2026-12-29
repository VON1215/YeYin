$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Join-Path ([IO.Path]::GetTempPath()) ('yueting-hap-gate-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path (Join-Path $root 'packages') | Out-Null
$gate = Join-Path $PSScriptRoot 'Verify-ReleaseHap.ps1'
function New-Fixture([string]$Name, [string[]]$Entries) {
    $path = Join-Path (Join-Path $root 'packages') $Name
    $zip = [IO.Compression.ZipFile]::Open($path, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($entry in $Entries) {
            $item = $zip.CreateEntry($entry)
            $writer = [IO.StreamWriter]::new($item.Open())
            try { $writer.Write('synthetic only') } finally { $writer.Dispose() }
        }
    } finally { $zip.Dispose() }
    return $path
}
function Assert([bool]$Value, [string]$Message) { if (-not $Value) { throw $Message } }
function Assert-Fails([scriptblock]$Action, [string]$Pattern) {
    $failed = $false
    try { & $Action | Out-Null } catch { if ($_.Exception.Message -match $Pattern) { $failed = $true } else { throw } }
    Assert $failed ('Expected failure: ' + $Pattern)
}
try {
    $ok = New-Fixture 'release.hap' @('ets/modules.abc','module.json')
    $debug = New-Fixture 'debug.hap' @('ets/modules.abc','module.json','ets/sourceMaps.map')
    $bad = New-Fixture 'nested.hap' @('ets/modules.abc','module.json','resources/rawfile/SOURCEMAPS.MAP')
    $notHap = New-Fixture 'not.hap' @('readme.txt')
    $map = Join-Path $root 'sourceMaps.map'; [IO.File]::WriteAllText($map, 'synthetic internal map')
    $archive = Join-Path $root 'private-symbols'
    Assert-Fails { & $gate -HapPath $ok -SourceMapPath $map -InternalSymbolDirectory (Join-Path $root 'packages\symbols') } 'separate'
    $before = (Get-FileHash -LiteralPath $ok -Algorithm SHA256).Hash
    $result = & $gate -HapPath $ok -SourceMapPath $map -InternalSymbolDirectory $archive
    Assert ($result.HapSha256 -eq $before -and $result.SourceMapCount -eq 0) 'Release gate or artifact hash failed'
    Assert ((Get-FileHash -LiteralPath $ok -Algorithm SHA256).Hash -eq $before) 'HAP was modified'
    Assert (Test-Path -LiteralPath $result.InternalSourceMap -PathType Leaf) 'Internal map not retained'
    Assert ((Get-FileHash -LiteralPath $result.InternalSourceMap -Algorithm SHA256).Hash -eq (Get-FileHash -LiteralPath $map -Algorithm SHA256).Hash) 'Map changed'
    $again = & $gate -HapPath $ok -SourceMapPath $map -InternalSymbolDirectory $archive
    Assert ($again.InternalSourceMap -eq $result.InternalSourceMap) 'Same artifact map not idempotent'
    Assert-Fails { & $gate -HapPath $debug -CheckOnly } 'sourceMaps\.map'
    Assert-Fails { & $gate -HapPath $bad -CheckOnly } 'sourceMaps\.map'
    Assert-Fails { & $gate -HapPath $notHap -CheckOnly } 'modules\.abc'
    $debugResult = & $gate -HapPath $debug -Mode Debug -CheckOnly
    Assert ($debugResult.SourceMapCount -eq 1) 'Debug source map absent'
    Assert-Fails { & $gate -HapPath $ok -Mode Debug -CheckOnly } 'sourceMaps\.map'
    [IO.File]::WriteAllText($map,'different map')
    Assert-Fails { & $gate -HapPath $ok -SourceMapPath $map -InternalSymbolDirectory $archive } 'conflict'
    'PASS: release map omission, debug retention, signed-byte preservation, private archive idempotence/conflict and malformed archive rejection.'
} finally {
    # The randomly generated direct child of the OS temp directory is the only recursive cleanup target.
    $resolved = (Resolve-Path -LiteralPath $root).Path
    $tempParent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
    if ([IO.Path]::GetDirectoryName($resolved) -eq $tempParent -and [IO.Path]::GetFileName($resolved) -match '^yueting-hap-gate-[0-9a-f]{32}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    } else { throw 'Refusing unsafe test cleanup path' }
}

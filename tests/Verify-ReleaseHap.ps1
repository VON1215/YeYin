[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$HapPath,
    [ValidateSet('Release','Debug')][string]$Mode = 'Release',
    [switch]$CheckOnly,
    [string]$SourceMapPath,
    [string]$InternalSymbolDirectory
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$hap = Get-Item -LiteralPath $HapPath -ErrorAction Stop
if ($hap.PSIsContainer -or $hap.Extension -ine '.hap') { throw 'Expected a single HAP file.' }
if ($Mode -eq 'Debug' -and -not $CheckOnly) { throw 'Debug HAP validation must use -CheckOnly; its sourceMaps.map remains embedded.' }
if (-not $CheckOnly -and (-not $SourceMapPath -or -not $InternalSymbolDirectory)) {
    throw 'Release acceptance requires the matching build sourceMaps.map and a separate internal symbol directory, or explicit -CheckOnly.'
}

# Read the archive directory; never extract, repackage, strip, or re-sign.
# Open with read sharing only, so another Windows writer cannot replace the
# package between the directory inspection and the exact artifact SHA256.
$stream = [IO.File]::Open($hap.FullName, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
try {
    $zip = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Read, $true)
    try {
        $mapCount = 0; $abcCount = 0
        foreach ($entry in $zip.Entries) {
            $normalized = $entry.FullName.Replace('\','/')
            $base = ($normalized -split '/')[-1]
            if ($base -ieq 'sourceMaps.map') { $mapCount++ }
            if ($normalized -ceq 'ets/modules.abc') { $abcCount++ }
        }
        if ($abcCount -ne 1) { throw 'Expected one ets/modules.abc entry in the HAP.' }
        if ($Mode -eq 'Release' -and $mapCount -ne 0) {
            throw "Release HAP rejected: $mapCount sourceMaps.map entry/entries present. Rebuild in release mode; do not edit a signed HAP."
        }
        if ($Mode -eq 'Debug' -and $mapCount -lt 1) { throw 'Debug HAP rejected: sourceMaps.map not found.' }
    } finally { $zip.Dispose() }
    $stream.Position = 0
    $hapHash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash
} finally { $stream.Dispose() }

$internalMap = $null; $mapHash = $null
if (-not $CheckOnly) {
    # Caller must supply the map emitted by this exact release build, before a
    # newer compile changes the cache. A HAP/map hash pair records provenance;
    # a map hash alone cannot prove association with the compiled bytecode.
    $map = Get-Item -LiteralPath $SourceMapPath -ErrorAction Stop
    if ($map.PSIsContainer -or $map.Name -ine 'sourceMaps.map' -or $map.Length -le 0) {
        throw 'Expected the nonempty matching release sourceMaps.map file.'
    }
    $internalRoot = [IO.Path]::GetFullPath($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($InternalSymbolDirectory))
    $hapDirectory = [IO.Path]::GetFullPath($hap.DirectoryName).TrimEnd('\','/')
    $internalPrefix = $internalRoot.TrimEnd('\','/')
    if ($internalPrefix.Equals($hapDirectory,[StringComparison]::OrdinalIgnoreCase) -or
        $internalPrefix.StartsWith($hapDirectory + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) {
        throw 'Internal symbol directory must be separate from the HAP distribution directory.'
    }
    $artifactDir = Join-Path $internalRoot $hapHash
    New-Item -ItemType Directory -Path $artifactDir -Force | Out-Null
    $internalMap = Join-Path $artifactDir 'sourceMaps.map'
    $mapHash = (Get-FileHash -LiteralPath $map.FullName -Algorithm SHA256).Hash
    if (-not (Test-Path -LiteralPath $internalMap)) { [IO.File]::Copy($map.FullName,$internalMap,$false) }
    if ((Get-FileHash -LiteralPath $internalMap -Algorithm SHA256).Hash -ne $mapHash) {
        throw 'Internal source map conflict for this exact HAP SHA256; existing artifact not overwritten.'
    }
    $manifest = Join-Path $artifactDir 'artifact.json'
    $data = [ordered]@{ hapSha256=$hapHash; sourceMapSha256=$mapHash; mode='Release'; artifactName=$hap.Name }
    if (-not (Test-Path -LiteralPath $manifest)) {
        $json = $data | ConvertTo-Json -Compress
        [IO.File]::WriteAllText($manifest,$json,[Text.UTF8Encoding]::new($false))
    } else {
        $old = Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json
        if ($old.hapSha256 -ne $hapHash -or $old.sourceMapSha256 -ne $mapHash -or $old.mode -ne 'Release') {
            throw 'Internal release manifest conflict; existing artifact not overwritten.'
        }
    }
}
[pscustomobject]@{
    Mode = $Mode
    HapSha256 = $hapHash
    SourceMapCount = $mapCount
    BytecodeCount = $abcCount
    InternalSourceMap = $internalMap
    SourceMapSha256 = $mapHash
    CheckOnly = [bool]$CheckOnly
}

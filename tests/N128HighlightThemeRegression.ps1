param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

# N128: the four preset highlight dots and the custom rainbow dot must read as
# five equal circles (30vp outer, 14vp custom core) while their touch wrappers
# stay 44vp. Entering the custom background screen from paper/blue/rose/night
# must keep the named global theme tokens selected until a colour is changed.
$Scale = 3.5
$MinTouchVp = 44.0
$ExpectedDotVp = 30.0
$ExpectedCoreVp = 14.0
$MinTouchPx = [int][Math]::Floor($MinTouchVp * $Scale)
$Themes = @('paper', 'blue', 'rose', 'night')
$BgHex = @{ paper = 'f1eddf'; blue = 'dae5ec'; rose = 'efdfdf'; night = '222823' }
$SurfaceHex = @{ paper = 'f6f4eb'; blue = 'e8eff3'; rose = 'f5ebeb'; night = '303631' }

function Save-Shot([string]$Name) {
    & hdc -t $Device shell rm -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    Start-Sleep -Milliseconds 350
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory ($Name + '.jpeg')) | Out-Null
}

function Wait-Gone([string]$Id, [int]$Seconds = 8) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try { $present = @(Get-UiNodes $Device | Where-Object id -eq $Id).Count -gt 0 } catch { $present = $false }
        if (-not $present) { return }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "N128 UI target did not close: $Id"
}

function Get-ThemeHex([string]$Id) {
    $raw = Get-RawUiAttributes $Device $Id
    if (-not $raw) { return '' }
    $value = [string]$raw.backgroundColor
    if ($value -match '([0-9a-fA-F]{6})$') { return $Matches[1].ToLowerInvariant() }
    return ''
}

function Wait-Bg([string]$Id, [string]$ExpectedHex, [string]$Label, [int]$Seconds = 8) {
    $want = $ExpectedHex.ToLowerInvariant()
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $got = Get-ThemeHex $Id
        if ($got -eq $want) { return }
        Start-Sleep -Milliseconds 220
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "N128 $Label ($Id) background expected #$want, got '$got'"
}

function Get-Node([object]$Nodes, [string]$Id) {
    return @($Nodes | Where-Object { $_.id -eq $Id } | Select-Object -First 1)[0]
}

function Assert-BoxSize([object]$Node, [double]$Vp, [string]$Label) {
    if (-not $Node) { throw "N128 $Label is missing" }
    $w = [double]$Node.bounds[2] - [double]$Node.bounds[0]
    $h = [double]$Node.bounds[3] - [double]$Node.bounds[1]
    $expected = [double]$Vp * $Scale
    if ([Math]::Abs($w - $expected) -gt 6 -or [Math]::Abs($h - $expected) -gt 6) {
        throw "N128 $Label expected ${Vp}vp, got ${w}x${h}px"
    }
    return $Node
}

function Read-HighlightNodes {
    $deadline = [DateTime]::UtcNow.AddSeconds(8)
    do {
        $nodes = @(Get-UiNodes $Device)
        if ((Get-Node $nodes 'speechHighlightDot_3') -and (Get-Node $nodes 'speechHighlightCustomCore')) { return $nodes }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'N128 highlight dots did not appear'
}

function Open-StylePanel {
    if (@(Get-UiNodes $Device | Where-Object id -eq 'readingStylePanel').Count -gt 0) { return }
    Set-ReaderControls $Device $true
    Click-UiNode $Device (Wait-UiNode $Device 'readerStyle' 8) | Out-Null
    Wait-UiNode $Device 'readingStylePanel' 8 | Out-Null
    Start-Sleep -Milliseconds 500
}

function Open-MoreBackgrounds {
    Open-StylePanel
    if (-not (Get-Node @(Get-UiNodes $Device) 'readingTheme_custom')) {
        Click-UiNode $Device (Wait-UiNode $Device 'readingMoreBackgrounds' 8) | Out-Null
        Wait-UiNode $Device 'readingTheme_custom' 8 | Out-Null
        Start-Sleep -Milliseconds 450
    }
}

function Close-StylePanel {
    $nodes = @(Get-UiNodes $Device)
    if (-not ($nodes | Where-Object id -eq 'readingStyleClose')) {
        Click-UiNode $Device (Wait-UiNode $Device 'readingStyleBack' 8) | Out-Null
        Start-Sleep -Milliseconds 350
    }
    Click-UiNode $Device (Wait-UiNode $Device 'readingStyleClose' 8) | Out-Null
    Wait-Gone 'readingStylePanel'
    Start-Sleep -Milliseconds 350
}

$checkMark = [string][char]0x2713
$originalTheme = $null
$originalBgHex = ''
$restored = $false

try {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 500
    Start-ReaderApp $Device
    $null = Open-FixtureBook $Device 'punctuation-layout' 0
    Wait-ReaderSettled $Device 12
    Start-Sleep -Milliseconds 600
    $originalBgHex = Get-ThemeHex 'readerContent'
    if (-not $originalBgHex) { throw 'N128 could not read the starting reader background' }
    Open-MoreBackgrounds
    $selected = @(Get-UiNodes $Device) | Where-Object { $_.id -like 'readingTheme_*' -and $_.text -eq $checkMark } | Select-Object -First 1
    if (-not $selected -or $selected.id -eq 'readingTheme_custom') {
        throw "N128 cannot identify a restorable named starting theme for #$originalBgHex"
    }
    $originalTheme = $selected.id
    Write-Output "N128 starting background=#$originalBgHex theme=$originalTheme"

    foreach ($theme in $Themes) {
        Open-MoreBackgrounds
        Click-UiNode $Device (Wait-UiNode $Device ("readingTheme_" + $theme) 8) | Out-Null
        Wait-Bg 'readerContent' $BgHex[$theme] "$theme reader page"
        Wait-Bg 'readingStylePanel' $SurfaceHex[$theme] "$theme background picker"
        Save-Shot ("n128-" + $theme + "-backgrounds")
        Close-StylePanel

        Set-ReaderControls $Device $true
        Click-UiNode $Device (Wait-UiNode $Device 'readerListen' 8) | Out-Null
        Wait-UiNode $Device 'speechHighlights' 10 | Out-Null
        Wait-UiNode $Device 'speechHighlightColor' 8 | Out-Null
        Start-Sleep -Milliseconds 450
        Wait-Bg 'speechHighlights' $SurfaceHex[$theme] "$theme highlight card"
        $nodes = Read-HighlightNodes
        $dots = @()
        for ($index = 0; $index -lt 4; $index++) {
            $dots += Assert-BoxSize (Get-Node $nodes ("speechHighlightDot_" + $index)) $ExpectedDotVp ("$theme preset dot $index")
            $null = Assert-BoxSize (Get-Node $nodes ("speechHighlightSwatch_" + $index)) $MinTouchVp ("$theme preset wrapper $index")
        }
        $custom = Assert-BoxSize (Get-Node $nodes 'speechHighlightCustomDot') $ExpectedDotVp "$theme custom rainbow dot"
        $core = Assert-BoxSize (Get-Node $nodes 'speechHighlightCustomCore') $ExpectedCoreVp "$theme custom core"
        $null = Assert-BoxSize (Get-Node $nodes 'speechHighlightColor') $MinTouchVp "$theme custom wrapper"
        $centerYs = @($dots + $custom | ForEach-Object { ([double]$_.bounds[1] + [double]$_.bounds[3]) / 2 })
        $minY = ($centerYs | Measure-Object -Minimum).Minimum
        $maxY = ($centerYs | Measure-Object -Maximum).Maximum
        if (($maxY - $minY) -gt 4) { throw "N128 $theme five highlight dots are not vertically centred on one line: delta=$($maxY - $minY)px" }
        if (([double]$core.bounds[3]) -gt ([double]$custom.bounds[3] + 1) -or ([double]$core.bounds[1]) -lt ([double]$custom.bounds[1] - 1)) {
            throw "N128 $theme custom core escaped the rainbow circle"
        }
        Save-Shot ("n128-" + $theme + "-listening")
        Write-Output ("N128 {0} highlight dots: presets 30vp + custom 30vp, core 14vp, wrappers 44vp, card surface #{1}" -f $theme, $SurfaceHex[$theme])
        Click-UiNode $Device (Wait-UiNode $Device 'listeningPanelClose' 8) | Out-Null
        Wait-Gone 'listeningPanelClose'

        # Entering the custom picker must not convert the named global theme.
        Open-MoreBackgrounds
        Click-UiNode $Device (Wait-UiNode $Device 'readingTheme_custom' 8) | Out-Null
        Wait-UiNode $Device 'readingBgRect' 8 | Out-Null
        Start-Sleep -Milliseconds 500
        Wait-Bg 'readingStylePanel' $SurfaceHex[$theme] "$theme custom-background screen keeps named surface"
        Save-Shot ("n128-" + $theme + "-custom-entry")
        Click-UiNode $Device (Wait-UiNode $Device 'readingBgBack' 8) | Out-Null
        Wait-UiNode $Device ("readingTheme_" + $theme) 8 | Out-Null
        $kept = Get-Node @(Get-UiNodes $Device) ("readingTheme_" + $theme)
        if (-not $kept -or [string]$kept.text -ne $checkMark) {
            throw "N128 opening the custom background screen changed the named global theme: $theme lost its selected check"
        }
        Save-Shot ("n128-" + $theme + "-custom-back")
        Close-StylePanel
    }

    Open-MoreBackgrounds
    Click-UiNode $Device (Wait-UiNode $Device $originalTheme 8) | Out-Null
    Wait-Bg 'readerContent' $originalBgHex 'original reader page'
    Close-StylePanel
    $restored = $true
    Write-Output "PASS: N128 five 30vp highlight circles (14vp custom core, 44vp wrappers) stay aligned in paper/blue/rose/night, and opening custom backgrounds keeps the named global theme until a colour is chosen."
}
finally {
    if (-not $restored -and $originalTheme) {
        try {
            & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
            Start-Sleep -Milliseconds 500
            Start-ReaderApp $Device
            $null = Open-FixtureBook $Device 'punctuation-layout' 0
            Wait-ReaderSettled $Device 12
            Start-Sleep -Milliseconds 500
            Open-MoreBackgrounds
            Click-UiNode $Device (Wait-UiNode $Device $originalTheme 8) | Out-Null
            Wait-Bg 'readerContent' $originalBgHex 'original reader page during cleanup'
            Write-Output "N128 cleanup restored original theme $originalTheme"
        } catch {
            Write-Warning "N128 cleanup could not restore ${originalTheme}: $($_.Exception.Message)"
        }
    }
}

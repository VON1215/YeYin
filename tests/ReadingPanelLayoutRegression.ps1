param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

$PhoneWidth = 1280.0
$PhoneHeight = 2832.0
$SheetBottom = 2734.0
$ReferenceWidthVp = 360.0
$Scale = $PhoneWidth / $ReferenceWidthVp

function Save-Shot([string]$Name) {
    & hdc -t $Device shell rm -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    Start-Sleep -Milliseconds 350
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory ($Name + '.jpeg')) | Out-Null
}

function Assert-CompactPanel([string]$Id, [string]$Label, [int]$OldHeight, [int]$NewHeight) {
    $node = Wait-UiNode $Device $Id 8
    Start-Sleep -Milliseconds 650
    $node = @(Get-UiNodes $Device) | Where-Object id -eq $Id | Select-Object -First 1
    if (-not $node) { throw "N45 $Label panel disappeared after opening" }
    $height = $node.bounds[3] - $node.bounds[1]
    $tooTall = [int][Math]::Ceiling(($NewHeight + 8) * $Scale)
    $notLower = [int][Math]::Floor(($OldHeight - 8) * $Scale)
    # The embedded sheet is anchored above the system navigation inset, so its
    # actual bottom is the reader footer bottom (2734px), not the raw 2832px
    # display height. Keep the same 12vp margin against that anchored edge.
    $minTop = [int]($SheetBottom - ($NewHeight + 12) * $Scale)
    if ($height -gt $tooTall) { throw "N45 $Label panel is still too tall: ${height}px > ${tooTall}px" }
    if ($height -ge $notLower) { throw "N45 $Label panel did not move far enough downward: ${height}px >= ${notLower}px" }
    if ($node.bounds[1] -lt $minTop) { throw "N45 $Label panel top is too high: $($node.bounds[1])px < ${minTop}px" }
    Write-Output ("N45 {0}: top={1}px height={2}px (old height={3}vp, new={4}vp)" -f $Label, $node.bounds[1], $height, $OldHeight, $NewHeight)
}

function Assert-IconOnlyAction([string]$Id, [string]$Label) {
    $nodes = @(Get-UiNodes $Device)
    $node = $nodes | Where-Object id -eq $Id | Select-Object -First 1
    if (-not $node) { throw "N46 action is missing: $Id" }
    $texts = @(Expand-UiNodes $node.children | Where-Object { $_.type -eq 'Text' -and $_.text })
    if ($texts.Count -gt 0) { throw "N46 $Id still renders visible label text: $(@($texts | ForEach-Object text) -join ',')" }
    $height = $node.bounds[3] - $node.bounds[1]
    if ($height -lt 160) { throw "N46 $Id hit area shrank below the icon-toolbar minimum: ${height}px" }
    $width = $node.bounds[2] - $node.bounds[0]
    if ($width -lt 160) { throw "N46 $Id hit area is too narrow: ${width}px" }
    # ArkUI's uitest dumpLayout does not serialize accessibilityText for these
    # icon-only Column nodes, so confirm the live node identity here and the
    # accessibility name on the exact component chain in the shipped source.
    $raw = Get-RawUiAttributes $Device $Id
    if (-not $raw) { throw "N46 $Id is missing from raw layout attributes" }
    $readerPath = Join-Path (Split-Path $PSScriptRoot -Parent) 'entry\src\main\ets\pages\Reader.ets'
    $readerSource = [IO.File]::ReadAllText($readerPath, [Text.Encoding]::UTF8)
    $escapedId = [regex]::Escape($Id)
    $escapedLabel = [regex]::Escape($Label)
    if ($readerSource -notmatch "\.id\('$escapedId'\)\.accessibilityText\('$escapedLabel'\)") {
        throw "N46 $Id lost its accessibilityText('$Label') binding in Reader.ets"
    }
    Write-Output "N46 ${Id}: icon-only, accessibleName=$Label (source binding verified), hit=${width}x${height}px"
}

& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-ReaderApp $Device
$null = Open-FixtureBook $Device 'punctuation-layout' 0
Set-ReaderControls $Device $true
$null = Wait-UiNode $Device 'readerBottomControls' 8
Start-Sleep -Milliseconds 450

# N46: the four actions are icon-only but retain their ids, accessible names,
# 52vp row height, equal-width hit regions and existing click handlers.
$nodes = @(Get-UiNodes $Device)
$bar = $nodes | Where-Object id -eq 'readerBottomControls' | Select-Object -First 1
if (-not $bar) { throw 'N46 readerBottomControls is missing' }
$barHeight = $bar.bounds[3] - $bar.bounds[1]
if ($barHeight -lt 380 -or $barHeight -gt 470) { throw "N46 bottom bar has unexpected height: ${barHeight}px" }
Assert-IconOnlyAction 'readerCatalog' '目录'
Assert-IconOnlyAction 'readerStyle' '字体'
Assert-IconOnlyAction 'readerListen' '听书'
Assert-IconOnlyAction 'readerMore' '更多'
Save-Shot 'n46-icon-bottom-bar'

# N45: base typography panel and its subpanels now sit lower with all
# controls still reachable (existing CompactTypography/FontChoice checks).
Click-UiNode $Device (Wait-UiNode $Device 'readerStyle' 8) | Out-Null
$null = Wait-UiNode $Device 'readingStylePanel' 8
Assert-CompactPanel 'readingStylePanel' 'font-base' 320 292
Save-Shot 'n45-font-panel-base'

Click-UiNode $Device (Wait-UiNode $Device 'readingCustomLayout' 8) | Out-Null
$null = Wait-UiNode $Device 'readingValue_7' 8
Assert-CompactPanel 'readingStylePanel' 'font-custom' 480 426
$customValues = @(Get-UiNodes $Device | Where-Object { $_.id -like 'readingValue_*' })
if ($customValues.Count -ne 7) { throw "N45 custom typography lost controls: $($customValues.Count)/7 values" }
Save-Shot 'n45-font-panel-custom'

Click-UiNode $Device (Wait-UiNode $Device 'readingStyleBack' 8) | Out-Null
Click-UiNode $Device (Wait-UiNode $Device 'readingMoreBackgrounds' 8) | Out-Null
$null = Wait-UiNode $Device 'readingTheme_blue' 8
Assert-CompactPanel 'readingStylePanel' 'more-backgrounds' 320 292
if (@(Get-UiNodes $Device | Where-Object { $_.id -like 'readingTheme_*' }).Count -ne 18) { throw 'N99 More-backgrounds panel must show 11 pure colors, 6 textures and custom' }
Save-Shot 'n45-font-panel-backgrounds'

# N129: the custom background editor mirrors the highlight HSV editor with a
# back/save header and live preview, so it uses the expanded 426vp sheet.
Click-UiNode $Device (Wait-UiNode $Device 'readingTheme_custom' 8) | Out-Null
foreach ($id in @('readingBgRect', 'readingBgBrightness', 'readingBgHex', 'readingBgRgb', 'readingBgDot')) {
    if (-not (Wait-UiNode $Device $id 8)) { throw "N99 custom background is missing: $id" }
}
foreach ($id in @('readingBgPreview', 'readingBgSave')) {
    if (-not (Wait-UiNode $Device $id 8)) { throw "N129 custom background is missing: $id" }
}
Assert-CompactPanel 'readingStylePanel' 'custom-background' 320 426
Save-Shot 'n129-font-panel-custom-background'
Click-UiNode $Device (Wait-UiNode $Device 'readingBgBack' 8) | Out-Null

Click-UiNode $Device (Wait-UiNode $Device 'readingStyleBack' 8) | Out-Null
Click-UiNode $Device (Wait-UiNode $Device 'readingFontPicker' 8) | Out-Null
$null = Wait-UiNode $Device 'readerFontOption_system' 8
Assert-CompactPanel 'readingStylePanel' 'font-list' 440 412
$fontOptions = @(Get-UiNodes $Device | Where-Object { $_.id -like 'readerFontOption_*' })
if ($fontOptions.Count -ne 5) { throw "N45 font list lost visible options: $($fontOptions.Count)/5" }
Save-Shot 'n45-font-panel-list'
Click-UiNode $Device (Wait-UiNode $Device 'readingStyleClose' 8) | Out-Null
Start-Sleep -Milliseconds 800

Set-ReaderControls $Device $true
Click-UiNode $Device (Wait-UiNode $Device 'readerMore' 8) | Out-Null
$null = Wait-UiNode $Device 'readingMorePanel' 8
Assert-CompactPanel 'readingMorePanel' 'reading-tools' 280 248
if (-not (Wait-UiNode $Device 'readerBookSettings' 5)) { throw 'N45 reading-tools panel lost 书籍设置' }
Save-Shot 'n45-more-panel'

# Close the sheet through the same system back path as a reader would.
& hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
$deadline = [DateTime]::UtcNow.AddSeconds(8)
do {
    Start-Sleep -Milliseconds 300
    $gone = -not (@(Get-UiNodes $Device) | Where-Object id -eq 'readingMorePanel')
} while (-not $gone -and [DateTime]::UtcNow -lt $deadline)
if (-not $gone) { throw 'N45 reading-tools panel did not close with Back' }

Write-Output 'PASS: N45 compact lower sheets (font base/custom/backgrounds/list and More) and N46 icon-only four-action bar with ids, accessible names and preserved hit regions.'

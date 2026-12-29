param(
    [string]$Device = '127.0.0.1:5555',
    [string]$BookTitle = 'punctuation-layout',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

# R2-04 (N101): the highlight editor keeps the compact 480vp sheet introduced
# by N84, but the circular 204vp wheel and the bottom cancel/save row are gone.
# It now shares the background picker's HSV rectangle (154vp tall), 44vp
# vertical brightness target, editable HEX, RGB and colour dot, with back at
# top-left and save at top-right. The preview is the real highlighted sentence.
$PhoneWidth = 1280.0
$PhoneHeight = 2832.0
$SheetBottom = 2734.0
$Scale = 3.5
$ColorPanelVp = 480
$ListPanelVp = 420
$RectHeightVp = 154
$MinTouchVp = 44.0
$MinTouchPx = [int][Math]::Floor($MinTouchVp * $Scale)

function Save-Shot([string]$Name) {
    & hdc -t $Device shell rm -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    Start-Sleep -Milliseconds 350
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory ($Name + '.jpeg')) | Out-Null
}

function Assert-Inside([object]$Node, [object]$Parent, [string]$Label) {
    if (-not $Node) { throw "N101 $Label is missing" }
    if (-not $Parent) { throw "N101 $Label parent is missing" }
    $b = @($Node.bounds)
    $p = @($Parent.bounds)
    if ([double]$b[0] -lt ([double]$p[0] - 1) -or [double]$b[1] -lt ([double]$p[1] - 1) -or
        [double]$b[2] -gt ([double]$p[2] + 1) -or [double]$b[3] -gt ([double]$p[3] + 1)) {
        throw "N101 $Label leaves its parent: node=$($b -join ',') parent=$($p -join ',')"
    }
}

function Assert-MinTouch([object]$Node, [string]$Label) {
    if (-not $Node) { throw "N101 $Label is missing" }
    $w = [double]$Node.bounds[2] - [double]$Node.bounds[0]
    $h = [double]$Node.bounds[3] - [double]$Node.bounds[1]
    if ($w -lt $MinTouchPx -or $h -lt $MinTouchPx) {
        throw "N101 $Label touch target is below 44vp: ${w}x${h}px (min ${MinTouchPx}px)"
    }
}

function Get-Node([object]$Nodes, [string]$Id) {
    return @($Nodes | Where-Object { $_.id -eq $Id } | Select-Object -First 1)[0]
}

function Read-Hex {
    $node = Wait-UiNode $Device 'speechHighlightHex' 8
    return ([string]$node.text).Trim().ToUpperInvariant()
}

function Open-ListeningList {
    Show-ReaderChrome $Device
    Click-UiNode $Device (Wait-UiNode $Device 'readerListen' 10)
    Wait-UiNode $Device 'speechHighlightColor' 10 | Out-Null
    Start-Sleep -Milliseconds 600
}

function Open-ColorEditor {
    $nodes = @(Get-UiNodes $Device)
    $trigger = Get-Node $nodes 'speechHighlightColor'
    if (-not $trigger) { throw 'N101 speechHighlightColor entry is missing from the listening list' }
    Click-UiNode $Device $trigger
    Wait-UiNode $Device 'highlightColorSheet' 8 | Out-Null
    Read-Hex | Out-Null
    Start-Sleep -Milliseconds 700
}

function Wait-ListHeightRestored([int]$ExpectedHeight, [int]$ColorHeight) {
    $deadline = [DateTime]::UtcNow.AddSeconds(6)
    do {
        $nodes = @(Get-UiNodes $Device)
        $root = Get-Node $nodes 'listeningPanelRoot'
        if ($root) {
            $height = [int]($root.bounds[3] - $root.bounds[1])
            if ([Math]::Abs($height - $ExpectedHeight) -le 8) { return $height }
        }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "N101 listening list height did not return after closing the color editor (expected about ${ExpectedHeight}px)"
}

function Pick-Rect([double]$X, [double]$Y) {
    $rect = Wait-UiNode $Device 'highlightColorWheel' 8
    & devecocli ui click --device $Device ([int]($rect.bounds[0] + $X * ($rect.bounds[2] - $rect.bounds[0]))) ([int]($rect.bounds[1] + $Y * ($rect.bounds[3] - $rect.bounds[1]))) | Out-Null
    Start-Sleep -Milliseconds 350
}

function Pick-Brightness([double]$Y) {
    $bar = Wait-UiNode $Device 'highlightBrightness' 8
    & devecocli ui click --device $Device ([int](($bar.bounds[0] + $bar.bounds[2]) / 2)) ([int]($bar.bounds[1] + $Y * ($bar.bounds[3] - $bar.bounds[1]))) | Out-Null
    Start-Sleep -Milliseconds 350
}

& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 500
Start-ReaderApp $Device
Wait-UiNode $Device 'shelfMenu' 15 | Out-Null
$null = Open-FixtureBook $Device $BookTitle 0
Open-ListeningList

$listRoot = Wait-UiNode $Device 'listeningPanelRoot' 8
$listHeightBefore = [int]($listRoot.bounds[3] - $listRoot.bounds[1])
if ([Math]::Abs($listHeightBefore - [int][Math]::Round($ListPanelVp * $Scale)) -gt 16) {
    throw "N101 listening list sheet height does not match the compact 420vp card: ${listHeightBefore}px"
}

Open-ColorEditor
$nodes = @(Get-UiNodes $Device)
$sheet = Get-Node $nodes 'highlightColorSheet'
$card = Get-Node $nodes 'highlightColorCard'
$rect = Get-Node $nodes 'highlightColorWheel'
$close = Get-Node $nodes 'highlightColorClose'
$cancel = Get-Node $nodes 'highlightColorCancel'
$save = Get-Node $nodes 'highlightColorSave'
$brightness = Get-Node $nodes 'highlightBrightness'
$hex = Get-Node $nodes 'speechHighlightHex'
$rgb = Get-Node $nodes 'speechHighlightRgb'
$dot = Get-Node $nodes 'speechHighlightDot'
$draft = Get-Node $nodes 'speechHighlightDraft'
foreach ($pair in @(
        @($sheet, 'highlightColorSheet'), @($card, 'highlightColorCard'), @($rect, 'highlightColorWheel'),
        @($close, 'highlightColorClose'), @($cancel, 'highlightColorCancel'), @($save, 'highlightColorSave'),
        @($brightness, 'highlightBrightness'), @($hex, 'speechHighlightHex'), @($rgb, 'speechHighlightRgb'),
        @($dot, 'speechHighlightDot'), @($draft, 'speechHighlightDraft'))) {
    if (-not $pair[0]) { throw "N101 required node is missing: $($pair[1])" }
}
if ([string]$hex.text -notmatch '^#[0-9a-fA-F]{6}$') { throw "N101 editable HEX is missing a color: $($hex.text)" }
if ([string]$rgb.text -notmatch '^RGB\(\d+, \d+, \d+\)$') { throw "N101 RGB readout is invalid: $($rgb.text)" }
if ([string]$draft.text -notmatch '正在朗读这段文字') { throw "N101 preview copy is not the real highlighted sentence: $($draft.text)" }

$sheetHeight = [int]($sheet.bounds[3] - $sheet.bounds[1])
$expectedSheet = [int][Math]::Round($ColorPanelVp * $Scale)
$sheetTolerance = [int][Math]::Ceiling(14 * $Scale)
if ([Math]::Abs($sheetHeight - $expectedSheet) -gt $sheetTolerance) {
    throw "N101 color sheet did not keep its compact 480vp height: ${sheetHeight}px (expected ${expectedSheet}px +/- ${sheetTolerance}px)"
}
if ([double]$sheet.bounds[3] -gt ($SheetBottom + 1)) {
    throw "N101 color sheet extends below the reader safe bottom: bottom=$($sheet.bounds[3])px"
}

$rectW = [double]$rect.bounds[2] - [double]$rect.bounds[0]
$rectH = [double]$rect.bounds[3] - [double]$rect.bounds[1]
$expectedRectH = [int][Math]::Round($RectHeightVp * $Scale)
if ([Math]::Abs($rectH - $expectedRectH) -gt 12 -or $rectW -lt ($rectH * 1.15)) {
    throw "N101 HSV rectangle is not the shared 154vp-tall landscape target: ${rectW}x${rectH}px"
}
$barW = [double]$brightness.bounds[2] - [double]$brightness.bounds[0]
$barH = [double]$brightness.bounds[3] - [double]$brightness.bounds[1]
if ($barW -lt $MinTouchPx -or [Math]::Abs($barH - $expectedRectH) -gt 12) {
    throw "N101 brightness bar is not a 44vp-hit vertical target matching the rectangle: ${barW}x${barH}px"
}

Assert-Inside $card $sheet 'highlight card'
foreach ($pair in @(
        @($rect, 'HSV rectangle'), @($close, 'top-left back icon'), @($cancel, 'top-left back hit area'),
        @($save, 'top-right save'), @($brightness, 'vertical brightness bar'), @($hex, 'editable HEX'),
        @($rgb, 'RGB readout'), @($dot, 'color dot'), @($draft, 'highlight preview'))) {
    Assert-Inside $pair[0] $card $pair[1]
}
Assert-MinTouch $rect 'HSV rectangle'
Assert-MinTouch $cancel 'top-left back hit area'
Assert-MinTouch $save 'top-right save'
Assert-MinTouch $brightness 'vertical brightness bar'

$headerTop = [Math]::Min([double]$cancel.bounds[1], [double]$save.bounds[1])
if ($headerTop -ge [double]$rect.bounds[1]) { throw 'N101 back/save are not in the top header above the HSV rectangle' }
if ([double]$cancel.bounds[0] -ge ([double]$card.bounds[0] + [double]$card.bounds[2]) / 2) { throw 'N101 back is not on the top-left' }
if ([double]$save.bounds[0] -le ([double]$card.bounds[0] + [double]$card.bounds[2]) / 2) { throw 'N101 save is not on the top-right' }
if ([double]$rect.bounds[2] -gt ([double]$brightness.bounds[0] + 1)) { throw 'N101 HSV rectangle overlaps the brightness bar' }
if ([double]$brightness.bounds[3] -gt ([double]$hex.bounds[1] + 1)) { throw 'N101 brightness bar overlaps the HEX row' }
if ([double]$hex.bounds[3] -gt ([double]$rgb.bounds[1] + 1)) { throw 'N101 HEX row overlaps the RGB row' }
if ([double]$rgb.bounds[3] -gt ([double]$draft.bounds[1] + 1)) { throw 'N101 RGB readout overlaps the preview' }
if ([double]$draft.bounds[3] -gt ([double]$card.bounds[3] + 1)) { throw 'N101 preview is clipped below the card' }

Save-Shot 'n84-color-panel-compact'
Write-Output ("N101 compact highlight editor: top={0}px height={1}px; rect={2}x{3}px; brightness={4}x{5}px; list height={6}px" -f $sheet.bounds[1], $sheetHeight, $rectW, $rectH, $barW, $barH, $listHeightBefore)

# Top-left back returns the same compact list sheet, and reopening restores the
# untouched saved color. The X icon is checked as well.
$colorHeight = $sheetHeight
Click-UiNode $Device $cancel
Wait-UiNode $Device 'speechHighlightColor' 8 | Out-Null
$listHeightAfterClose = Wait-ListHeightRestored $listHeightBefore $colorHeight
if ([Math]::Abs($listHeightAfterClose - $listHeightBefore) -gt 8) {
    throw "N101 closing the color editor changed the list sheet height: ${listHeightBefore}px -> ${listHeightAfterClose}px"
}
Open-ColorEditor
$beforePick = Read-Hex
$pickerSheet = Wait-UiNode $Device 'highlightColorSheet' 8
$colorHeight = [int]($pickerSheet.bounds[3] - $pickerSheet.bounds[1])
Pick-Rect 0.05 0.10
$firstPick = Read-Hex
Pick-Rect 0.60 0.15
$secondPick = Read-Hex
if ($firstPick -eq $secondPick) { throw 'N101 HSV rectangle touch input did not change the draft color' }
Pick-Brightness 0.90
$darkPick = Read-Hex
if ($darkPick -eq $secondPick) { throw 'N101 vertical brightness bar touch input did not change the draft color' }
Click-UiNode $Device $cancel
Wait-UiNode $Device 'speechHighlightColor' 8 | Out-Null
$null = Wait-ListHeightRestored $listHeightBefore $colorHeight
Open-ColorEditor
if ((Read-Hex) -ne $beforePick) { throw 'N101 top-left back changed the stored highlight color' }
Click-UiNode $Device (Wait-UiNode $Device 'highlightColorClose' 8)
Wait-UiNode $Device 'speechHighlightColor' 8 | Out-Null
$null = Wait-ListHeightRestored $listHeightBefore $colorHeight

Write-Output "PASS: N101 compact highlight editor keeps 480vp, shared HSV rectangle + 44vp vertical brightness bar, editable HEX/RGB/dot and real preview; top-left back/top-right save, X/back restore list without changing stored color, touch input updates draft."

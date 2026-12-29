param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'),
    [string]$BookTitle = 'punctuation-layout'
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

function Node([object[]]$Items, [string]$Id) {
    return $Items | Where-Object id -eq $Id | Select-Object -First 1
}
function Shot([string]$Name) {
    & hdc -t $Device shell rm -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    # snapshot_display can return before the sink has flushed the new frame;
    # wait briefly so an old frame with the same name is never received.
    Start-Sleep -Milliseconds 350
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory ($Name + '.jpeg')) | Out-Null
}
function ToolbarOpacity {
    $raw = Get-RawUiAttributes $Device 'readerTopToolbar'
    if (-not $raw) { return 0 }
    return [double]$raw.opacity
}
function Set-Chrome([bool]$Visible) {
    for ($attempt = 1; $attempt -le 8; $attempt++) {
        $op = ToolbarOpacity
        if ((($op -ge 0.5) -eq $Visible)) { return }
        Invoke-ReadingTap $Device Center
        Start-Sleep -Milliseconds 900
    }
    throw "Reader controls did not become visible=$Visible (opacity $op)"
}
function Read-State([string]$Label) {
    $nodes = @(Get-UiNodes $Device)
    $toolbar = Node $nodes 'readerTopToolbar'
    $headerFrame = Node $nodes 'readerHeaderFrame'
    $header = Node $nodes 'readerPageHeader'
    $toolbarTitle = Node $nodes 'readerToolbarTitle'
    $surface = Node $nodes 'readerTapSurface'
    $footer = Node $nodes 'readerFooterFrame'
    $counter = Node $nodes 'readerPageCounter'
    $floating = Node $nodes 'readerFloatingListen'
    $bottom = Node $nodes 'readerBottomControls'
    $paragraphs = @($nodes | Where-Object { $_.id -match '^paragraph_[0-9]+_[0-9]+$' } | Sort-Object { [int]$_.bounds[1] })
    if (-not $toolbar -or -not $headerFrame -or -not $header -or -not $surface -or -not $footer -or -not $counter -or -not $floating -or -not $bottom -or -not $paragraphs) {
        throw "$Label is missing one or more required reader nodes"
    }
    if ([string]::IsNullOrWhiteSpace($counter.text) -or $counter.text -notmatch '^\d+ / \d+$') { throw "$Label has no numeric page counter" }
    if ([string]::IsNullOrWhiteSpace($header.text) -or [string]::IsNullOrWhiteSpace($toolbarTitle.text)) { throw "$Label has an empty page or toolbar title" }
    return [pscustomobject]@{
        Label = $Label
        Opacity = ToolbarOpacity
        Toolbar = $toolbar
        HeaderFrame = $headerFrame
        Header = $header
        ToolbarTitle = $toolbarTitle
        Surface = $surface
        Footer = $footer
        Counter = [string]$counter.text
        Floating = $floating
        BottomControls = $bottom
        Paragraphs = $paragraphs
    }
}
function Wait-ShownState([string]$Label, [object]$Clean) {
    $deadline = [DateTime]::UtcNow.AddSeconds(12)
    do {
        $state = Read-State $Label
        # Controls are an overlay. Wait for them to appear, then require the
        # complete reading page to remain exactly where it was while clean.
        if ($state.Opacity -ge 0.5 -and $state.Counter -eq $Clean.Counter -and $state.Paragraphs.Count -eq $Clean.Paragraphs.Count -and
            (($state.HeaderFrame.bounds -join ',') -eq ($Clean.HeaderFrame.bounds -join ',')) -and
            (($state.Surface.bounds -join ',') -eq ($Clean.Surface.bounds -join ','))) { return $state }
        Start-Sleep -Milliseconds 300
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "$Label did not reveal the overlay without changing the reading page"
}
function Wait-CleanState([string]$Label) {
    $deadline = [DateTime]::UtcNow.AddSeconds(12)
    do {
        $state = Read-State $Label
        if ($state.Opacity -lt 0.5 -and $state.HeaderFrame.bounds[3] -eq $state.Surface.bounds[1]) { return $state }
        Start-Sleep -Milliseconds 300
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "$Label did not settle into the clean reading layout"
}
function Assert-Clean([object]$State, [string]$Label) {
    if ($State.Opacity -ge 0.5) { throw "$Label starts with reader controls visible" }
    if ($State.HeaderFrame.bounds[0] -ne 0 -or $State.HeaderFrame.bounds[2] -ne 1280) { throw "$Label header frame is not full width" }
    if ($State.HeaderFrame.bounds[3] -ne $State.Surface.bounds[1]) { throw "$Label page header is not bounded by the text viewport" }
    if ($State.Footer.bounds[1] -ne $State.Surface.bounds[3]) { throw "$Label footer is not bounded by the text viewport" }
    if ($State.Header.bounds[3] -gt $State.Surface.bounds[1]) { throw "$Label compact header is clipped" }
    $first = $State.Paragraphs[0]
    if ($first.bounds[1] -lt $State.Surface.bounds[1]) { throw "$Label first paragraph starts above the text viewport" }
    foreach ($p in $State.Paragraphs) {
        if ($p.bounds[1] -lt $State.HeaderFrame.bounds[3] -or $p.bounds[3] -gt $State.Surface.bounds[3]) { throw "$Label paragraph $($p.id) leaves the visible text viewport" }
    }
    Write-Output ("CLEAN {0}: toolbar opacity={1:0.00}; header={2}; first block top={3}; viewport={4}..{5}; counter={6}" -f $Label, $State.Opacity, $State.Header.text, $first.bounds[1], $State.Surface.bounds[1], $State.Surface.bounds[3], $State.Counter)
}
function Assert-Shown([object]$State, [object]$Clean, [string]$Label) {
    if ($State.Opacity -lt 0.5) { throw "$Label controls are not visible" }
    $tb = $State.Toolbar.bounds
    $hf = $State.HeaderFrame.bounds
    if ($State.ToolbarTitle.text -ne $State.Header.text) { throw "$Label toolbar title '$($State.ToolbarTitle.text)' does not match page title '$($State.Header.text)'" }
    if ($State.Counter -ne $Clean.Counter) { throw "$Label page counter changed while revealing controls: $($Clean.Counter) -> $($State.Counter)" }
    if ($State.Paragraphs.Count -ne $Clean.Paragraphs.Count) { throw "$Label page content was repaginated while revealing controls" }
    if (($State.HeaderFrame.bounds -join ',') -ne ($Clean.HeaderFrame.bounds -join ',')) { throw "$Label page header frame moved when controls appeared" }
    if (($State.Header.bounds -join ',') -ne ($Clean.Header.bounds -join ',')) { throw "$Label page header moved when controls appeared" }
    if (($State.Surface.bounds -join ',') -ne ($Clean.Surface.bounds -join ',')) { throw "$Label reading viewport moved when controls appeared" }
    if (($State.Footer.bounds -join ',') -ne ($Clean.Footer.bounds -join ',')) { throw "$Label footer moved when controls appeared" }
    for ($i = 0; $i -lt $Clean.Paragraphs.Count; $i++) {
        if ($State.Paragraphs[$i].id -ne $Clean.Paragraphs[$i].id -or $State.Paragraphs[$i].text -cne $Clean.Paragraphs[$i].text) {
            throw "$Label paragraph $i changed while revealing controls: $($Clean.Paragraphs[$i].id) -> $($State.Paragraphs[$i].id)"
        }
        if (($State.Paragraphs[$i].bounds -join ',') -ne ($Clean.Paragraphs[$i].bounds -join ',')) {
            throw "$Label paragraph $i moved when controls appeared: $($Clean.Paragraphs[$i].bounds -join ',') -> $($State.Paragraphs[$i].bounds -join ',')"
        }
    }
    $fb = $State.Floating.bounds
    $bb = $State.BottomControls.bounds
    if ($fb[0] -ge $tb[0] -and $fb[1] -ge $tb[1] -and $fb[2] -le $tb[2] -and $fb[3] -le $tb[3]) { throw "$Label listen button is still inside the top toolbar" }
    if ($fb[3] -gt $bb[1]) { throw "$Label listen button overlaps the bottom controls: button bottom=$($fb[3]), bar top=$($bb[1])" }
    if (($bb[1] - $fb[3]) -gt 60) { throw "$Label listen button is not directly above the bottom controls: gap=$($bb[1] - $fb[3])" }
    if (($fb[2] - $fb[0]) -lt 160 -or ($fb[2] - $fb[0]) -gt 185 -or ($fb[3] - $fb[1]) -lt 160 -or ($fb[3] - $fb[1]) -gt 185) { throw "$Label listen button is not the original floating circle: $($fb -join ',')" }
    if ((1280 - $fb[2]) -lt 78 -or (1280 - $fb[2]) -gt 92) { throw "$Label listen button is not at the original right margin: right=$($fb[2])" }
    Write-Output ("SHOWN {0}: overlay toolbar={1}..{2}; headerFrame={3}..{4}; first block top={5}; listen={6}..{7} above bottom bar top={8} (floating above text, hidden with controls); counter={9}; all header/footer/paragraph boxes and text identical to clean (no reflow)" -f $Label, $tb[1], $tb[3], $hf[1], $hf[3], $State.Paragraphs[0].bounds[1], $fb[1], $fb[3], $bb[1], $State.Counter)
}
function Assert-SameClean([object]$Actual, [object]$Expected, [string]$Label) {
    if ($Actual.Counter -ne $Expected.Counter) { throw "$Label page counter changed after hiding controls: $($Expected.Counter) -> $($Actual.Counter)" }
    if ((($Actual.HeaderFrame.bounds -join ',') -ne ($Expected.HeaderFrame.bounds -join ',')) -or (($Actual.Surface.bounds -join ',') -ne ($Expected.Surface.bounds -join ','))) { throw "$Label geometry did not restore after hiding controls" }
    if ($Actual.Paragraphs.Count -ne $Expected.Paragraphs.Count) { throw "$Label paragraph count changed after hiding controls" }
    for ($i = 0; $i -lt $Expected.Paragraphs.Count; $i++) {
        if ($Actual.Paragraphs[$i].id -ne $Expected.Paragraphs[$i].id -or (($Actual.Paragraphs[$i].bounds -join ',') -ne ($Expected.Paragraphs[$i].bounds -join ',')) -or ($Actual.Paragraphs[$i].text -cne $Expected.Paragraphs[$i].text)) { throw "$Label paragraph $i changed after hiding controls" }
    }
    Write-Output "RESTORED $Label exactly: counter=$($Actual.Counter), header/footer/viewport and all paragraph boxes match"
}
function Open-ThemePanel([bool]$Visible) {
    Set-Chrome $Visible | Out-Null
    $nodes = @(Get-UiNodes $Device)
    if (Node $nodes 'readingStylePanel') { return }
    $style = Node $nodes 'readerStyle'
    if (-not $style) { throw 'Reader style button is missing' }
    Click-UiNode $Device $style | Out-Null
    $null = Wait-UiNode $Device 'readingStylePanel' 8
    Start-Sleep -Milliseconds 400
}
function Reset-ToFirstPage {
    for ($attempt = 1; $attempt -le 8; $attempt++) {
        Set-Chrome $false | Out-Null
        $nodes = @(Get-UiNodes $Device)
        $counter = Node $nodes 'readerPageCounter'
        if (-not $counter) { throw 'Reader page counter is missing while resetting to the first page' }
        if ($counter.text -match '^1 / ') { return }
        Invoke-ReadingTap $Device Left | Out-Null
        Start-Sleep -Milliseconds 1000
    }
    throw "Could not return to the first page; counter is $($counter.text)"
}

& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
& hdc -t $Device shell hilog -r | Out-Null
Start-ReaderApp $Device

# Open a public multi-page fixture at chapter one, then set the known paper
# theme so light/night screenshots and the final baseline are deterministic.
$bookId = Open-FixtureBook $Device $BookTitle 0
Write-Output "Opened public fixture $BookTitle ($bookId)"
Reset-ToFirstPage
Open-ThemePanel $true
$nodes = @(Get-UiNodes $Device)
$paper = Node $nodes 'readingTheme_paper'
if (-not $paper) { throw 'Paper theme control is missing' }
Click-UiNode $Device $paper | Out-Null
Start-Sleep -Milliseconds 500
$close = Node @(Get-UiNodes $Device) 'readingStyleClose'
Click-UiNode $Device $close | Out-Null
Start-Sleep -Milliseconds 1200
$null = Wait-CleanState 'after setting paper theme'

$p1Clean = Wait-CleanState 'light page 1 clean'
Assert-Clean $p1Clean 'light page 1 clean'
Shot 'n72-regression-light-page1-clean'

Set-Chrome $true | Out-Null
$p1Shown = Wait-ShownState 'light page 1 controls' $p1Clean
Assert-Shown $p1Shown $p1Clean 'light page 1 controls'
Shot 'n72-regression-light-page1-controls'
Set-Chrome $false | Out-Null
$p1Restored = Wait-CleanState 'light page 1 restored'
Assert-Clean $p1Restored 'light page 1 restored'
Assert-SameClean $p1Restored $p1Clean 'light page 1'

# Page 2 and page 3 deliberately turn with controls hidden, then reveal the
# toolbar on each page to check the first glyph row stays below it.
Invoke-ReadingTap $Device Right | Out-Null
Start-Sleep -Milliseconds 1200
$p2Clean = Wait-CleanState 'light page 2 clean'
if ($p2Clean.Counter -notmatch '^2 / ') { throw "Expected page 2 after right tap, got $($p2Clean.Counter)" }
Assert-Clean $p2Clean 'light page 2 clean'
Shot 'n72-regression-light-page2-clean'
Set-Chrome $true | Out-Null
$p2Shown = Wait-ShownState 'light page 2 controls' $p2Clean
Assert-Shown $p2Shown $p2Clean 'light page 2 controls'
Shot 'n72-regression-light-page2-controls'

# Tapping the right third while controls are visible must navigate the clean
# page immediately. This used to turn in the temporary chrome-shrunk layout,
# then repaginate back to the page just left (F-02).
Invoke-ReadingTap $Device Right | Out-Null
Start-Sleep -Milliseconds 1400
$p3Clean = Wait-CleanState 'light page 3 after right tap while controls are visible'
if ($p3Clean.Counter -notmatch '^3 / ') { throw "Right tap while controls are visible did not advance to page 3; got $($p3Clean.Counter)" }
Assert-Clean $p3Clean 'light page 3 clean'
Shot 'n72-regression-light-page3-clean'
Set-Chrome $true | Out-Null
$p3Shown = Wait-ShownState 'light page 3 controls' $p3Clean
Assert-Shown $p3Shown $p3Clean 'light page 3 controls'
Shot 'n72-regression-light-page3-controls'

# Switch to night through the real settings panel; closing it leaves chrome hidden.
Open-ThemePanel $true
$nodes = @(Get-UiNodes $Device)
$night = Node $nodes 'readingTheme_night'
if (-not $night) { throw 'Night theme control is missing' }
Click-UiNode $Device $night | Out-Null
Start-Sleep -Milliseconds 500
$close = Node @(Get-UiNodes $Device) 'readingStyleClose'
Click-UiNode $Device $close | Out-Null
Start-Sleep -Milliseconds 1200
$nightClean = Wait-CleanState 'night page 3 clean'
if ($nightClean.Counter -ne $p3Clean.Counter) { throw "Night theme changed the page counter: $($p3Clean.Counter) -> $($nightClean.Counter)" }
Assert-Clean $nightClean 'night page 3 clean'
Shot 'n72-regression-night-page3-clean'
Set-Chrome $true | Out-Null
$nightShown = Wait-ShownState 'night page 3 controls' $nightClean
Assert-Shown $nightShown $nightClean 'night page 3 controls'
Shot 'n72-regression-night-page3-controls'

# Restore the original paper theme and verify the product's cold-start default.
Open-ThemePanel $true
$nodes = @(Get-UiNodes $Device)
$paper = Node $nodes 'readingTheme_paper'
Click-UiNode $Device $paper | Out-Null
Start-Sleep -Milliseconds 500
$close = Node @(Get-UiNodes $Device) 'readingStyleClose'
Click-UiNode $Device $close | Out-Null
Start-Sleep -Milliseconds 1200
$finalClean = Wait-CleanState 'paper theme restored clean'
Assert-Clean $finalClean 'paper theme restored clean'
Shot 'n72-regression-restored-clean'

& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 500
Start-ReaderApp $Device
$recent = $null
$deadline = [DateTime]::UtcNow.AddSeconds(12)
do {
    $nodes = @(Get-UiNodes $Device)
    $recent = $nodes | Where-Object { $_.id -like 'recentBook_*' } | Select-Object -First 1
    if (-not $recent) { Start-Sleep -Milliseconds 300 }
} while (-not $recent -and [DateTime]::UtcNow -lt $deadline)
if (-not $recent) { throw 'Recent reading card missing after cold start' }
Click-UiNode $Device $recent | Out-Null
$null = Wait-UiNode $Device readerTapSurface 15
Start-Sleep -Milliseconds 1200
$cold = Wait-CleanState 'cold-start default'
Assert-Clean $cold 'cold-start default'
Shot 'n72-regression-cold-start-clean'
Write-Output "PASS: clean first screen; revealing the overlay controls on pages 1-3 light and page 3 night leaves the header, viewport, footer, paragraph text and every paragraph box identical (no reflow); a right tap while controls are visible advances to clean page 3; the listen action returns to its original floating spot above the bottom card and outside the overlay top bar; hiding controls restores identical pagination and layout."

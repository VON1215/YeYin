param(
    [Parameter(Mandatory=$true)][string]$OriginalEpubFixtureId,
    [string]$Device = '127.0.0.1:5555'
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

# Round 3 isolated emulator fixture only. Do not run against a daily phone.
# Starts at the shelf; opens only the explicitly provided original EPUB fixture.
# No replacement is saved, no global preference is changed, no book is deleted.
$ErrorActionPreference = 'Stop'
if ($Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Use an isolated local simulator, not a physical device.' }
. (Join-Path $PSScriptRoot 'Round3DeviceUi.ps1')

function Node([string]$Id) { Get-UiNodes $Device | Where-Object id -eq $Id | Select-Object -First 1 }
function Click([string]$Id) { Click-UiNode $Device (Wait-UiNode $Device $Id) | Out-Null }
function Back { & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null }
function Wait-Gone([string]$Id) {
    $deadline = [DateTime]::UtcNow.AddSeconds(12)
    do {
        if (-not (Node $Id)) { return }
        Start-Sleep -Milliseconds 160
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "UI target stayed visible: $Id"
}
function Wait-Text([string]$Text) {
    $deadline = [DateTime]::UtcNow.AddSeconds(8)
    do {
        $target = Get-UiNodes $Device | Where-Object text -eq $Text | Select-Object -First 1
        if ($target) { return $target }
        Start-Sleep -Milliseconds 120
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'Expected menu option not visible.'
}
function Measure-Handoff([string]$ActionId, [string]$DestinationId) {
    Set-ReaderChrome $Device $true
    Click readerMore
    Wait-UiNode $Device readingMorePanel | Out-Null
    $watch = [Diagnostics.Stopwatch]::StartNew()
    Click $ActionId
    Wait-UiNode $Device $DestinationId | Out-Null
    Wait-Gone readingMorePanel
    $watch.Stop()
    # UI polling adds overhead: this is diagnostic, not frame-accurate animation duration.
    Write-Output ("Reached {0} after {1} ms (includes layout polling)" -f $DestinationId,$watch.ElapsedMilliseconds)
}

Wait-UiNode $Device shelfMenu | Out-Null
Click ('book_'+$OriginalEpubFixtureId)
Wait-UiNode $Device readerTapSurface | Out-Null
Start-Sleep -Milliseconds 450
$surface = Wait-UiNode $Device readerTapSurface
$before = (($surface.bounds | ForEach-Object { [string]$_ }) -join ',')
for ($i=0; $i -lt 3; $i++) {
    Measure-Handoff readerBookReplacement replacementPanel
    if (Node readerBookSettings) { throw 'More sheet remained after opening replacement.' }
    Click replacementClose
    Wait-Gone replacementPanel
    Measure-Handoff readerBookSettings pageMotionSelect
    Wait-Gone readerTapSurface
    Wait-UiNode $Device screenTimeoutSelect | Out-Null
    if ($i -eq 0) {
        $mode = [string](Wait-UiNode $Device pageMotionSelect).text
        Click pageMotionSelect
        # Verify the six choices on the same native popup without changing any selection.
        foreach ($label in @('覆盖','仿真','平移','淡入','滚动','无动画')) { Wait-Text $label | Out-Null }
        Back
        $restored = [string](Wait-UiNode $Device pageMotionSelect).text
        if ($mode -ne $restored) { throw 'Cancelling the dropdown changed the current mode.' }
    }
    Click pageBack
    Wait-UiNode $Device readerTapSurface | Out-Null
    Wait-Gone pageMotionSelect
}
Set-ReaderChrome $Device $true
Click readerCatalog
Wait-UiNode $Device directoryDrawer | Out-Null
Back
Wait-Gone directoryDrawer
$surface = Wait-UiNode $Device readerTapSurface
$after = (($surface.bounds | ForEach-Object { [string]$_ }) -join ',')
if ($before -ne $after) { throw "Reader body bounds changed: $before -> $after" }
Write-Output 'PASS: More handed off 3 times to each target without overlap; dropdown showed six choices and cancelled without changing current mode; directory closed and reader body geometry stayed the same.'

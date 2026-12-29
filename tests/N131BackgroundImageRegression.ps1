param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'),
    [int]$PickerSeconds = 120
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

# N131: "More backgrounds" keeps its back arrow but replaces the old close X
# with a plus that opens the system PhotoPicker. One image is copied into the
# app sandbox and becomes the reading backdrop; choosing a pure colour or a
# texture removes it again. The PhotoPicker itself is a system surface, so the
# only manual step is choosing a photo during the wait below. This script never
# edits shared state; it records screenshots for the four lifecycle states.
# Usage:
#   powershell -File tests\N131BackgroundImageRegression.ps1
# Then pick one image (preferably a high-contrast photo) in the device picker.

function Save-Shot([string]$Name) {
    & hdc -t $Device shell rm -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    Start-Sleep -Milliseconds 350
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory ($Name + '.jpeg')) | Out-Null
}

function Get-Node([object]$Nodes, [string]$Id) {
    return @($Nodes | Where-Object { $_.id -eq $Id } | Select-Object -First 1)[0]
}

function Wait-Gone([string]$Id, [int]$Seconds = 8) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try { $present = @(Get-UiNodes $Device | Where-Object id -eq $Id).Count -gt 0 } catch { $present = $false }
        if (-not $present) { return }
        Start-Sleep -Milliseconds 220
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "N131 UI target did not close: $Id"
}

function Open-MoreBackgrounds() {
    if (@(Get-UiNodes $Device | Where-Object id -eq 'readingBgImport').Count -eq 0) {
        if (@(Get-UiNodes $Device | Where-Object id -eq 'readingStylePanel').Count -eq 0) {
            Set-ReaderControls $Device $true
            Click-UiNode $Device (Wait-UiNode $Device 'readerStyle' 8) | Out-Null
            Wait-UiNode $Device 'readingStylePanel' 8 | Out-Null
            Start-Sleep -Milliseconds 400
        }
        if (@(Get-UiNodes $Device | Where-Object id -eq 'readingMoreBackgrounds').Count -gt 0) {
            Click-UiNode $Device (Wait-UiNode $Device 'readingMoreBackgrounds' 8) | Out-Null
        }
    }
    Wait-UiNode $Device 'readingBgImport' 8 | Out-Null
    Wait-UiNode $Device 'readingTheme_texture-linen' 8 | Out-Null
    Start-Sleep -Milliseconds 400
}

function Close-MoreBackgrounds() {
    $nodes = @(Get-UiNodes $Device)
    if (-not (Get-Node $nodes 'readingStyleClose')) {
        Click-UiNode $Device (Wait-UiNode $Device 'readingStyleBack' 8) | Out-Null
        Start-Sleep -Milliseconds 350
    }
    Click-UiNode $Device (Wait-UiNode $Device 'readingStyleClose' 8) | Out-Null
    Wait-Gone 'readingStylePanel' 8
    Start-Sleep -Milliseconds 300
}

function Assert-PhotoActive([string]$Step) {
    $nodes = @(Get-UiNodes $Device)
    if (-not (Get-Node $nodes 'readerContent')) { throw "N131 $Step : reader content is missing" }
    if (-not (Get-Node $nodes 'readingBgImageActive')) { throw "N131 $Step : the photo background is not active" }
    if (-not (Get-Node $nodes 'readingBgImport')) { throw "N131 $Step : the plus entry disappeared" }
    if (Get-Node $nodes 'readingStyleClose') { throw "N131 $Step : the old X came back on the backgrounds sheet" }
}

$checkMark = [char]0x2713
$originalTheme = 'readingTheme_paper'

try {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 500
    Start-ReaderApp $Device
    $null = Open-FixtureBook $Device 'punctuation-layout' 0
    Wait-ReaderSettled $Device 12
    Start-Sleep -Milliseconds 600

    Open-MoreBackgrounds
    $nodes = @(Get-UiNodes $Device)
    $selected = @($nodes | Where-Object {
        $_.id -like 'readingTheme_*' -and $_.id -ne 'readingTheme_custom' -and ([string]$_.text).Trim() -eq $checkMark
    })
    if ($selected.Count -eq 1) { $originalTheme = [string]$selected[0].id }
    if (-not (Get-Node $nodes 'readingStyleBack')) { throw 'N131 more-backgrounds lost its back button' }
    if (Get-Node $nodes 'readingStyleClose') { throw 'N131 more-backgrounds still shows the old close X instead of the photo plus' }
    foreach ($textureId in @('readingTheme_texture-linen', 'readingTheme_texture-grain', 'readingTheme_texture-fiber', 'readingTheme_texture-wave', 'readingTheme_texture-plaid', 'readingTheme_texture-leaf')) {
        if (-not (Get-Node $nodes $textureId)) { throw "N131 texture swatch missing: $textureId" }
    }
    Save-Shot 'n131-01-more-backgrounds-plus'
    Write-Output 'N131 plus/back header and six texture swatches are present.'

    Click-UiNode $Device (Wait-UiNode $Device 'readingBgImport' 8) | Out-Null
    Write-Output "N131 MANUAL: choose one image in the system PhotoPicker within $PickerSeconds seconds."
    $deadline = [DateTime]::UtcNow.AddSeconds($PickerSeconds)
    $applied = $false
    do {
        Start-Sleep -Milliseconds 500
        $pickerNodes = @(Get-UiNodes $Device)
        if (Get-Node $pickerNodes 'readingBgImageActive') { $applied = $true; break }
        $sheet = Get-Node $pickerNodes 'readingStylePanel'
        if (-not $sheet) { break }
    } while ([DateTime]::UtcNow -lt $deadline)
    if (-not $applied -and $sheet) { throw 'N131 PhotoPicker was cancelled or timed out; no image was applied.' }
    Start-Sleep -Milliseconds 900
    Save-Shot 'n131-02-photo-applied'

    Open-MoreBackgrounds
    Assert-PhotoActive 'after picker'
    Save-Shot 'n131-03-photo-active'

    # A cold start must restore the copied photo from ReadingStyle/Library.style.
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 500
    Start-ReaderApp $Device
    $null = Open-FixtureBook $Device 'punctuation-layout' 0
    Wait-ReaderSettled $Device 12
    Start-Sleep -Milliseconds 600
    Open-MoreBackgrounds
    Assert-PhotoActive 'after cold start'
    Save-Shot 'n131-04-photo-persisted'

    # A pure colour is mutually exclusive with the photo and must remove it.
    Click-UiNode $Device (Wait-UiNode $Device 'readingTheme_blue' 8) | Out-Null
    Start-Sleep -Milliseconds 650
    $nodes = @(Get-UiNodes $Device)
    if (Get-Node $nodes 'readingBgImageActive') { throw 'N131 selecting a pure colour did not remove the photo indicator' }
    if (-not (Get-Node $nodes 'readingBgImport')) { throw 'N131 the photo plus must remain after selecting a pure colour' }
    Save-Shot 'n131-05-pure-removes-photo'
    Write-Output 'N131 pure colour removed the photo while the plus stayed available.'

    # Best-effort restore of the pre-test named theme so the fixture is reusable.
    if ($originalTheme -ne 'readingTheme_blue') {
        $restore = Get-Node @(Get-UiNodes $Device) $originalTheme
        if ($restore) {
            Click-UiNode $Device $restore | Out-Null
            Start-Sleep -Milliseconds 400
        }
    }
    Close-MoreBackgrounds
    Write-Output 'N131 photo background device regression completed.'
} finally {
    try { & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null } catch {}
}

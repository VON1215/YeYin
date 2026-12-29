param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

# N124: changing the reading background must repaint every surface that opens
# over the reader (directory, listening, More, replacements, fonts, custom
# typography and background picker), not just the page behind them. Raw layout
# attributes prove the live surface colour; screenshots are the evidence for
# the SVG icon tint, which uitest does not expose.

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
    throw "N124 UI target did not close: $Id"
}

function Back-Key() {
    & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
    Start-Sleep -Milliseconds 350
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
    throw "N124 $Label ($Id) background expected #$want, got '$got'"
}

function Assert-BgOneOf([string]$Id, [string[]]$ExpectedHexes, [string]$Label) {
    $got = Get-ThemeHex $Id
    $normalized = @($ExpectedHexes | ForEach-Object { $_.ToLowerInvariant() })
    if ($normalized -notcontains $got) {
        throw "N124 $Label ($Id) background expected one of $($normalized -join ', '), got '$got'"
    }
}

function Open-StylePanel() {
    if (@(Get-UiNodes $Device | Where-Object id -eq 'readingStylePanel').Count -gt 0) { return }
    Set-ReaderControls $Device $true
    Click-UiNode $Device (Wait-UiNode $Device 'readerStyle' 8) | Out-Null
    Wait-UiNode $Device 'readingStylePanel' 8 | Out-Null
    Start-Sleep -Milliseconds 500
}

function Open-MoreBackgrounds() {
    Open-StylePanel
    Click-UiNode $Device (Wait-UiNode $Device 'readingMoreBackgrounds' 8) | Out-Null
    Wait-UiNode $Device 'readingTheme_blue' 8 | Out-Null
    Start-Sleep -Milliseconds 450
}

function Close-StylePanel() {
    $nodes = @(Get-UiNodes $Device)
    if (-not ($nodes | Where-Object id -eq 'readingStyleClose')) {
        Click-UiNode $Device (Wait-UiNode $Device 'readingStyleBack' 8) | Out-Null
        Start-Sleep -Milliseconds 350
    }
    Click-UiNode $Device (Wait-UiNode $Device 'readingStyleClose' 8) | Out-Null
    Wait-Gone 'readingStylePanel'
    Start-Sleep -Milliseconds 350
}

$replacementLabel = [string]::Join('', [char[]]@(0x672C, 0x4E66, 0x66FF, 0x6362, 0x89C4, 0x5219))
$checkMark = [string][char]0x2713
$originalTheme = $null
$originalBgHex = ''
$restored = $false

# Raw dump gives only three-channel RGB; hex is the suffix after any alpha.
$themeByBg = @{
    'f1eddf' = 'readingTheme_paper'; 'ffffff' = 'readingTheme_white'; 'dbe8d7' = 'readingTheme_green'
    '222823' = 'readingTheme_night'; 'e8dcc4' = 'readingTheme_sand'; 'e3e3df' = 'readingTheme_gray'
    'dae5ec' = 'readingTheme_blue'; 'efdfdf' = 'readingTheme_rose'; 'd7e9e2' = 'readingTheme_mint'
    'ece5d5' = 'readingTheme_beige'; 'e6e1ee' = 'readingTheme_lavender'; 'efe9da' = 'readingTheme_texture-linen'
    'e9e4d8' = 'readingTheme_texture-grain'; 'f2eee5' = 'readingTheme_texture-fiber'; 'e4ebea' = 'readingTheme_texture-wave'
    'e9e2d5' = 'readingTheme_texture-plaid'; 'e8edde' = 'readingTheme_texture-leaf'
}

try {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 500
    Start-ReaderApp $Device
    $null = Open-FixtureBook $Device 'punctuation-layout' 0
    Wait-ReaderSettled $Device 12
    Start-Sleep -Milliseconds 600
    $originalBgHex = Get-ThemeHex 'readerContent'
    if (-not $originalBgHex) { throw 'N124 could not read the starting reader background' }

    Open-MoreBackgrounds
    $nodes = @(Get-UiNodes $Device)
    $selected = $nodes | Where-Object { $_.id -like 'readingTheme_*' -and $_.text -eq $checkMark } | Select-Object -First 1
    if ($selected) {
        $originalTheme = $selected.id
    } elseif ($themeByBg.ContainsKey($originalBgHex)) {
        $originalTheme = $themeByBg[$originalBgHex]
    } else {
        throw "N124 cannot identify the starting theme for #$originalBgHex; refusing to alter saved preferences without a restore target"
    }
    Write-Output "N124 starting background=#$originalBgHex theme=$originalTheme"

    # --- Blue: every named overlay gets the blue surface/field/accent tokens. ---
    Click-UiNode $Device (Wait-UiNode $Device 'readingTheme_blue' 8) | Out-Null
    Wait-Bg 'readerContent' 'dae5ec' 'blue reader page'
    Wait-Bg 'readingStylePanel' 'e8eff3' 'blue background picker'
    Save-Shot 'n124-blue-more-backgrounds'

    Click-UiNode $Device (Wait-UiNode $Device 'readingStyleBack' 8) | Out-Null
    Wait-UiNode $Device 'readingCustomLayout' 8 | Out-Null
    Click-UiNode $Device (Wait-UiNode $Device 'readingCustomLayout' 8) | Out-Null
    Wait-UiNode $Device 'readingValue_7' 8 | Out-Null
    Wait-Bg 'readingStylePanel' 'e8eff3' 'blue custom typography sheet'
    # The custom typography section renders adjust kinds 1..7; kind 0
    # (readingPlus_0) only exists on the main font/typography tab.
    Wait-Bg 'readingPlus_1' 'f3f7f9' 'blue custom typography button'
    Save-Shot 'n124-blue-custom-typography'
    Click-UiNode $Device (Wait-UiNode $Device 'readingStyleBack' 8) | Out-Null
    Wait-UiNode $Device 'readingFontPicker' 8 | Out-Null

    Click-UiNode $Device (Wait-UiNode $Device 'readingFontPicker' 8) | Out-Null
    Wait-UiNode $Device 'readerFontOption_system' 8 | Out-Null
    Wait-Bg 'readingStylePanel' 'e8eff3' 'blue font picker sheet'
    Assert-BgOneOf 'readerFontOption_system' @('f3f7f9', 'ccd8df') 'blue font option card'
    Save-Shot 'n124-blue-font-picker'
    Click-UiNode $Device (Wait-UiNode $Device 'readingStyleBack' 8) | Out-Null
    Wait-UiNode $Device 'readingFontPicker' 8 | Out-Null
    Close-StylePanel

    Set-ReaderControls $Device $true
    Click-UiNode $Device (Wait-UiNode $Device 'readerMore' 8) | Out-Null
    Wait-UiNode $Device 'readingMorePanel' 8 | Out-Null
    Wait-Bg 'readingMorePanel' 'e8eff3' 'blue More panel'
    Wait-Bg 'readerBookSettings' 'f3f7f9' 'blue More panel button'
    Save-Shot 'n124-blue-more-panel'
    $replacementNode = Wait-UiText $Device $replacementLabel 8
    Click-UiNode $Device $replacementNode | Out-Null
    Wait-UiNode $Device 'replacementClose' 8 | Out-Null
    Wait-Bg 'replacementPanel' 'e8eff3' 'blue replacement rules sheet'
    Wait-Bg 'replacementNew' '496b7a' 'blue replacement button'
    Save-Shot 'n124-blue-replacement'
    Click-UiNode $Device (Wait-UiNode $Device 'replacementClose' 8) | Out-Null
    Wait-Gone 'replacementPanel'
    Wait-Gone 'readingMorePanel'

    Set-ReaderControls $Device $true
    Click-UiNode $Device (Wait-UiNode $Device 'readerCatalog' 8) | Out-Null
    Wait-UiNode $Device 'directoryDrawer' 8 | Out-Null
    Wait-Bg 'directoryDrawer' 'e8eff3' 'blue directory drawer'
    Save-Shot 'n124-blue-directory'
    Back-Key
    Wait-Gone 'directoryDrawer'

    Set-ReaderControls $Device $true
    Click-UiNode $Device (Wait-UiNode $Device 'readerListen' 8) | Out-Null
    Wait-UiNode $Device 'listeningPanelClose' 10 | Out-Null
    Wait-UiNode $Device 'speechHighlights' 10 | Out-Null
    Wait-Bg 'speechHighlights' 'e8eff3' 'blue listening panel card'
    Save-Shot 'n124-blue-listening'
    Click-UiNode $Device (Wait-UiNode $Device 'listeningPanelClose' 8) | Out-Null
    Wait-Gone 'listeningPanelClose'

    # --- Rose: switching background replaces blue everywhere it was tested. ---
    Open-MoreBackgrounds
    Click-UiNode $Device (Wait-UiNode $Device 'readingTheme_rose' 8) | Out-Null
    Wait-Bg 'readerContent' 'efdfdf' 'rose reader page'
    Wait-Bg 'readingStylePanel' 'f5ebeb' 'rose background picker'
    Save-Shot 'n124-rose-more-backgrounds'
    Close-StylePanel
    Set-ReaderControls $Device $true
    Click-UiNode $Device (Wait-UiNode $Device 'readerCatalog' 8) | Out-Null
    Wait-UiNode $Device 'directoryDrawer' 8 | Out-Null
    Wait-Bg 'directoryDrawer' 'f5ebeb' 'rose directory drawer'
    Save-Shot 'n124-rose-directory'
    Back-Key
    Wait-Gone 'directoryDrawer'

    # --- Night: dark surfaces and dark accents work on the same named pages. ---
    Open-MoreBackgrounds
    Click-UiNode $Device (Wait-UiNode $Device 'readingTheme_night' 8) | Out-Null
    Wait-Bg 'readerContent' '222823' 'night reader page'
    Wait-Bg 'readingStylePanel' '303631' 'night background picker'
    Save-Shot 'n124-night-more-backgrounds'
    Close-StylePanel

    Set-ReaderControls $Device $true
    Click-UiNode $Device (Wait-UiNode $Device 'readerMore' 8) | Out-Null
    Wait-UiNode $Device 'readingMorePanel' 8 | Out-Null
    Wait-Bg 'readingMorePanel' '303631' 'night More panel'
    Wait-Bg 'readerBookSettings' '383e39' 'night More panel button'
    Save-Shot 'n124-night-more-panel'
    $replacementNode = Wait-UiText $Device $replacementLabel 8
    Click-UiNode $Device $replacementNode | Out-Null
    Wait-UiNode $Device 'replacementClose' 8 | Out-Null
    Wait-Bg 'replacementPanel' '303631' 'night replacement rules sheet'
    Wait-Bg 'replacementNew' '6b7761' 'night replacement button'
    Save-Shot 'n124-night-replacement'
    Click-UiNode $Device (Wait-UiNode $Device 'replacementClose' 8) | Out-Null
    Wait-Gone 'replacementPanel'

    Set-ReaderControls $Device $true
    Click-UiNode $Device (Wait-UiNode $Device 'readerCatalog' 8) | Out-Null
    Wait-UiNode $Device 'directoryDrawer' 8 | Out-Null
    Wait-Bg 'directoryDrawer' '303631' 'night directory drawer'
    Save-Shot 'n124-night-directory'
    Back-Key
    Wait-Gone 'directoryDrawer'

    Set-ReaderControls $Device $true
    Click-UiNode $Device (Wait-UiNode $Device 'readerListen' 8) | Out-Null
    Wait-UiNode $Device 'listeningPanelClose' 10 | Out-Null
    Wait-UiNode $Device 'speechHighlights' 10 | Out-Null
    Wait-Bg 'speechHighlights' '303631' 'night listening panel card'
    Save-Shot 'n124-night-listening'
    Click-UiNode $Device (Wait-UiNode $Device 'listeningPanelClose' 8) | Out-Null
    Wait-Gone 'listeningPanelClose'

    # Restore the fixture's original reading background.
    Open-MoreBackgrounds
    Click-UiNode $Device (Wait-UiNode $Device $originalTheme 8) | Out-Null
    $deadline = [DateTime]::UtcNow.AddSeconds(8)
    do {
        $restoredHex = Get-ThemeHex 'readerContent'
        if ($restoredHex -eq $originalBgHex) { break }
        Start-Sleep -Milliseconds 220
    } while ([DateTime]::UtcNow -lt $deadline)
    if ($restoredHex -ne $originalBgHex) { throw "N124 could not restore background #$originalBgHex (got #$restoredHex)" }
    Close-StylePanel
    $restored = $true
    Write-Output "PASS: N124 reader overlays follow blue/rose/night backgrounds (raw surface, field and primary assertions) and original theme $originalTheme restored."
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
            Write-Output "N124 cleanup restored original theme $originalTheme"
        } catch {
            Write-Warning "N124 cleanup could not restore ${originalTheme}: $($_.Exception.Message)"
        }
    }
}

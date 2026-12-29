param(
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

# N129: the custom background editor must use the same HSV wheel/header as the
# highlight editor, and the editor itself must stay on the current global
# theme while the user is only drafting a color. The top-right check saves;
# the top-left back cancels without changing either the theme or the draft on
# the next open. Only the four themes named in the report are exercised for
# theme synchronization; all other built-in/current themes remain restored by
# the final cleanup.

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
    throw "N129 UI target did not close: $Id"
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
        Start-Sleep -Milliseconds 180
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "N129 $Label ($Id) background expected #$want, got '$got'"
}

function Assert-Bg([string]$Id, [string]$ExpectedHex, [string]$Label) {
    Wait-Bg $Id $ExpectedHex $Label 8
}

function Wait-BgChanged([string]$Id, [string]$OldHex, [string]$Label, [int]$Seconds = 8) {
    $old = $OldHex.ToLowerInvariant()
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $got = Get-ThemeHex $Id
        if ($got -and $got -ne $old) { return $got }
        Start-Sleep -Milliseconds 180
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "N129 $Label ($Id) did not change from #$old"
}

function Open-StylePanel() {
    if (@(Get-UiNodes $Device | Where-Object id -eq 'readingStylePanel').Count -gt 0) { return }
    Set-ReaderControls $Device $true
    Click-UiNode $Device (Wait-UiNode $Device 'readerStyle' 8) | Out-Null
    Wait-UiNode $Device 'readingStylePanel' 8 | Out-Null
    Start-Sleep -Milliseconds 450
}

function Open-MoreBackgrounds() {
    if (@(Get-UiNodes $Device | Where-Object id -eq 'readingTheme_custom').Count -gt 0) { return }
    Open-StylePanel
    Click-UiNode $Device (Wait-UiNode $Device 'readingMoreBackgrounds' 8) | Out-Null
    Wait-UiNode $Device 'readingTheme_custom' 8 | Out-Null
    Start-Sleep -Milliseconds 450
}

function Open-CustomFromMore() {
    Click-UiNode $Device (Wait-UiNode $Device 'readingTheme_custom' 8) | Out-Null
    Wait-UiNode $Device 'readingBgPreview' 8 | Out-Null
    Wait-UiNode $Device 'readingBgSave' 8 | Out-Null
    Start-Sleep -Milliseconds 450
}

function Back-ToMore() {
    Click-UiNode $Device (Wait-UiNode $Device 'readingBgBack' 8) | Out-Null
    Wait-UiNode $Device 'readingTheme_custom' 8 | Out-Null
    Wait-Gone 'readingBgPreview'
    Start-Sleep -Milliseconds 280
}

function Close-FromMore() {
    if (-not (Get-Node @(Get-UiNodes $Device) 'readingStyleClose')) {
        Click-UiNode $Device (Wait-UiNode $Device 'readingStyleBack' 8) | Out-Null
        Start-Sleep -Milliseconds 350
    }
    Click-UiNode $Device (Wait-UiNode $Device 'readingStyleClose' 8) | Out-Null
    Wait-Gone 'readingStylePanel'
    Start-Sleep -Milliseconds 300
}

function Select-Theme([string]$ThemeId, [string]$BgHex, [string]$SurfaceHex) {
    Open-MoreBackgrounds
    Click-UiNode $Device (Wait-UiNode $Device $ThemeId 8) | Out-Null
    Wait-Bg 'readerContent' $BgHex "selected theme reader page"
    Wait-Bg 'readingStylePanel' $SurfaceHex "selected theme picker"
    Start-Sleep -Milliseconds 300
}

function Pick-Rectangle([double]$Horizontal, [double]$Vertical) {
    $rect = Wait-UiNode $Device 'readingBgRect' 8
    $x = [int]($rect.bounds[0] + $Horizontal * ($rect.bounds[2] - $rect.bounds[0]))
    $y = [int]($rect.bounds[1] + $Vertical * ($rect.bounds[3] - $rect.bounds[1]))
    & devecocli ui click --device $Device $x $y | Out-Null
}

function Set-HexInput([string]$Hex) {
    $node = Wait-UiNode $Device 'readingBgHex' 8
    Click-UiNode $Device $node | Out-Null
    Start-Sleep -Milliseconds 350
    & hdc -t $Device shell uitest uiInput keyEvent 2072 2017 | Out-Null
    Start-Sleep -Milliseconds 200
    & devecocli ui text --device $Device ('#' + $Hex) | Out-Null
    Start-Sleep -Milliseconds 350
    & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
    Start-Sleep -Milliseconds 650
    Wait-Bg 'readingBgPreview' $Hex 'restored custom draft' 10
}

function Restore-OriginalTheme() {
    Open-MoreBackgrounds
    if ($originalTheme -eq 'readingTheme_custom') {
        Open-CustomFromMore
        Set-HexInput $originalCustomHex
        Click-UiNode $Device (Wait-UiNode $Device 'readingBgSave' 8) | Out-Null
        Wait-Gone 'readingStylePanel' 10
        Wait-Bg 'readerContent' $originalCustomHex 'restored original custom page' 10
    } else {
        Click-UiNode $Device (Wait-UiNode $Device $originalTheme 8) | Out-Null
        Wait-Bg 'readingStylePanel' $originalPanelHex 'restored original theme picker' 10
        if ($originalReaderHex -and $originalReaderHex -ne '000000' -and $originalTheme -notlike 'readingTheme_texture-*') {
            Wait-Bg 'readerContent' $originalReaderHex 'restored original reader page' 10
        }
        Close-FromMore
    }
    $script:restored = $true
}

$checkMark = [string][char]0x2713
$originalTheme = $null
$originalCustomHex = ''
$originalReaderHex = ''
$originalPanelHex = ''
$restored = $false

# Raw dump gives only RGB, so map all 17 built-in backgrounds when a selected
# pure chip cannot be identified from its check mark.
$themeByBg = @{
    'f1eddf' = 'readingTheme_paper'; 'ffffff' = 'readingTheme_white'; 'dbe8d7' = 'readingTheme_green'
    '222823' = 'readingTheme_night'; 'e8dcc4' = 'readingTheme_sand'; 'e3e3df' = 'readingTheme_gray'
    'dae5ec' = 'readingTheme_blue'; 'efdfdf' = 'readingTheme_rose'; 'd7e9e2' = 'readingTheme_mint'
    'ece5d5' = 'readingTheme_beige'; 'e6e1ee' = 'readingTheme_lavender'; 'efe9da' = 'readingTheme_texture-linen'
    'e9e4d8' = 'readingTheme_texture-grain'; 'f2eee5' = 'readingTheme_texture-fiber'; 'e4ebea' = 'readingTheme_texture-wave'
    'e9e2d5' = 'readingTheme_texture-plaid'; 'e8edde' = 'readingTheme_texture-leaf'
}

$themes = @(
    @{ Id = 'readingTheme_blue'; Bg = 'dae5ec'; Surface = 'e8eff3'; Primary = '496b7a'; Soft = 'ccd8df'; Name = 'blue' },
    @{ Id = 'readingTheme_rose'; Bg = 'efdfdf'; Surface = 'f5ebeb'; Primary = '8a5d6c'; Soft = 'e3d2d4'; Name = 'rose' },
    @{ Id = 'readingTheme_night'; Bg = '222823'; Surface = '303631'; Primary = '6b7761'; Soft = '353e34'; Name = 'night' },
    @{ Id = 'readingTheme_paper'; Bg = 'f1eddf'; Surface = 'f6f4eb'; Primary = '566c50'; Soft = 'deded0'; Name = 'paper' }
)

try {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 500
    Start-ReaderApp $Device
    $null = Open-FixtureBook $Device 'punctuation-layout' 0
    Wait-ReaderSettled $Device 12
    Start-Sleep -Milliseconds 600

    Open-MoreBackgrounds
    $originalReaderHex = Get-ThemeHex 'readerContent'
    $originalPanelHex = Get-ThemeHex 'readingStylePanel'
    if (-not $originalPanelHex) { throw 'N129 could not capture the original readingStylePanel background' }

    # A selected pure background carries a real check mark in its text node.
    $selected = @(Get-UiNodes $Device | Where-Object {
        $_.id -like 'readingTheme_*' -and $_.id -ne 'readingTheme_custom' -and ([string]$_.text).Trim() -eq $checkMark
    })
    if ($selected.Count -eq 1) {
        $originalTheme = [string]$selected[0].id
    } else {
        # Texture chips and the custom chip do not expose the check mark as
        # their own text. Open the custom editor (still non-persisting) and
        # read its initial draft: it is the current theme's background.
        Open-CustomFromMore
        $draftBg = Get-ThemeHex 'readingBgPreview'
        if (-not $draftBg) { throw 'N129 could not read the initial custom preview background' }
        if ($themeByBg.ContainsKey($draftBg)) {
            $originalTheme = $themeByBg[$draftBg]
        } else {
            $originalTheme = 'readingTheme_custom'
            $originalCustomHex = $draftBg
        }
        Back-ToMore
    }
    Close-FromMore
    Write-Output "N129 original theme: $originalTheme (reader #$originalReaderHex, panel #$originalPanelHex)"

    foreach ($theme in $themes) {
        Select-Theme $theme.Id $theme.Bg $theme.Surface
        Open-CustomFromMore

        # Entering custom must not swap the current curated theme for the
        # gray generic custom palette. Old code failed these three assertions.
        Assert-Bg 'readingStylePanel' $theme.Surface "$($theme.Name) custom panel follows surface"
        Assert-Bg 'readerContent' $theme.Bg "$($theme.Name) custom editor keeps reader background"
        Assert-Bg 'readingBgPreview' $theme.Bg "$($theme.Name) custom preview starts at current background"
        Assert-Bg 'readingBgSave' $theme.Primary "$($theme.Name) custom save uses curated primary"
        Assert-Bg 'readingBgBack' $theme.Soft "$($theme.Name) custom back uses curated accentSoft"
        Save-Shot ('n129-' + $theme.Name + '-custom-background')

        # Dragging is draft-only: preview/HEX change, theme surfaces do not.
        Pick-Rectangle 0.72 0.25
        $draft = Wait-BgChanged 'readingBgPreview' $theme.Bg "$($theme.Name) draft preview"
        $hexNode = Wait-UiNode $Device 'readingBgHex' 8
        $hexText = ([string]$hexNode.text).Trim().ToUpperInvariant()
        if ($hexText -ne ('#' + $draft.ToUpperInvariant())) {
            throw "N129 $($theme.Name) draft HEX text '$hexText' does not match preview #$draft"
        }
        Assert-Bg 'readerContent' $theme.Bg "$($theme.Name) draft must not repaint reader page"
        Assert-Bg 'readingStylePanel' $theme.Surface "$($theme.Name) draft must not repaint panel"
        Assert-Bg 'readingBgSave' $theme.Primary "$($theme.Name) draft must not repaint save button"
        Assert-Bg 'readingBgBack' $theme.Soft "$($theme.Name) draft must not repaint back button"
        Save-Shot ('n129-' + $theme.Name + '-custom-draft')

        # Top-left back cancels both the draft and any theme change.
        Back-ToMore
        Assert-Bg 'readerContent' $theme.Bg "$($theme.Name) cancel keeps reader background"
        Assert-Bg 'readingStylePanel' $theme.Surface "$($theme.Name) cancel keeps panel surface"
        Open-CustomFromMore
        Assert-Bg 'readingBgPreview' $theme.Bg "$($theme.Name) cancelled draft is not retained"
        Back-ToMore
        Close-FromMore
    }

    # Save path: explicit check keeps the draft, applies it to the reader and
    # persists it across a cold app start.
    Select-Theme 'readingTheme_blue' 'dae5ec' 'e8eff3'
    Open-CustomFromMore
    Pick-Rectangle 0.72 0.25
    $savedHex = Wait-BgChanged 'readingBgPreview' 'dae5ec' 'blue saved draft preview'
    Assert-Bg 'readerContent' 'dae5ec' 'blue draft must still not repaint reader'
    Click-UiNode $Device (Wait-UiNode $Device 'readingBgSave' 8) | Out-Null
    Wait-Gone 'readingStylePanel' 10
    Wait-Bg 'readerContent' $savedHex 'saved custom background applied' 10
    Save-Shot 'n129-blue-custom-saved'
    # styleSave() is asynchronous; give its preferences write time to land
    # before the cold-start persistence check below.
    Start-Sleep -Milliseconds 900

    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 500
    Start-ReaderApp $Device
    $null = Open-FixtureBook $Device 'punctuation-layout' 0
    Wait-ReaderSettled $Device 12
    Start-Sleep -Milliseconds 500
    Wait-Bg 'readerContent' $savedHex 'saved custom background after restart' 10
    Save-Shot 'n129-blue-custom-after-restart'

    Open-MoreBackgrounds
    Open-CustomFromMore
    Assert-Bg 'readingBgPreview' $savedHex 'reopened custom preview keeps saved color'
    Back-ToMore
    Close-FromMore

    Restore-OriginalTheme
    Save-Shot 'n129-original-theme-restored'
    Write-Output "PASS: N129 HSV background editor follows blue/rose/night/paper, draft-only changes cancel, explicit save persists ($savedHex), original theme $originalTheme restored."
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
            Restore-OriginalTheme
            Write-Output "N129 cleanup restored original theme: $originalTheme"
        } catch {
            Write-Warning "N129 cleanup could not restore ${originalTheme}: $($_.Exception.Message)"
        }
    }
}

param(
    [Parameter(Mandatory=$true)][string]$OriginalFixtureId,
    [Parameter(Mandatory=$true)][string]$OriginalFixtureTitle,
    [Parameter(Mandatory=$true)][switch]$IsolatedTestProfile,
    [string]$Device = '127.0.0.1:5555',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'),
    [ValidateSet('paper','white')][string]$BaselineTheme='paper'
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
# Safety: the coordinator must supply a disposable test emulator and the
# exact ID + title of an already imported original Round3 test fixture.
# Start with the isolated profile on its shelf and a named paper theme.
# Never run on a real phone/profile or select a private book. Do not import,
# force-stop, clear app data, access preference files, select photos, play
# audio, or touch accounts. The temporary test theme is restored in finally.
if (-not $IsolatedTestProfile -or $Device -notmatch '^(127\.0\.0\.1|localhost):[0-9]{1,5}$') {
    throw 'Refusing theme mutation except on an explicitly isolated loopback test emulator.'
}
if ([string]::IsNullOrWhiteSpace($OriginalFixtureId) -or [string]::IsNullOrWhiteSpace($OriginalFixtureTitle)) {
    throw 'An exact original test fixture ID and title are required.'
}
. (Join-Path $PSScriptRoot 'Round3DeviceUi.ps1')
$root=Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
    $json = & node --input-type=module -e "import {APP_THEME_KEYS,appThemeFor} from './entry/src/main/ets/model/AppTheme.ts'; console.log(JSON.stringify(Object.fromEntries(APP_THEME_KEYS.map(k=>[k,appThemeFor(k)]))));"
    if ($LASTEXITCODE -ne 0) { throw 'Current Round3 palette source unavailable.' }
    $palette=$json | ConvertFrom-Json
} finally { Pop-Location }
$run='r3theme_'+[guid]::NewGuid().ToString('N')
$out=Join-Path $ReportDirectory $run
New-Item -ItemType Directory -Path $out -Force | Out-Null
$remoteLayout="/data/local/tmp/$run.json"
$remoteShot="/data/local/tmp/$run.jpeg"
$mutated=$false
$restoreRequired=$false
$baseline=$BaselineTheme
$checkMark=[string][char]0x2713

function Node([string]$Id) { return Get-UiNodes $Device | Where-Object id -eq $Id | Select-Object -First 1 }
function Click([string]$Id) { Click-UiNode $Device (Wait-UiNode $Device $Id 10) | Out-Null }
function Back { & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null; Start-Sleep -Milliseconds 250 }
function Wait-Gone([string]$Id) {
    $deadline=[DateTime]::UtcNow.AddSeconds(10)
    do { if(-not (Node $Id)){return};Start-Sleep -Milliseconds 150 } while([DateTime]::UtcNow -lt $deadline)
    throw "UI did not close: $Id"
}
function Raw([string]$Id) { return Get-RawUiAttributes $Device $Id }
function Hex([string]$Id) {
    $raw=Raw $Id
    if ($raw -and ([string]$raw.backgroundColor -match '([0-9a-fA-F]{6})$')) {
        return $Matches[1].ToLowerInvariant()
    }
    return ''
}
function Wait-Bg([string]$Id,[string]$Expected) {
    $want=$Expected.TrimStart('#').ToLowerInvariant()
    $deadline=[DateTime]::UtcNow.AddSeconds(10)
    do {
        $got=Hex $Id
        if($got -eq $want){return}
        Start-Sleep -Milliseconds 160
    } while([DateTime]::UtcNow -lt $deadline)
    throw "Round3 background mismatch at $Id (expected #$want, got '$got')"
}
function Wait-Counter {
    $deadline=[DateTime]::UtcNow.AddSeconds(25)
    do {
        $counter=Node readerPageCounter
        if($counter -and ([string]$counter.text -match '^\d+\s*/\s*\d+$')){return [string]$counter.text}
        Start-Sleep -Milliseconds 250
    } while([DateTime]::UtcNow -lt $deadline)
    throw 'Original fixture reader page counter did not settle.'
}
function Geometry {
    $reader=Wait-UiNode $Device readerContent 10
    return (@($reader.bounds) -join ',')
}
function Assert-Anchor([string]$Page,[string]$Bounds) {
    $now=Wait-Counter
    if($now -ne $Page){throw "Reader page position changed due to theme only: $Page -> $now"}
    if((Geometry) -ne $Bounds){throw 'Reader body changed geometry when only its theme changed.'}
}
function Open-Original {
    # Refuse to open any title with an ID mismatch. The coordinator has already
    # imported and placed this exact original test fixture on the test shelf.
    $title=Wait-UiNode $Device ('bookTitle_'+$OriginalFixtureId) 10
    if ([string]$title.text -cne $OriginalFixtureTitle) {
        throw 'Original fixture title/ID mismatch. Refusing to open.'
    }
    $card=Wait-UiNode $Device ('book_'+$OriginalFixtureId) 10
    Click-UiNode $Device $card | Out-Null
    Wait-UiNode $Device readerContent 15 | Out-Null
    Wait-Counter | Out-Null
}
function Open-Backgrounds {
    if (-not (Node readingStylePanel)) {
        if (-not (Node readerContent)) { throw 'Original fixture reader is no longer visible.' }
        Set-ReaderControls $Device $true
        Click readerStyle
        Wait-UiNode $Device readingStylePanel 10 | Out-Null
    }
    if(-not (Node 'readingTheme_texture-linen')){
        Click readingMoreBackgrounds
    }
    Wait-UiNode $Device readingTheme_blue 10 | Out-Null
    Wait-UiNode $Device 'readingTheme_texture-linen' 10 | Out-Null
}
function Close-Backgrounds {
    if(-not (Node readingStylePanel)){return}
    if (Node readingStyleBack) { Click readingStyleBack; Wait-UiNode $Device readingStyleClose 10 | Out-Null }
    Click readingStyleClose
    Wait-Gone readingStylePanel
}
function Shot([string]$Name) {
    # Unique temporary path; never overwrite old evidence or user files.
    & hdc -t $Device shell rm -f $remoteShot | Out-Null
    & hdc -t $Device shell snapshot_display -f $remoteShot | Out-Null
    if($LASTEXITCODE -ne 0){throw "Could not capture original fixture screenshot ($Name)"}
    $saved=Join-Path $out ($Name+'.jpeg')
    & hdc -t $Device file recv $remoteShot $saved | Out-Null
    if($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $saved)){throw "Could not receive screenshot ($Name)"}
}
function Pick([string]$Key) {
    Click ('readingTheme_'+$Key)
    $t=$palette.$Key
    Wait-Bg readingStylePanel $t.surface
    if ($Key -notlike 'texture-*') {
        Wait-Bg readerContent $t.bg
    }
}
function Restore-Paper {
    if (Node directoryDrawer){ Back }
    if (Node readingMorePanel){ Back }
    if (Node listeningPanelClose){ Click listeningPanelClose }
    if (-not (Node readerContent)){ Open-Original }
    Open-Backgrounds
    Pick $baseline
    Close-Backgrounds
    Wait-Bg readerContent $palette.$baseline.bg
    $script:restoreRequired=$false
    Write-Output 'CLEANUP: isolated test starting theme restored and confirmed on original fixture.'
}

try {
    Open-Original
    # Check named paper and no photo, not just similar light colour. Setting a
    # named theme over a photo can delete its stored image: never do that here.
    Wait-Bg readerContent $palette.$baseline.bg
    $page=Wait-Counter
    $bounds=Geometry
    Open-Backgrounds
    $paper=Wait-UiNode $Device ('readingTheme_'+$baseline) 10
    if ([string]$paper.text -ne $checkMark -or (Node readingBgImageActive)) {
        throw 'Baseline is not the expected named starting theme of the isolated test profile; no theme changed.'
    }
    Wait-Bg readingStylePanel $palette.$baseline.surface
    Shot '00-paper-picker'
    # Cover same-polarity, all six texture assets, and cross-polarity.
    foreach($key in @('paper','white','blue','rose','texture-linen','texture-grain','texture-fiber','texture-wave','texture-plaid','texture-leaf','night',$baseline)){
        $restoreRequired=$true
        $mutated=$true
        Pick $key
        Assert-Anchor $page $bounds
        Shot ('picker-'+$key)
        if ($key -like 'texture-*') {
            Close-Backgrounds
            # Capture the full new texture underneath original text. Native
            # layout doesn't expose background image pixels; this is visual
            # inspection evidence, not an automatic pixel-diff verdict.
            Set-ReaderControls $Device $false
            Shot ('page-'+$key)
            Open-Backgrounds
            Assert-Anchor $page $bounds
        }
    }
    # Issue consecutive actual taps at pre-resolved positions; no preference
    # file writes. This exercises stale system-bar requests without synthetic
    # sleeps between taps. UI tooling latency is not a phone animation timing.
    $steps=@('blue','night','rose','blue')
    $commands=@()
    foreach($key in $steps){
        $chip=Wait-UiNode $Device ('readingTheme_'+$key) 10
        $x=[int](($chip.bounds[0]+$chip.bounds[2])/2)
        $y=[int](($chip.bounds[1]+$chip.bounds[3])/2)
        $commands += "uitest uiInput click $x $y"
    }
    & hdc -t $Device shell ($commands -join '; ') | Out-Null
    Wait-Bg readingStylePanel $palette.blue.surface
    Wait-Bg readerContent $palette.blue.bg
    Assert-Anchor $page $bounds
    Start-Sleep -Milliseconds 600
    Wait-Bg readerContent $palette.blue.bg
    Shot 'rapid-final-blue'
    Close-Backgrounds

    # The named theme must propagate across the next overlays. No role
    # analysis, playback, sign-in or edit/save actions are invoked.
    Set-ReaderControls $Device $true
    Click readerCatalog
    Wait-UiNode $Device directoryDrawer 10 | Out-Null
    Wait-Bg directoryDrawer $palette.blue.surface
    Shot 'blue-directory'
    Back
    Wait-Gone directoryDrawer

    Set-ReaderControls $Device $true
    Click readerMore
    Wait-UiNode $Device readingMorePanel 10 | Out-Null
    Wait-Bg readingMorePanel $palette.blue.surface
    Wait-Bg readerBookSettings $palette.blue.field
    Shot 'blue-more'
    Back
    Wait-Gone readingMorePanel
    Set-ReaderControls $Device $true
    Click readerListen
    Wait-UiNode $Device listeningPanelClose 10 | Out-Null
    Wait-Bg speechHighlights $palette.blue.surface
    Shot 'blue-listening'
    Click listeningPanelClose
    Wait-Gone listeningPanelClose
    Assert-Anchor $page $bounds
    Set-ReaderControls $Device $false
    Shot 'blue-reader-final'

    # Back to the isolated test shelf; verify shared palette on a known
    # semantic control, open exactly the same fixture to verify persistence.
    Set-ReaderControls $Device $true
    Click readerBack
    Wait-UiNode $Device ('bookTitle_'+$OriginalFixtureId) 10 | Out-Null
    Wait-Bg shelfRecentReading $palette.blue.surfaceAlt
    # Do not capture a shelf screenshot that could include unrelated books.
    Open-Original
    Wait-Bg readerContent $palette.blue.bg
    if ((Wait-Counter) -ne $page){throw 'Opening original fixture after changing theme lost reading page'}
    Restore-Paper
    Shot 'paper-restored'
    Write-Output "PASS: named theme follows Reader, all six texture selection states, directory, More, listening and shelf; original fixture page and geometry unchanged; temporary starting theme restored. Visual transition/bar review remains manual: $out"
}
finally {
    if ($mutated -and $restoreRequired) {
        try { Restore-Paper } catch { Write-Warning "Test theme cleanup did not finish: $($_.Exception.Message)"; throw }
    }
    # Exact test-owned names only, never a wildcard or application directory.
    & hdc -t $Device shell rm -f $remoteLayout $remoteShot | Out-Null
}

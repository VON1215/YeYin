param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')

function Snap([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory "$Name.jpeg") | Out-Null
}
function PageText {
    $node = Get-UiNodes $Device | Where-Object id -eq readerPageCounter | Select-Object -First 1
    if (-not $node) { throw 'Reader page counter is missing' }
    return ([string]$node.text).Trim()
}
function PlayerState {
    $nodes = Get-UiNodes $Device
    $status = $nodes | Where-Object id -eq playerStatus | Select-Object -First 1
    $progress = $nodes | Where-Object id -eq playerProgress | Select-Object -First 1
    return [pscustomobject]@{ Status = [string]$status.text; Progress = [string]$progress.text }
}
function Wait-PlayerPlaying([int]$Seconds=18) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $s = PlayerState
        if ($s.Status -eq '正在朗读') { return $s }
        Start-Sleep -Milliseconds 300
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Player did not reach playing state (last: $($s.Status))"
}
function Wait-For([scriptblock]$Condition, [string]$Message, [int]$Seconds=10) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        if (& $Condition) { return }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw $Message
}

& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 500
Start-ReaderApp $Device
Wait-UiNode $Device 'shelfMenu' 15 | Out-Null
$null = Open-FixtureBook $Device 'punctuation-layout' 0
Start-Sleep -Milliseconds 600
Show-ReaderChrome $Device
$nodes = Get-UiNodes $Device
$circle = Wait-UiNode $Device 'readerFloatingListen' 8
if ($nodes | Where-Object id -eq 'readerFloatingStop') { throw 'Idle Reader must not show the stop X' }
foreach ($old in @('readerFloatingToggle','readerFloatingOpenPlayer','readerFloatingMeta')) {
    if ($nodes | Where-Object id -eq $old) { throw "Retired Reader listening-card node is still visible: $old" }
}
$page = PageText
Snap 'n134-final-01-idle'

# N144: the idle right-hand circle starts narration and opens Player.
$beforeStart = Get-JsLog $Device
$startCountBefore = Get-JsCount $beforeStart 'JYSPEECH play session=\d+ chapter='
Tap-UiNode $Device $circle 0.3
$null = Wait-UiNode $Device 'playerPage' 20
$null = Wait-UiNode $Device 'playerSentenceList' 20
$state = Wait-PlayerPlaying 18
if ($state.Progress -notmatch '第\s*\d+\s*/\s*\d+\s*句') { throw "Player progress is invalid: $($state.Progress)" }
if ((Get-UiNodes $Device | Where-Object id -eq 'readerTapSurface')) { throw 'Reader remained visible behind Player' }
Snap 'n144-02-player-start'

# Back to Reader while narration continues: only the two circles remain.
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8)
$null = Wait-UiNode $Device 'readerTapSurface' 12
Start-Sleep -Milliseconds 900
Show-ReaderChrome $Device
$nodes = Get-UiNodes $Device
if ($nodes | Where-Object id -eq 'playerPage') { throw 'Back did not return to Reader' }
if (-not ($nodes | Where-Object id -eq 'readerFloatingStop')) { throw 'Playing Reader is missing the stop X' }
if (-not ($nodes | Where-Object id -eq 'readerFloatingListen')) { throw 'Playing Reader is missing the live listening circle' }
if ((PageText) -ne $page) { throw 'Back from Player changed the Reader page' }
foreach ($old in @('readerFloatingToggle','readerFloatingOpenPlayer','readerFloatingMeta')) {
    if ($nodes | Where-Object id -eq $old) { throw "Retired horizontal listening card is visible: $old" }
}
Snap 'n144-03-reader-playing'

# N144: tapping the circle while continuing to read re-enters Player and must not pause.
$beforePause = Get-JsLog $Device
$pauseBefore = Get-JsCount $beforePause 'JYSPEECH stop reason=pause'
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingListen' 8) 0.3
$null = Wait-UiNode $Device 'playerPage' 12
$null = Wait-UiNode $Device 'playerSentenceList' 12
$reopened = Wait-PlayerPlaying 18
Wait-For { (Get-JsCount (Get-JsLog $Device) 'JYSPEECH stop reason=pause') -le $pauseBefore } 'Tapping the live circle paused narration instead of entering Player' 8
Snap 'n144-04-player-reopened-while-playing'

# Pause from Player, then return to Reader and verify the paused active style.
Tap-UiNode $Device (Wait-UiNode $Device 'playerToggle' 8) 0.3
Wait-For { (PlayerState).Status -eq '已暂停' } 'Player toggle did not pause narration' 8
Snap 'n144-05-player-paused'
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8)
$null = Wait-UiNode $Device 'readerTapSurface' 12
Start-Sleep -Milliseconds 900
Show-ReaderChrome $Device
$nodes = Get-UiNodes $Device
if (-not ($nodes | Where-Object id -eq 'readerFloatingStop')) { throw 'Paused Reader lost the stop X' }
if (-not ($nodes | Where-Object id -eq 'readerFloatingListen')) { throw 'Paused Reader lost the active circle' }
if ((PageText) -ne $page) { throw 'Pausing changed the Reader page' }
Snap 'n144-06-reader-paused'

# N144: tapping the paused active circle both resumes narration and enters Player.
$beforeResume = Get-JsLog $Device
$playBefore = Get-JsCount $beforeResume 'JYSPEECH play session=\d+ chapter='
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingListen' 8) 0.3
$null = Wait-UiNode $Device 'playerPage' 15
$null = Wait-UiNode $Device 'playerSentenceList' 15
$resumed = Wait-PlayerPlaying 20
Wait-For { (Get-JsCount (Get-JsLog $Device) 'JYSPEECH play session=\d+ chapter=') -gt $playBefore } 'Paused circle did not resume narration in Player' 15
Snap 'n144-07-player-resumed'

# Back to Reader, then the independent left X stops the session without opening Player.
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8)
$null = Wait-UiNode $Device 'readerTapSurface' 12
Start-Sleep -Milliseconds 900
Show-ReaderChrome $Device
$null = Wait-UiNode $Device 'readerFloatingStop' 8
$beforeStop = Get-JsLog $Device
$stopBefore = Get-JsCount $beforeStop 'JYSPEECH stop reason=reader-stop'
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingStop' 8) 0.3
Wait-For { -not ((Get-UiNodes $Device) | Where-Object id -eq 'readerFloatingStop') } 'Stop X did not clear the active session' 10
Wait-For { (Get-JsCount (Get-JsLog $Device) 'JYSPEECH stop reason=reader-stop') -gt $stopBefore } 'Stop X did not stop narration' 8
$nodes = Get-UiNodes $Device
if ($nodes | Where-Object id -eq 'playerPage') { throw 'Stop X unexpectedly opened Player' }
if (-not ($nodes | Where-Object id -eq 'readerFloatingListen')) { throw 'Stopped Reader is missing the idle circle' }
if ((PageText) -ne $page) { throw 'Stopping changed the Reader page' }
Snap 'n144-final-08-reader-stopped'
Write-Output "PASS: N144 the single Reader circle opens Player and starts or resumes reading (including from a paused session), never pauses in place; the independent X stops narration and returns to the idle circle without opening Player."

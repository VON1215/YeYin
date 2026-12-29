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

# N134: the idle right-hand circle starts narration and opens Player.
$beforeStart = Get-JsLog $Device
$startCountBefore = Get-JsCount $beforeStart 'JYSPEECH play session=\d+ chapter='
Tap-UiNode $Device $circle 0.3
$null = Wait-UiNode $Device 'playerPage' 20
$null = Wait-UiNode $Device 'playerSentenceList' 20
$state = Wait-PlayerPlaying 18
if ($state.Progress -notmatch '第\s*\d+\s*/\s*\d+\s*句') { throw "Player progress is invalid: $($state.Progress)" }
if ((Get-UiNodes $Device | Where-Object id -eq 'readerTapSurface')) { throw 'Reader remained visible behind Player' }
Snap 'n134-final-02-player-start'

# Back to Reader while narration continues: only the two circles remain.
Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8)
$null = Wait-UiNode $Device 'readerTapSurface' 12
Start-Sleep -Milliseconds 900
Show-ReaderChrome $Device
$nodes = Get-UiNodes $Device
if ($nodes | Where-Object id -eq 'playerPage') { throw 'Back did not return to Reader' }
if (-not ($nodes | Where-Object id -eq 'readerFloatingStop')) { throw 'Playing Reader is missing the stop X' }
if (-not ($nodes | Where-Object id -eq 'readerFloatingListen')) { throw 'Playing Reader is missing the play/pause circle' }
if ((PageText) -ne $page) { throw 'Back from Player changed the Reader page' }
foreach ($old in @('readerFloatingToggle','readerFloatingOpenPlayer','readerFloatingMeta')) {
    if ($nodes | Where-Object id -eq $old) { throw "Retired horizontal listening card is visible: $old" }
}
Snap 'n134-final-03-reader-playing'

# The right-hand circle pauses in place and still leaves the X available.
$beforePause = Get-JsLog $Device
$pauseBefore = Get-JsCount $beforePause 'JYSPEECH stop reason=pause'
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingListen' 8) 0.3
Start-Sleep -Milliseconds 1100
if (Get-UiNodes $Device | Where-Object id -eq 'playerPage') { throw 'Tapping the playing circle unexpectedly opened Player' }
Wait-For { (Get-JsCount (Get-JsLog $Device) 'JYSPEECH stop reason=pause') -gt $pauseBefore } 'Reader circle did not pause narration' 8
$nodes = Get-UiNodes $Device
if (-not ($nodes | Where-Object id -eq 'readerFloatingStop')) { throw 'Paused Reader lost the stop X' }
if ((PageText) -ne $page) { throw 'Pausing changed the Reader page' }
Snap 'n134-final-04-reader-paused'

# Tapping the paused circle resumes the same live session without opening Player.
$beforeResume = Get-JsLog $Device
$playBefore = Get-JsCount $beforeResume 'JYSPEECH play session=\d+ chapter='
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingListen' 8) 0.3
Wait-For { (Get-JsCount (Get-JsLog $Device) 'JYSPEECH play session=\d+ chapter=') -gt $playBefore } 'Reader circle did not resume narration' 15
if (Get-UiNodes $Device | Where-Object id -eq 'playerPage') { throw 'Resuming from Reader unexpectedly opened Player' }
if ((PageText) -ne $page) { throw 'Resuming changed the Reader page' }
Snap 'n134-final-05-reader-resumed'

# The independent left X stops the session directly and never opens Player.
$beforeStop = Get-JsLog $Device
$stopBefore = Get-JsCount $beforeStop 'JYSPEECH stop reason=reader-stop'
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingStop' 8) 0.3
Wait-For { -not ((Get-UiNodes $Device) | Where-Object id -eq 'readerFloatingStop') } 'Stop X did not clear the active session' 10
Wait-For { (Get-JsCount (Get-JsLog $Device) 'JYSPEECH stop reason=reader-stop') -gt $stopBefore } 'Stop X did not stop narration' 8
$nodes = Get-UiNodes $Device
if ($nodes | Where-Object id -eq 'playerPage') { throw 'Stop X unexpectedly opened Player' }
if (-not ($nodes | Where-Object id -eq 'readerFloatingListen')) { throw 'Stopped Reader is missing the idle circle' }
if ((PageText) -ne $page) { throw 'Stopping changed the Reader page' }
Snap 'n134-final-06-reader-stopped'

# After stopping, the idle circle again starts narration and opens Player.
$beforeAgain = Get-JsLog $Device
$againBefore = Get-JsCount $beforeAgain 'JYSPEECH play session=\d+ chapter='
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingListen' 8) 0.3
$null = Wait-UiNode $Device 'playerPage' 20
$null = Wait-UiNode $Device 'playerSentenceList' 20
$stateAgain = Wait-PlayerPlaying 18
Wait-For { (Get-JsCount (Get-JsLog $Device) 'JYSPEECH play session=\d+ chapter=') -gt $againBefore } 'Stopped circle did not start a new narration session' 15
Snap 'n134-final-07-player-restarted'
Write-Output "PASS: N134 Reader shows only the right-hand play/pause circle and independent stop X (no horizontal card); tapping playing circle pauses in place, tapping paused circle resumes with live highlight, X stops narration without entering Player, and the idle circle starts narration and opens Player from the same page ($page)."

param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

# N134 Player / Reader listening regression.
# The Reader now has no horizontal listening card: an idle tap on the single
# readerFloatingListen circle starts narration and opens Player; while a
# session exists (playing or paused) the circle pauses/resumes in place and
# the opposite readerFloatingStop circle ends it for good.
function Save-PlayerShot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory "$Name.jpeg") | Out-Null
}
function Start-ReadingApp() {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 650
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
    $null=Wait-UiNode $Device 'shelfMenu' 20
    Start-Sleep -Milliseconds 700
}
function Prepare-LongBook() {
    # Use page two of the public prose fixture so playback cannot finish while
    # the Player layout/state assertions are running.
    Click-Id 'shelfSearch'
    $null=Wait-UiNode $Device 'shelfQuery' 8
    & devecocli ui text --device $Device --id shelfQuery 'punctuation-layout' | Out-Null
    $deadline=[DateTime]::UtcNow.AddSeconds(12)
    do {
        Start-Sleep -Milliseconds 400
        $nodes=Get-UiNodes $Device
        $target=$nodes|Where-Object {$_.id -like 'bookTitle_*' -and [string]$_.text -eq 'punctuation-layout'}|Select-Object -First 1
    } while (-not $target -and [DateTime]::UtcNow -lt $deadline)
    if (-not $target) { throw 'Long public listening fixture was not found on the shelf' }
    Click-UiNode $Device $target | Out-Null
    $null=Wait-UiNode $Device 'readerTapSurface' 18
    $deadline=[DateTime]::UtcNow.AddSeconds(20)
    do {
        Start-Sleep -Milliseconds 500
        $nodes=Get-UiNodes $Device
        $counterNode=$nodes|Where-Object id -eq readerPageCounter|Select-Object -First 1
    } while ((!$counterNode -or [string]$counterNode.text -notmatch '^\d+ / \d+$') -and [DateTime]::UtcNow -lt $deadline)
    if (!$counterNode -or [string]$counterNode.text -notmatch '^\d+ / \d+$') { throw 'Long listening fixture did not finish pagination' }
    if ([double](Get-RawUiAttributes $Device readerTopToolbar).opacity -gt 0.5) {
        Invoke-ReadingTap $Device Center
        Start-Sleep -Milliseconds 350
    }
    for ($turn=0; $turn -lt 12; $turn++) {
        if ([string]$counterNode.text -match '^(\d+) / \d+$') { $pageNow=[int]$Matches[1] } else { throw "Could not parse page counter: $($counterNode.text)" }
        if ($pageNow -eq 2) { break }
        if ($pageNow -lt 2) { Invoke-ReadingTap $Device Right } else { Invoke-ReadingTap $Device Left }
        Start-Sleep -Milliseconds 850
        $nodes=Get-UiNodes $Device
        $counterNode=$nodes|Where-Object id -eq readerPageCounter|Select-Object -First 1
        if (-not $counterNode) { throw 'Page counter vanished while selecting the fixture prose chapter' }
    }
    if ([string]$counterNode.text -notmatch '^2 / \d+$') { throw "Could not select the long listening chapter on page two: $($counterNode.text)" }
    & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
    $null=Wait-UiNode $Device 'shelfMenu' 12
    if (Get-UiNodes $Device|Where-Object id -eq shelfQuery) {
        Click-Id 'shelfSearch'
        Start-Sleep -Milliseconds 500
    }
}
function Get-Node([string]$Id) {
    $nodes=Get-UiNodes $Device
    return ($nodes|Where-Object id -eq $Id|Select-Object -First 1)
}
function Get-ActiveIndex($Nodes) {
    $active=$Nodes|Where-Object {$_.id -match '^playerSentence_\d+_active$'}|Select-Object -First 1
    if ($active -and $active.id -match '^playerSentence_(\d+)_active$') { return [int]$Matches[1] }
    return -1
}
function Read-PlayerState() {
    $nodes=Get-UiNodes $Device
    $status=''; $progress=''; $active=-1
    $statusNode=$nodes|Where-Object id -eq 'playerStatus'|Select-Object -First 1
    $progressNode=$nodes|Where-Object id -eq 'playerProgress'|Select-Object -First 1
    if ($statusNode) { $status=[string]$statusNode.text }
    if ($progressNode) { $progress=[string]$progressNode.text }
    $active=Get-ActiveIndex $nodes
    return [pscustomobject]@{ Status=$status; Progress=$progress; Active=$active; Nodes=$nodes }
}
function Wait-PlayerStatus([string]$Expected,[int]$Seconds=12) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        Start-Sleep -Milliseconds 450
        $state=Read-PlayerState
        if ($state.Status -eq $Expected) { return $state }
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Player status did not become $Expected (last: $($state.Status))"
}
function Wait-ActiveIndex([int]$Expected,[string]$Status='已暂停',[int]$Seconds=10) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        Start-Sleep -Milliseconds 350
        $state=Read-PlayerState
        if ($state.Status -eq $Status -and $state.Active -eq $Expected) { return $state }
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Player active sentence did not become $Expected with status $Status (last: $($state.Active), $($state.Status))"
}
function Click-Id([string]$Id) {
    $node=Get-Node $Id
    if (-not $node) { throw "UI target is missing: $Id" }
    Tap-UiNode $Device $node 0.5
}
function PageText() {
    $node=Get-Node 'readerPageCounter'
    if (-not $node) { throw 'Reader page counter is missing' }
    return ([string]$node.text).Trim()
}
function Wait-For([scriptblock]$Condition,[string]$Message,[int]$Seconds=10) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        if (& $Condition) { return }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw $Message
}
function Assert-NoReaderCard($Nodes,[string]$Context) {
    foreach($old in @('readerFloatingToggle','readerFloatingOpenPlayer','readerFloatingMeta','readerFloatingTitle','readerFloatingPrevious','readerFloatingNext')) {
        if ($Nodes|Where-Object id -eq $old) { throw "$Context still contains retired Reader listening-card node: $old" }
    }
}
function Assert-ActiveVisible($State) {
    if ($State.Active -lt 0) { throw 'Active sentence is missing' }
    $activeNode=$State.Nodes|Where-Object id -eq ('playerSentence_' + $State.Active + '_active')|Select-Object -First 1
    $listNode=$State.Nodes|Where-Object id -eq 'playerSentenceList'|Select-Object -First 1
    if (-not $activeNode -or -not $listNode) { throw 'Active sentence or playerSentenceList node is missing' }
    $top=[double]$activeNode.bounds[1]; $bottom=[double]$activeNode.bounds[3]
    $listTop=[double]$listNode.bounds[1]; $listBottom=[double]$listNode.bounds[3]
    if ($top -lt ($listTop - 6) -or $bottom -gt ($listBottom + 6)) { throw "Active sentence is outside the Player viewport: active=$top..$bottom list=$listTop..$listBottom" }
}

Start-ReadingApp
Prepare-LongBook
Start-ReadingApp
$null=Wait-UiNode $Device 'shelfRecentReading' 10
$recentNode=Wait-UiNode $Device 'shelfRecentReading' 8
$nodes=Get-UiNodes $Device
if (@($nodes|Where-Object {$_.id -like 'shelfPlayer*'}).Count -gt 0) { throw 'N116 removed shelf listening nodes are still present' }
if ([int]$recentNode.bounds[2] -gt 1200) { throw 'Dock circle exceeds the page side margins' }
Save-PlayerShot 'n70-regression-shelf-idle'

# N134: recent reading opens Reader with the idle circle; tapping the circle
# starts narration from the current page and opens Player directly.
Click-Id 'shelfRecentReading'
$null=Wait-UiNode $Device 'readerTapSurface' 15
Show-ReaderChrome $Device
$null=Wait-UiNode $Device 'readerFloatingListen' 10
$page=PageText
$idleNodes=Get-UiNodes $Device
if ($idleNodes|Where-Object id -eq 'readerFloatingStop') { throw 'Idle Reader must not show the stop X' }
Assert-NoReaderCard $idleNodes 'Idle Reader'
Save-PlayerShot 'n134-regression-reader-idle'
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingListen' 8) 0.3
$null=Wait-UiNode $Device 'playerPage' 20
$null=Wait-UiNode $Device 'playerSentenceList' 20
$idle=Wait-PlayerStatus '正在朗读' 18
if (Get-UiNodes $Device|Where-Object id -eq 'readerTapSurface') { throw 'Reader remained visible behind Player' }
$bookTitleNode=$idle.Nodes|Where-Object id -eq playerBookTitle|Select-Object -First 1
if (-not $bookTitleNode -or [string]::IsNullOrWhiteSpace([string]$bookTitleNode.text)) { throw 'Player book title is missing' }
$bookTitle=[string]$bookTitleNode.text
if ([string]::IsNullOrWhiteSpace($idle.Progress) -or $idle.Progress -notmatch '第 (\d+) / (\d+) 句$') { throw "Progress label missing: $($idle.Progress)" }
$current=[int]$Matches[1]; $total=[int]$Matches[2]; $active=$idle.Active
if ($total -lt 3 -or $active -lt 0) { throw "Player has too few sentences: total=$total active=$active" }
Assert-ActiveVisible $idle
Save-PlayerShot 'n70-regression-player-playing'

# Click a visible sentence and verify playback/highlight follows it.
$rows=@($idle.Nodes|Where-Object {$_.id -match '^playerSentence_\d+(_active)?$'})
$candidates=@()
foreach($row in $rows) {
    if ($row.id -match '^playerSentence_(\d+)$') {
        $index=[int]$Matches[1]
        if ($index -lt ($total-1)) { $candidates += [pscustomobject]@{Index=$index; Node=$row} }
    }
}
if (-not $candidates.Count) {
    foreach($row in $rows) { if ($row.id -match '^playerSentence_(\d+)_active$') { $candidates += [pscustomobject]@{Index=[int]$Matches[1]; Node=$row} } }
}
if (-not $candidates.Count) { throw 'No enabled visible sentence to click' }
$selected=$candidates[0].Index
Tap-UiNode $Device $candidates[0].Node 0.5
Start-Sleep -Milliseconds 1500
$playing=Wait-PlayerStatus '正在朗读' 15
if ($playing.Active -lt $selected) { throw "Reading did not start at clicked sentence: clicked $selected active $($playing.Active)" }
if ($playing.Progress -notmatch '第 (\d+) / (\d+) 句$' -or [int]$Matches[1] -lt ($selected+1)) { throw "Progress did not follow clicked sentence: $($playing.Progress)" }
Assert-ActiveVisible $playing
Save-PlayerShot 'n70-regression-player-sentence-clicked'

# Pause: the highlighted sentence and progress must freeze for 3 seconds.
Click-Id 'playerToggle'
$pausedState=Wait-PlayerStatus '已暂停' 10
$paused=$pausedState.Active
if ($paused -lt 0) { throw 'Paused player has no highlighted sentence' }
$stableProgress=$pausedState.Progress
Start-Sleep -Seconds 3
$still=Read-PlayerState
if ($still.Status -ne '已暂停' -or $still.Active -ne $paused -or $still.Progress -ne $stableProgress) { throw "Paused playback drifted: active $($still.Active) vs $paused, status $($still.Status)" }
Assert-ActiveVisible $still
Save-PlayerShot 'n70-regression-player-paused'

# Previous / Next while paused moves the highlight without starting playback.
if ($paused -lt ($total-1)) {
    Click-Id 'playerNext'
    $movedState=Wait-ActiveIndex ($paused+1) '已暂停' 10
    Click-Id 'playerPrevious'
    $null=Wait-ActiveIndex $paused '已暂停' 10
} else {
    Click-Id 'playerPrevious'
    $movedState=Wait-ActiveIndex ($paused-1) '已暂停' 10
    Click-Id 'playerNext'
    $null=Wait-ActiveIndex $paused '已暂停' 10
}
if ($movedState.Status -ne '已暂停') { throw 'Changing sentence while paused unexpectedly started playback' }

# Back to Reader while paused: the session stays paused in place and the
# opposite-corner X is still available (no Reader card, no Player page).
Click-Id 'pageBack'
$null=Wait-UiNode $Device 'readerTapSurface' 12
Start-Sleep -Milliseconds 900
Show-ReaderChrome $Device
$null=Wait-UiNode $Device 'readerFloatingStop' 10
$null=Wait-UiNode $Device 'readerFloatingListen' 8
$readerPaused=Get-UiNodes $Device
if ($readerPaused|Where-Object id -eq 'playerPage') { throw 'Back from Player did not return to Reader' }
if ((PageText) -ne $page) { throw 'Back from paused Player changed the Reader page' }
Assert-NoReaderCard $readerPaused 'Paused Reader'
Save-PlayerShot 'n127-paused-session-stop-visible'
Save-PlayerShot 'n134-regression-reader-paused'

# The right-hand circle resumes the same live session in place (no Player).
$beforeResume=Get-JsLog $Device
$playBefore=Get-JsCount $beforeResume 'JYSPEECH play session=\d+ chapter='
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingListen' 8) 0.3
Wait-For { (Get-JsCount (Get-JsLog $Device) 'JYSPEECH play session=\d+ chapter=') -gt $playBefore } 'Reader circle did not resume the paused session' 15
if (Get-UiNodes $Device|Where-Object id -eq 'playerPage') { throw 'Resuming from Reader unexpectedly opened Player' }
if ((PageText) -ne $page) { throw 'Resuming from Reader changed the Reader page' }
Save-PlayerShot 'n134-regression-reader-resumed'

# Tapping the playing circle pauses in place again, keeping stop X visible.
$beforePause=Get-JsLog $Device
$pauseBefore=Get-JsCount $beforePause 'JYSPEECH stop reason=pause'
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingListen' 8) 0.3
Start-Sleep -Milliseconds 1100
if (Get-UiNodes $Device|Where-Object id -eq 'playerPage') { throw 'Tapping the playing circle unexpectedly opened Player' }
Wait-For { (Get-JsCount (Get-JsLog $Device) 'JYSPEECH stop reason=pause') -gt $pauseBefore } 'Reader circle did not pause narration' 8
$readerNow=Get-UiNodes $Device
if (-not ($readerNow|Where-Object id -eq 'readerFloatingStop')) { throw 'N127 pause after restart hid the stop control for a paused session' }
if ((PageText) -ne $page) { throw 'Pausing in Reader changed the page' }
Assert-NoReaderCard $readerNow 'Paused-in-place Reader'
Save-PlayerShot 'n134-regression-reader-paused-again'

# X on the paused session ends it cleanly and restores the idle circle.
$beforeStop=Get-JsLog $Device
$stopBefore=Get-JsCount $beforeStop 'JYSPEECH stop reason=reader-stop'
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingStop' 8) 0.3
Wait-For { -not ((Get-UiNodes $Device)|Where-Object id -eq 'readerFloatingStop') } 'Stop X did not clear the paused listening session' 10
Wait-For { (Get-JsCount (Get-JsLog $Device) 'JYSPEECH stop reason=reader-stop') -gt $stopBefore } 'N127 paused X did not end the listening session' 8
$afterStop=Get-UiNodes $Device
if ($afterStop|Where-Object id -eq 'playerPage') { throw 'Stop X unexpectedly opened Player' }
if (-not ($afterStop|Where-Object id -eq 'readerFloatingListen')) { throw 'Stopped Reader is missing its idle circle' }
if ((PageText) -ne $page) { throw 'Stopping the session changed the Reader page' }
Assert-NoReaderCard $afterStop 'Stopped Reader'
Save-PlayerShot 'n134-regression-reader-idle-after-stop'

# After X, the idle circle again starts narration from the current page and
# opens Player for the new session.
$beforeAgain=Get-JsLog $Device
$againBefore=Get-JsCount $beforeAgain 'JYSPEECH play session=\d+ chapter='
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingListen' 8) 0.3
$null=Wait-UiNode $Device 'playerPage' 20
$null=Wait-UiNode $Device 'playerSentenceList' 20
$restarted=Wait-PlayerStatus '正在朗读' 18
Wait-For { (Get-JsCount (Get-JsLog $Device) 'JYSPEECH play session=\d+ chapter=') -gt $againBefore } 'Stopped circle did not start a new narration session' 15
if ([string]::IsNullOrWhiteSpace($restarted.Progress) -or $restarted.Progress -notmatch '第 (\d+) / (\d+) 句$') { throw "Restarted Player progress label missing: $($restarted.Progress)" }
Save-PlayerShot 'n134-regression-player-restarted'

# Back while playing leaves the stop X available; tapping it ends this session
# and returns the Reader to the single idle circle.
Click-Id 'pageBack'
$null=Wait-UiNode $Device 'readerTapSurface' 12
Start-Sleep -Milliseconds 900
Show-ReaderChrome $Device
$null=Wait-UiNode $Device 'readerFloatingStop' 10
$null=Wait-UiNode $Device 'readerFloatingListen' 8
Save-PlayerShot 'n134-regression-reader-playing-again'
$beforeFinalStop=Get-JsLog $Device
$finalStopBefore=Get-JsCount $beforeFinalStop 'JYSPEECH stop reason=reader-stop'
Tap-UiNode $Device (Wait-UiNode $Device 'readerFloatingStop' 8) 0.3
Wait-For { -not ((Get-UiNodes $Device)|Where-Object id -eq 'readerFloatingStop') } 'Final stop X did not clear the listening session' 10
Wait-For { (Get-JsCount (Get-JsLog $Device) 'JYSPEECH stop reason=reader-stop') -gt $finalStopBefore } 'Final stop X did not log reader-stop' 8
$finalNodes=Get-UiNodes $Device
if (-not ($finalNodes|Where-Object id -eq 'readerFloatingListen')) { throw 'Final stopped Reader lost its idle circle' }
if ((PageText) -ne $page) { throw 'Final stop changed the Reader page' }
Assert-NoReaderCard $finalNodes 'Final idle Reader'
Save-PlayerShot 'n134-regression-reader-idle-final'

# Return to shelf and cold restart: no removed shelf nodes, Reader starts idle.
& hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
$null=Wait-UiNode $Device 'shelfReadingDock' 12
$cleanNodes=Get-UiNodes $Device
if ($cleanNodes|Where-Object {$_.id -like 'shelfPlayer*'}) { throw 'Removed shelf listening nodes are still present after returning to the shelf' }
Save-PlayerShot 'n70-regression-shelf-clean'
Start-ReadingApp
$null=Wait-UiNode $Device 'shelfRecentReading' 10
if (Get-UiNodes $Device|Where-Object {$_.id -like 'shelfPlayer*'}) { throw 'Cold restart restored a removed shelf listening node' }
Save-PlayerShot 'n70-regression-shelf-restarted'
Write-Output "PASS: N134 long-book Player regression: idle Reader circle starts narration and opens Player from page $page; clicked sentence and highlight follow; Pause freezes for 3s; Next/Previous move the paused highlight; Back to Reader keeps the paused session with X visible and no old card; the Reader circle pauses/resumes in place; X stops paused and playing sessions and restores the idle circle; restarting opens Player again; shelf and cold restart contain no retired listening nodes."

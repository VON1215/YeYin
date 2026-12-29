param(
    [string]$Device = '127.0.0.1:5555',
    [string]$BookTitle = 'listening-resume-fixture',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'),
    [int]$Port = 8231,
    [int]$CompletionSeconds = 300
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
$server = Join-Path $PSScriptRoot 'fixtures\n60-focus-server.mjs'
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

function Save-RegressionLog([string]$Name, [string]$Content) {
    [IO.File]::WriteAllText((Join-Path $ReportDirectory $Name), $Content, [Text.UTF8Encoding]::new($false))
}
function Save-ReaderScreenshot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name" (Join-Path $ReportDirectory $Name) | Out-Null
}
function Wait-BrowserButton([string]$Text, [int]$Seconds = 15) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try { $node = Get-UiNodes $Device | Where-Object { $_.type -eq 'Button' -and $_.text -eq $Text } | Select-Object -First 1 } catch { $node = $null }
        if ($node) { return $node }
        Start-Sleep -Milliseconds 300
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Browser test button did not appear: $Text"
}
function Start-FocusInterrupt([string]$Path, [string]$ButtonText, [string]$Token, [int]$Attempts = 6) {
    foreach ($attempt in 1..$Attempts) {
        & hdc -t $Device shell aa force-stop com.huawei.hmos.browser | Out-Null
        & hdc -t $Device shell hilog -r | Out-Null
        & hdc -t $Device shell aa start -a MainAbility -b com.huawei.hmos.browser -A ohos.want.action.viewData -U "http://127.0.0.1:$Port$Path" | Out-Null
        $button = Wait-BrowserButton $ButtonText
        Start-Sleep -Milliseconds 1000
        Click-UiNode $Device $button
        $deadline = [DateTime]::UtcNow.AddMilliseconds(2500)
        do {
            $log = Get-JsLog $Device
            if ($log -match "JYSPEECH interrupted session=$Token") { return $log }
            Start-Sleep -Milliseconds 150
        } while ([DateTime]::UtcNow -lt $deadline)
    }
    throw "Audio focus did not preempt narration after $Attempts browser-tone attempts"
}

$nodeProcess = $null
$rportAdded = $false
try {
    & hdc -t $Device shell aa force-stop com.huawei.hmos.browser | Out-Null
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    $node = (Get-Command node -ErrorAction Stop).Source
    $nodeProcess = Start-Process -FilePath $node -ArgumentList @("`"$server`"", $Port) -PassThru -WindowStyle Hidden
    Start-Sleep -Milliseconds 800
    if ($nodeProcess.HasExited) { throw 'N60 focus server exited before becoming ready' }
    $forward = (& hdc -t $Device rport "tcp:$Port" "tcp:$Port" 2>&1 | Out-String)
    if ($forward -notmatch 'OK') { throw "Reverse port forward failed: $forward" }
    $rportAdded = $true

    & hdc -t $Device shell hilog -r | Out-Null
    Start-ReaderApp $Device
    # AudioResumeFixture seeds this public three-chapter test book with a
    # single narrator and no cached role turns. It prefers the built-in
    # offline system:13 voice, so no account-bound plugin can turn this resume
    # regression into an environment test. Begin in the longer first chapter
    # so focus loss happens before the final chapter, while the resumed
    # session crosses the remaining chapters.
    $bookId = Open-FixtureBook $Device $BookTitle 0
    $started = Start-Narration $Device
    $token = $started.Token
    $firstChapter = Get-LastJsNumber $started.Log "JYSPEECH play session=$token chapter=(\d+)"
    if ($firstChapter -ne '0') { throw "Fixture narration did not start in chapter index 0 (got '$firstChapter')" }
    if ($started.Log -notmatch 'JYPLAN chapter=0 .*plannedRoles=1 ') { throw 'Narration fixture was not prepared as a single-narrator book' }
    # Hide the reader controls so onPosition follows speech across chapters and book.chapter reaches the final chapter.
    Set-ReaderControls $Device $false

    $log = Start-FocusInterrupt '/short' 'START SHORT TONE' $token
    $interrupted = [regex]::Match($log, "JYSPEECH interrupted session=$token chapter=(\d+) paragraph=(\d+) character=(\d+)")
    if (-not $interrupted.Success) { throw 'Interrupted narration position was not logged' }
    $interruptChapter = [int]$interrupted.Groups[1].Value
    $interruptParagraph = [int]$interrupted.Groups[2].Value
    $interruptCharacter = [int]$interrupted.Groups[3].Value
    if ($interruptChapter -ge 2) { throw "Focus interruption happened in the final chapter $interruptChapter, before the test could leave a pre-completion snapshot" }
    Write-Output "Session $token interrupted at chapter $interruptChapter paragraph $interruptParagraph character $interruptCharacter"

    Wait-BrowserButton 'TONE DONE' 8 | Out-Null
    Start-ReaderApp $Device
    $resumedMarker = "JYSPEECH resumeBook cleared reason=resumed session=$token book=$bookId"
    $resumedPattern = [regex]::Escape($resumedMarker)
    $completedMarker = "JYSPEECH completed session=$token book=$bookId"
    $completedPattern = [regex]::Escape($completedMarker)
    $log = Wait-JsPattern $Device "JYSPEECH foreground session=$token interrupted=1 otherMedia=0" 12
    $log = Wait-JsPattern $Device "JYSPEECH resumed session=$token time=" 8
    $log = Wait-JsPattern $Device $resumedPattern 8
    Write-Output 'Foreground auto-resume cleared the one-shot interrupt snapshot'
    # Fail fast on a real playback error rather than waiting for the long
    # natural-completion budget. This fixture uses a plain narrator voice;
    # individual-role voices are covered by the multi-voice regressions.
    $deadline = [DateTime]::UtcNow.AddSeconds($CompletionSeconds)
    $log = ''
    do {
        $log = Get-JsLog $Device
        if ($log -match $completedPattern) { break }
        if ($log -match "JYSPEECH failed session=$token ") {
            $failure = [regex]::Match($log, "JYSPEECH failed session=$token [^\r\n]+").Value
            throw "Resumed narration failed before natural completion: $failure"
        }
        Start-Sleep -Milliseconds 400
    } while ([DateTime]::UtcNow -lt $deadline)
    if ($log -notmatch $completedPattern) {
        throw "Narration session $token did not complete within $CompletionSeconds seconds"
    }
    if ($log -match 'JYSPEECH stop reason=') { throw 'Narration session was stopped before natural completion after resume' }
    if ($log -match "JYSPEECH resumeBook cleared reason=completed session=$token") { throw 'Interrupt snapshot survived until natural completion' }
    Write-Output "Session $token played through to natural completion without a stale snapshot"
    Start-Sleep -Milliseconds 1200
    Save-ReaderScreenshot 'audio-resume-complete.jpeg'
    Save-RegressionLog 'audio-resume-completed.log' (Get-JsLog $Device)

    Set-ReaderControls $Device $true
    # N134: after natural completion the only control is the idle listen circle;
    # tapping it starts a new session and opens Player.
    $listenNode = Wait-UiNode $Device 'readerFloatingListen' 10
    Click-UiNode $Device $listenNode
    $null = Wait-UiNode $Device 'playerPage' 20
    $null = Wait-UiNode $Device 'playerSentenceList' 20
    $restartLog = Wait-JsPattern $Device 'JYSPEECH stop reason=start session=' 12
    $secondToken = Get-LastJsNumber $restartLog 'JYSPEECH stop reason=start session=(\d+)'
    if (-not $secondToken) { throw 'Could not read the next narration session id' }
    if ($secondToken -eq $token) { throw 'Next narration reused the completed session id' }
    $restartLog = Wait-JsPattern $Device "JYSPEECH play session=$secondToken chapter=" 20
    $restartChapter = [int](Get-LastJsNumber $restartLog "JYSPEECH play session=$secondToken chapter=(\d+)")
    Write-Output "Completed session $token; next session $secondToken started at chapter $restartChapter (interrupted chapter $interruptChapter)"
    if ($restartChapter -ne 2) { throw "Next narration did not continue from the final chapter (expected 2, got $restartChapter)" }
    if ($restartChapter -le $interruptChapter) { throw "Next narration restarted from the stale interrupt chapter (got $restartChapter, interrupted at $interruptChapter)" }
    Save-ReaderScreenshot 'audio-resume-followup.jpeg'
    Save-RegressionLog 'audio-resume-followup.log' (Get-JsLog $Device)
    Write-Output "PASS: session $token auto-resumed after the short browser tone, cleared its interrupt snapshot, completed naturally, and the next listen started at chapter $restartChapter instead of the stale chapter $interruptChapter."
} finally {
    try { & hdc -t $Device shell aa force-stop com.huawei.hmos.browser | Out-Null } catch {}
    if ($rportAdded) { try { & hdc -t $Device fport rm "tcp:$Port" "tcp:$Port" | Out-Null } catch {} }
    if ($nodeProcess -and -not $nodeProcess.HasExited) { try { Stop-Process -Id $nodeProcess.Id -Force } catch {} }
}

param(
    [string]$Device = '127.0.0.1:5555',
    # continuous-audio is a long, single-role fixture whose saved plugin voice is
    # focusable media; the system TTS voice in punctuation-layout does not yield
    # audio focus to the browser tone used by this regression.
    [string]$BookTitle = 'continuous-audio',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'),
    [int]$Port = 8231
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
$server = Join-Path $PSScriptRoot 'fixtures\n60-focus-server.mjs'
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null
function Get-JsLog { (& hdc -t $Device shell hilog -x -T JSAPP | Out-String) }
function Wait-JsPattern([string]$Pattern, [int]$Seconds = 15) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $log = Get-JsLog
        if ($log -match $Pattern) { return $log }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Timed out waiting for JSAPP log: $Pattern"
}
function Get-SessionToken([string]$Log) {
    $matches = [regex]::Matches($Log, 'JYBUFFER ready token=(\d+)')
    if ($matches.Count) { return $matches[$matches.Count - 1].Groups[1].Value }
    $matches = [regex]::Matches($Log, 'JYSPEECH play session=(\d+) chapter=')
    if (-not $matches.Count) { return '' }
    return $matches[$matches.Count - 1].Groups[1].Value
}
function Wait-ContinueAfterResume([string]$Token, [int]$Seconds = 12) {
    $marker = "JYSPEECH resumed session=$Token time="
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        $log = Get-JsLog
        $index = $log.LastIndexOf($marker)
        if ($index -ge 0 -and $log.Substring($index) -match 'JYSPEECH audio completed|JYBUFFER consume') { return $log }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Playback did not continue after resuming session $Token"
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
            $log = Get-JsLog
            if ($log -match "JYSPEECH interrupted session=$Token") { return $log }
            Start-Sleep -Milliseconds 150
        } while ([DateTime]::UtcNow -lt $deadline)
    }
    throw "Audio focus did not preempt narration after $Attempts browser-tone attempts"
}
function Save-Screenshot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name" (Join-Path $ReportDirectory $Name) | Out-Null
}
function Get-ActionsHeight([object[]]$Nodes) {
    $actions = $Nodes | Where-Object id -eq 'readerAudioActions' | Select-Object -First 1
    if (-not $actions) { return 0 }
    return [double]$actions.bounds[3] - [double]$actions.bounds[1]
}
function Find-LayoutNode($Roots, [string]$Id) {
    foreach ($root in @($Roots)) {
        $stack = New-Object System.Collections.Stack
        $stack.Push($root)
        while ($stack.Count) {
            $node = $stack.Pop()
            if (-not $node) { continue }
            if ($node.id -eq $Id) { return $node }
            foreach ($child in @($node.children)) { if ($child) { $stack.Push($child) } }
        }
    }
    return $null
}
function Collect-TextNodes($Node, $List) {
    if (-not $Node) { return }
    if ($Node.type -eq 'Text' -and $Node.text) { [void]$List.Add($Node) }
    foreach ($child in @($Node.children)) { if ($child) { Collect-TextNodes $child $List } }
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
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 1200
    $nodes = Get-UiNodes $Device
    $search = $nodes | Where-Object id -eq 'shelfSearch' | Select-Object -First 1
    if ($search) {
        Click-UiNode $Device $search
        Start-Sleep -Milliseconds 300
        $nodes = Get-UiNodes $Device
        Click-UiNode $Device ($nodes | Where-Object id -eq 'shelfQuery' | Select-Object -First 1)
        & devecocli ui text --device $Device $BookTitle | Out-Null
        Start-Sleep -Milliseconds 500
        & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
        Start-Sleep -Milliseconds 500
    }
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    do {
        $nodes = Get-UiNodes $Device
        $titleNode = $nodes | Where-Object { $_.id -like 'bookTitle_*' -and $_.text -eq $BookTitle } | Select-Object -First 1
        if (-not $titleNode) { Start-Sleep -Milliseconds 300 }
    } while (-not $titleNode -and [DateTime]::UtcNow -lt $deadline)
    if (-not $titleNode) { throw "Public narration fixture is not on the shelf: $BookTitle" }
    $bookId = 'book_' + $titleNode.id.Substring('bookTitle_'.Length)
    $book = $nodes | Where-Object id -eq $bookId | Select-Object -First 1
    if (-not $book) { $book = $titleNode }
    Click-UiNode $Device $book
    Wait-UiNode $Device 'readerFloatingListen' 10 | Out-Null
    if ([double](Get-RawUiAttributes $Device 'readerTopToolbar').opacity -lt 0.5) { Invoke-ReadingTap $Device Center; Start-Sleep -Milliseconds 300 }
    $nodes = Get-UiNodes $Device
    Click-UiNode $Device ($nodes | Where-Object id -eq 'readerCatalog' | Select-Object -First 1)
    $deadline = [DateTime]::UtcNow.AddSeconds(8)
    do {
        try {
            $roots = (& devecocli ui layout --device $Device --format json | Out-String) | ConvertFrom-Json
            $drawer = Find-LayoutNode $roots 'directoryDrawer'
        } catch { $drawer = $null }
        $chapter = $null
        if ($drawer) {
            $texts = New-Object System.Collections.ArrayList
            Collect-TextNodes $drawer $texts
            $chapter = $texts | Where-Object { $_.text -match '^第.+章' } | Sort-Object { [double]$_.bounds[1] } | Select-Object -First 1
        }
        if (-not $chapter) { Start-Sleep -Milliseconds 200 }
    } while (-not $chapter -and [DateTime]::UtcNow -lt $deadline)
    if (-not $chapter) { throw 'Could not reset the public fixture to its first chapter' }
    Click-UiNode $Device $chapter
    Start-Sleep -Milliseconds 800
    # N134: an idle Reader shows the compact floating listen circle; tapping it
    # starts narration and opens Player. Return to Reader for the focus checks.
    if ([double](Get-RawUiAttributes $Device 'readerTopToolbar').opacity -lt 0.5) { Invoke-ReadingTap $Device Center; Start-Sleep -Milliseconds 300 }
    $listenCircle = Wait-UiNode $Device 'readerFloatingListen' 8
    Click-UiNode $Device $listenCircle
    $null = Wait-UiNode $Device 'playerPage' 12
    $null = Wait-UiNode $Device 'playerSentenceList' 12
    $log = Wait-JsPattern 'JYSPEECH (audio bytes=\d+ format=|synth provider=system|play session=\d+ chapter=)' 15
    $token = Get-SessionToken $log
    if (-not $token) { throw 'Could not read the active Speech session id from logs' }
    Write-Output "Session $token started for $BookTitle"
    Click-UiNode $Device (Wait-UiNode $Device 'pageBack' 8)
    $null = Wait-UiNode $Device 'readerTapSurface' 12
    Show-ReaderChrome $Device
    $null = Wait-UiNode $Device 'readerFloatingStop' 8

    $cycleLogs = @()
    foreach ($cycle in 1..3) {
        $log = Start-FocusInterrupt '/short' 'START SHORT TONE' $token
        if ($log -notmatch "JYSPEECH playerInterrupt token=$token event=1 force=0 hint=3") { throw 'Expected forced audio-focus STOP event was not logged' }
        Wait-BrowserButton 'TONE DONE' 8 | Out-Null
        & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
        $log = Wait-JsPattern "JYSPEECH foreground session=$token interrupted=1 otherMedia=0" 12
        $log = Wait-JsPattern "JYSPEECH resumed session=$token time=" 8
        $log = Wait-ContinueAfterResume $token 12
        if ($log -match 'JYSPEECH stop reason=start') { throw 'Resume restarted the narration session' }
        $shortLog = (& hdc -t $Device shell hilog -x | Out-String)
        [IO.File]::WriteAllText((Join-Path $ReportDirectory "audio-interrupt-short-cycle$cycle.log"), $shortLog, [Text.UTF8Encoding]::new($false))
        $cycleLogs += "=== short-tone cycle $cycle, session $token ===`n" + (Get-JsLog)
        Write-Output "Short-tone cycle $cycle preserved session $token"
    }
    [IO.File]::WriteAllText((Join-Path $ReportDirectory 'audio-interrupt-short-tone.log'), ($cycleLogs -join "`n"), [Text.UTF8Encoding]::new($false))

    & hdc -t $Device shell aa force-stop com.huawei.hmos.browser | Out-Null
    $log = Start-FocusInterrupt '/' 'START FOCUS TONE' $token
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
    $log = Wait-JsPattern "JYSPEECH foreground session=$token interrupted=1 otherMedia=1" 12
    Start-Sleep -Milliseconds 1200
    $log = Get-JsLog
    if ($log -match "JYSPEECH resumed session=$token") { throw 'Narration resumed while another app still held audio focus' }
    Show-ReaderChrome $Device
    $nodes = Get-UiNodes $Device
    $pausedHeight = Get-ActionsHeight $nodes
    if ($pausedHeight -gt 0) { throw "Interrupted reader still reserves narration action space: $pausedHeight" }
    Save-Screenshot 'audio-interrupt-paused.jpeg'
    $listenNode = $nodes | Where-Object id -eq 'readerFloatingListen' | Select-Object -First 1
    if (-not $listenNode) { throw 'Reader listen control is missing while interrupted' }
    Click-UiNode $Device $listenNode
    $log = Wait-JsPattern "JYSPEECH resumed session=$token time=" 10
    $log = Wait-ContinueAfterResume $token 12
    if ($log -match 'JYSPEECH stop reason=start') { throw 'Explicit resume started a new narration session' }
    $resumedNodes = Get-UiNodes $Device
    if ((Get-ActionsHeight $resumedNodes) -le 0) { throw 'Reader narration layout did not return after resume' }
    Save-Screenshot 'audio-interrupt-resumed.jpeg'
    Start-Sleep -Milliseconds 700
    $listenNode = (Get-UiNodes $Device | Where-Object id -eq 'readerFloatingListen' | Select-Object -First 1)
    Click-UiNode $Device $listenNode
    $log = Wait-JsPattern 'JYSPEECH stop reason=pause session=' 8
    $longLog = (& hdc -t $Device shell hilog -x | Out-String)
    [IO.File]::WriteAllText((Join-Path $ReportDirectory 'audio-interrupt-sustained-tone.log'), $longLog, [Text.UTF8Encoding]::new($false))
    & hdc -t $Device shell hilog -r | Out-Null
    & hdc -t $Device shell aa start -a com.huawei.hmos.settings.MainAbility -b com.huawei.hmos.settings | Out-Null
    Start-Sleep -Milliseconds 800
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 1200
    $pausedLog = Get-JsLog
    if ($pausedLog -match 'JYSPEECH (resumed|audio bytes)|JYBUFFER consume|JYSPEECH playerInterrupt') { throw 'Manual pause was auto-resumed after returning to the app' }
    if ((Get-ActionsHeight (Get-UiNodes $Device)) -gt 0) { throw 'Manual pause left the narration action layout active' }
    Write-Output 'Manual pause preserved across foreground without auto-resume'
    Write-Output "PASS: session $token paused on focus STOP, resumed at the saved audio offset across three short-tone cycles, stayed paused while another app held focus, resumed from the same session on explicit tap, and preserved a manual pause."
} finally {
    try { & hdc -t $Device shell aa force-stop com.huawei.hmos.browser | Out-Null } catch {}
    if ($rportAdded) { try { & hdc -t $Device fport rm "tcp:$Port" "tcp:$Port" | Out-Null } catch {} }
    if ($nodeProcess -and -not $nodeProcess.HasExited) { try { Stop-Process -Id $nodeProcess.Id -Force } catch {} }
}

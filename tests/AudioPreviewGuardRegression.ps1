param(
    [string]$Device = '127.0.0.1:5555',
    # A long public sample keeps narration active while the test walks to Settings > VoiceManager.
    [string]$BookTitle = 'punctuation-layout',
    [string]$ReportDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null

# The old H1 hint must no longer appear after N113 removed the blocking preview path.
$blockedHint = -join ([char[]]@(0x6B63, 0x5728, 0x542C, 0x4E66, 0xFF08, 0x542B, 0x6682, 0x505C, 0xFF09, 0xFF0C, 0x8BD5, 0x542C, 0x4F1A, 0x4E2D, 0x65AD, 0x5F53, 0x524D, 0x6717, 0x8BFB, 0xFF0C, 0x5DF2, 0x53D6, 0x6D88))
$settingsLabel = -join ([char[]]@(0x4E2A, 0x4EBA, 0x8BBE, 0x7F6E))
$audioLinesLabel = -join ([char[]]@(0x97F3, 0x8272, 0x7BA1, 0x7406))
$previewMarker = 'JYSPEECH preview requested mode=concurrent'

function Save-RegressionLog([string]$Name, [string]$Content) {
    [IO.File]::WriteAllText((Join-Path $ReportDirectory $Name), $Content, [Text.UTF8Encoding]::new($false))
}
function Save-ReaderScreenshot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name" (Join-Path $ReportDirectory $Name) | Out-Null
}
function Assert-NarrationUntouched([string]$Log, [string]$Label, [string]$PlayPattern, [int]$StopBefore, [int]$PlayBefore, [int]$BlockedBefore) {
    if ((Get-JsCount $Log 'JYSPEECH stop reason=') -ne $StopBefore) { throw "$Label changed the narration stop count" }
    if ((Get-JsCount $Log 'JYSPEECH preview blocked') -ne $BlockedBefore) { throw "$Label wrote a blocking-preview marker" }
    if ((Get-JsCount $Log $PlayPattern) -le $PlayBefore) { throw "$Label did not keep narration playing" }
}
function Assert-NoBlockedHint([string]$Label) {
    $nodes = Get-UiNodes $Device
    $hintNode = $nodes | Where-Object { $_.text -eq $blockedHint } | Select-Object -First 1
    if ($hintNode) { throw "$Label still shows the retired blocking-preview hint" }
}

try {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    & hdc -t $Device shell hilog -r | Out-Null
    Start-ReaderApp $Device
    $bookId = Open-FixtureBook $Device $BookTitle 0
    $started = Start-Narration $Device
    $token = $started.Token
    $playPattern = "JYSPEECH play session=$token chapter="
    Write-Output "Session $token started for $BookTitle at the first chapter"

    # N113 check 1: role preview in the in-page Listening panel plays on its own channel
    # while narration keeps its token, playback and recovery point.
    $nodes = Get-UiNodes $Device
    $listen = $nodes | Where-Object id -eq 'readerListen' | Select-Object -First 1
    if (-not $listen) { throw 'Reader listen entry is missing' }
    Click-UiNode $Device $listen
    $previewNode = Wait-UiNodeLike $Device 'rolePreview_*' 20
    $log = Get-JsLog $Device
    $playBefore = Get-JsCount $log $playPattern
    $stopBefore = Get-JsCount $log 'JYSPEECH stop reason='
    $blockedBefore = Get-JsCount $log 'JYSPEECH preview blocked'
    Click-UiNode $Device $previewNode
    $previewLog = Wait-JsPattern $Device ($previewMarker + '.*session=' + $token) 10
    $previewLog = Wait-JsAfter $Device $previewMarker 'JYSPEECH (preview systemStart|audio bytes=\d+ format=)' 25
    $previewLog = Wait-JsAfter $Device $previewMarker $playPattern 60
    Assert-NarrationUntouched $previewLog 'Listening concurrent preview' $playPattern $stopBefore $playBefore $blockedBefore
    Assert-NoBlockedHint 'Listening concurrent preview'
    Save-ReaderScreenshot 'audio-preview-concurrent-listening.jpeg'
    Save-RegressionLog 'audio-preview-concurrent-listening.log' (Get-JsLog $Device)
    Write-Output 'Listening role preview played concurrently while narration continued on the same token'

    # Leave the panel; closing it stops only the dedicated preview channel if it still runs.
    $close = Wait-UiNode $Device 'listeningPanelClose' 8
    Click-UiNode $Device $close
    Start-Sleep -Milliseconds 600

    # N113 check 2: the same independent preview works from VoiceManager while narration plays.
    Wait-UiNode $Device 'readerFloatingListen' 10 | Out-Null
    Set-ReaderControls $Device $true
    $readerBack = Wait-UiNode $Device 'readerBack' 8
    Click-UiNode $Device $readerBack
    Wait-UiNode $Device 'shelfMenu' 10 | Out-Null
    Click-UiNode $Device (Wait-UiNode $Device 'shelfMenu' 8)
    $settingsNode = Wait-UiText $Device $settingsLabel 8
    Click-UiNode $Device $settingsNode
    Wait-UiNode $Device 'globalRulesExpand' 10 | Out-Null
    # Multi-role entries live behind one expandable settings card; open it first.
    $multiRole = Wait-UiNode $Device 'multiRoleExpand' 8
    Click-UiNode $Device $multiRole
    Wait-UiNode $Device 'multiRolePanel' 8 | Out-Null
    $audioLines = Wait-UiText $Device $audioLinesLabel 8
    Click-UiNode $Device $audioLines
    Wait-UiNode $Device 'voiceManagerMenu' 10 | Out-Null
    $previewNode = Wait-UiNodeLike $Device 'voicePreview_*' 20
    $log = Get-JsLog $Device
    $playBefore = Get-JsCount $log $playPattern
    $stopBefore = Get-JsCount $log 'JYSPEECH stop reason='
    $blockedBefore = Get-JsCount $log 'JYSPEECH preview blocked'
    Click-UiNode $Device $previewNode
    $previewLog = Wait-JsPattern $Device ($previewMarker + '.*session=' + $token) 10
    $previewLog = Wait-JsAfter $Device $previewMarker 'JYSPEECH (preview systemStart|audio bytes=\d+ format=)' 25
    $previewLog = Wait-JsAfter $Device $previewMarker $playPattern 60
    Assert-NarrationUntouched $previewLog 'VoiceManager concurrent preview' $playPattern $stopBefore $playBefore $blockedBefore
    Save-ReaderScreenshot 'audio-preview-concurrent-voicemanager.jpeg'
    Save-RegressionLog 'audio-preview-concurrent-voicemanager.log' (Get-JsLog $Device)
    Write-Output 'VoiceManager preview played concurrently while narration continued on the same token'

    # N113 check 3: with no narration session, role preview still plays and can be toggled off.
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 800
    & hdc -t $Device shell hilog -r | Out-Null
    Start-ReaderApp $Device
    $bookId = Open-FixtureBook $Device $BookTitle 0
    Set-ReaderControls $Device $true
    $listen = Wait-UiNode $Device 'readerListen' 8
    Click-UiNode $Device $listen
    $previewNode = Wait-UiNodeLike $Device 'rolePreview_*' 20
    Click-UiNode $Device $previewNode
    $idleLog = Wait-JsPattern $Device $previewMarker 10
    $idleLog = Wait-JsAfter $Device $previewMarker 'JYSPEECH preview systemStart|JYSPEECH audio bytes=\d+ format=' 25
    Save-ReaderScreenshot 'audio-preview-idle-playing.jpeg'
    $duringPreview = @(Get-UiNodes $Device)
    if (-not ($duringPreview | Where-Object id -eq 'listeningPanelClose')) { throw 'Role preview closed the Listening panel' }
    if (-not ($duringPreview | Where-Object { $_.id -like 'rolePreview_*' })) { throw 'Role preview controls disappeared' }
    $previewNow = $duringPreview | Where-Object { $_.id -like 'rolePreview_*' } | Select-Object -First 1
    Click-UiNode $Device $previewNow
    # A short preview can finish naturally before the tap lands; either terminal marker is valid.
    $idleLog = Wait-JsPattern $Device 'JYSPEECH preview (stop mode=concurrent|finished)' 12
    if ($idleLog -match 'JYSPEECH preview blocked') { throw 'Idle preview was unexpectedly blocked' }
    Save-ReaderScreenshot 'audio-preview-idle-stopped.jpeg'
    Save-RegressionLog 'audio-preview-idle.log' (Get-JsLog $Device)
    Write-Output "PASS: session $token kept playing through concurrent previews in Listening and VoiceManager; idle preview still played and toggled off."
} finally {
    try { & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null } catch {}
}

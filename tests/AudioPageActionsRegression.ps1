param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
function Set-Controls([bool]$Visible){
    $shown=[double](Get-RawUiAttributes $Device readerTopToolbar).opacity -gt 0.5
    if($shown -ne $Visible){Invoke-ReadingTap $Device Center}
    $deadline=[DateTime]::UtcNow.AddSeconds(5)
    do {$shown=[double](Get-RawUiAttributes $Device readerTopToolbar).opacity -gt 0.5;if($shown -eq $Visible){return}}while([DateTime]::UtcNow -lt $deadline)
    throw 'Reader controls did not reach requested visibility'
}
function Focus-Line { (hdc -t $Device shell hilog -x -T JSAPP|Select-String 'JYSPEECH focus begin'|Select-Object -Last 1).Line }
function Wait-OnPage {
    $deadline=[DateTime]::UtcNow.AddSeconds(8)
    do {$nodes=Get-UiNodes $Device;if($nodes|Where-Object text -eq '本书人物'){throw 'Unexpected navigation to listening page'};if(-not($nodes|Where-Object id -eq readerReturnToSpeech)){return}}while([DateTime]::UtcNow -lt $deadline)
    throw 'Playback did not align with visible page'
}
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Start-Sleep -Milliseconds 500
Start-ReaderApp $Device
Wait-UiNode $Device 'shelfMenu' 15 | Out-Null
$null = Open-FixtureBook $Device 'chapter-benchmark' 0
Set-Controls $true
$header=(Get-UiNodes $Device|Where-Object id -eq readerPageHeader|Select-Object -First 1).text
if($header -ne 'chapter-benchmark' -and $header -notlike '*章节加载'){throw 'Use the public chapter benchmark book for this test'}
$null = Start-Narration $Device
# Starting from the page that owns the first sentence can leave the highlight
# visible after one turn because speech may have advanced onto the next page.
# Keep turning until the visible page is genuinely away from the spoken text;
# the off-page actions are only expected once the speech anchor is elsewhere.
$button=$null
for($attempt=0; $attempt -lt 4 -and -not $button; $attempt++){
    Invoke-ReadingTap $Device Right
    Start-Sleep -Milliseconds 700
    $nodes=Get-UiNodes $Device
    $button=$nodes|Where-Object id -eq readerReturnToSpeech|Select-Object -First 1
}
$nodes=Get-UiNodes $Device
$body=$nodes|Where-Object id -eq readerTapSurface|Select-Object -First 1
$footer=$nodes|Where-Object id -eq readerFooterFrame|Select-Object -First 1
$actions=$nodes|Where-Object id -eq readerAudioActions|Select-Object -First 1
# N112/N125: these actions are an overlay, not a layout row. They may cover the
# previous page's bottom area, and must sit above the footer without moving it.
# N125: the pair floats as two independent pills, so the actions row must be
# narrower than the body instead of spanning the full width as a strip.
if(-not $button -or -not $actions){throw 'Missing off-page speech overlay controls'}
if($actions.bounds[1] -lt $body.bounds[1] -or $actions.bounds[3] -gt $footer.bounds[1] + 8){throw 'Off-page speech overlay is outside the reader body above the footer'}
$actionsWidth=[double]$actions.bounds[2]-[double]$actions.bounds[0]
$bodyWidth=[double]$body.bounds[2]-[double]$body.bounds[0]
if($actionsWidth -ge ($bodyWidth - 8)){throw 'N125: off-page audio actions still render as a full-width strip'}
if($button.bounds[1] -lt $actions.bounds[1] -or $button.bounds[3] -gt $actions.bounds[3] + 2){throw 'Return action is outside the floating audio actions row'}
$listen=$nodes|Where-Object id -eq readerListenFromPage|Select-Object -First 1
if(-not $listen){throw 'Missing explicit from-page floating action'}
$returnHeight=[double]$button.bounds[3]-[double]$button.bounds[1]
$listenHeight=[double]$listen.bounds[3]-[double]$listen.bounds[1]
$actionsHeight=[double]$actions.bounds[3]-[double]$actions.bounds[1]
if([Math]::Abs($returnHeight-$listenHeight) -gt 3 -or [Math]::Abs($returnHeight-$actionsHeight) -gt 3){throw 'Floating audio actions do not share one consistent pill height'}
& hdc -t $Device shell snapshot_display -f /data/local/tmp/audio-page-actions.jpeg|Out-Null
& hdc -t $Device file recv /data/local/tmp/audio-page-actions.jpeg (Join-Path $ReportDirectory 'audio-page-actions.jpeg')|Out-Null
$before=Focus-Line
& devecocli ui click --device $Device --id readerReturnToSpeech|Out-Null
Wait-OnPage
if((Focus-Line) -ne $before){throw 'Returning restarted playback'}
Set-Controls $true
& devecocli ui click --device $Device --id readerNext|Out-Null
$heading=(Get-UiNodes $Device|Where-Object id -eq paragraph_0_0|Select-Object -First 1).text
Set-Controls $false
$nodes=Get-UiNodes $Device
if(-not($nodes|Where-Object id -eq readerListenFromPage)){throw 'Missing explicit from-page control'}
& devecocli ui click --device $Device --id readerListenFromPage|Out-Null
Wait-OnPage
if((Focus-Line) -eq $before){throw 'Explicit from-page did not start a new playback session'}
Set-Controls $true
# N134: the Reader circle pauses/resumes the live session instead of opening
# Player; the separate X is the stop control.
$pauseBefore=@(hdc -t $Device shell hilog -x -T JSAPP|Select-String 'JYSPEECH stop reason=pause').Count
Click-UiNode $Device (Wait-UiNode $Device 'readerFloatingListen' 8) | Out-Null
Start-Sleep -Milliseconds 1100
$pauseAfter=@(hdc -t $Device shell hilog -x -T JSAPP|Select-String 'JYSPEECH stop reason=pause').Count
if($pauseAfter -le $pauseBefore){throw 'N134: Reader circle did not pause the live narration'}
if((Get-UiNodes $Device)|Where-Object id -eq playerPage){throw 'N134: pausing from Reader unexpectedly opened Player'}
Wait-UiNode $Device 'readerFloatingStop' 6 | Out-Null
Write-Output "PASS: off-page audio actions are two independent floating pills above the footer (no full-width strip, no body/footer layout row); return preserves session; explicit start at $heading uses a new session; N134 circle pauses in place with X still available."

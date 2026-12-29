param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
$ErrorActionPreference='Continue'

function Save-ReadingShot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory "$Name.jpeg") | Out-Null
}
function Start-ReaderApp() {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    Start-Sleep -Milliseconds 700
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
    $null=Wait-UiNode $Device 'shelfMenu' 20
}
function Scroll-RecordsTop() {
    # The record list keeps its scroll position across a cold start. Return to the
    # first record explicitly before reading the first-card baseline.
    for($pass=0; $pass -lt 15; $pass++){
        $topNodes=Get-UiNodes $Device
        if($topNodes|Where-Object id -eq readingRecord_0){ return $topNodes }
        & devecocli ui swipe --device $Device 640 900 640 2300 --speed 1000 | Out-Null
        Start-Sleep -Milliseconds 600
    }
    return @(Get-UiNodes $Device)
}
function Open-Records() {
    $nodes=Get-UiNodes $Device
    if ($nodes|Where-Object id -eq readingRecordsPage) { return $nodes }
    if (-not ($nodes|Where-Object id -eq shelfMenu)) { Start-ReaderApp; $nodes=Get-UiNodes $Device }
    Click-UiNode $Device ($nodes|Where-Object id -eq shelfMenu|Select-Object -First 1)|Out-Null
    $menu=Wait-UiNode $Device 'shelfReadingRecords' 8
    Click-UiNode $Device $menu|Out-Null
    $null=Wait-UiNode $Device 'readingRecordsPage' 12
    $null=Wait-UiNode $Device 'readingRecordsTotalTime' 12
    Start-Sleep -Milliseconds 500
    return Scroll-RecordsTop
}
function Time-TextToMilliseconds([string]$Text) {
    $rest=$Text.Trim(); $ms=0.0
    if ($rest -match '(\d+)\s*小时') { $ms += [double]$Matches[1]*3600000; $rest=$rest.Substring($Matches[0].Length).TrimStart() }
    if (-not $rest -or $rest -match '^(\d+)\s*分钟') { if ($rest -match '^(\d+)\s*分钟') { $ms += [double]$Matches[1]*60000; $rest=$rest.Substring($Matches[0].Length).Trim() } }
    elseif ($rest -match '^(\d+)\s*分') { $ms += [double]$Matches[1]*60000; $rest=$rest.Substring($Matches[0].Length).Trim() }
    if ($rest -match '^(\d+)\s*秒') { $ms += [double]$Matches[1]*1000 }
    return [int]$ms
}
function Get-AllRecordTimes {
    $seen=@{}; $sum=0; $count=0; $stable=0
    for($pass=0; $pass -lt 20; $pass++){
        $listNodes=Get-UiNodes $Device
        $added=0
        foreach($n in @($listNodes|Where-Object {$_.id -match '^readingRecordTime_(\d+)$'})){
            $index=[int]($n.id -replace '^readingRecordTime_','')
            if(-not $seen.ContainsKey($index)){
                $seen[$index]=$true
                $durationText=($n.text -replace '^累计阅读\s+','')
                $sum += Time-TextToMilliseconds $durationText
                $count++; $added++
            }
        }
        if($added -eq 0){$stable++}else{$stable=0}
        if($stable -ge 2){break}
        & devecocli ui swipe --device $Device 640 2250 640 850 --speed 1000 | Out-Null
        Start-Sleep -Milliseconds 800
    }
    return @{ Sum=$sum; Count=$count }
}

Start-ReaderApp
$nodes=Open-Records
$beforeText=($nodes|Where-Object id -eq readingRecordsTotalTime|Select-Object -First 1).text
$beforeMs=Time-TextToMilliseconds $beforeText
$firstTitle=($nodes|Where-Object id -eq readingRecordTitle_0|Select-Object -First 1).text
$cardBefore=($nodes|Where-Object id -eq readingRecordTime_0|Select-Object -First 1).text
if (-not $cardBefore -or $cardBefore -notmatch '^累计阅读\s+(.+)$') { throw "Card time is missing: $cardBefore" }
$cardBeforeMs=Time-TextToMilliseconds $Matches[1]
$progress=($nodes|Where-Object id -eq readingRecordProgress_0|Select-Object -First 1).text
$marks=($nodes|Where-Object id -eq readingRecordMarks_0|Select-Object -First 1).text
$notes=($nodes|Where-Object id -eq readingRecordNotes_0|Select-Object -First 1).text
if ($progress -notmatch '^\d+%$' -or $marks -notmatch '^书签 \d+$' -or $notes -notmatch '^笔记 \d+$') { throw 'Record statistics are not rendered' }
$totals=Get-AllRecordTimes
if ($totals.Count -lt 2) { throw "Expected accumulated reading records, got $($totals.Count)" }
# Summary is minute-rounded once above one hour, while each card is independently
# rounded (seconds for short cards, minutes for hour-long cards). Validate they
# describe the same accumulated total within formatting loss rather than assuming
# this fresh-install fixture has only one non-zero record.
if ([Math]::Abs($totals.Sum-$beforeMs) -gt ($totals.Count*1000+120000)) { throw "Summary $beforeText and $($totals.Count) record cards (sum $($totals.Sum)ms) disagree beyond formatting loss" }
Start-ReaderApp
$nodes=Open-Records
$topText=($nodes|Where-Object id -eq readingRecordsTotalTime|Select-Object -First 1).text
if ($topText -ne $beforeText) { throw "Reading total changed only by reopening records: $beforeText -> $topText" }
Save-ReadingShot 'n38-records-before-timing'

$row=Get-UiNodes $Device|Where-Object id -eq readingRecord_0|Select-Object -First 1
Click-UiNode $Device $row|Out-Null
$null=Wait-UiNode $Device 'readerTapSurface' 15
Start-Sleep -Seconds 5
& hdc -t $Device shell uitest uiInput keyEvent Home | Out-Null
Start-Sleep -Seconds 20
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
$null=Wait-UiNode $Device 'readerTapSurface' 15
Start-Sleep -Seconds 2
& hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
$null=Wait-UiNode $Device 'readingRecordsPage' 15
$null=Wait-UiNode $Device 'readingRecordsTotalTime' 15
Start-Sleep -Milliseconds 700
$nodes=Get-UiNodes $Device
$afterText=($nodes|Where-Object id -eq readingRecordsTotalTime|Select-Object -First 1).text
$afterMs=Time-TextToMilliseconds $afterText
$delta=[math]::Round(($afterMs-$beforeMs)/1000,1)
$afterTitle=($nodes|Where-Object id -eq readingRecordTitle_0|Select-Object -First 1).text
$cardAfter=($nodes|Where-Object id -eq readingRecordTime_0|Select-Object -First 1).text
if ($afterTitle -ne $firstTitle -or $cardAfter -notmatch '^累计阅读\s+(.+)$') { throw "Recently read book did not become/remain the first record: expected $firstTitle, got $afterTitle ($cardAfter)" }
$cardAfterMs=Time-TextToMilliseconds $Matches[1]
$cardDelta=[math]::Round(($cardAfterMs-$cardBeforeMs)/1000,1)
if ($cardDelta -lt 6 -or $cardDelta -ge 20) { throw "Foreground-only record clock unexpected delta ${cardDelta}s (foreground 7s, background 20s, before $cardBefore, after $cardAfter)" }
if ($afterMs -lt $beforeMs -or ($afterMs-$beforeMs) -gt 60000) { throw "Summary changed unexpectedly: $beforeText -> $afterText for $cardDelta s foreground reading" }
Save-ReadingShot 'n38-timing-verified'

Start-ReaderApp
$nodes=Open-Records
$restartText=($nodes|Where-Object id -eq readingRecordsTotalTime|Select-Object -First 1).text
if ($restartText -ne $afterText) { throw "Reading total was not retained after restart: $restartText vs $afterText" }
$restartCard=($nodes|Where-Object id -eq readingRecordTime_0|Select-Object -First 1).text
$restartTitle=($nodes|Where-Object id -eq readingRecordTitle_0|Select-Object -First 1).text
if ($restartCard -ne $cardAfter -or $restartTitle -ne $afterTitle) { throw 'Refreshed first record did not survive restart' }
Save-ReadingShot 'n38-records-restart'
Write-Output "PASS: N38 reading records summary/card metadata ($($totals.Count) records), foreground-only per-record clock (+${cardDelta}s with 20s background excluded), and restart persistence ($afterText)."

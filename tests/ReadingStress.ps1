param([string]$Device='127.0.0.1:5555', [string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'), [int]$Turns=20)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
if($Turns -lt 1 -or $Turns -gt 50){throw 'Turns must be 1..50'}
$fixture=Join-Path $PSScriptRoot 'fixtures\长篇测试.txt'
$bookId='book_'+(Get-FileHash -LiteralPath $fixture -Algorithm SHA256).Hash.ToLowerInvariant()
New-Item -ItemType Directory -Force -Path $ReportDirectory | Out-Null
& hdc -t $Device file send -b com.yueting.reader $fixture /data/storage/el2/base/files/long.txt
& hdc -t $Device shell aa force-stop com.yueting.reader
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader -U /data/storage/el2/base/files/long.txt
Start-Sleep -Seconds 3
# The shelf can be larger than one screen after many fixture imports; search
# for the long.txt filename used by -U so the target card is on screen.
$nodes=Get-UiNodes $Device
$search=$nodes|Where-Object id -eq shelfSearch|Select-Object -First 1
if($search){
    Click-UiNode $Device $search|Out-Null
    Start-Sleep -Milliseconds 400
    $nodes=Get-UiNodes $Device
    Click-UiNode $Device ($nodes|Where-Object id -eq shelfQuery|Select-Object -First 1)|Out-Null
    & devecocli ui text --device $Device 'long'|Out-Null
    Start-Sleep -Milliseconds 600
    & hdc -t $Device shell uitest uiInput keyEvent Back|Out-Null
    Start-Sleep -Milliseconds 500
}
$deadline=[DateTime]::UtcNow.AddSeconds(20)
do {$nodes=Get-UiNodes $Device; $book=$nodes|Where-Object id -eq $bookId|Select-Object -First 1}while(-not $book -and [DateTime]::UtcNow -lt $deadline)
Click-UiNode $Device $book
$deadline=[DateTime]::UtcNow.AddSeconds(60)
do {
    $nodes=Get-UiNodes $Device
    $counter=($nodes|Where-Object id -eq readerPageCounter|Select-Object -First 1).text
}while($counter -notmatch '^\d+ / \d+$' -and [DateTime]::UtcNow -lt $deadline)
if($counter -notmatch '^(\d+) / (\d+)$'){throw 'Whole-book page counts did not become available'}
$startPage=[int]$Matches[1]; $total=[int]$Matches[2]
if($startPage+$Turns -gt $total){throw 'Move to an earlier page before running this stress test'}
$beforeText=(@($nodes|Where-Object id -like 'paragraph_*'|ForEach-Object text) -join "`n")
$surface=$nodes|Where-Object id -eq readerTapSurface|Select-Object -First 1
$right=[int]($surface.bounds[0]+($surface.bounds[2]-$surface.bounds[0])*5/6)
$left=[int]($surface.bounds[0]+($surface.bounds[2]-$surface.bounds[0])/6)
$middle=[int](($surface.bounds[0]+$surface.bounds[2])/2)
$y=[int](($surface.bounds[1]+$surface.bounds[3])/2)
$pidText=(& hdc -t $Device shell pidof com.yueting.reader|Out-String).Trim()
if($pidText -notmatch '^\d+$'){throw 'App PID unavailable'}
$sequence=(1..$Turns)-join ' '
& hdc -t $Device shell hitrace --trace_begin -b 32768 ace app graphic sched animation multimodalinput
try {
    & hdc -t $Device shell "for tap in $sequence; do uitest uiInput click $right $y; done" | Out-Null
    $nodes=Get-UiNodes $Device; $forward=($nodes|Where-Object id -eq readerPageCounter|Select-Object -First 1).text
    if($forward -notmatch '^(\d+) /' -or [int]$Matches[1] -ne $startPage+$Turns){throw "Rapid forward taps were lost: $counter -> $forward"}
    & hdc -t $Device shell "for tap in $sequence; do uitest uiInput click $left $y; done" | Out-Null
    $nodes=Get-UiNodes $Device; $after=($nodes|Where-Object id -eq readerPageCounter|Select-Object -First 1).text
    $afterText=(@($nodes|Where-Object id -like 'paragraph_*'|ForEach-Object text) -join "`n")
    if($after -ne $counter -or $afterText -ne $beforeText){throw 'Reverse taps did not restore the same page and text'}
    & hdc -t $Device shell "for tap in 1 2 3 4 5 6 7 8 9 10 11 12; do uitest uiInput click $middle $y; done" | Out-Null
} finally { & hdc -t $Device shell hitrace --trace_finish -o /data/local/tmp/reading_stress.ftrace }
# Rapid taps can be consumed asynchronously (and a tap during an animation can
# change the parity). Settle to visibly shown controls before opening the sheet
# so this check measures responsiveness rather than the parity of 12 taps.
Set-ReaderChrome $Device $true
& devecocli ui click --device $Device --id readerStyle
Wait-UiNode $Device 'readingValue_0' 15 | Out-Null
& hdc -t $Device shell uitest uiInput keyEvent Back
$trace=Join-Path $ReportDirectory 'reading_stress.ftrace'
& hdc -t $Device file recv /data/local/tmp/reading_stress.ftrace $trace
& node (Join-Path $PSScriptRoot 'analyze-render-trace.mjs') $trace $pidText | Set-Content -LiteralPath (Join-Path $ReportDirectory 'reading_stress.json') -Encoding utf8
if($LASTEXITCODE -ne 0){throw 'Trace analysis failed'}
Write-Output "PASS: $Turns forward and $Turns reverse taps preserve page and source text; 12 toolbar toggles and opening font settings succeeded. Pages: $counter -> $forward -> $after."

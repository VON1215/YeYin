param([string]$Device='127.0.0.1:5555', [string]$Phase='baseline', [string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
$fixture=Join-Path $ReportDirectory 'chapter-benchmark.txt'
$builder=[Text.StringBuilder]::new()
foreach($chapter in 1..40) {
    [void]$builder.AppendLine("第${chapter}章 章节加载")
    foreach($paragraph in 1..400){[void]$builder.AppendLine("第${paragraph}段。清晨的微风吹过书店，窗边的书页轻轻翻动，故事还在继续。")}
}
[IO.File]::WriteAllText($fixture,$builder.ToString(),[Text.UTF8Encoding]::new($false))
$id='book_'+(Get-FileHash -LiteralPath $fixture -Algorithm SHA256).Hash.ToLowerInvariant()
& hdc -t $Device file send -b com.yueting.reader $fixture /data/storage/el2/base/files/chapter-benchmark.txt | Out-Null
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
$reset=(& hdc -t $Device shell aa test -b com.yueting.reader -m entry_test -s unittest OpenHarmonyTestRunner -s class 'FolderUiFixture#resetChapterBenchmark' -s timeout 30000 -w 50|Out-String)
if($reset -notmatch 'Tests run: 1, Failure: 0, Error: 0, Pass: 1'){throw 'Benchmark reset failed'}
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
$nodes=Get-UiNodes $Device
Click-UiNode $Device ($nodes|Where-Object id -eq shelfSearch|Select-Object -First 1)
$nodes=Get-UiNodes $Device
Click-UiNode $Device ($nodes|Where-Object id -eq shelfQuery|Select-Object -First 1)
& devecocli ui text --device $Device chapter-benchmark | Out-Null
& hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
$deadline=[DateTime]::UtcNow.AddSeconds(20)
do {$nodes=Get-UiNodes $Device;$book=$nodes|Where-Object id -eq $id|Select-Object -First 1}while(-not $book -and [DateTime]::UtcNow -lt $deadline)
Click-UiNode $Device $book
$deadline=[DateTime]::UtcNow.AddSeconds(20)
do {$nodes=Get-UiNodes $Device;$body=$nodes|Where-Object id -like 'paragraph_*'|Select-Object -First 1}while(-not $body -and [DateTime]::UtcNow -lt $deadline)
if(-not $body){throw 'Benchmark book did not open'}
if([double](Get-RawUiAttributes $Device readerTopToolbar).opacity -lt 0.5){Invoke-ReadingTap $Device Center}
foreach($chapter in 2..6) {
    $next=Get-UiNodes $Device|Where-Object id -eq readerNext|Select-Object -First 1
    Click-UiNode $Device $next
    $deadline=[DateTime]::UtcNow.AddSeconds(15)
    do {$nodes=Get-UiNodes $Device;$heading=$nodes|Where-Object text -eq "第${chapter}章 章节加载"|Select-Object -First 1}while(-not $heading -and [DateTime]::UtcNow -lt $deadline)
    if(-not $heading){throw "Chapter $chapter did not appear"}
}
$deadline=[DateTime]::UtcNow.AddSeconds(25)
do {$nodes=Get-UiNodes $Device;$counter=($nodes|Where-Object id -eq readerPageCounter|Select-Object -First 1).text}while($counter -notmatch '^\d+ / \d+$' -and [DateTime]::UtcNow -lt $deadline)
$processId=(& hdc -t $Device shell pidof com.yueting.reader|Out-String).Trim()
$trace=(& hdc -t $Device shell hilog -x|Select-String ('\b'+$processId+'\b.*JYPERF chapter-open')|ForEach-Object Line)
$trace|Set-Content (Join-Path $ReportDirectory "chapter-$Phase-trace.log")
Write-Output "Counter after sampling: $counter"
Write-Output $trace
if($Phase -ne 'baseline' -and $counter -notmatch '^\d+ / \d+$'){throw 'Whole-book counter did not complete within the sample window'}
Write-Output "PASS: five next-chapter transitions completed ($Phase)."

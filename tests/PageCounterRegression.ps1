param([string]$Device='127.0.0.1:5555', [string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
$fixture=Join-Path $ReportDirectory 'chapter-benchmark.txt'
$id='book_'+(Get-FileHash -LiteralPath $fixture -Algorithm SHA256).Hash.ToLowerInvariant()
$before=(Get-UiNodes $Device|Where-Object id -eq readerPageCounter|Select-Object -First 1).text
if($before -notmatch '^\d+ / \d+$'){throw 'Open the completed chapter benchmark before testing restart'}
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader | Out-Null
    $nodes=Get-UiNodes $Device
    $deadline=[DateTime]::UtcNow.AddSeconds(15)
    do {
        $target=$nodes|Where-Object id -eq $id|Select-Object -First 1
        if(-not $target -and ($nodes|Where-Object id -eq shelfSearch|Select-Object -First 1)){
            $search=$nodes|Where-Object id -eq shelfSearch|Select-Object -First 1
            Click-UiNode $Device $search|Out-Null
            Start-Sleep -Milliseconds 400
            $nodes=Get-UiNodes $Device
            Click-UiNode $Device ($nodes|Where-Object id -eq shelfQuery|Select-Object -First 1)|Out-Null
            & devecocli ui text --device $Device 'chapter-benchmark'|Out-Null
            Start-Sleep -Milliseconds 600
            & hdc -t $Device shell uitest uiInput keyEvent Back|Out-Null
            Start-Sleep -Milliseconds 500
        }
        $nodes=Get-UiNodes $Device
        $target=$nodes|Where-Object id -eq $id|Select-Object -First 1
    } while(-not $target -and [DateTime]::UtcNow -lt $deadline)
    if(-not $target){throw 'Benchmark book is not available after restart'}
    Click-UiNode $Device $target
$deadline=[DateTime]::UtcNow.AddSeconds(12)
do {$after=(Get-UiNodes $Device|Where-Object id -eq readerPageCounter|Select-Object -First 1).text}while($after -notmatch '^\d+ / \d+$' -and [DateTime]::UtcNow -lt $deadline)
if($before -ne $after){throw "Whole-book counter changed after restart: $before -> $after"}
$processId=(& hdc -t $Device shell pidof com.yueting.reader|Out-String).Trim()
$trace=(& hdc -t $Device shell hilog -x|Select-String ('\b'+$processId+'\b.*JYPERF pagination-restored')|ForEach-Object Line)
$trace|Set-Content (Join-Path $ReportDirectory 'page-counter-restore-trace.log')
if(($trace -join '') -notmatch 'known=40 chapters=40'){throw 'Restart did not restore all forty cached chapter counts'}
& hdc -t $Device shell snapshot_display -f /data/local/tmp/whole-page-counter.jpeg | Out-Null
& hdc -t $Device file recv /data/local/tmp/whole-page-counter.jpeg (Join-Path $ReportDirectory 'whole-page-counter.jpeg') | Out-Null
Write-Output "PASS: full-book counter preserved after restart ($after), forty cached chapters restored."

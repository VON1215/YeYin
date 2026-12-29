param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
function Nodes {Get-UiNodes $Device}
function Node($Nodes,[string]$Id){$Nodes|Where-Object id -eq $Id|Select-Object -First 1}
function Value($Nodes,[int]$Kind){[double](Node $Nodes "readingValue_$Kind").text}
$before=Nodes
if(-not (Node $before readingPlus_7)){
    Show-ReaderChrome $Device
    Click-UiNode $Device (Wait-UiNode $Device readerStyle 8)
    Click-UiNode $Device (Wait-UiNode $Device readingCustomLayout 8)
    Wait-UiNode $Device readingPlus_7 8 | Out-Null
    Start-Sleep -Milliseconds 500
    $before=Nodes
}
$header=Value $before 6;$footer=Value $before 7;$body=Value $before 5
$top=(Node $before readerTapSurface).bounds[1];$bottom=(Node $before readerTapSurface).bounds[3]
& devecocli ui click --device $Device --id readingPlus_6|Out-Null
$afterHeader=Nodes
if((Value $afterHeader 6) -ne $header+2 -or (Value $afterHeader 7) -ne $footer -or (Value $afterHeader 5) -ne $body){throw 'Header setting changed another margin'}
if((Node $afterHeader readerTapSurface).bounds[1] -le $top){throw 'Header margin did not move body down'}
& devecocli ui click --device $Device --id readingPlus_7|Out-Null
$afterFooter=Nodes
if((Value $afterFooter 7) -ne $footer+2 -or (Value $afterFooter 6) -ne $header+2 -or (Value $afterFooter 5) -ne $body){throw 'Footer setting changed another margin'}
if((Node $afterFooter readerTapSurface).bounds[3] -ge $bottom){throw 'Footer margin did not reserve bottom space'}
$deadline=[DateTime]::UtcNow.AddSeconds(30)
do {$nodes=Nodes;$counter=(Node $nodes readerPageCounter).text;if($counter -match '^\d+ / \d+$'){break}}while([DateTime]::UtcNow -lt $deadline)
if($counter -notmatch '^\d+ / \d+$'){throw 'Whole-book count failed after margin changes'}
& hdc -t $Device shell snapshot_display -f /data/local/tmp/edge-margins.jpeg|Out-Null
& hdc -t $Device file recv /data/local/tmp/edge-margins.jpeg (Join-Path $ReportDirectory 'edge-margins.jpeg')|Out-Null
& hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader|Out-Null
$recent=$null
$deadline=[DateTime]::UtcNow.AddSeconds(10)
do {$recent=Nodes|Where-Object id -like 'recentBook_*'|Select-Object -First 1}while(-not $recent -and [DateTime]::UtcNow -lt $deadline)
if(-not $recent){throw 'Recent book missing after restart'}
Click-UiNode $Device $recent
Start-Sleep -Milliseconds 800
Show-ReaderChrome $Device
& devecocli ui click --device $Device --id readerStyle|Out-Null
Wait-UiNode $Device readingCustomLayout 8 | Out-Null
& devecocli ui click --device $Device --id readingCustomLayout|Out-Null
Wait-UiNode $Device readingPlus_7 8 | Out-Null
Start-Sleep -Milliseconds 300
$restored=Nodes
if((Value $restored 6) -ne $header+2 -or (Value $restored 7) -ne $footer+2 -or (Value $restored 5) -ne $body){throw 'Independent margins were not persisted'}
if((Node $restored readerPageCounter).text -ne $counter){throw 'Pagination cache did not restore for saved margins'}
& devecocli ui click --device $Device --id readingMinus_6|Out-Null
& devecocli ui click --device $Device --id readingMinus_7|Out-Null
& devecocli ui click --device $Device --id readingStyleClose|Out-Null
Write-Output "PASS: independent header/footer spacing, body area geometry, numeric whole-book pages, restart settings/cache ($counter), original margins restored."

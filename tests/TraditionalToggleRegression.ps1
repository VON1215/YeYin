param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
$fixture=Join-Path $PSScriptRoot 'fixtures\标点排版公开样本.txt'
$remote='/data/storage/el2/base/files/punctuation-layout.txt'
$bookId='book_'+(Get-FileHash -LiteralPath $fixture -Algorithm SHA256).Hash.ToLowerInvariant()

function NodeById($nodes,[string]$id){$nodes|Where-Object id -eq $id|Select-Object -First 1}
function BodyText($nodes){(($nodes|Where-Object id -like 'paragraph_*'|ForEach-Object text)-join "`n")}
function Wait-BodyContains([string]$pattern,[int]$seconds=15){
    $deadline=[DateTime]::UtcNow.AddSeconds($seconds)
    do {$body=BodyText (Get-UiNodes $Device); if($body -match $pattern){return $body}}while([DateTime]::UtcNow -lt $deadline)
    throw "Reader body never matched: $pattern"
}
function Wait-BodyNotContains([string]$pattern,[int]$seconds=15){
    $deadline=[DateTime]::UtcNow.AddSeconds($seconds)
    do {$body=BodyText (Get-UiNodes $Device); if($body -notmatch $pattern){return $body}}while([DateTime]::UtcNow -lt $deadline)
    throw "Reader body still matched: $pattern"
}
function Traditional-Active {
    $raw=Get-RawUiAttributes $Device readingTraditional
    return ($raw.backgroundColor -match '(?i)647e5b')
}
function Open-StylePanel {
    if([double](Get-RawUiAttributes $Device readerTopToolbar).opacity -le 0.5){Invoke-ReadingTap $Device Center}
    Wait-UiNode $Device readerStyle | Out-Null
    & devecocli ui click --device $Device --id readerStyle | Out-Null
    Wait-UiNode $Device readingStylePanel | Out-Null
}
function Snap([string]$name){
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$name.jpeg" | Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$name.jpeg" (Join-Path $ReportDirectory ($name+'.jpeg')) | Out-Null
}
function Open-Fixture {
    & hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader -U $remote | Out-Null
    Start-Sleep -Milliseconds 1000
    $deadline=[DateTime]::UtcNow.AddSeconds(20)
    $recentId='recentBook_'+$bookId.Substring('book_'.Length)
    do {$nodes=Get-UiNodes $Device; $book=$nodes|Where-Object {$_.id -eq $bookId -or $_.id -eq $recentId}|Select-Object -First 1}while(-not $book -and [DateTime]::UtcNow -lt $deadline)
    if(-not $book){throw 'Traditional fixture book was not imported'}
    Click-UiNode $Device $book | Out-Null
    $deadline=[DateTime]::UtcNow.AddSeconds(30)
    do {$nodes=Get-UiNodes $Device; $counter=(NodeById $nodes readerPageCounter).text}while($counter -notmatch '^\d+ / \d+$' -and [DateTime]::UtcNow -lt $deadline)
    if($counter -notmatch '^\d+ / \d+$'){throw 'Whole-book page count did not become available'}
}

& hdc -t $Device file send -b com.yueting.reader $fixture $remote | Out-Null
Open-Fixture
if([double](Get-RawUiAttributes $Device readerTopToolbar).opacity -gt 0.5){Invoke-ReadingTap $Device Center}
Open-StylePanel
if(Traditional-Active){& devecocli ui click --device $Device --id readingTraditional | Out-Null; & devecocli ui click --device $Device --id readingStyleClose | Out-Null; Wait-BodyNotContains '山風與書頁' | Out-Null; Open-StylePanel}
$styleCloseDeadline=[DateTime]::UtcNow.AddSeconds(10)
& devecocli ui click --device $Device --id readingStyleClose | Out-Null
do {$loading=(Get-UiNodes $Device|Where-Object text -eq '正在排版'|Select-Object -First 1); $probeCounter=(NodeById (Get-UiNodes $Device) readerPageCounter).text}while(($loading -or $probeCounter -notmatch '^\d+ / \d+$') -and [DateTime]::UtcNow -lt $styleCloseDeadline)
for($step=0;$step -lt 10;$step++){
    $counter=(NodeById (Get-UiNodes $Device) readerPageCounter).text
    if($counter -match '^1 / '){break}
    Invoke-ReadingTap $Device Left
    Start-Sleep -Milliseconds 180
}
$firstCounter=(NodeById (Get-UiNodes $Device) readerPageCounter).text
if($firstCounter -notmatch '^1 / '){throw "Could not navigate to the fixture first page: $firstCounter"}
Invoke-ReadingTap $Device Right
$content=Wait-BodyContains '[\u201C\u300C\uFF08]'
if($content -notmatch '山风与书页'){throw 'Expected simplified public content before toggle'}
$contentCounter=(NodeById (Get-UiNodes $Device) readerPageCounter).text
if($contentCounter -ne '2 / 6'){throw "Fixture content page is not 2 / 6: $contentCounter"}
Open-StylePanel
$nodes=Get-UiNodes $Device
$panel=NodeById $nodes readingStylePanel
$button=NodeById $nodes readingTraditional
$systemFont=$nodes|Where-Object text -eq '系统字体'|Select-Object -First 1
if(-not $button -or -not $panel){throw 'Traditional button is missing from the font panel'}
if((($button.bounds[0]+$button.bounds[2])/2) -ge (($panel.bounds[0]+$panel.bounds[2])/2)){throw 'Traditional option is not on the left side of the font row'}
if(-not $systemFont -or $systemFont.bounds[0] -le $button.bounds[2]){throw 'Font indicator is not to the right of the Traditional option'}
if(Traditional-Active){throw 'Traditional option should start disabled'}
Snap 'n26-font-panel-light'
& devecocli ui click --device $Device --id readingTraditional | Out-Null
Wait-BodyContains '山風與書頁' | Out-Null
if(-not (Traditional-Active)){throw 'Traditional option did not show active state'}
& devecocli ui click --device $Device --id readingStyleClose | Out-Null
$converted=Wait-BodyContains '山風與書頁'
if($converted -match '山风与书页'){throw 'Simplified body text remains after enabling Traditional'}
Invoke-ReadingTap $Device Right
$headerDeadline=[DateTime]::UtcNow.AddSeconds(10)
do {$header=(Get-UiNodes $Device|Where-Object id -eq readerPageHeader|Select-Object -First 1).text}while($header -notmatch '山風與書頁' -and [DateTime]::UtcNow -lt $headerDeadline)
if($header -notmatch '山風與書頁'){throw 'Chapter header did not follow Traditional display'}
Invoke-ReadingTap $Device Left
$backDeadline=[DateTime]::UtcNow.AddSeconds(10)
do {$backCounter=(NodeById (Get-UiNodes $Device) readerPageCounter).text}while($backCounter -ne $contentCounter -and [DateTime]::UtcNow -lt $backDeadline)
if($backCounter -ne $contentCounter){throw "Backward turn did not restore the content page: $backCounter vs $contentCounter"}
Wait-BodyContains '山風與書頁' | Out-Null
$initialCounter=(NodeById (Get-UiNodes $Device) readerPageCounter).text
if($initialCounter -ne $contentCounter){throw "Traditional source anchor moved to a different page: $initialCounter"}
Snap 'n26-traditional-page'

$originalTheme=($nodes|Where-Object {$_.id -like 'readingTheme_*' -and $_.text -eq '✓'}|Select-Object -First 1).id
Open-StylePanel
if($originalTheme -ne 'readingTheme_night'){& devecocli ui click --device $Device --id readingTheme_night | Out-Null}
$themeDeadline=[DateTime]::UtcNow.AddSeconds(8)
do {$bg=(Get-RawUiAttributes $Device readerContent).backgroundColor}while($bg -notmatch '(?i)222823' -and [DateTime]::UtcNow -lt $themeDeadline)
if($bg -notmatch '(?i)222823'){throw 'Night theme did not apply while Traditional is active'}
if(-not (Traditional-Active)){throw 'Traditional option lost active state after theme change'}
Snap 'n26-font-panel-night'
if($originalTheme -and $originalTheme -ne 'readingTheme_night'){& devecocli ui click --device $Device --id $originalTheme | Out-Null}
& devecocli ui click --device $Device --id readingTraditional | Out-Null
Wait-BodyNotContains '山風與書頁' | Out-Null
if(Traditional-Active){throw 'Traditional option stayed active after turning off'}
& devecocli ui click --device $Device --id readingStyleClose | Out-Null
$restored=Wait-BodyContains '山风与书页'
if($restored -notmatch '山风与书页'){throw 'Simplified body did not restore after disabling Traditional'}
$restoredCounter=(NodeById (Get-UiNodes $Device) readerPageCounter).text
if($restoredCounter -ne $initialCounter){throw "Page anchor was not restored after disabling Traditional: $restoredCounter vs $initialCounter"}
if((BodyText (Get-UiNodes $Device)) -ne $converted -and (BodyText (Get-UiNodes $Device)).Length -lt 20){throw 'Restored page body is empty'}
Snap 'n26-original-restored'

Open-StylePanel
& devecocli ui click --device $Device --id readingTraditional | Out-Null
Wait-BodyContains '山風與書頁' | Out-Null
& devecocli ui click --device $Device --id readingStyleClose | Out-Null
Open-Fixture
$persisted=Wait-BodyContains '山風與書頁'
if($persisted -notmatch '山風與書頁'){throw 'Traditional setting did not persist after restart'}
Open-StylePanel
if(-not (Traditional-Active)){throw 'Traditional button did not restore active state after restart'}
& devecocli ui click --device $Device --id readingTraditional | Out-Null
Wait-BodyContains '山风与书页' | Out-Null
& devecocli ui click --device $Device --id readingStyleClose | Out-Null
Open-Fixture
$finalBody=Wait-BodyContains '山风与书页'
if($finalBody -match '山風與書頁'){throw 'Traditional setting did not persist disabled after restart'}
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
Write-Output 'PASS: Traditional option sits left of the font indicator, toggles local body display while preserving source page anchor, shows active state in light/night panels, persists on restart, and restores simplified text when off.'

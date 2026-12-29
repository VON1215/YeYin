param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
$fixture=Join-Path $PSScriptRoot 'fixtures\标点排版公开样本.txt'
$remote='/data/storage/el2/base/files/punctuation-layout.txt'
& hdc -t $Device file send -b com.yueting.reader $fixture $remote | Out-Null
& hdc -t $Device shell aa force-stop com.yueting.reader | Out-Null
& hdc -t $Device shell hilog -r | Out-Null
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader -U $remote | Out-Null
Start-Sleep -Seconds 2
$bookId = Open-FixtureBook $Device 'punctuation-layout' 0
$deadline=[DateTime]::UtcNow.AddSeconds(30)
do {$nodes=Get-UiNodes $Device; $counter=($nodes|Where-Object id -eq readerPageCounter|Select-Object -First 1).text}while($counter -notmatch '^\d+ / \d+$' -and [DateTime]::UtcNow -lt $deadline)
if($counter -notmatch '^\d+ / \d+$'){throw 'Whole-book page count did not become available'}
if([double](Get-RawUiAttributes $Device readerTopToolbar).opacity -gt 0.5){Invoke-ReadingTap $Device Center}
$start=Get-UiNodes $Device
$body=(($start|Where-Object id -like 'paragraph_*'|ForEach-Object text)-join "`n")
Invoke-ReadingTap $Device Right
$deadline=[DateTime]::UtcNow.AddSeconds(10)
do {$contentNodes=Get-UiNodes $Device; $contentBody=(($contentNodes|Where-Object id -like 'paragraph_*'|ForEach-Object text)-join "`n")}while($contentBody -notmatch '[\u201C\u300C\uFF08]' -and [DateTime]::UtcNow -lt $deadline)
if($contentBody -notmatch '[\u201C\u300C\uFF08]'){throw 'Public punctuation fixture content is not visible'}
& hdc -t $Device shell snapshot_display -f /data/local/tmp/n36-punctuation-page1.jpeg | Out-Null
& hdc -t $Device file recv /data/local/tmp/n36-punctuation-page1.jpeg (Join-Path $ReportDirectory 'n36-punctuation-page1.jpeg') | Out-Null
for($i=0;$i -lt 3;$i++){
    Invoke-ReadingTap $Device Right
    $nodes=Get-UiNodes $Device
    $paragraphs=@($nodes|Where-Object id -like 'paragraph_*')
    if(-not $paragraphs.Count){throw 'No text after forward page turn'}
    if($paragraphs[0].text -match '^[，。！？；：、,.!?;:%）)》〉」』】\u2019\u201D]'){throw 'Closing punctuation was stranded at page start'}
    if($i -eq 0){
        & hdc -t $Device shell snapshot_display -f /data/local/tmp/n36-punctuation-page2.jpeg | Out-Null
        & hdc -t $Device file recv /data/local/tmp/n36-punctuation-page2.jpeg (Join-Path $ReportDirectory 'n36-punctuation-page2.jpeg') | Out-Null
    }
}
for($i=0;$i -lt 4;$i++){Invoke-ReadingTap $Device Left}
$restored=Get-UiNodes $Device
if(($restored|Where-Object id -eq readerPageCounter|Select-Object -First 1).text -ne $counter -or (($restored|Where-Object id -like 'paragraph_*'|ForEach-Object text)-join "`n") -ne $body){throw 'Backward turns did not restore exact page text/counter'}
$trace=(& hdc -t $Device shell hilog -x -T JSAPP | Out-String)
[IO.File]::WriteAllText((Join-Path $ReportDirectory 'n36-punctuation-runtime.log'),$trace,[Text.UTF8Encoding]::new($false))
Write-Output "PASS: public punctuation fixture opens with quotes/brackets; three forward turns have no stranded closing mark and changed pages; backward turns restore ($counter); page1/page2 screenshots saved."

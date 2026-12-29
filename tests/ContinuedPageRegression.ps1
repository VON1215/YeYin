param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
if([double](Get-RawUiAttributes $Device readerTopToolbar).opacity -gt 0.5){Invoke-ReadingTap $Device Center}
$start=Get-UiNodes $Device
$counter=($start|Where-Object id -eq readerPageCounter|Select-Object -First 1).text
$body=($start|Where-Object id -like 'paragraph_*'|ForEach-Object text)-join "`n"
for($i=0;$i -lt 4;$i++){
    Invoke-ReadingTap $Device Right
    $nodes=Get-UiNodes $Device
    $paragraphs=@($nodes|Where-Object id -like 'paragraph_*')
    if(-not $paragraphs.Count){throw 'No text after forward page turn'}
    if($paragraphs[0].text -match '^[，。！？；：、,.!?;:%）)》〉」』】\u2019\u201d]'){throw 'Closing punctuation was stranded at page start'}
}
for($i=0;$i -lt 4;$i++){Invoke-ReadingTap $Device Left}
$nodes=Get-UiNodes $Device
if(($nodes|Where-Object id -eq readerPageCounter|Select-Object -First 1).text -ne $counter -or (($nodes|Where-Object id -like 'paragraph_*'|ForEach-Object text)-join "`n") -ne $body){throw 'Backward turns did not restore exact page text and page number'}
$last=$nodes|Where-Object {$_.id -like 'paragraph_*' -and $_.text.Length -gt 200}|Select-Object -Last 1
if(-not $last){throw 'Use a continued long paragraph in the public long fixture'}
& devecocli ui longclick --device $Device ([int]($last.bounds[0]+200)) ([int]($last.bounds[3]-65))|Out-Null
Wait-UiNode $Device selectionCopy|Out-Null
$selected=(Get-UiNodes $Device|Where-Object id -eq selectionText|Select-Object -First 1).text
if(-not $selected -or -not $last.text.Contains($selected)){throw 'Selected text is not part of the visible source block'}
& devecocli ui click --device $Device --id selectionCopy|Out-Null
& hdc -t $Device shell snapshot_display -f /data/local/tmp/continued-page-copy.jpeg|Out-Null
& hdc -t $Device file recv /data/local/tmp/continued-page-copy.jpeg (Join-Path $ReportDirectory 'continued-page-copy.jpeg')|Out-Null
for($i=0;$i -lt 3;$i++){if([double](Get-RawUiAttributes $Device readerTopToolbar).opacity -gt 0.5){break};Invoke-ReadingTap $Device Center}
& devecocli ui click --device $Device --id readerBack|Out-Null
Wait-UiNode $Device shelfMenu|Out-Null
if(-not(Get-UiNodes $Device|Where-Object id -eq shelfQuery)){& devecocli ui click --device $Device --id shelfSearch|Out-Null}
& devecocli ui click --device $Device --id shelfQuery|Out-Null
& hdc -t $Device shell uitest uiInput keyEvent 2072 2017|Out-Null
& hdc -t $Device shell uitest uiInput keyEvent 2072 2038|Out-Null
$pasted=(Get-UiNodes $Device|Where-Object id -eq shelfQuery|Select-Object -First 1).text
if($pasted -ne $selected -or $pasted.Contains([char]0xFFFC)){throw 'System paste did not match the visible source selection'}
Write-Output 'PASS: four forward/backward turns restore identical text/count; no orphaned closing mark; actual system paste equals the continued last-line source selection and contains no layout placeholder.'

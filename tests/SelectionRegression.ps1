param([string]$Device='127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
& (Join-Path $PSScriptRoot 'ReaderRegression.ps1') -Device $Device
Set-ReaderChrome $Device $false
Start-Sleep -Milliseconds 500
$nodes=Get-UiNodes $Device
$selectTarget=$nodes|Where-Object id -eq paragraph_1_0|Select-Object -First 1
if(-not $selectTarget){throw 'Reader body paragraph is missing before selection'}
$selectX=[int]($selectTarget.bounds[0]+120)
$selectY=[int]($selectTarget.bounds[1]+35)
& devecocli ui longclick --device $Device $selectX $selectY
$nodes=Get-UiNodes $Device
if(-not($nodes|Where-Object id -eq selectionNote)){throw 'Selection menu did not open'}
if($nodes|Where-Object id -eq selectionTranslate){throw 'Manual translation action should be removed'}
$before=($nodes|Where-Object id -eq readerPageCounter).text
& devecocli ui click --device $Device 50 1950
Start-Sleep -Milliseconds 400
$nodes=Get-UiNodes $Device
if(($nodes|Where-Object id -eq readerPageCounter).text -ne $before -or ($nodes|Where-Object id -eq selectionNote)){throw 'Tapping outside selection must clear it without turning the page'}
& devecocli ui longclick --device $Device $selectX $selectY
& devecocli ui click --device $Device --id selectionNote
$nodes=Get-UiNodes $Device
if(-not($nodes|Where-Object id -eq selectionNoteInput)){throw 'Note editor did not open'}
$note='模拟器回归：选中文字后保存笔记。'
& devecocli ui text --device $Device --id selectionNoteInput $note
$nodes=Get-UiNodes $Device
$save=$nodes|Where-Object id -eq saveSelectionNote|Select-Object -First 1
if(-not $save -or $save.bounds[3] -gt 1733){throw 'Save must remain above the keyboard'}
Click-UiNode $Device $save
Start-Sleep -Milliseconds 350
Invoke-ReadingTap $Device Center
& devecocli ui click --device $Device --id readerCatalog
& devecocli ui click --device $Device --id directoryTab_2
Start-Sleep -Milliseconds 250
$nodes=Get-UiNodes $Device
if(-not($nodes|Where-Object text -eq $note)){throw 'Saved note did not appear in the notes tab'}
Write-Output 'PASS: outside tap clears selection, translation action is removed, note editor opens and saves while the keyboard is visible, and the saved note is listed.'

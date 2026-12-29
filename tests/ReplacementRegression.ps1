param([string]$Device='127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
& (Join-Path $PSScriptRoot 'ReaderRegression.ps1') -Device $Device
Set-ReaderChrome $Device $false
Start-Sleep -Milliseconds 500
$nodes=Get-UiNodes $Device
$original=($nodes|Where-Object id -like 'paragraph_*'|ForEach-Object text)-join ''
$selectTarget=$nodes|Where-Object id -eq paragraph_1_0|Select-Object -First 1
if(-not $selectTarget){throw 'Reader body paragraph is missing before selection'}
$selectX=[int]($selectTarget.bounds[0]+120)
$selectY=[int]($selectTarget.bounds[1]+35)
& devecocli ui longclick --device $Device $selectX $selectY
& devecocli ui click --device $Device --id selectionReplace
$nodes=Get-UiNodes $Device
if(-not($nodes|Where-Object id -eq replacementInput)){throw 'Replacement editor did not open'}
& devecocli ui text --device $Device --id replacementInput '【替换回归】'
& devecocli ui click --device $Device --id replacementApply
$nodes=Get-UiNodes $Device
if(-not($nodes|Where-Object {$_.id -like 'paragraph_*' -and $_.text -like '*【替换回归】*'})){throw 'Replacement was not applied to displayed text'}
Invoke-ReadingTap $Device Center
& devecocli ui click --device $Device --id readerMore
Click-UiNode $Device (Get-UiNodes $Device|Where-Object text -eq '本书替换规则'|Select-Object -First 1)
$nodes=Get-UiNodes $Device
$row=$nodes|Where-Object {($_.children|Where-Object text -like '*→ 【替换回归】') -and ($_.children|Where-Object id -like 'replacementDelete_*')}|Select-Object -First 1
if(-not $row){throw 'Saved replacement rule was not listed'}
Click-UiNode $Device ($row.children|Where-Object id -like 'replacementDelete_*'|Select-Object -First 1)
& hdc -t $Device shell uitest uiInput keyEvent Back
$nodes=Get-UiNodes $Device
$restored=($nodes|Where-Object id -like 'paragraph_*'|ForEach-Object text)-join ''
if($restored -ne $original){throw 'Removing replacement did not restore original displayed text'}
Write-Output 'PASS: selection replacement opens, applies, is listed, and deletion restores original text.'

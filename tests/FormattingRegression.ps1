param([string]$Device='127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
& (Join-Path $PSScriptRoot 'ReaderRegression.ps1') -Device $Device
Show-ReaderChrome $Device
& devecocli ui click --device $Device --id readerStyle
$nodes=Get-UiNodes $Device
$values=@{}
foreach($kind in 0..5) {
    if($kind -eq 1){& devecocli ui click --device $Device --id readingCustomLayout; $nodes=Get-UiNodes $Device}
    $values[$kind]=($nodes|Where-Object id -eq "readingValue_$kind").text
    & devecocli ui click --device $Device --id "readingPlus_$kind"
    $nodes=Get-UiNodes $Device
    $changed=($nodes|Where-Object id -eq "readingValue_$kind").text
    if([double]$changed -le [double]$values[$kind]){throw "Layout value $kind did not increase"}
    & devecocli ui click --device $Device --id "readingMinus_$kind"
    $nodes=Get-UiNodes $Device
    if(($nodes|Where-Object id -eq "readingValue_$kind").text -ne $values[$kind]){throw "Layout value $kind did not restore"}
}
& devecocli ui click --device $Device --id readingStyleBack
& devecocli ui click --device $Device --id readingPlus_0
$expected=[double]$values[0]+1
& hdc -t $Device shell aa force-stop com.yueting.reader
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader
$bookId='book_'+(Get-FileHash -LiteralPath (Join-Path $PSScriptRoot 'fixtures\空白开头.txt') -Algorithm SHA256).Hash.ToLowerInvariant()
Click-UiNode $Device (Get-UiNodes $Device|Where-Object id -eq $bookId|Select-Object -First 1)
Start-Sleep -Milliseconds 800
Show-ReaderChrome $Device
& devecocli ui click --device $Device --id readerStyle
$nodes=Get-UiNodes $Device
if([double]($nodes|Where-Object id -eq readingValue_0).text -ne $expected){throw 'Font size was not persisted after restart'}
& devecocli ui click --device $Device --id readingMinus_0
& hdc -t $Device shell uitest uiInput keyEvent Back
Invoke-ReadingTap $Device Center
$nodes=Get-UiNodes $Device
$before=[bool]($nodes|Where-Object id -eq pageBookmarkFlag)
foreach($direction in @('up','down','down')) {
    if($direction -eq 'up'){& devecocli ui swipe --device $Device 650 1400 650 700 --speed 1000}
    else{& devecocli ui swipe --device $Device 650 700 650 1400 --speed 1000}
    $toolbar=Get-RawUiAttributes $Device readerTopToolbar
    if([double]$toolbar.opacity -gt 0){throw "Vertical $direction swipe opened reader toolbar"}
}
$nodes=Get-UiNodes $Device
if([bool]($nodes|Where-Object id -eq pageBookmarkFlag) -ne $before){throw 'Two downward swipes did not restore bookmark state'}
Write-Output 'PASS: all six layout values change and restore; font size survives restart; up/down gestures do not open controls; bookmark state restored.'

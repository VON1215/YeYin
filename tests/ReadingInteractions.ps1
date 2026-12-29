param([string]$Device = '127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

. (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')
$fixture = Join-Path $PSScriptRoot 'fixtures\山间来信.txt'
$remote = '/data/storage/el2/base/files/reading-interactions.txt'
& hdc -t $Device file send -b com.yueting.reader $fixture $remote | Out-Null
& hdc -t $Device shell aa force-stop com.yueting.reader
& hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader -U $remote
$bookId = Open-FixtureBook $Device 'reading-interactions'
Show-ReaderChrome $Device
& devecocli ui click --device $Device --id readerCatalog
$nodes = Get-UiNodes $Device
Click-UiNode $Device ($nodes | Where-Object text -eq '第一章 晨光' | Select-Object -Last 1)
Invoke-ReadingTap $Device 'Center'
$nodes = Get-UiNodes $Device
$content = $nodes | Where-Object id -eq readerContent | Select-Object -First 1
$paragraphs = @(Expand-UiNodes $content | Where-Object { $_.text })
if ($paragraphs.Count -lt 4) { throw 'REGRESSION: short consecutive paragraphs were split onto separate pages.' }
$region = $nodes | Where-Object id -eq readerTapSurface | Select-Object -First 1
if (($paragraphs.bounds | ForEach-Object { $_[3] } | Measure-Object -Maximum).Maximum -gt $region.bounds[3]) { throw 'Text extends beyond the reading viewport.' }
Invoke-ReadingTap $Device 'Right'
$nodes = Get-UiNodes $Device
if (-not ($nodes | Where-Object text -like '午后的风吹过树林*')) { throw 'Right tap did not continue into next chapter.' }
Invoke-ReadingTap $Device 'Left'
$nodes = Get-UiNodes $Device
if (-not ($nodes | Where-Object text -like '清晨，山谷里的雾*')) { throw 'Left tap did not return to previous chapter.' }
$before = [bool]($nodes | Where-Object id -eq pageBookmarkFlag)
& devecocli ui swipe --device $Device 650 700 650 1300 --speed 1000
$nodes = Get-UiNodes $Device
if ([bool]($nodes | Where-Object id -eq pageBookmarkFlag) -eq $before) { throw 'Down gesture did not toggle page bookmark.' }
& devecocli ui swipe --device $Device 650 700 650 1300 --speed 1000
Invoke-ReadingTap $Device 'Center'
& devecocli ui click --device $Device --id readerCatalog
& devecocli ui swipe --device $Device 900 1100 300 1100 --speed 1000
$nodes = Get-UiNodes $Device
if (-not ($nodes | Where-Object id -eq directoryContents_1)) { throw 'Left swipe did not switch to bookmarks.' }
& devecocli ui swipe --device $Device 900 1100 300 1100 --speed 1000
$nodes = Get-UiNodes $Device
if (-not ($nodes | Where-Object id -eq directoryContents_2)) { throw 'Second swipe did not switch to notes.' }
& devecocli ui swipe --device $Device 300 1100 900 1100 --speed 1000
$nodes = Get-UiNodes $Device
if (-not ($nodes | Where-Object id -eq directoryContents_1)) { throw 'Right swipe did not return to bookmarks.' }
Write-Output 'PASS: paragraphs share a page; left/right taps cross chapters; down gesture toggles bookmarks; directory tabs support horizontal swipes.'

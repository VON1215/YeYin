param([string]$Device='127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
function Header { (Get-UiNodes $Device|Where-Object id -eq readerPageHeader|Select-Object -First 1).text }
$nodes=Get-UiNodes $Device
if(-not ($nodes|Where-Object id -eq readerTapSurface)){throw 'Open the multi-chapter benchmark reader first'}
if([double](Get-RawUiAttributes $Device readerTopToolbar).opacity -lt 0.5){Invoke-ReadingTap $Device Center}
& devecocli ui click --device $Device --id readerNext|Out-Null
$nodes=Get-UiNodes $Device
$chapter=($nodes|Where-Object id -eq paragraph_0_0|Select-Object -First 1).text
if(-not $chapter -or -not ($nodes|Where-Object id -eq readerChapterDivider)){throw 'Next chapter did not open at heading'}
$book=Header
if($book -eq $chapter -or -not $book){throw 'Chapter first-page header must show book name'}
Invoke-ReadingTap $Device Right
if((Header) -ne $chapter){throw 'Second-page header did not switch to chapter name'}
if(Get-UiNodes $Device|Where-Object id -eq readerChapterDivider){throw 'Chapter title divider repeated on second page'}
Invoke-ReadingTap $Device Left
if((Header) -ne $book){throw 'Returning to first page did not restore book header'}
if(-not (Get-UiNodes $Device|Where-Object id -eq readerChapterDivider)){throw 'Returning lost the heading divider'}
Write-Output "PASS: chapter first page header=$book; second page=$chapter; return restores heading and book header."

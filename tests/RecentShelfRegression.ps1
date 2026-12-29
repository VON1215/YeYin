param([string]$Device='127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
$nodes=Get-UiNodes $Device
$stack=$nodes|Where-Object id -eq recentBookStack|Select-Object -First 1
$covers=@($nodes|Where-Object id -like 'recentBook_*')
if(-not $stack -or $covers.Count -lt 2){throw 'Open the shelf with at least two recently read books'}
$left=($covers|ForEach-Object {$_.bounds[0]}|Measure-Object -Minimum).Minimum
$right=($covers|ForEach-Object {$_.bounds[2]}|Measure-Object -Maximum).Maximum
if([Math]::Abs(($left+$right)-($stack.bounds[0]+$stack.bounds[2])) -gt 2){throw 'Recent covers are not centered'}
# The covers share a bottom edge via Stack bottom alignment; fractional vp
# widths can report a one-pixel rounding difference (982 vs 983 px).
$bottomValues=@($covers|ForEach-Object {[int]$_.bounds[3]})
if((($bottomValues|Measure-Object -Maximum).Maximum-($bottomValues|Measure-Object -Minimum).Minimum) -gt 1){throw 'Recent covers do not share a bottom edge'}
if(($covers[0].bounds[2]-$covers[0].bounds[0]) -le ($covers[1].bounds[2]-$covers[1].bounds[0])){throw 'Most recent cover must be the largest'}
if($covers[1].bounds[2] -le $covers[0].bounds[0]){throw 'Recent covers do not overlap'}
Click-UiNode $Device $covers[0]
if(-not (Get-UiNodes $Device|Where-Object id -eq readerTapSurface)){throw 'Front cover failed to open the reader'}
& hdc -t $Device shell uitest uiInput keyEvent Back|Out-Null
Write-Output 'PASS: centered group, aligned bottoms, layered overlap, front-cover navigation.'

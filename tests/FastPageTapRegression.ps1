param([string]$Device='127.0.0.1:5555')
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
function Page-Number {
    $text=(Get-UiNodes $Device|Where-Object id -eq readerPageCounter|Select-Object -First 1).text
    if($text -notmatch '^(\d+) / \d+$'){throw 'Reader must have a numeric full-book counter'}
    return [int]$Matches[1]
}
$nodes=Get-UiNodes $Device
$surface=$nodes|Where-Object id -eq readerTapSurface|Select-Object -First 1
if(-not $surface){throw 'Open a multipage book before testing taps'}
if([double](Get-RawUiAttributes $Device readerTopToolbar).opacity -gt 0.5){Invoke-ReadingTap $Device Center}
$nodes=Get-UiNodes $Device
$text=$nodes|Where-Object id -like 'paragraph_*'|Select-Object -First 1
$left=[int]($surface.bounds[0]+($surface.bounds[2]-$surface.bounds[0])/6)
$right=[int]($surface.bounds[0]+($surface.bounds[2]-$surface.bounds[0])*5/6)
$middle=[int](($surface.bounds[0]+$surface.bounds[2])/2)
$y=[int](($surface.bounds[1]+$surface.bounds[3])/2)
$textY=[int](($text.bounds[1]+$text.bounds[3])/2)
$before=Page-Number
if($before -le 2){throw 'Move past the first two pages before testing backward taps'}
& hdc -t $Device shell uitest uiInput click $left $textY | Out-Null
$after=Page-Number
if($after -ne $before-1){throw "A single tap on text must turn exactly one page: $before -> $after"}
& hdc -t $Device shell uitest uiInput click $right $textY | Out-Null
if((Page-Number) -ne $before){throw 'Opposite tap did not restore the starting page'}
foreach($attempt in 1..5) {
    & hdc -t $Device shell uitest uiInput swipe $middle $y $middle ($y-140) 40000 | Out-Null
    & hdc -t $Device shell uitest uiInput click $left $textY | Out-Null
    $after=Page-Number
    if($after -ne $before-1){throw "Fresh left tap after upward swipe was lost (attempt ${attempt}): $before -> $after"}
    & hdc -t $Device shell uitest uiInput click $right $textY | Out-Null
    if((Page-Number) -ne $before){throw 'Reverse tap did not restore the starting page'}
}
Write-Output 'PASS: text taps turn one page, five immediate swipe-then-left taps are retained, and opposite taps restore the same page.'

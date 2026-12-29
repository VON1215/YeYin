param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
function Assert-NoCounts($Nodes) {if($Nodes|Where-Object {$_.text -match '^\d+ (本书籍|项藏书)$'}){throw 'A book-count label remains'}}
$nodes=Get-UiNodes $Device
Assert-NoCounts $nodes
$recentAction=$nodes|Where-Object id -eq 'shelfRecentReading'|Select-Object -First 1
$strayRecentLabel=$nodes|Where-Object {
    if($_.text -ne '最近阅读' -and $_.text -ne '接着上次的故事'){return $false}
    if($_.text -eq '最近阅读' -and $recentAction -and $_.bounds[1] -ge $recentAction.bounds[1] -and $_.bounds[3] -le $recentAction.bounds[3]){return $false}
    return $true
}
if($strayRecentLabel){throw 'Recent shelf labels remain'}
$stack=$nodes|Where-Object id -eq recentBookStack|Select-Object -First 1
$recent=@($nodes|Where-Object id -like 'recentBook_*')
$width=$stack.bounds[2]-$stack.bounds[0]
if(-not $recent.Count -or ($recent[0].bounds[2]-$recent[0].bounds[0]) -gt $width*0.245){throw 'Recent cover was not reduced'}
$grid=@($nodes|Where-Object id -like 'book_*')
if(-not $grid.Count -or ($grid[0].bounds[2]-$grid[0].bounds[0]) -gt $width*0.245){throw 'Grid cover was not reduced'}
if([Math]::Abs(($recent|Measure-Object -Property { $_.bounds[0] } -Minimum).Minimum-$grid[0].bounds[0]) -lt 8){throw 'Recent stack must have independent side space'}
& hdc -t $Device shell snapshot_display -f /data/local/tmp/compact-shelf.jpeg|Out-Null
& hdc -t $Device file recv /data/local/tmp/compact-shelf.jpeg (Join-Path $ReportDirectory 'compact-shelf.jpeg')|Out-Null
& devecocli ui click --device $Device --id shelfMenu|Out-Null
$menu=Get-UiNodes $Device|Where-Object id -eq shelfSort|Select-Object -First 1
if($menu.text -ne '排序' -and -not (Expand-UiNodes $menu.children|Where-Object text -eq '排序')){throw 'Sort menu title is not exactly 排序'}
& hdc -t $Device shell uitest uiInput keyEvent Back|Out-Null
& devecocli ui click --device $Device --id shelfSearch|Out-Null
& devecocli ui click --device $Device --id shelfQuery|Out-Null
& devecocli ui text --device $Device '四书封面回归'|Out-Null
$nodes=Get-UiNodes $Device;Assert-NoCounts $nodes
$folder=$nodes|Where-Object id -like 'book_folder:*四书封面回归'|Select-Object -First 1
if(-not $folder){throw 'Prepare the four-cover public fixture first'}
if(@(Expand-UiNodes $folder.children|Where-Object id -like 'folderPreview_*').Count -ne 4){throw 'Compact folder lost its four cover previews'}
Click-UiNode $Device $folder
$nodes=Get-UiNodes $Device;Assert-NoCounts $nodes
if(@($nodes|Where-Object id -like 'bookTitleFrame_*').Count -ne 5){throw 'Folder contents did not open'}
& hdc -t $Device shell snapshot_display -f /data/local/tmp/compact-folder.jpeg|Out-Null
& hdc -t $Device file recv /data/local/tmp/compact-folder.jpeg (Join-Path $ReportDirectory 'compact-folder.jpeg')|Out-Null
Write-Output 'PASS: compact covers, independently centered recent stack, removed labels/counts, menu 排序, four-cover folder and five-book contents.'

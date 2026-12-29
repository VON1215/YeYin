param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
function Fixture([string]$Case) {
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    $result=(& hdc -t $Device shell aa test -b com.yueting.reader -m entry_test -s unittest OpenHarmonyTestRunner -s class "FolderUiFixture#$Case" -s timeout 30000 -w 50|Out-String)
    $result|Set-Content (Join-Path $ReportDirectory "$Case.log")
    if($result -notmatch 'Tests run: 1, Failure: 0, Error: 0, Pass: 1'){throw "Sorting fixture failed: $Case"}
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader|Out-Null
}
function Sort-Mode([string]$Mode) {
    & devecocli ui click --device $Device --id shelfMenu|Out-Null
    & devecocli ui click --device $Device --id shelfSort|Out-Null
    & devecocli ui click --device $Device --id "shelfSort_$Mode"|Out-Null
}
function Search-Fixture {
    if(-not (Get-UiNodes $Device|Where-Object id -eq shelfQuery)){& devecocli ui click --device $Device --id shelfSearch|Out-Null}
    & devecocli ui click --device $Device --id shelfQuery|Out-Null
    & devecocli ui text --device $Device '排序回归'|Out-Null
}
function Assert-Titles([string[]]$Expected) {
    $actual=@(Get-UiNodes $Device|Where-Object id -like 'bookTitle_*'|Sort-Object @{Expression={$_.bounds[1]}},@{Expression={$_.bounds[0]}}|ForEach-Object text)
    if(($actual -join '|') -ne ($Expected -join '|')){throw "Wrong order: $($actual -join '|'); expected $($Expected -join '|')"}
}
function Enter-Folder { Click-UiNode $Device (Get-UiNodes $Device|Where-Object id -like 'book_folder:*排序回归-文件夹'|Select-Object -First 1) }
try {
    Fixture prepareSortFixture
    Search-Fixture
    Assert-Titles @('排序回归-第2册','排序回归-第10册','排序回归-文件夹')
    Sort-Mode title-desc
    Assert-Titles @('排序回归-第10册','排序回归-第2册','排序回归-文件夹')
    Enter-Folder
    Assert-Titles @('白云','第2册','第10册')
    Sort-Mode title-desc
    Assert-Titles @('第10册','第2册','白云')
    Click-UiNode $Device (Get-UiNodes $Device|Where-Object id -eq shelfBack|Select-Object -First 1)
    Search-Fixture
    Assert-Titles @('排序回归-第10册','排序回归-第2册','排序回归-文件夹')
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader|Out-Null
    Search-Fixture
    Assert-Titles @('排序回归-第10册','排序回归-第2册','排序回归-文件夹')
    Enter-Folder
    Assert-Titles @('第10册','第2册','白云')
    Sort-Mode recent
    Assert-Titles @('第10册','第2册','白云')
    Sort-Mode imported
    Assert-Titles @('白云','第2册','第10册')
    Click-UiNode $Device (Get-UiNodes $Device|Where-Object id -eq shelfBack|Select-Object -First 1)
    Search-Fixture
    Sort-Mode imported
    Assert-Titles @('排序回归-第2册','排序回归-第10册','排序回归-文件夹')
    Write-Output 'PASS: natural default titles, descending/recent/imported modes, books before folders, independent folder preference, restart persistence.'
} finally {Fixture cleanupSortFixture}

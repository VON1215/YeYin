param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
# Expected UI text is built from Unicode code points so this regression behaves the same
# whether a host decodes the script as UTF-8 or as the system ANSI code page.
function Join-CodePoints([int[]]$Codes) { return (-join ($Codes|ForEach-Object {[char]$_})) }
$EntryLabel=Join-CodePoints @(0x4E66,0x67B6,0x7BA1,0x7406) # "shujia guanli" (shelf management), normal menu entry
$DoneLabel=Join-CodePoints @(0x5B8C,0x6210,0x4E66,0x67B6,0x7BA1,0x7406) # "wancheng shujia guanli" (finish shelf management), managing menu entry
$LegacyLabel=Join-CodePoints @(0x7BA1,0x7406,0x4E66,0x67B6) # "guanli shujia", the removed wording
$AllLabel=Join-CodePoints @(0x5168,0x9009) # "quanxuan" (select all), initial selection-bar button
$FixtureFolderName=Join-CodePoints @(0x6392,0x5E8F,0x56DE,0x5F52,0x2D,0x6587,0x4EF6,0x5939) # "paixu huigui - wenjianjia"
$FixtureFolderPattern='book_folder:*'+$FixtureFolderName
$QueryLabel=Join-CodePoints @(0x6392,0x5E8F,0x56DE,0x5F52) # "paixu huigui", search text that surfaces the sorting fixture
function Fixture([string]$Case) {
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    $result=(& hdc -t $Device shell aa test -b com.yueting.reader -m entry_test -s unittest OpenHarmonyTestRunner -s class "FolderUiFixture#$Case" -s timeout 30000 -w 50|Out-String)
    $result|Set-Content (Join-Path $ReportDirectory "$Case.log")
    if($result -notmatch 'Tests run: 1, Failure: 0, Error: 0, Pass: 1'){throw "Shelf management fixture failed: $Case"}
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader|Out-Null
}
function Get-ScreenTexts { return @(Get-UiNodes $Device|ForEach-Object {$_.text}|Where-Object {$_}) }
function Get-NodeTexts($Node) { return @((@($Node.text)+@(Expand-UiNodes $Node.children|ForEach-Object {$_.text}))|Where-Object {$_}) }
function Get-MenuTexts([string]$Id) {
    $node=Wait-UiNode $Device $Id
    return @(Get-NodeTexts $node)
}
function Assert-MenuEntry([string]$Expected) {
    $deadline=[DateTime]::UtcNow.AddSeconds(10)
    do {
        $texts=@(Get-MenuTexts 'shelfManage')
        if($texts -contains $Expected){return}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Shelf menu entry read '$($texts -join '|')'; expected '$Expected'"
}
function Assert-NoLegacyLabel {
    $legacy=@(Get-ScreenTexts|Where-Object {$_ -match $LegacyLabel})
    if($legacy.Count -gt 0){throw "Legacy wording is still on screen: $($legacy -join '|')"}
}
function Open-Menu {
    if(-not (Get-UiNodes $Device|Where-Object id -eq shelfManage)){& devecocli ui click --device $Device --id shelfMenu|Out-Null}
    Wait-UiNode $Device shelfManage|Out-Null
}
function Close-Menu {
    & hdc -t $Device shell uitest uiInput keyEvent Back|Out-Null
    Wait-NodeGone shelfManage
}
function Wait-NodeGone([string]$Id,[int]$Seconds=15) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {$node=Get-UiNodes $Device|Where-Object id -eq $Id|Select-Object -First 1;if(-not $node){return}}catch{}
    }while([DateTime]::UtcNow -lt $deadline)
    throw "UI target did not disappear: $Id"
}
function Wait-NodeText([string]$Id,[string]$Expected,[int]$Seconds=10) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds);$last=''
    do {
        try {
            $node=Get-UiNodes $Device|Where-Object id -eq $Id|Select-Object -First 1
            if($node){$texts=@(Get-NodeTexts $node);if($texts -contains $Expected){return};$last=$texts -join '|'}
        }catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "UI target text did not become ready: $Id read '$last'; expected '$Expected'"
}
function Snapshot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg"|Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory "$Name.jpeg")|Out-Null
}
function Enter-Managing([string]$MenuSnapshot='') {
    Open-Menu
    Assert-MenuEntry $EntryLabel
    Assert-NoLegacyLabel
    if($MenuSnapshot){Snapshot $MenuSnapshot}
    & devecocli ui click --device $Device --id shelfManage|Out-Null
    Wait-NodeText 'shelfSelectAll' $AllLabel
    try {Wait-NodeGone shelfManage 5}catch{Close-Menu}
    Assert-NoLegacyLabel
}
function Exit-ManagingByMenu([string]$SnapshotName='') {
    Open-Menu
    Assert-MenuEntry $DoneLabel
    Assert-NoLegacyLabel
    if($SnapshotName){Snapshot $SnapshotName}
    & devecocli ui click --device $Device --id shelfManage|Out-Null
    Wait-NodeGone shelfSelectAll
    try {Wait-NodeGone shelfManage 5}catch{Close-Menu}
    Assert-NoLegacyLabel
}
function Wait-ShelfRoot {
    $deadline=[DateTime]::UtcNow.AddSeconds(15)
    do {
        try {$folder=Get-UiNodes $Device|Where-Object id -like $FixtureFolderPattern|Select-Object -First 1;if($folder){return}}catch{}
    }while([DateTime]::UtcNow -lt $deadline)
    throw 'Shelf root did not show the sorting fixture folder.'
}
function Search-Fixture {
    if(-not (Get-UiNodes $Device|Where-Object id -eq shelfQuery)){& devecocli ui click --device $Device --id shelfSearch|Out-Null}
    & devecocli ui click --device $Device --id shelfQuery|Out-Null
    & devecocli ui text --device $Device $QueryLabel|Out-Null
}
try {
    Fixture prepareSortFixture
    Wait-UiNode $Device shelfMenu|Out-Null
    # Narrow the shelf to the sorting fixture so its folder card is laid out on screen.
    Search-Fixture
    # Shelf root: the renamed entry replaces the legacy wording and still enters management.
    Enter-Managing 'n39-shelf-menu'
    Snapshot 'n39-shelf-managing'
    # While managing, the shared menu entry reads the finished-state label and exits management.
    Exit-ManagingByMenu 'n39-managing-menu'
    # Back closes the menu without touching the restored normal label.
    Open-Menu
    Assert-MenuEntry $EntryLabel
    Close-Menu
    # Folder view shares the same menu builder and therefore the same labels.
    Wait-ShelfRoot
    Click-UiNode $Device (Get-UiNodes $Device|Where-Object id -like $FixtureFolderPattern|Select-Object -First 1)
    Wait-UiNode $Device shelfBack|Out-Null
    Enter-Managing 'n39-folder-menu'
    Exit-ManagingByMenu
    Click-UiNode $Device (Wait-UiNode $Device shelfBack)
    Wait-NodeGone shelfBack
    # Leaving a folder clears the query while search stays open; filter again for the fixture folder.
    Search-Fixture
    Wait-ShelfRoot
    Write-Output 'PASS: shelf menu entry reads the new unified label (not the legacy wording); managing reads the finished-state label; the entry toggles management both ways; shelf and folder share the unified label.'
} finally {Fixture cleanupSortFixture}

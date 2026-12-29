param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
if(-not (Test-Path -LiteralPath $ReportDirectory)){New-Item -ItemType Directory -Force -Path $ReportDirectory|Out-Null}
# Expected UI text is built from Unicode code points so this regression behaves the same
# whether a host decodes the script as UTF-8 or as the system ANSI code page.
function Join-CodePoints([int[]]$Codes) { return (-join ($Codes|ForEach-Object {[char]$_})) }
$QueryLabel='N51'
$SelectedOneLabel=Join-CodePoints @(0x5DF2,0x9009,0x0020,0x0031,0x0020,0x9879) # 1 item selected
$RenameTitleLabel=Join-CodePoints @(0x91CD,0x547D,0x540D,0x6587,0x4EF6,0x5939) # rename folder
$RenameButtonLabel=Join-CodePoints @(0x91CD,0x547D,0x540D)
$DeleteButtonLabel=Join-CodePoints @(0x5220,0x9664)
$DeleteTitleLabel=Join-CodePoints @(0x5220,0x9664,0x6587,0x4EF6,0x5939,0xFF1F) # delete folder?
$ConfirmLabel=Join-CodePoints @(0x79FB,0x9664,0x6587,0x4EF6,0x5939) # remove folder
$CancelLabel=Join-CodePoints @(0x53D6,0x6D88)
$SaveLabel=Join-CodePoints @(0x4FDD,0x5B58)
$KeepFilesLabel=Join-CodePoints @(0x539F,0x6587,0x4EF6,0x4ECD,0x4FDD,0x7559,0x5728,0x8BBE,0x5907,0x4E0A) # originals remain on device
$ForbiddenLocalDeleteLabel=Join-CodePoints @(0x5220,0x9664,0x672C,0x5730,0x6587,0x4EF6) # delete local files
$InvalidLongLabel=Join-CodePoints @(0x6587,0x4EF6,0x5939,0x540D,0x79F0,0x987B,0x4E3A,0x0020,0x0031,0xFF5E,0x0034,0x0030,0x0020,0x4E2A,0x5B57,0x7B26) # 1..40 characters
function Fixture([string]$Case) {
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    $result=(& hdc -t $Device shell aa test -b com.yueting.reader -m entry_test -s unittest OpenHarmonyTestRunner -s class "FolderUiFixture#$Case" -s timeout 30000 -w 50|Out-String)
    $result|Set-Content (Join-Path $ReportDirectory "$Case.log")
    if($result -notmatch 'Tests run: 1, Failure: 0, Error: 0, Pass: 1'){throw "Folder rename/delete fixture failed: $Case"}
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader|Out-Null
    Wait-UiNode $Device shelfMenu|Out-Null
}
function Snapshot([string]$Name) {
    & hdc -t $Device shell snapshot_display -f "/data/local/tmp/$Name.jpeg"|Out-Null
    & hdc -t $Device file recv "/data/local/tmp/$Name.jpeg" (Join-Path $ReportDirectory "$Name.jpeg")|Out-Null
}
function Get-ScreenTexts { return @(Get-UiNodes $Device|ForEach-Object {$_.text}|Where-Object {$_}) }
function Wait-NodeGone([string]$Id,[int]$Seconds=15) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {$node=Get-UiNodes $Device|Where-Object id -eq $Id|Select-Object -First 1;if(-not $node){return}}catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "UI target did not disappear: $Id"
}
function Wait-PatternNode([string]$Pattern,[int]$Seconds=15) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {$node=Get-UiNodes $Device|Where-Object {$_.id -like $Pattern}|Select-Object -First 1;if($node){return $node}}catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "UI target did not appear: $Pattern"
}
function Wait-PatternGone([string]$Pattern,[int]$Seconds=15) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {$node=Get-UiNodes $Device|Where-Object {$_.id -like $Pattern}|Select-Object -First 1;if(-not $node){return}}catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "UI target did not disappear: $Pattern"
}
function Wait-ScreenContains([string]$Expected,[int]$Seconds=10) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds);$last=''
    do {
        try {$texts=Get-ScreenTexts;$last=$texts -join '|';if(@($texts|Where-Object {$_.Contains($Expected)}).Count -gt 0){return}}catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Expected UI text not found: '$Expected'; screen texts were '$last'"
}
function Wait-ScreenGone([string]$Expected,[int]$Seconds=10) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {$texts=Get-ScreenTexts;if(@($texts|Where-Object {$_.Contains($Expected)}).Count -eq 0){return}}catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Expected UI text did not disappear: '$Expected'"
}
function Wait-TextNode([string]$Pattern,[string]$Expected,[int]$Seconds=10) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds);$last=''
    do {
        try {$node=Get-UiNodes $Device|Where-Object {$_.id -like $Pattern -and $_.text}|Select-Object -First 1;if($node){$last=$node.text;if($last -eq $Expected){return $node}}}catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "UI text did not become ready: $Pattern read '$last'; expected '$Expected'"
}
function Wait-InputText([string]$Id,[string]$Expected,[int]$Seconds=10) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds);$last=''
    do {
        try {$node=Get-UiNodes $Device|Where-Object id -eq $Id|Select-Object -First 1;if($node){$last=[string]$node.text;if($last -eq $Expected){return}}}catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Input '$Id' read '$last'; expected '$Expected'"
}
function Wait-DialogButton([string]$Text,[int]$Seconds=10) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $matches=@(Get-UiNodes $Device|Where-Object {$_.text -eq $Text})
            $node=$matches|Where-Object {$_.type -eq 'Button'}|Select-Object -First 1
            if(-not $node){$node=$matches|Where-Object {$_.type -match 'Button|Text'}|Select-Object -First 1}
            if($node){return $node}
        }catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Dialog button did not appear: $Text"
}
function Search-Fixture {
    if(-not (Get-UiNodes $Device|Where-Object id -eq shelfQuery)){& devecocli ui click --device $Device --id shelfSearch|Out-Null}
    & devecocli ui click --device $Device --id shelfQuery|Out-Null
    & devecocli ui text --device $Device $QueryLabel|Out-Null
    Wait-PatternNode 'book_folder:*'|Out-Null
}
function Get-OriginalTitle {
    $node=Get-UiNodes $Device|Where-Object {$_.id -like 'bookTitle_folder:*' -and $_.text}|Select-Object -First 1
    if(-not $node -or -not $node.text){throw 'Fixture folder title is not visible'}
    return [string]$node.text
}
function Enter-FolderManagement([string]$SnapshotName='') {
    $folder=Wait-PatternNode 'book_folder:*'
    & devecocli ui longclick --device $Device ([int](($folder.bounds[0]+$folder.bounds[2])/2)) ([int](($folder.bounds[1]+$folder.bounds[3])/2))|Out-Null
    Wait-UiNode $Device folderSelectionBar|Out-Null
    Wait-UiNode $Device folderRename|Out-Null
    Wait-UiNode $Device folderDelete|Out-Null
    Wait-ScreenContains $SelectedOneLabel
    if($SnapshotName){Snapshot $SnapshotName}
}
function Select-AllText {
    & hdc -t $Device shell uitest uiInput keyEvent 2072 2017|Out-Null
}
function Assert-DeleteCopy {
    Wait-ScreenContains $DeleteTitleLabel
    Wait-ScreenContains $KeepFilesLabel
    Wait-ScreenContains $ConfirmLabel
    $texts=Get-ScreenTexts
    $forbidden=@($texts|Where-Object {$_.Contains($ForbiddenLocalDeleteLabel)})
    if($forbidden.Count -gt 0){throw "Delete confirmation still mentions deleting local files: $($forbidden -join '|')"}
    $checks=@(Get-UiNodes $Device|Where-Object {$_.type -match 'Check|Toggle|Switch' -or $_.id -match 'check|localFile|deleteFile'})
    if($checks.Count -gt 0){throw "Delete confirmation contains a checkbox/toggle: $($checks.id -join '|')"}
}
try {
    Fixture prepareFolderRenameDeleteFixture
    Wait-UiNode $Device shelfMenu|Out-Null
    Search-Fixture
    $originalTitle=Get-OriginalTitle
    if($originalTitle.Contains('-R51')){throw "Fixture title was not reset: $originalTitle"}
    $newTitle=$originalTitle+'-R51'
    # Folder long press auto-selects exactly this folder and reveals the folder-only actions.
    Enter-FolderManagement 'n51-folder-managing'
    Wait-ScreenContains $RenameButtonLabel
    Wait-ScreenContains $DeleteButtonLabel
    # Rename validation: a 41-character name must be rejected before any preference is written.
    & devecocli ui click --device $Device --id folderRename|Out-Null
    Wait-UiNode $Device folderRenameInput|Out-Null
    Wait-ScreenContains $RenameTitleLabel
    & devecocli ui click --device $Device --id folderRenameInput|Out-Null
    Select-AllText
    & devecocli ui text --device $Device ('A'*41)|Out-Null
    Start-Sleep -Milliseconds 700
    Snapshot 'n51-rename-long-before-save'
    $longState = @(Get-UiNodes $Device | Where-Object { $_.id -match 'Rename|folderRename|Input' })
    Write-Output ("Rename long-name state: " + (($longState | ForEach-Object { $_.id + '=' + ($_.bounds -join ',') }) -join '; '))
    # The IME covers the bottom actions while typing; dismiss it before saving.
    & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
    Start-Sleep -Milliseconds 700
    Click-UiNode $Device (Wait-UiNode $Device folderRenameSave 8) | Out-Null
    $errorNode=Wait-UiNode $Device folderRenameError
    if(-not ([string]$errorNode.text).Contains($InvalidLongLabel)){throw "Long folder-name error read '$($errorNode.text)'"}
    Snapshot 'n51-folder-rename-validation'
    & devecocli ui click --device $Device --id folderRenameCancel|Out-Null
    Wait-NodeGone folderRenameInput
    Wait-UiNode $Device folderSelectionBar|Out-Null
    # Rename happy path; the original title is read from UI so no non-ASCII literal is needed here.
    & devecocli ui click --device $Device --id folderRename|Out-Null
    Wait-UiNode $Device folderRenameInput|Out-Null
    & devecocli ui click --device $Device --id folderRenameInput|Out-Null
    Select-AllText
    & devecocli ui text --device $Device $newTitle|Out-Null
    Wait-InputText folderRenameInput $newTitle
    & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
    Start-Sleep -Milliseconds 700
    Snapshot 'n51-folder-rename-sheet'
    Click-UiNode $Device (Wait-UiNode $Device folderRenameSave 8) | Out-Null
    Wait-NodeGone folderRenameInput
    Wait-TextNode 'bookTitle_folder:*' $newTitle|Out-Null
    Wait-UiNode $Device folderSelectionBar|Out-Null
    # Restart persistence and original-file preservation are checked by the fixture before deletion.
    Fixture verifyRenamedFolderAndOriginals
    Search-Fixture
    $persistedTitle=Get-OriginalTitle
    if($persistedTitle -ne $newTitle){throw "Renamed folder title did not survive restart: read '$persistedTitle'; expected '$newTitle'"}
    # Delete confirmation: folder-only removal, explicit preservation copy, no local-file checkbox; cancel first.
    Enter-FolderManagement
    & devecocli ui click --device $Device --id folderDelete|Out-Null
    Assert-DeleteCopy
    Snapshot 'n51-folder-delete-confirm'
    $cancel=Wait-DialogButton $CancelLabel
    Click-UiNode $Device $cancel|Out-Null
    Wait-ScreenGone $DeleteTitleLabel
    Wait-UiNode $Device folderSelectionBar|Out-Null
    Wait-TextNode 'bookTitle_folder:*' $newTitle|Out-Null
    if(@(Get-UiNodes $Device|Where-Object id -like 'book_folder:*').Count -eq 0){throw 'Cancel removed the folder entry'}
    & devecocli ui click --device $Device --id folderDelete|Out-Null
    Assert-DeleteCopy
    $confirm=Wait-DialogButton $ConfirmLabel
    Click-UiNode $Device $confirm|Out-Null
    Wait-PatternGone 'book_folder:*'
    Wait-NodeGone folderSelectionBar
    # The fixture queries the DB and filesystem after the UI has removed the shelf entry.
    Fixture verifyFolderDeletedOriginalsRemain
    Write-Output 'PASS: long-pressing a folder auto-selects it and shows rename/delete; rename validates length and survives restart; deleting a folder confirms shelf-only removal without a local-file checkbox; cancel keeps it; confirm removes the entry while all original files remain.'
} finally {Fixture cleanupFolderRenameDeleteFixture}

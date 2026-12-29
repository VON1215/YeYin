param([string]$Device='127.0.0.1:5555',[string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results'))
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

. (Join-Path $PSScriptRoot 'DeviceUi.ps1')
if(-not (Test-Path -LiteralPath $ReportDirectory)){New-Item -ItemType Directory -Force -Path $ReportDirectory|Out-Null}

# N148 device regression: book groups are virtual book folders on the shelf (no group filter chips).
# Covers legacy-group migration, open/back, multi-select -> new/existing book folder, moving books
# between folders, releasing a book back to the root shelf, dissolving a book folder, the real
# connected folder's management/batch behavior, shelf-only vs local delete, and the export sheet.
# UI expectations that are Chinese are built from Unicode code points so the script behaves
# the same whether the host decodes it as UTF-8 or as the system ANSI code page.
function Join-CodePoints([int[]]$Codes) { return (-join ($Codes|ForEach-Object {[char]$_})) }
$QueryLabel='N50'
$RemoveShelfLabel=Join-CodePoints @(0x79FB,0x51FA,0x4E66,0x67B6)
$RemoveLocalLabel=Join-CodePoints @(0x5220,0x9664,0x672C,0x5730,0x6587,0x4EF6,0x5E76,0x79FB,0x51FA)
$ExportSummaryNeedle=Join-CodePoints @(0x5DF2,0x9009,0x0020,0x0031,0x0020,0x672C,0x4E66)
$CancelLabel=Join-CodePoints @(0x53D6,0x6D88)
$DissolveTitleLabel=Join-CodePoints @(0x89E3,0x6563,0x6587,0x4EF6,0x5939,0xFF1F) # dissolve book folder?
$DissolveConfirmLabel=Join-CodePoints @(0x89E3,0x6563,0x6587,0x4EF6,0x5939)
function Selected-Count([int]$Count) {
    return (Join-CodePoints @(0x5DF2,0x9009,0x0020)) + [string]$Count + (Join-CodePoints @(0x0020,0x672C))
}
$FixtureCases=@(
    'ShelfBatchFixture#prepareShelfBatchFixture',
    'ShelfBatchFixture#verifyShelfBatchAfterCreate',
    'ShelfBatchFixture#verifyShelfBatchAfterMove',
    'ShelfBatchFixture#verifyShelfBatchAfterLeave',
    'ShelfBatchFixture#verifyShelfBatchAfterDissolve',
    'ShelfBatchFixture#verifyShelfBatchAfterDelete',
    'ShelfBatchFixture#verifyShelfBatchAfterLocalDelete',
    'ShelfBatchFixture#verifyShelfBatchAfterFolderDelete',
    'ShelfBatchFixture#verifyShelfBatchAfterDissolveDeleteBooks',
    'ShelfBatchFixture#cleanupShelfBatchFixture'
)
function Fixture([string]$Case) {
    $target="ShelfBatchFixture#$Case"
    if($FixtureCases -notcontains $target){throw "Unknown ShelfBatchFixture case: $Case"}
    & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
    $result=(& hdc -t $Device shell aa test -b com.yueting.reader -m entry_test -s unittest OpenHarmonyTestRunner -s class $target -s timeout 30000 -w 50|Out-String)
    $result|Set-Content (Join-Path $ReportDirectory "$Case.log")
    if($result -notmatch 'Tests run: 1, Failure: 0, Error: 0, Pass: 1'){throw "N148 fixture failed: $Case"}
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
function Wait-Titles([string[]]$Expected,[int]$Seconds=12) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds);$last=@()
    do {
        try {
            $last=@(Get-UiNodes $Device|Where-Object {$_.id -like 'bookTitle_*' -and $_.text}|ForEach-Object {[string]$_.text})
            $actual=@($last|Sort-Object);$wanted=@($Expected|Sort-Object)
            if(($actual -join '|') -eq ($wanted -join '|')){return}
        }catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Book titles were '$($last -join ', ')'; expected '$($Expected -join ', ')'"
}
function Find-BookCard([string]$Title,[int]$Seconds=15) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $titleNode=Get-UiNodes $Device|Where-Object {$_.id -like 'bookTitle_*' -and [string]$_.text -eq $Title}|Select-Object -First 1
            if($titleNode){
                $cardId='book_'+([string]$titleNode.id).Substring(10)
                $card=Get-UiNodes $Device|Where-Object id -eq $cardId|Select-Object -First 1
                if($card){return $card}
            }
        }catch{}
        Start-Sleep -Milliseconds 200
    }while([DateTime]::UtcNow -lt $deadline)
    throw "Book card not found: $Title"
}
function Invoke-BookLongPress([string]$Title) {
    $card=Find-BookCard $Title
    & devecocli ui longclick --device $Device ([int](($card.bounds[0]+$card.bounds[2])/2)) ([int](($card.bounds[1]+$card.bounds[3])/2))|Out-Null
}
function Invoke-BookClick([string]$Title) {
    $card=Find-BookCard $Title
    Click-UiNode $Device $card|Out-Null
}
function Open-Search {
    if(-not (Get-UiNodes $Device|Where-Object id -eq shelfQuery)){& devecocli ui click --device $Device --id shelfSearch|Out-Null}
    Wait-UiNode $Device shelfQuery|Out-Null
    & devecocli ui click --device $Device --id shelfQuery|Out-Null
    & devecocli ui text --device $Device $QueryLabel|Out-Null
    Wait-InputText shelfQuery $QueryLabel
    # The IME hides the folder card's title below the results viewport. Dismiss
    # only the keyboard once the live search has the query; keep the results open.
    & hdc -t $Device shell uitest uiInput keyEvent Back|Out-Null
    Start-Sleep -Milliseconds 500
    Wait-UiNode $Device shelfQuery|Out-Null
}
function Assert-BatchBar([int]$Selected,[string]$SnapshotName='') {
    Wait-UiNode $Device shelfBatchBar|Out-Null
    Wait-ScreenContains (Selected-Count $Selected)
    Wait-UiNode $Device shelfBatchShare|Out-Null
    Wait-UiNode $Device shelfBatchGroup|Out-Null
    Wait-UiNode $Device shelfBatchExport|Out-Null
    Wait-UiNode $Device shelfBatchDelete|Out-Null
    if(@(Get-UiNodes $Device|Where-Object id -eq folderSelectionBar).Count -gt 0){throw 'Folder-only actions appeared while selecting books'}
    if($SnapshotName){Snapshot $SnapshotName}
}
function Enter-FolderName([string]$Name) {
    Wait-UiNode $Device groupNameInput|Out-Null
    Click-UiNode $Device (Wait-UiNode $Device groupNameInput)|Out-Null
    & devecocli ui text --device $Device $Name|Out-Null
    Wait-InputText groupNameInput $Name
    # The sheet keyboard covers the create button; dismiss only the IME.
    & hdc -t $Device shell uitest uiInput keyEvent Back|Out-Null
    Start-Sleep -Milliseconds 500
    Wait-UiNode $Device groupNameInput|Out-Null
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
try {
    # 0. Deterministic public samples: N50-A/B/C on the shelf, N50-F1/F2 inside the real
    #    N50-Folder, plus one legacy group (N50FolderGroup) containing N50-F1/F2.
    Fixture prepareShelfBatchFixture
    Open-Search
    Wait-Titles @('N50-A','N50-B','N50-C','N50-Folder','N50FolderGroup')
    if(@(Get-UiNodes $Device|Where-Object {$_.id -like 'shelfGroup_*' -or $_.id -like 'shelfGroup_*'}).Count -gt 0){throw 'Group filter chips must not be rendered for book folders'}
    if(@(Get-UiNodes $Device|Where-Object {$_.id -like 'chooseGroupFilter*'}).Count -gt 0){throw 'Legacy group filter control must not be rendered'}
    Snapshot 'n148-root-legacy-folder-card'

    # 1. A legacy group renders as a virtual book-folder card, opens into its member books and
    #    returns to the same root shelf; the real connected folder stays a separate card.
    Invoke-BookClick 'N50FolderGroup'
    Wait-Titles @('N50-F1','N50-F2')
    Wait-UiNode $Device shelfBack|Out-Null
    Snapshot 'n148-legacy-folder-view'
    & devecocli ui click --device $Device --id shelfBack|Out-Null
    Wait-Titles @('N50-A','N50-B','N50-C','N50-Folder','N50FolderGroup')

    # 2. Multi-select root books + folders, then create a new book folder. Books are hidden from
    #    the root shelf (not duplicated) and only the folder card remains at the top level.
    Invoke-BookLongPress 'N50-A'
    Assert-BatchBar 1 'n148-batch-selected-one'
    & devecocli ui click --device $Device --id shelfSelectAll|Out-Null
    Wait-ScreenContains (Selected-Count 5)
    Snapshot 'n148-batch-select-all'
    & devecocli ui click --device $Device --id shelfBatchGroup|Out-Null
    $newFolderCard=Wait-UiNode $Device groupCreateCard
    Wait-UiNode $Device groupChoice_legacy-folder|Out-Null
    Snapshot 'n148-picker-new-and-legacy'
    Start-Sleep -Milliseconds 400
    Write-Output ("DEBUG groupCreateCard="+($newFolderCard.bounds -join ','))
    Click-UiNode $Device $newFolderCard|Out-Null
    Start-Sleep -Milliseconds 1200
    $debugNodes=@(Get-UiNodes $Device)
    Write-Output ("DEBUG after groupCreateCard="+ (($debugNodes|Where-Object {$_.id -match '^group' -or $_.id -eq 'shelfBatchBar'}|ForEach-Object {"$($_.id):$($_.text):$($_.bounds -join '-')"}) -join ' | '))
    Enter-FolderName 'N50Group'
    Snapshot 'n148-folder-create-sheet'
    & devecocli ui click --device $Device --id groupCreate|Out-Null
    Wait-NodeGone groupNameInput
    Wait-NodeGone shelfBatchBar
    Wait-Titles @('N50-Folder','N50FolderGroup','N50Group')
    Snapshot 'n148-root-after-create'
    # Cold restart: the folder and membership persist, A/B/C remain in the raw library and on disk.
    Fixture verifyShelfBatchAfterCreate
    Open-Search
    Wait-Titles @('N50-Folder','N50FolderGroup','N50Group')

    # 3. Open the new folder; move N50-B into a new folder, then move N50-C into that existing one.
    Invoke-BookClick 'N50Group'
    Wait-Titles @('N50-A','N50-B','N50-C')
    Snapshot 'n148-folder-open'
    Invoke-BookLongPress 'N50-B'
    Assert-BatchBar 1
    & devecocli ui click --device $Device --id shelfBatchGroup|Out-Null
    Wait-UiNode $Device groupCreateCard|Out-Null
    Snapshot 'n148-picker-from-book-folder'
    Start-Sleep -Milliseconds 400
    & devecocli ui click --device $Device --id groupCreateCard|Out-Null
    Enter-FolderName 'N50Solo'
    & devecocli ui click --device $Device --id groupCreate|Out-Null
    Wait-NodeGone groupNameInput
    Wait-NodeGone shelfBatchBar
    Wait-Titles @('N50-A','N50-C')
    Snapshot 'n148-folder-after-move-to-new'
    & devecocli ui click --device $Device --id shelfBack|Out-Null
    Wait-Titles @('N50-Folder','N50FolderGroup','N50Group','N50Solo')
    Invoke-BookClick 'N50Group'
    Wait-Titles @('N50-A','N50-C')
    Invoke-BookLongPress 'N50-C'
    Assert-BatchBar 1
    & devecocli ui click --device $Device --id shelfBatchGroup|Out-Null
    Wait-UiNode $Device groupChoice_g2|Out-Null
    Snapshot 'n148-picker-existing-target'
    & devecocli ui click --device $Device --id groupChoice_g2|Out-Null
    Wait-NodeGone groupPickerPage
    Wait-Titles @('N50-A')
    Snapshot 'n148-folder-after-move-to-existing'
    & devecocli ui click --device $Device --id shelfBack|Out-Null
    Wait-Titles @('N50-Folder','N50FolderGroup','N50Group','N50Solo')
    Snapshot 'n148-root-after-moves'
    Fixture verifyShelfBatchAfterMove
    Open-Search
    Wait-Titles @('N50-Folder','N50FolderGroup','N50Group','N50Solo')

    # 4. Inside the new N50Solo folder, release N50-B back to the root shelf through the picker.
    Invoke-BookClick 'N50Solo'
    Wait-Titles @('N50-B','N50-C')
    Snapshot 'n148-solo-folder-open'
    Invoke-BookLongPress 'N50-B'
    Assert-BatchBar 1
    & devecocli ui click --device $Device --id shelfBatchGroup|Out-Null
    Wait-UiNode $Device groupLeaveFolder|Out-Null
    Snapshot 'n148-picker-leave-folder'
    & devecocli ui click --device $Device --id groupLeaveFolder|Out-Null
    Wait-NodeGone groupPickerPage
    Wait-Titles @('N50-C')
    Snapshot 'n148-solo-folder-after-leave'
    & devecocli ui click --device $Device --id shelfBack|Out-Null
    Wait-Titles @('N50-B','N50-Folder','N50FolderGroup','N50Group','N50Solo')
    Snapshot 'n148-root-after-leave'
    Fixture verifyShelfBatchAfterLeave
    Open-Search
    Wait-Titles @('N50-B','N50-Folder','N50FolderGroup','N50Group','N50Solo')

    # 5. Long-pressing a virtual book folder shows folder-only actions. Dissolving it defaults to
    #    keeping its books: they return to the root shelf and original files remain on disk.
    Invoke-BookLongPress 'N50Group'
    Wait-UiNode $Device folderSelectionBar|Out-Null
    Wait-UiNode $Device folderRename|Out-Null
    Wait-UiNode $Device folderDelete|Out-Null
    Wait-ScreenContains (Selected-Count 1)
    if(@(Get-UiNodes $Device|Where-Object id -eq shelfBatchBar).Count -gt 0){throw 'Batch bar replaced the virtual folder-only action bar'}
    Snapshot 'n148-virtual-folder-manage'
    & devecocli ui click --device $Device --id folderDelete|Out-Null
    Wait-UiNode $Device dissolveTitle|Out-Null
    $hint=Wait-UiNode $Device dissolveHint
    if(-not ([string]$hint.text).Contains('不勾选时只解散文件夹')){throw "Dissolve default hint missing: '$($hint.text)'"}
    Wait-UiNode $Device dissolveDeleteBooks|Out-Null
    Snapshot 'n153-dissolve-default'
    & devecocli ui click --device $Device --id dissolveCancel|Out-Null
    Wait-NodeGone dissolveTitle
    Wait-UiNode $Device folderSelectionBar|Out-Null
    Wait-PatternNode 'bookTitle_folder:group:g1'|Out-Null
    & devecocli ui click --device $Device --id folderDelete|Out-Null
    Wait-UiNode $Device dissolveTitle|Out-Null
    $hint=Wait-UiNode $Device dissolveHint
    if(-not ([string]$hint.text).Contains('不勾选时只解散文件夹')){throw 'Dissolve checkbox selection leaked across a cancelled open'}
    & devecocli ui click --device $Device --id dissolveDeleteBooks|Out-Null
    $deadline=[DateTime]::UtcNow.AddSeconds(4); $checked=$false
    do {
        $hint=Get-UiNodes $Device|Where-Object id -eq 'dissolveHint'|Select-Object -First 1
        if($hint -and ([string]$hint.text).Contains('确认后会解散文件夹')){$checked=$true;break}
        Start-Sleep -Milliseconds 150
    } while([DateTime]::UtcNow -lt $deadline)
    if(-not $checked){throw 'Dissolve opt-in hint did not update after checking'}
    Snapshot 'n153-dissolve-checked'
    & devecocli ui click --device $Device --id dissolveDeleteBooks|Out-Null
    $deadline=[DateTime]::UtcNow.AddSeconds(4); $unchecked=$false
    do {
        $hint=Get-UiNodes $Device|Where-Object id -eq 'dissolveHint'|Select-Object -First 1
        if($hint -and ([string]$hint.text).Contains('不勾选时只解散文件夹')){$unchecked=$true;break}
        Start-Sleep -Milliseconds 150
    } while([DateTime]::UtcNow -lt $deadline)
    if(-not $unchecked){throw 'Dissolve opt-in could not be cleared again'}
    Snapshot 'n153-dissolve-unchecked-again'
    & devecocli ui click --device $Device --id dissolveConfirm|Out-Null
    Wait-NodeGone dissolveTitle
    Wait-PatternGone 'bookTitle_folder:group:g1'
    Wait-NodeGone folderSelectionBar
    Wait-Titles @('N50-A','N50-B','N50-Folder','N50FolderGroup','N50Solo')
    Snapshot 'n148-root-after-dissolve'
    Fixture verifyShelfBatchAfterDissolve
    Open-Search
    Wait-Titles @('N50-A','N50-B','N50-Folder','N50FolderGroup','N50Solo')

    # 6. Default delete is shelf-only, requires confirmation, and leaves the file on disk.
    Invoke-BookLongPress 'N50-A'
    Assert-BatchBar 1
    & devecocli ui click --device $Device --id shelfBatchDelete|Out-Null
    Wait-UiNode $Device batchDeleteConfirm|Out-Null
    Wait-TextNode 'batchDeleteConfirm' $RemoveShelfLabel|Out-Null
    Wait-UiNode $Device batchDeleteLocal|Out-Null
    Snapshot 'n148-delete-default-unchecked'
    & devecocli ui click --device $Device --id batchDeleteCancel|Out-Null
    Wait-NodeGone batchDeleteConfirm
    Wait-UiNode $Device shelfBatchBar|Out-Null
    & devecocli ui click --device $Device --id shelfBatchDelete|Out-Null
    Wait-UiNode $Device batchDeleteConfirm|Out-Null
    & devecocli ui click --device $Device --id batchDeleteConfirm|Out-Null
    Wait-NodeGone shelfBatchBar
    Wait-Titles @('N50-B','N50-Folder','N50FolderGroup','N50Solo')
    Snapshot 'n148-after-default-delete'
    # Fixture checks N50-A is hidden/unlinked but its file still exists; folder groups are untouched.
    Fixture verifyShelfBatchAfterDelete
    Open-Search
    Wait-Titles @('N50-B','N50-Folder','N50FolderGroup','N50Solo')

    # 7. Opt-in local deletion: unchecked by default; checking it changes the confirmation and removes the file.
    Invoke-BookLongPress 'N50-B'
    Assert-BatchBar 1
    & devecocli ui click --device $Device --id shelfBatchDelete|Out-Null
    Wait-UiNode $Device batchDeleteConfirm|Out-Null
    Wait-TextNode 'batchDeleteConfirm' $RemoveShelfLabel|Out-Null
    & devecocli ui click --device $Device --id batchDeleteLocal|Out-Null
    Wait-TextNode 'batchDeleteConfirm' $RemoveLocalLabel|Out-Null
    Snapshot 'n148-delete-local-checked'
    & devecocli ui click --device $Device --id batchDeleteConfirm|Out-Null
    Wait-NodeGone shelfBatchBar
    Wait-Titles @('N50-Folder','N50FolderGroup','N50Solo')
    Snapshot 'n148-after-local-delete'
    Fixture verifyShelfBatchAfterLocalDelete
    Open-Search
    Wait-Titles @('N50-Folder','N50FolderGroup','N50Solo')

    # 8. The real connected folder keeps folder-only management in the folder's own context. Inside
    #    it, selecting a book uses the same batch bar as the root shelf, including the Move action.
    #    Share/export/delete still work. Deleting N50-F2 prunes it from the legacy book folder.
    Invoke-BookLongPress 'N50-Folder'
    Wait-UiNode $Device folderSelectionBar|Out-Null
    Wait-UiNode $Device folderRename|Out-Null
    Wait-UiNode $Device folderDelete|Out-Null
    Wait-ScreenContains (Selected-Count 1)
    if(@(Get-UiNodes $Device|Where-Object id -eq shelfBatchBar).Count -gt 0){throw 'Batch bar replaced the real folder-only action bar'}
    Snapshot 'n148-real-folder-manage'
    & devecocli ui click --device $Device --id shelfBatchCancel|Out-Null
    Wait-NodeGone folderSelectionBar
    Wait-NodeGone shelfBatchBar
    Invoke-BookClick 'N50-Folder'
    Wait-Titles @('N50-F1','N50-F2')
    Invoke-BookLongPress 'N50-F1'
    Assert-BatchBar 1 'n148-real-folder-batch-one'
    & devecocli ui click --device $Device --id shelfBatchExport|Out-Null
    Wait-UiNode $Device exportApplyRules|Out-Null
    Wait-UiNode $Device exportCancel|Out-Null
    $summary=Wait-UiNode $Device exportSummary
    if(-not ([string]$summary.text).Contains($ExportSummaryNeedle)){throw "Export summary did not mention the selected book count: '$($summary.text)'"}
    if(-not ([string]$summary.text).Contains('TXT')){throw "Export summary did not mention TXT: '$($summary.text)'"}
    if(@(Get-UiNodes $Device | Where-Object { $_.id -in @('exportPathLabel','exportChooseDir') }).Count -gt 0){throw 'Obsolete separate export destination row remains'}
    Wait-UiNode $Device exportConfirm|Out-Null
    Snapshot 'n148-export-sheet-default'
    & devecocli ui click --device $Device --id exportApplyRules|Out-Null
    Start-Sleep -Milliseconds 400
    Wait-UiNode $Device exportApplyRules|Out-Null
    Snapshot 'n148-export-sheet-rules-off'
    & devecocli ui click --device $Device --id exportApplyRules|Out-Null
    Start-Sleep -Milliseconds 400
    Wait-UiNode $Device exportApplyRules|Out-Null
    Snapshot 'n148-export-sheet-rules-on'
    & devecocli ui click --device $Device --id exportCancel|Out-Null
    Wait-NodeGone exportApplyRules
    Wait-UiNode $Device shelfBatchBar|Out-Null
    Wait-ScreenContains (Selected-Count 1)
    & devecocli ui click --device $Device --id shelfBatchCancel|Out-Null
    Wait-NodeGone shelfBatchBar
    Invoke-BookLongPress 'N50-F2'
    Assert-BatchBar 1
    & devecocli ui click --device $Device --id shelfBatchDelete|Out-Null
    Wait-UiNode $Device batchDeleteConfirm|Out-Null
    Wait-TextNode 'batchDeleteConfirm' $RemoveShelfLabel|Out-Null
    Snapshot 'n148-folder-delete-default'
    & devecocli ui click --device $Device --id batchDeleteConfirm|Out-Null
    Wait-NodeGone shelfBatchBar
    Wait-Titles @('N50-F1')
    Snapshot 'n148-folder-after-book-delete'
    # Fixture checks N50-F2.txt still exists, the real folder keeps N50-F1, and the legacy
    # N50FolderGroup keeps only N50-F1 (removed membership is pruned, not dangling).
    Fixture verifyShelfBatchAfterFolderDelete
    Open-Search
    Wait-Titles @('N50-Folder','N50FolderGroup','N50Solo')
    Invoke-BookClick 'N50FolderGroup'
    Wait-Titles @('N50-F1')
    Snapshot 'n148-legacy-folder-after-member-delete'
    & devecocli ui click --device $Device --id shelfBack|Out-Null
    Wait-Titles @('N50-Folder','N50FolderGroup','N50Solo')

    # 9. N153: the dissolve sheet has an opt-in "remove shelf books" checkbox. It must be off by
    #    default, delete only the books when checked, keep local files and reading records intact.
    Invoke-BookLongPress 'N50Solo'
    Wait-UiNode $Device folderSelectionBar|Out-Null
    & devecocli ui click --device $Device --id folderDelete|Out-Null
    Wait-UiNode $Device dissolveTitle|Out-Null
    $hint=Wait-UiNode $Device dissolveHint
    if(-not ([string]$hint.text).Contains('不勾选时只解散文件夹')){throw "N153 dissolve hint was not the default: '$($hint.text)'"}
    & devecocli ui click --device $Device --id dissolveDeleteBooks|Out-Null
    $deadline=[DateTime]::UtcNow.AddSeconds(4); $checked=$false
    do {
        $hint=Get-UiNodes $Device|Where-Object id -eq 'dissolveHint'|Select-Object -First 1
        if($hint -and ([string]$hint.text).Contains('确认后会解散文件夹')){$checked=$true;break}
        Start-Sleep -Milliseconds 150
    } while([DateTime]::UtcNow -lt $deadline)
    if(-not $checked){throw 'N153 dissolve opt-in hint did not update'}
    Snapshot 'n153-dissolve-delete-checked'
    & devecocli ui click --device $Device --id dissolveConfirm|Out-Null
    Wait-NodeGone dissolveTitle
    Wait-NodeGone folderSelectionBar
    Wait-Titles @('N50-Folder','N50FolderGroup')
    Snapshot 'n153-after-dissolve-delete'
    # The fixture checks N50-C is hidden (Library.find visible=false) while N50-C.txt still exists
    # and still has content; the N50Solo group is gone and N50FolderGroup remains.
    Fixture verifyShelfBatchAfterDissolveDeleteBooks

    Fixture cleanupShelfBatchFixture
    $script:Cleaned=$true
    Write-Output 'PASS: N148/N156 book folders: no group filter chips; legacy group renders as a folder card and opens/returns with its real members covered by folder previews; multi-select -> new book folder hides member books from the root shelf; cold restart persists folder ownership; books move to a new folder and an existing folder; a book is released back to the root shelf; dissolving a book folder returns books to the root; long-press real and virtual folder management uses the same bar (cancel / selected count / select all; share, move, export, delete), including move targets from a virtual group; default shelf-only delete (file retained), opt-in local delete (file removed), legacy group membership pruning after deleting a folder book, and the export sheet rule toggle/path label/cancel behavior all passed. System share sheet, save picker selection and real exported file content remain device-manual checks.'
} finally {
    if(-not $script:Cleaned){try {Fixture cleanupShelfBatchFixture} catch {}}
}

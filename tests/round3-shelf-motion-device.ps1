param(
  [Parameter(Mandatory=$true)][ValidatePattern('^[a-fA-F0-9]{32,64}$')][string]$OriginalEpubFixtureId,
  [Parameter(Mandatory=$true)][ValidatePattern('^[a-fA-F0-9]{32,64}$')][string]$OriginalTxtFixtureId,
  [ValidatePattern('^(127\.0\.0\.1|localhost):\d+$')][string]$Device='127.0.0.1:5555',
  [switch]$ConfirmedIsolatedFixtureEmulator,
  [switch]$FolderOnly,
  [switch]$FolderBottomOnly
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

# Existing ORIGINAL fixture books only. Only numeric color samples are retained.
# Without explicit isolation confirmation, the script only opens/closes existing UI.
. (Join-Path $PSScriptRoot 'Round3DeviceUi.ps1')
if($OriginalEpubFixtureId -eq $OriginalTxtFixtureId){throw 'Two distinct original fixture IDs are required.'}
if($FolderBottomOnly){$FolderOnly=$true}
if($FolderOnly -and -not $ConfirmedIsolatedFixtureEmulator){throw 'FolderOnly requires explicit isolation confirmation.'}
$modes=@('title','title-desc','recent','imported')
$epubId='book_'+$OriginalEpubFixtureId
$txtId='book_'+$OriginalTxtFixtureId
$ownGroupName='R3UI-'+[guid]::NewGuid().ToString('N').Substring(0,10)
$ownGroupId=''
$creationAttempted=$false
$rootInitialMode=''
$rootChanged=$false
$insideOwnGroup=$false
$groupInitialMode=''
$groupChanged=$false

function Node([string]$Id){Get-UiNodes $Device|Where-Object id -eq $Id|Select-Object -First 1}
function Click([string]$Id){Click-UiNode $Device (Wait-UiNode $Device $Id)|Out-Null}
function Back {& hdc -t $Device shell uitest uiInput keyEvent Back|Out-Null}
function Wait-Gone([string]$Id,[int]$Seconds=15){
  $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
  do {
    if(-not (Node $Id)){return}
    Start-Sleep -Milliseconds 100
  }while([DateTime]::UtcNow -lt $deadline)
  throw "UI target stayed visible: $Id"
}
function Wait-FixturePair {
  Wait-UiNode $Device $epubId|Out-Null
  Wait-UiNode $Device $txtId|Out-Null
}
function Read-FixtureOrder {
  # Only read bounds of the two exact IDs; never inspect surrounding book names.
  $rows=@(Get-UiNodes $Device|Where-Object {$_.id -eq $epubId -or $_.id -eq $txtId})
  if($rows.Count -ne 2){return ''}
  return (($rows|Sort-Object @{Expression={$_.bounds[1]}},@{Expression={$_.bounds[0]}}|ForEach-Object {
    if($_.id -eq $epubId){'epub'}else{'txt'}
  }) -join '|')
}
function Wait-Order([string]$Expected,[int]$Seconds=12){
  $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
  do{if((Read-FixtureOrder) -eq $Expected){return};Start-Sleep -Milliseconds 150}while([DateTime]::UtcNow -lt $deadline)
  throw 'The two original fixture cards did not reach their expected relative order.'
}
function Reverse-Order([string]$Order){
  if($Order -eq 'epub|txt'){return 'txt|epub'}
  if($Order -eq 'txt|epub'){return 'epub|txt'}
  throw 'Both original fixture cards must be visible together.'
}
function Open-Sort([bool]$Folder){
  if(Node shelfSort_title){return}
  if($Folder){Click folderSort}
  else{Click shelfMenu;Click shelfSort}
  foreach($mode in $modes){Wait-UiNode $Device ('shelfSort_'+$mode)|Out-Null}
}
function Read-SortMode {
  $selected=@(Get-UiNodes $Device|Where-Object {
    $_.id -in @($modes|ForEach-Object {'shelfSort_'+$_}) -and
    (([string]$_.text).StartsWith([string][char]0x2713) -or ([string]$_.text) -match '^\\u2713' -or $_.selected -eq 'true' -or $_.checked -eq 'true')
  })
  if($selected.Count -ne 1){throw 'Cannot identify original sort selection safely; no preference change allowed.'}
  return $selected[0].id.Substring('shelfSort_'.Length)
}
function Close-Sort {
  if(Node shelfSort_title){Back;Wait-Gone shelfSort_title}
}
function Choose-Sort([bool]$Folder,[string]$Mode){
  if($Mode -notin $modes){throw 'Unsupported sort mode.'}
  Open-Sort $Folder
  Click ('shelfSort_'+$Mode)
  Wait-Gone shelfSort_title
  Start-Sleep -Milliseconds 350
}
function Search-Text([string]$Query){
  if(-not (Node shelfQuery)){Click shelfSearch}
  Click shelfQuery
  & devecocli ui text --device $Device $Query|Out-Null
  Start-Sleep -Milliseconds 350
}
function Close-Search {
  if(Node shelfQuery){Click shelfSearch;Wait-Gone shelfQuery}
}
function Find-Own-Folder {
  # Search with our unique test-only name first; then match that exact name
  # AND the virtual-folder ID prefix, never use a wildcard as a click target.
  $titleNode=Get-UiNodes $Device|Where-Object {
    $_.id -like 'bookTitle_folder:group:*' -and $_.text -eq $ownGroupName
  }|Select-Object -First 1
  if(-not $titleNode){return ''}
  return 'book_'+$titleNode.id.Substring('bookTitle_'.Length)
}
function Wait-Own-Folder([int]$Seconds=15){
  $deadline=[Datetime]::UtcNow.AddSeconds($Seconds)
  do{$found=Find-Own-Folder;if($found){return $found};Start-Sleep -Milliseconds 120}while([DateTime]::UtcNow -lt $deadline)
  throw 'The test-created folder could not be located by the exact unique name.'
}
function Long-Click([string]$Id){
  $node=Wait-UiNode $Device $Id
  & devecocli ui longclick --device $Device ([int](($node.bounds[0]+$node.bounds[2])/2)) ([int](($node.bounds[1]+$node.bounds[3])/2))|Out-Null
}
function Assert-SelectedCount([int]$Expected){
  $node=Wait-UiNode $Device shelfBatchCount
  if(([string]$node.text) -notmatch ("(^|\D)"+$Expected+"(\D|$)")){throw "Selection count is not the intended $Expected fixture item(s)."}
}
function Ensure-Root {
  Close-Sort
  if(Node groupCreateConfirm){Back;if(Node groupCreateConfirm){Back}}
  if(Node groupCancel){Click groupCancel}
  if(Node shelfBatchCancel){Click shelfBatchCancel}
  if(Node shelfBack){Start-Sleep -Milliseconds 350;Click shelfBack;Wait-Gone shelfBack}
  Wait-UiNode $Device shelfSearch|Out-Null
}
function Open-Own-Group {
  if(-not $script:ownGroupId){throw 'Exact own fixture folder ID was not established.'}
  $sw=[Diagnostics.Stopwatch]::StartNew()
  # Use the exact title's live bounds, not the card midpoint (which may be
  # an empty mini-cover cell). During focused search, an initial tap can
  # dismiss the IME. If still on the same root result, retry that title once.
  $titleId='bookTitle_'+$script:ownGroupId.Substring('book_'.Length)
  Click $titleId
  try {
    Wait-UiNode $Device folderSort 4|Out-Null
  } catch {
    if(Node shelfBack){throw 'Folder navigation reached its page but the folder sort button was absent.'}
    if(-not (Node shelfSearch) -or (Find-Own-Folder) -ne $script:ownGroupId){throw 'Folder result no longer matched the exact owned test group.'}
    Write-Host 'R3-3 observation: first searched-result title tap did not enter folder; retrying fresh title coordinates.'
    Click $titleId
    Wait-UiNode $Device folderSort|Out-Null
  }
  $script:insideOwnGroup=$true
  Wait-FixturePair
  $sw.Stop(); Start-Sleep -Milliseconds 350
  return [int]$sw.ElapsedMilliseconds
}
function Close-Own-Group {
  $sw=[Diagnostics.Stopwatch]::StartNew()
  Click shelfBack
  Wait-Gone shelfBack
  Wait-UiNode $Device shelfSearch|Out-Null
  Wait-UiNode $Device $script:ownGroupId|Out-Null
  $script:insideOwnGroup=$false
  $sw.Stop(); Start-Sleep -Milliseconds 350
  return [int]$sw.ElapsedMilliseconds
}
function Check-BottomPaint([string]$Phase) {
  Add-Type -AssemblyName System.Drawing
  $screen='/data/local/tmp/'+$ownGroupName+'-bottom.jpeg'
  $local=Join-Path ([IO.Path]::GetTempPath()) ($ownGroupName+'-bottom.jpeg')
  $folder=$Phase -eq 'open-folder'
  $frame=if($folder){Wait-UiNode $Device folderOverlayFrame}else{Wait-UiNode $Device rootShelfLayer}
  try {
    & hdc -t $Device shell snapshot_display -f $screen|Out-Null
    & hdc -t $Device file recv $screen $local|Out-Null
    $bitmap=[Drawing.Bitmap]::new($local)
    try {
      $edge=[int]$frame.bounds[3]
      if($edge -lt 30 -or [Math]::Abs($edge-$bitmap.Height) -gt 3){
        throw "$Phase frame bottom=$edge did not reach physical screen height=$($bitmap.Height)"
      }
      $scrollIds=if($folder){@('folderShelfGrid','folderShelfList')}else{@('rootShelfGrid','rootShelfList')}
      $grid=Get-UiNodes $Device | Where-Object id -in $scrollIds | Select-Object -First 1
      if(!$grid){throw "$Phase scroll viewport missing"}
      if($folder -and [Math]::Abs($grid.bounds[3]-$bitmap.Height) -gt 3) {
        throw 'Folder scroll viewport did not reach physical screen bottom'
      }
      $comparisonY=[Math]::Min($edge-24,$grid.bounds[3]-24)
      foreach($x in @(12,($bitmap.Width-13))){
        $reference=$bitmap.GetPixel($x,$comparisonY)
        $maxDifference=0
        foreach($y in ($comparisonY..($bitmap.Height-1))){
          $pixel=$bitmap.GetPixel($x,$y)
          $difference=[Math]::Max([Math]::Abs([int]$reference.R-$pixel.R),[Math]::Max([Math]::Abs([int]$reference.G-$pixel.G),[Math]::Abs([int]$reference.B-$pixel.B)))
          $maxDifference=[Math]::Max($maxDifference,$difference)
        }
        Write-Host "$Phase frame bottom=$edge scroll bottom=$($grid.bounds[3]) screen height=$($bitmap.Height) x=$x maximum channel difference=$maxDifference"
        if($maxDifference -gt 10){throw "Visible color break between $Phase surface and physical screen edge"}
      }
    } finally {$bitmap.Dispose()}
  } finally {
    if(Test-Path -LiteralPath $local){Remove-Item -LiteralPath $local}
    & hdc -t $Device shell rm $screen|Out-Null
  }
  Write-Host "PASS $Phase colors continue to both physical lower corners"
}
function Restore-RootMode {
  if(-not $script:rootChanged){return}
  Ensure-Root
  Close-Search
  Choose-Sort $false $script:rootInitialMode
  Open-Sort $false
  if((Read-SortMode) -ne $script:rootInitialMode){throw 'Failed to restore original root sort mode.'}
  Close-Sort
  $script:rootChanged=$false
}
function Cleanup-Own-Group {
  if(-not $script:creationAttempted){return}
  Ensure-Root
  Close-Search
  Search-Text $ownGroupName
  $found=Find-Own-Folder
  if(-not $found){
    # No exact test folder after its attempted creation; both books must still
    # return to the root before we can regard it as already absent.
    Close-Search
    Wait-FixturePair
    return
  }
  if($script:ownGroupId -and $found -ne $script:ownGroupId){throw 'Unique group identity changed; will not dissolve any other folder.'}
  $script:ownGroupId=$found
  if($script:groupChanged){
    Open-Own-Group|Out-Null
    Choose-Sort $true $script:groupInitialMode
    Open-Sort $true
    if((Read-SortMode) -ne $script:groupInitialMode){throw 'Failed to restore original fixture-folder sort mode.'}
    Close-Sort
    Close-Own-Group|Out-Null
    $script:groupChanged=$false
  }
  Long-Click $found
  Assert-SelectedCount 1
  Click folderDelete
  Wait-UiNode $Device dissolveConfirm|Out-Null
  $hint=Wait-UiNode $Device dissolveHint
  # Confirm default "do not remove books" only; do not click its toggle.
  # The text for the unchecked default begins with U+4E0D U+52FE U+9009 ("not checked").
  $safePrefix=[string][char]0x4e0d+[char]0x52fe+[char]0x9009
  if(-not ([string]$hint.text).StartsWith($safePrefix)){throw 'Could not establish safe default; will not confirm folder dissolution.'}
  Click dissolveConfirm
  Wait-Gone $found
  Wait-Gone dissolveConfirm
  Close-Search
  Wait-FixturePair
  $script:creationAttempted=$false
}
try {
  # Start at root with the two originals visible, before any mutation.
  Wait-UiNode $Device shelfSearch|Out-Null
  if(Node shelfBack){throw 'Start the check at the root shelf, not inside a folder.'}
  Close-Search
  Wait-FixturePair
  if(-not $FolderBottomOnly){
    Open-Sort $false
    $rootInitialMode=Read-SortMode
    Close-Sort
  }
  if(-not $FolderOnly){
  Write-Output 'PASS R3-22: root sort entry opens all four options; selection can be observed.'
  # Read only the authorized fixture label, not other catalogue labels.
  $txtTitle=[string](Wait-UiNode $Device ('bookTitle_'+$OriginalTxtFixtureId)).text
  if(-not $txtTitle -or $txtTitle.Length -lt 4 -or $txtTitle -match '[…]'){throw 'Original TXT fixture title unavailable for the filter check.'}
  Search-Text $txtTitle
  Wait-UiNode $Device $txtId|Out-Null
  Wait-Gone $epubId
  Close-Search
  Wait-FixturePair
  Write-Output 'PASS R3-11: search opens, filters the original pair, and closes/reset restores both cards.'
  if(-not $ConfirmedIsolatedFixtureEmulator){
    Write-Output 'SKIP R3-22 sort mutations and R3-3 folder create/open-close: isolated fixture emulator was not explicitly confirmed.'
    return
  }
  # Mutation is limited to the isolated test instance. Capture exact prior mode
  # and set the restoration obligation before the first click.
  $rootChanged=$true
  Choose-Sort $false title
  Wait-FixturePair
  $asc=Read-FixtureOrder
  $desc=Reverse-Order $asc
  Choose-Sort $false title-desc
  Wait-Order $desc
  Open-Sort $false
  if((Read-SortMode) -ne 'title-desc'){throw 'Root descending mode did not echo back.'}
  Close-Sort
  Restore-RootMode
  Write-Output 'PASS R3-22: actual book-card order reverses on root title sort and original root selection is restored.'
  } elseif(-not $FolderBottomOnly) {
    Write-Output 'FolderOnly: root preference read for independence/restoration; skip prior verified root sorting and search tests.'
  }
  # The two originals were visibly at root, so dissolving the new group returns
  # them to the same level. Never use select all (other books may exist).
  Long-Click $txtId
  Assert-SelectedCount 1
  Click $epubId
  Assert-SelectedCount 2
  Click shelfBatchGroup
  Click groupCreateCard
  Click groupNameInput
  & devecocli ui text --device $Device $ownGroupName|Out-Null
  $input=Wait-UiNode $Device groupNameInput
  if($input.text -ne $ownGroupName){throw 'Exact test-only folder name was not entered.'}
  $creationAttempted=$true
  Write-Output ('Test group for cleanup: '+$ownGroupName)
  Click groupCreateConfirm
  Wait-Gone groupCreateConfirm
  Search-Text $ownGroupName
  $ownGroupId=Wait-Own-Folder
  $opened=@((Open-Own-Group))
  if($FolderBottomOnly){
    Check-BottomPaint 'open-folder'
    Close-Own-Group|Out-Null
    Check-BottomPaint 'returned-search'
    Close-Search
    Check-BottomPaint 'returned-shelf'
    return
  }
  Close-Sort
  Open-Sort $true
  $groupInitialMode=Read-SortMode
  Close-Sort
  $groupChanged=$true
  Choose-Sort $true title
  Wait-FixturePair
  $folderAsc=Read-FixtureOrder
  Choose-Sort $true title-desc
  Wait-Order (Reverse-Order $folderAsc)
  Open-Sort $true
  if((Read-SortMode) -ne 'title-desc'){throw 'Folder descending sort did not echo back.'}
  Close-Sort
  $closed=@((Close-Own-Group))
  # Group search can be restored when returning, and keeps the unique folder visible.
  Close-Search
  Open-Sort $false
  if((Read-SortMode) -ne $rootInitialMode){throw 'Folder sort changed the root preference.'}
  Close-Sort
  Search-Text $ownGroupName
  $opened+=Open-Own-Group
  Open-Sort $true
  if((Read-SortMode) -ne 'title-desc'){throw 'Folder mode was not kept on re-entry.'}
  Close-Sort
  Choose-Sort $true $groupInitialMode
  Open-Sort $true
  if((Read-SortMode) -ne $groupInitialMode){throw 'Failed to restore initial test-group sort mode.'}
  Close-Sort
  $groupChanged=$false
  $closed+=Close-Own-Group
  # Third round-trip exercises returning to the searched root again.
  $opened+=Open-Own-Group
  $closed+=Close-Own-Group
  Write-Output 'PASS R3-22: folder sort reverses actual card order, persists on re-entry, does not change root mode, and is restored.'
  Write-Output ('PASS R3-3 functional: three fixture folder round-trips returned to searched root; open observation ms=['+($opened -join ',')+']; close observation ms=['+($closed -join ',')+'].')
  Write-Output 'These timings include HDC/dumpLayout polling and do not measure frames or prove animation smoothness/phone performance.'
} finally {
  try {Cleanup-Own-Group; if($creationAttempted){Ensure-Root;Close-Search;Wait-FixturePair}}
  finally {
    Restore-RootMode
    if(Node shelfBatchCancel){Click shelfBatchCancel}
    Close-Search
  }
}
Write-Output 'Cleanup verified: the test-only virtual folder was dissolved without removing either original fixture; root and fixture-folder sort modes restored.'

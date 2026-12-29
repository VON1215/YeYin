param(
 [Parameter(Mandatory=$true)][switch]$IsolatedTestProfile,
 [string]$Device='127.0.0.1:5555',
 [ValidateSet('Prepare','Verify','Cleanup')][string]$Action='Verify',
 [string]$ReportDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }
New-Item -ItemType Directory -Path $ReportDirectory -Force | Out-Null

$ErrorActionPreference='Stop'
if(-not $IsolatedTestProfile -or $Device -notmatch '^127\.0\.0\.1:\d+$'){throw 'Only the isolated local Round3 simulator is permitted.'}
. (Join-Path $PSScriptRoot 'Round3DeviceUi.ps1')
$targets=@((& hdc list targets|ForEach-Object {$_.Trim()})|Where-Object {$_ -match '^127\.0\.0\.1:\d+$'})
if($targets.Count -ne 1 -or $targets[0] -ne $Device){throw 'Expected exactly one matching loopback simulator.'}
$manifest=Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'fixtures\r3-shelf-layout-fixture.json')|ConvertFrom-Json
$rich='06fb65c2dc7d5fbdab620c44158a29314cc91ed7312b822e04ea215b788dc864'
$allowedBooks=@($manifest.all)+@($rich)
$allowedCards=@($allowedBooks|ForEach-Object {'book_'+$_})+@($manifest.groups|ForEach-Object {'book_folder:group:'+$_})
function Run-ExactFixture([string]$Case){
  & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
  $output=(& hdc -t $Device shell aa test -b com.yueting.reader -m entry_test -s unittest OpenHarmonyTestRunner -s class ('Round3ShelfLayoutFixture#'+$Case) -s timeout 120000 -w 130|Out-String)
  if($output -notmatch 'Tests run: 1, Failure: 0, Error: 0, Pass: 1'){throw 'Synthetic shelf fixture failed; see exact on-device test status.'}
  & hdc -t $Device shell aa force-stop com.yueting.reader|Out-Null
  & hdc -t $Device shell aa start -a EntryAbility -b com.yueting.reader|Out-Null
  Write-Output "Exact fixture passed: $Case"
}
if($Action -eq 'Prepare'){Run-ExactFixture 'prepareFiveRecentAndFolders';return}
if($Action -eq 'Cleanup'){Run-ExactFixture 'cleanupFiveRecentAndFolders';return}
function Own-ShelfNodes {
  $nodes=@(Get-UiNodes $Device)
  if(-not ($nodes|Where-Object id -eq 'shelfMenu')){throw 'Shelf is not foreground.'}
  $unexpected=@($nodes|Where-Object {$_.id -like 'book_*' -and $_.id -notin $allowedCards})
  $unexpectedRecent=@($nodes|Where-Object {$_.id -like 'recentBook_*' -and $_.id.Substring(11) -notin $allowedBooks})
  if($unexpected.Count -or $unexpectedRecent.Count){throw 'Unexpected book on shelf; refuse capture.'}
  return $nodes
}
function Capture-Own([string]$Label){
  $nodes=@(Own-ShelfNodes)
  New-Item -ItemType Directory -Force -Path $ReportDirectory|Out-Null
  $stamp=[guid]::NewGuid().ToString('N')
  $remote="/data/local/tmp/r3-shelf-layout-$stamp.jpeg"
  $local=Join-Path $ReportDirectory ($Label+'-'+$stamp+'.jpeg')
  try{
    & hdc -t $Device shell snapshot_display -f $remote|Out-Null
    if($LASTEXITCODE -ne 0){throw 'Capture failed'}
    & hdc -t $Device file recv $remote $local|Out-Null
    if($LASTEXITCODE -ne 0){throw 'Retrieve failed'}
  }finally{& hdc -t $Device shell rm $remote|Out-Null}
  $rows=$nodes|Where-Object {$_.id -in @('recentReadingShelf','recentBookStack','recentShelfBoard','recentShelfShadow','shelfReadingDock') -or $_.id -like 'recentBook_*' -or $_.id -like 'book_*' -or $_.id -like 'folderPreview_*' -or $_.id -like 'folderImage_*'}|Select-Object id,bounds,opacity
  $rows|ConvertTo-Json -Depth 4|Set-Content -Encoding UTF8 (Join-Path $ReportDirectory ($Label+'-'+$stamp+'.json'))
  Write-Output "Synthetic capture: $local"
}
Wait-UiNode $Device shelfMenu|Out-Null
$nodes=@(Own-ShelfNodes)
$recent=@($nodes|Where-Object id -like 'recentBook_*')
if($recent.Count -ne 4){throw "Expected 4 recent covers, saw $($recent.Count)"}
foreach($id in @($manifest.recent)[0..3]){if(-not ($recent|Where-Object id -eq ('recentBook_'+$id))){throw 'An exact recent synthetic ID is missing.'}}
$ranks=@($recent|Sort-Object {$_.bounds[0]}|ForEach-Object {1+[array]::IndexOf(@($manifest.recent),$_.id.Substring(11))})
if(($ranks -join ',') -ne '2,1,3,4'){throw 'Unexpected recent cover rank order'}
if(-not ($nodes|Where-Object id -eq ('book_'+$manifest.recent[4]))){throw 'Fifth synthetic book is missing from normal grid'}
Capture-Own 'four-recent-top'
# Scroll only the verified synthetic shelf, not any book. Check all three group
# folders appear in the grid within at most 3 viewport sweeps.
$seen=[Collections.Generic.HashSet[string]]::new()
for($i=0;$i -lt 4;$i++){
  $nodes=@(Own-ShelfNodes)
  foreach($group in $manifest.groups){
    $card=$nodes|Where-Object id -eq ('book_folder:group:'+$group)|Select-Object -First 1
    if($card -and $card.bounds[3] -gt $card.bounds[1]){[void]$seen.Add($group)}
  }
  if($seen.Count -eq 3){Capture-Own 'three-folder-grid';break}
  if($i -lt 3){
    $root=$nodes|Where-Object type -eq 'root'|Select-Object -First 1
    if(-not $root){throw 'Missing viewport'}
    $width=$root.bounds[2]-$root.bounds[0];$height=$root.bounds[3]-$root.bounds[1]
    $x=[int]($root.bounds[0]+$width*.48);$from=[int]($root.bounds[1]+$height*.80);$to=[int]($root.bounds[1]+$height*.35)
    & hdc -t $Device shell uitest uiInput swipe $x $from $x $to 500|Out-Null
    Start-Sleep -Milliseconds 250
  }
}
if($seen.Count -ne 3){throw "Only $($seen.Count) of 3 synthetic folder cards were visible."}
Write-Output 'PASS: four exact synthetic recent covers (2/1/3/4), fifth remains normal grid, and three synthetic group folders were observed. Geometry and screenshots are fixture only.'

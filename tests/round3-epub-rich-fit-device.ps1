param(
 [Parameter(Mandatory=$true)][ValidateSet('06fb65c2dc7d5fbdab620c44158a29314cc91ed7312b822e04ea215b788dc864')][string]$RichFitFixtureId,
 [Parameter(Mandatory=$true)][switch]$IsolatedTestProfile,
 [string]$Device='127.0.0.1:5555',
 [switch]$CaptureSyntheticPages
)
if ($env:YUETING_DISPOSABLE_EMULATOR -ne '1' -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') { throw 'Explicit disposable localhost emulator required; set YUETING_DISPOSABLE_EMULATOR=1.' }

$ErrorActionPreference='Stop'
if(-not $IsolatedTestProfile -or $Device -notmatch '^127\.0\.0\.1:\d+$'){throw 'Only the isolated local Round3 simulator is permitted.'}
. (Join-Path $PSScriptRoot 'Round3DeviceUi.ps1')
$loopback=@((& hdc list targets | ForEach-Object { $_.Trim() }) | Where-Object { $_ -match '^127\.0\.0\.1:\d+$' })
if($loopback.Count -ne 1 -or $loopback[0] -ne $Device){throw 'Expected exactly one matching loopback simulator.'}

function ClickExact([string]$Id){Click-UiNode $Device (Wait-UiNode $Device $Id) | Out-Null}
function Read-FixturePage {
 $nodes=@(Get-UiNodes $Device)
 $surface=$nodes|Where-Object id -eq 'readerTapSurface'|Select-Object -First 1
 if(-not $surface){throw 'Synthetic reader surface not available.'}
 $paragraphs=@($nodes|Where-Object { $_.id -match '^paragraph_(\d+)_(\d+)$' -and $_.bounds[3] -gt $_.bounds[1] }|Sort-Object {$_.bounds[1]},{$_.bounds[0]})
 $images=@($nodes|Where-Object {$_.id -match '^epubImage_\d+_\d+$' -and $_.bounds[3] -gt $_.bounds[1]})
 $body=@($paragraphs)+@($images)
 if(-not $body.Count){return $null}
 foreach($node in $body){
  if($node.bounds[1] -lt $surface.bounds[1]-2 -or $node.bounds[3] -gt $surface.bounds[3]+2){throw 'A synthetic text/image element exceeds the reading viewport.'}
 }
 $counter=($nodes|Where-Object id -eq 'readerPageCounter'|Select-Object -First 1).text
 [pscustomobject]@{paragraphs=$paragraphs;images=$images;key=(@($body|ForEach-Object {$_.id}) -join '|')}
}
function Wait-FixturePage([string]$Previous='', [int]$Seconds=12){
 $limit=[DateTime]::UtcNow.AddSeconds($Seconds)
 do{
  $p=Read-FixturePage
  if($p -and $p.key -ne $Previous){return $p}
  Start-Sleep -Milliseconds 160
 }while([DateTime]::UtcNow -lt $limit)
 throw 'Expected a different synthetic page, but the page did not settle.'
}
function Open-FixtureChapter([int]$Index){
 Set-ReaderChrome $Device $true
 ClickExact readerCatalog
 Wait-UiNode $Device directoryDrawer | Out-Null
 ClickExact ('tocChapter_toc_'+$Index)
 # Give a real chapter open and its first layout a chance to settle.
 Start-Sleep -Milliseconds 800
 Set-ReaderChrome $Device $false
}
function Save-FixtureCapture([int]$Page){
 if(-not $CaptureSyntheticPages){return}
 $stamp=[guid]::NewGuid().ToString('N')
 $remote="/data/local/tmp/r3richfit-$stamp.jpeg"
 $dir=Join-Path (Split-Path $PSScriptRoot -Parent) 'Reports\Round3\RichFitDevice'
 New-Item -ItemType Directory -Force -Path $dir | Out-Null
 $local=Join-Path $dir ("synthetic-page-$Page-$stamp.jpeg")
 try{
  & hdc -t $Device shell snapshot_display -f $remote | Out-Null
  if($LASTEXITCODE -ne 0){throw 'Synthetic screenshot capture failed.'}
  & hdc -t $Device file recv $remote $local | Out-Null
  if($LASTEXITCODE -ne 0){throw 'Synthetic screenshot retrieval failed.'}
 }finally{& hdc -t $Device shell rm $remote | Out-Null}
 Write-Output "Synthetic fixture screenshot saved: $local"
}

# Navigate only by verified exact synthetic book id. No current daily book,
# account screen, global preference mutation, import or deletion.
Wait-UiNode $Device shelfMenu | Out-Null
ClickExact ('book_'+$RichFitFixtureId)
Wait-UiNode $Device readerTapSurface | Out-Null
Open-FixtureChapter 0
$page=Wait-FixturePage
# Confirm unique synthetic markers before any screenshots or repeated page turns.
if(-not (($page.paragraphs|ForEach-Object text) -join '').Contains('A000')){
 throw 'Exact synthetic first-chapter marker is not visible; refuse traversal.'
}
$allText=[Text.StringBuilder]::new()
$positions=@{}
$firstImageIds=[Collections.Generic.HashSet[string]]::new()
for($i=0;$i -lt 60;$i++){
 foreach($image in $page.images){[void]$firstImageIds.Add($image.id)}
 foreach($row in $page.paragraphs){
  $m=[regex]::Match($row.id,'^paragraph_(\d+)_(\d+)$')
  $paragraph=$m.Groups[1].Value; $offset=[int]$m.Groups[2].Value
  # This fixture uses BMP Chinese/Latin only and has no external/private text.
  if($positions.ContainsKey($paragraph) -and $positions[$paragraph] -ne $offset){throw 'Synthetic adjacent source offsets are not continuous.'}
  if(-not $positions.ContainsKey($paragraph) -and $offset -ne 0){throw 'Synthetic paragraph begins at an unexpected source offset.'}
  [void]$allText.Append($row.text); $positions[$paragraph]=$offset+$row.text.Length
 }
 if($i -eq 1 -or $i -eq 2){Save-FixtureCapture ($i+1)}
 if($allText.ToString().Contains('Z999')){break}
 $old=$page.key;Invoke-ReadingTap $Device Right | Out-Null;$page=Wait-FixturePage $old
}
$joined=$allText.ToString()
if(-not $joined.Contains('Z999')){throw 'Synthetic final paragraph marker was never reached.'}
$last=-1
for($n=1;$n -le 45;$n++){
 $label='段内检查'+$n.ToString('000')
 $at=$joined.IndexOf($label)
 if($at -le $last -or $joined.IndexOf($label,$at+$label.Length) -ge 0){throw 'Synthetic marker is missing, duplicated or out of order.'}
 $last=$at
}
if($firstImageIds.Count -ne 2){throw 'Expected two independently rendered repeated first-chapter image instances.'}
Write-Output 'PASS: first synthetic chapter text anchors contiguous, 45 markers once/in order, two unique repeated-image nodes and no element bounds overflow. UI accessibility bounds are not proof of glyph clipping; inspect page 2/3 screenshots if requested.'

Open-FixtureChapter 1
$page=Wait-FixturePage
$pureIds=[Collections.Generic.HashSet[string]]::new()
for($i=0;$i -lt 8;$i++){
 if($page.paragraphs.Count -gt 0){
  if((($page.paragraphs|ForEach-Object text) -join '').Contains('C001') -and $pureIds.Count -eq 3){break}
  throw 'Pure-image chapter unexpectedly rendered text or skipped image instances.'
 }
 foreach($image in $page.images){[void]$pureIds.Add($image.id)}
 $old=$page.key;Invoke-ReadingTap $Device Right | Out-Null;$page=Wait-FixturePage $old
}
if($pureIds.Count -ne 3 -or -not ((($page.paragraphs|ForEach-Object text) -join '').Contains('C001'))){throw 'Pure-image chapter did not render all three images then advance to real text.'}
Write-Output 'PASS: pure-image chapter renders three distinct image nodes without placeholder text and advances to final real text chapter.'
& hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
Wait-UiNode $Device shelfMenu | Out-Null
Write-Output 'Returned to isolated shelf; only synthetic fixture reading state changed.'

[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][switch]$DisposableEmulator,
  [switch]$SpanOnly,
  [switch]$ShelfDockOnly,
  [switch]$FloatingControlsOnly,
  [string]$Device='127.0.0.1:5555',
  [string]$EvidenceDirectory=(Join-Path (Split-Path -Parent $PSScriptRoot) 'test-results')
)
$ErrorActionPreference='Stop'
if (-not $DisposableEmulator -or $Device -notmatch '^(127\.0\.0\.1|localhost):\d+$') {
  throw 'Refuse to run on a phone: explicit disposable localhost emulator required.'
}
if (@($SpanOnly, $ShelfDockOnly, $FloatingControlsOnly | Where-Object { $_ }).Count -gt 1) { throw 'Choose one short test mode only' }
# Prerequisites: latest Round3 main and ohosTest HAP installed on an isolated
# emulator; no personal books, online accounts, plugins or analysis endpoints.
# The script does not clear the app, global prefs, hilog or existing files.
. (Join-Path $PSScriptRoot 'Round3DeviceUi.ps1')
. (Join-Path $PSScriptRoot 'Round3PlayerTapTarget.ps1')
$targets=(& hdc list targets | Out-String)
if ($targets -notmatch ('(?m)^\s*'+[regex]::Escape($Device)+'\s*$')) { throw 'Requested emulator is not connected' }
$bundle='com.yueting.reader'
$script:ownedTag=''
$script:appProcess=''
$script:failure=''
$evidence=New-Item -ItemType Directory -Force -Path $EvidenceDirectory
function Run-Case([string]$Case) {
  $result=(& hdc -t $Device shell aa test -b $bundle -m entry_test -s unittest OpenHarmonyTestRunner -s class "Round3PlayerFixture#$Case" -s timeout 60000 -w 90 | Out-String)
  if ($result -notmatch 'Tests run: 1, Failure: 0, Error: 0, Pass: 1') { throw "Fixture $Case failed: $result" }
  Write-Host "PASS fixture $Case"
}
function Fixture-Markers {
  # Filter at the device: do not copy arbitrary JS logs into the host report.
  return (& hdc -t $Device shell hilog -x -T JSAPP -e R3PLAYER_FIXTURE | Out-String)
}
function Last-Match([string]$InputText,[string]$Pattern) {
  $matches=[regex]::Matches($InputText,$Pattern)
  if ($matches.Count) { return $matches[$matches.Count-1] }
  return $null
}
function Node([string]$Id) { return (Get-UiNodes $Device | Where-Object id -eq $Id | Select-Object -First 1) }
function Click([string]$Id) { Click-UiNode $Device (Wait-UiNode $Device $Id 10) | Out-Null }
function Wait-Until([scriptblock]$Condition,[string]$Message,[int]$Seconds=16) {
  $end=[DateTime]::UtcNow.AddSeconds($Seconds)
  do {
    if (& $Condition) { return }
    Start-Sleep -Milliseconds 150
  } while ([DateTime]::UtcNow -lt $end)
  throw $Message
}
function Read-PlayerLog {
  if (-not $script:appProcess) { throw 'No current test app process' }
  # Keep the app process isolated and inspect only common playback markers.
  $log=(& hdc -t $Device shell hilog -x -P $script:appProcess -T JSAPP | Out-String)
  return ($log -split '\r?\n' | Where-Object {
    $_ -match 'JYSPEECH (start chapter=|play session=|segment-failed|failed session=|systemStart|systemComplete|systemStopCandidate|systemStopped|systemDrain|stop reason=)|JYANALYSIS (auto chapter=|batch=)'
  }) -join "`n"
}
function Last-Start {
  $m=Last-Match (Read-PlayerLog) 'JYSPEECH start chapter=(\d+) paragraph=(\d+) character=(\d+) session=(\d+)'
  if (-not $m) { return $null }
  return [pscustomobject]@{ chapter=[int]$m.Groups[1].Value; paragraph=[int]$m.Groups[2].Value; character=[int]$m.Groups[3].Value; token=$m.Groups[4].Value }
}
function Wait-NewStart([string]$OldToken,[int]$Chapter,[int]$Paragraph=-1,[int]$Character=-1) {
  $end=[DateTime]::UtcNow.AddSeconds(20)
  do {
    $start=Last-Start
    if ($start -and $start.token -ne $OldToken) {
      if ($start.chapter -ne $Chapter -or ($Paragraph -ge 0 -and $start.paragraph -ne $Paragraph) -or ($Character -ge 0 -and $start.character -ne $Character)) {
        throw "Wrong new playback anchor: $($start | ConvertTo-Json -Compress)"
      }
      return $start
    }
    Start-Sleep -Milliseconds 150
  } while ([DateTime]::UtcNow -lt $end)
  throw "No new session start for chapter=$Chapter paragraph=$Paragraph character=$Character"
}
function Wait-Playing([string]$Token,[int]$Chapter,[int]$Segment=-1) {
  $segmentPattern=if ($Segment -ge 0) { [string]$Segment } else { '\d+' }
  $prefix="JYSPEECH play session=$Token chapter=$Chapter segment=$segmentPattern voice="
  Wait-Until {
    $log=Read-PlayerLog
    if ($log -match 'JYANALYSIS (auto chapter=|batch=)') { throw 'Offline fixture analysis cache was missed; do not proceed' }
    if ($log -match ($prefix+'(?!system:13(?:\s|$))')) { throw 'A non-offline-13 voice was selected; stop' }
    return ($log -match ($prefix+'system:13(?:\s|$)'))
  } "No actual offline playback for session=$Token chapter=$Chapter segment=$Segment" 24
}
function Wait-Paused([string]$ChapterTitle) {
  Wait-Until {
    $status=Node 'playerStatus'; $chapter=Node 'playerChapterTitle'
    return $status -and $chapter -and $status.text -eq '已暂停' -and ([string]$chapter.text).Contains($ChapterTitle)
  } "Player did not remain paused on $ChapterTitle" 12
}
function Save-Shot([string]$Label) {
  if (-not $script:ownedTag) { throw 'No fixture ownership' }
  $name='r3-player-'+$script:ownedTag+'-'+$Label+'.jpeg'
  $remote='/data/local/tmp/'+$name
  $target=Join-Path $evidence.FullName $name
  $shelf=$Label -like 'shelf-dock-*'
  $capture=if($shelf){$target+'.temporary.jpeg'}else{$target}
  try {
    $dock=if($shelf){Wait-UiNode $Device shelfRecentReading 5}else{$null}
    & hdc -t $Device shell snapshot_display -f $remote | Out-Null
    & hdc -t $Device file recv $remote $capture | Out-Null
    if($shelf){
      # Preserve only the exact tested button, not unrelated shelf book metadata.
      Add-Type -AssemblyName System.Drawing
      $bitmap=[Drawing.Bitmap]::new($capture)
      try {
        $bounds=$dock.bounds
        $left=[Math]::Max(0,[int]$bounds[0]);$top=[Math]::Max(0,[int]$bounds[1]);$right=[Math]::Min($bitmap.Width,[int]$bounds[2]);$bottom=[Math]::Min($bitmap.Height,[int]$bounds[3])
        if($right-le $left -or $bottom-le $top){throw 'Dock bounds invalid for evidence crop'}
        $rect=[Drawing.Rectangle]::new($left,$top,($right-$left),($bottom-$top));$crop=$bitmap.Clone($rect,$bitmap.PixelFormat)
        try{$crop.Save($target,[Drawing.Imaging.ImageFormat]::Jpeg)}finally{$crop.Dispose()}
      }finally{$bitmap.Dispose()}
    }
  } finally {
    if($shelf -and (Test-Path -LiteralPath $capture)){Remove-Item -LiteralPath $capture}
    & hdc -t $Device shell rm $remote | Out-Null
  }
  if ($Label -eq 'immersive-viewport') { return $target }
}
function Scroll-WithinPlayer($List=$null) {
  if (-not $List) { $List=Wait-UiNode $Device 'playerSentenceList' 6 }
  $x=[int](($list.bounds[0]+$list.bounds[2])/2)
  $y1=[int]($list.bounds[1]+($list.bounds[3]-$list.bounds[1])*0.80)
  $y2=[int]($list.bounds[1]+($list.bounds[3]-$list.bounds[1])*0.14)
  & hdc -t $Device shell uitest uiInput swipe $x $y1 $x $y2 1600 | Out-Null
  Start-Sleep -Milliseconds 200
}
function Test-FloatingControls($ReaderViewport) {
  $list=Wait-UiNode $Device 'playerSentenceList' 10
  $controls=Wait-UiNode $Device 'playerControls' 6
  $overlay=Wait-UiNode $Device 'playerFloatingControls' 6
  $shot=Save-Shot 'immersive-viewport'
  Add-Type -AssemblyName System.Drawing
  $bitmap=[Drawing.Bitmap]::new($shot)
  try { $screenBottom=$bitmap.Height } finally { $bitmap.Dispose() }
  if ([Math]::Abs($list.bounds[3]-$screenBottom) -gt 3 -or $list.bounds[3] -le $ReaderViewport.bounds[3]) {
    throw ('Player viewport stops before physical edge: '+$list.bounds[3]+' vs '+$screenBottom)
  }
  if ($controls.bounds[3] -ge $screenBottom-8) { throw 'Controls overlap the navigation gesture indicator' }
  if ($controls.bounds[1] -ge $list.bounds[3] -or $overlay.bounds[3] -lt $controls.bounds[3]) {
    throw 'Playback buttons do not overlap the transcript viewport'
  }
  Click 'playerToggle'; Wait-Paused '第三章'
  Click 'playerVoiceRoles'
  $name=Wait-UiNode $Device 'roleVoiceName_0' 12
  $feature=Wait-UiNode $Device 'roleVoiceFeature_0' 10
  if ($feature.text -ne '系统离线' -or $feature.bounds[1] -lt $name.bounds[3]-2) {
    throw 'Original narrator did not show the offline voice feature below the voice name'
  }
  Save-Shot 'role-offline-feature'
  Write-Host 'PASS first original role shows 系统离线 below voice name'
  & hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null
  Wait-UiNode $Device 'playerSentenceList' 10 | Out-Null
  $last=$null
  for($i=0;$i -lt 24;$i++) {
    # Rich text reports the marker in Span nodes on some simulator versions.
    # The fixture has a heading, one dialogue and 28 paragraphs before it.
    $rows=@(Get-UiNodes $Device | Where-Object id -match '^playerParagraph_-?\d+$')
    $last=$rows | Where-Object id -eq 'playerParagraph_30' | Select-Object -First 1
    if ($i -eq 0 -or $i -eq 23 -or $last) {
      Write-Host ('Transcript scroll '+$i+' rows '+(($rows | ForEach-Object { $_.id+':'+($_.bounds -join ',') }) -join ' '))
    }
    if ($last -and $last.bounds[3] -le $controls.bounds[1]+4) { break }
    Scroll-WithinPlayer $list
  }
  if (-not $last -or $last.bounds[3] -gt $controls.bounds[1]+4) { throw 'Could not scroll last transcript line above the floating buttons' }
  Save-Shot 'floating-end-of-transcript'
  Write-Host ('PASS transcript bottom='+$list.bounds[3]+' screen bottom='+$screenBottom+' reader bottom='+$ReaderViewport.bounds[3]+' last text bottom='+$last.bounds[3]+' controls top='+$controls.bounds[1])
}
function Find-Paragraph([int]$Index) {
  for($attempt=0;$attempt -lt 4;$attempt++) {
    $entry=Node ('playerParagraph_'+$Index)
    if ($entry) { return $entry }
    Scroll-WithinPlayer
  }
  throw "Paragraph $Index was not reachable from the first chapter"
}
function Paragraph-Text($Entry) {
  if (-not $Entry) { return '' }
  # The Round3 backend exposes a flat accessibility list. Use the exact
  # paragraph's screen rectangle, never arbitrary texts elsewhere in the UI.
  $b=$Entry.bounds
  $inside=@(Get-UiNodes $Device | Where-Object {
    $_.id -ne $Entry.id -and $_.type -match '(?:^|\.)Text$|(?:^|\.)Span$' -and $_.text -and
    $_.bounds[0] -ge ($b[0]-3) -and $_.bounds[1] -ge ($b[1]-3) -and
    $_.bounds[2] -le ($b[2]+3) -and $_.bounds[3] -le ($b[3]+3)
  } | Sort-Object { $_.bounds[1] }, { $_.bounds[0] })
  return ([string]$Entry.text)+(($inside | ForEach-Object { [string]$_.text }) -join '')
}
function Read-ShelfDockLabel {
  $node=Node 'shelfRecentReading'
  if (-not $node) { return '' }
  if ([string]$node.text -in @('返回听书','最近阅读')) { return [string]$node.text }
  # Round3DeviceUi flattens only selected fields; examine the exact button's
  # accessibility attributes in the isolated fixture layout without logging
  # the full tree or any unrelated book titles.
  $remote='/data/local/tmp/r3-player-dock-'+$script:ownedTag+'.json'
  try {
    & hdc -t $Device shell uitest dumpLayout -p $remote | Out-Null
    $raw=(& hdc -t $Device shell cat $remote | Out-String)
    foreach($m in [regex]::Matches($raw,'(?s)"attributes"\s*:\s*\{(.*?)\}\s*,\s*"children"')) {
      $block=$m.Groups[1].Value
      if ((R3-Field $block 'id') -ne 'shelfRecentReading') { continue }
      foreach($key in @('accessibilityText','contentDescription','accessibilityDescription','description','text','originalText')) {
        $label=R3-Field $block $key
        if ($label -in @('返回听书','最近阅读')) { return $label }
      }
    }
    return ''
  } finally { & hdc -t $Device shell rm $remote | Out-Null }
}
function Open-RootShelfForDock {
  # Player pushed from Reader has one extra route; Player pushed directly by
  # the shelf does not. Navigate by the real visible page IDs, not blind Back.
  if (Node 'playerPage') { Click 'pageBack' }
  Wait-Until { (Node 'shelfMenu') -or (Node 'readerTapSurface') } 'Could not return from Player' 12
  if (Node 'readerTapSurface') { Show-ReaderChrome $Device; Click 'readerBack' }
  Wait-UiNode $Device 'shelfMenu' 12 | Out-Null
  if (Node 'shelfQuery') { Click 'shelfSearch' }
  Wait-Until { -not (Node 'readerTapSurface') -and -not (Node 'playerPage') -and (Node 'shelfReadingDock') } 'Root shelf Dock not ready' 12
}
function Verify-DockLabel([string]$Expected) {
  Wait-UiNode $Device 'shelfReadingDock' 10 | Out-Null
  Wait-UiNode $Device 'shelfRecentReading' 10 | Out-Null
  $deadline=[DateTime]::UtcNow.AddSeconds(4); $seen=''
  do {
    $label=Read-ShelfDockLabel
    if($label) { $seen=$label }
    if ($label -eq $Expected) { Write-Host ('PASS Dock accessibility label: '+$Expected); return }
    Start-Sleep -Milliseconds 150
  } while([DateTime]::UtcNow -lt $deadline)
  if($seen) { throw ('Wrong Dock label: '+$seen+' expected '+$Expected) }
  Write-Host ('UNVERIFIED Dock accessibility text is not exposed by the device dump; checking actual route and screenshots for '+$Expected)
}
function Verify-FixturePlayer([string]$StartToken,[bool]$Paused) {
  Wait-UiNode $Device 'playerPage' 12 | Out-Null
  Wait-Until {
    $title=Node 'playerBookTitle'; $status=Node 'playerStatus'
    return $title -and $status -and ([string]$title.text).StartsWith('round3-player-'+$script:ownedTag.Substring(0,8)) -and
      $(if($Paused){$status.text -eq '已暂停'}else{([string]$status.text).StartsWith('正在朗读')})
  } 'Dock did not return the original fixture Player and expected playback state' 12
  $new=Last-Start
  if (-not $new -or $new.token -ne $StartToken) { throw 'Dock restarted or replaced the existing playback session' }
}
function Test-ShelfListeningDock([string]$BookId,[string]$StartToken) {
  # The actual playing session belongs to the only original book explicitly
  # opened in this run, and Wait-Playing proved the system:13 service path.
  Verify-FixturePlayer $StartToken $false
  Open-RootShelfForDock
  Verify-DockLabel '返回听书'; Save-Shot 'shelf-dock-playing'
  Click 'shelfRecentReading'; Verify-FixturePlayer $StartToken $false
  Write-Host 'PASS R3-25 live Dock returned the same original Player without restarting its playback'
  Click 'playerToggle'; Wait-Paused '第三章'
  Open-RootShelfForDock
  Verify-DockLabel '返回听书'; Save-Shot 'shelf-dock-paused'
  Click 'shelfRecentReading'; Verify-FixturePlayer $StartToken $true
  Write-Host 'PASS R3-25 paused Dock returned the same original Player without restarting playback'
  Open-RootShelfForDock
  # Only open the exact UUID fixture card. Never choose an arbitrary recent
  # book to gain access to the Reader's stop button.
  $original=Node ('book_'+$BookId)
  if (-not $original) { $original=Wait-UiNode $Device ('bookTitle_'+$BookId) 10 }
  Click-UiNode $Device $original | Out-Null
  Wait-UiNode $Device 'readerTapSurface' 15 | Out-Null
  Wait-Until { $counter=Node 'readerPageCounter'; return $counter -and [string]$counter.text -match '^\d+\s*/\s*\d+$' } 'Fixture Reader not ready to stop' 15
  Show-ReaderChrome $Device
  Click 'readerFloatingStop'
  Wait-Until { -not (Node 'readerFloatingStop') -and (Read-PlayerLog) -match ('JYSPEECH stop reason=reader-stop session=\d+ book='+[regex]::Escape($BookId)) } 'Missing real stop for this original fixture book' 12
  Open-RootShelfForDock
  Verify-DockLabel '最近阅读'; Save-Shot 'shelf-dock-stopped'
  # Only click the idle recent action if the visible recent stack is proved
  # to contain precisely the original fixture, not some other saved book.
  $recent=@(Get-UiNodes $Device | Where-Object { $_.id -like 'recentBook_*' -and $_.id -ne 'recentBookStack' })
  if ($recent.Count -eq 1 -and $recent[0].id -eq ('recentBook_'+$BookId)) {
    Click 'shelfRecentReading'; Wait-UiNode $Device 'readerTapSurface' 12 | Out-Null
    if (Node 'playerPage') { throw 'Idle Dock opened Player instead of Reader' }
    Write-Host 'PASS R3-25 stopped Dock restored reading action and returned the only proven original recent book'
  } else {
    Write-Host 'R3-25 stop confirmed and restored Dock screenshot saved; idle click deliberately not performed because the recent stack could not prove the unique original target'
  }
}
try {
  $earlier=Last-Match (Fixture-Markers) 'R3PLAYER_FIXTURE created tag=([a-f0-9-]{36})'
  $earlierTag=if ($earlier) {$earlier.Groups[1].Value} else {''}
  try { Run-Case 'prepare' }
  finally {
    $created=Last-Match (Fixture-Markers) 'R3PLAYER_FIXTURE created tag=([a-f0-9-]{36})'
    if ($created -and $created.Groups[1].Value -ne $earlierTag) { $script:ownedTag=$created.Groups[1].Value }
  }
  if (-not $script:ownedTag) { throw 'No newly created ownership marker; refuse further UI operations' }
  $ready=Last-Match (Fixture-Markers) ('R3PLAYER_FIXTURE ready tag='+[regex]::Escape($script:ownedTag)+' id=([a-f0-9]{64}) paragraph=(\d+) span=(\d+) character=(\d+) segment=(\d+)')
  if (-not $ready) { throw 'No complete original fixture metadata' }
  $bookId=$ready.Groups[1].Value; $targetParagraph=[int]$ready.Groups[2].Value; $targetSpan=[int]$ready.Groups[3].Value; $targetCharacter=[int]$ready.Groups[4].Value; $targetSegment=[int]$ready.Groups[5].Value
  # Restart only this test app so Index reloads the original test row. This is
  # why the caller must assert the device is disposable, not a real phone.
  & hdc -t $Device shell aa force-stop $bundle | Out-Null
  & hdc -t $Device shell aa start -a EntryAbility -b $bundle | Out-Null
  Wait-UiNode $Device 'shelfMenu' 20 | Out-Null
  $pids=(& hdc -t $Device shell pidof $bundle | Out-String).Trim()
  if ($pids -notmatch '^\d+$') { throw 'Could not isolate one fixture app PID' }
  $script:appProcess=$pids
  $book=Node ('book_'+$bookId)
  if (-not $book) {
    Click 'shelfSearch'; Click 'shelfQuery'
    & devecocli ui text --device $Device ('round3-player-'+$script:ownedTag) | Out-Null
    $book=Wait-UiNode $Device ('bookTitle_'+$bookId) 12
  }
  Click-UiNode $Device $book | Out-Null
  $readerViewport=Wait-UiNode $Device 'readerContent' 15
  $readerFooter=Wait-UiNode $Device 'readerFooterFrame' 10
  if ([Math]::Abs($readerViewport.bounds[3]-$readerFooter.bounds[1]) -gt 2) { throw 'Reader text end does not match footer start' }
  Wait-Until { $counter=Node 'readerPageCounter'; return $counter -and [string]$counter.text -match '^\d+\s*/\s*\d+$' } 'Fixture reading page not ready' 15
  Show-ReaderChrome $Device
  $before=Last-Start
  Click 'readerFloatingListen'
  Wait-UiNode $Device 'playerPage' 15 | Out-Null
  $initial=Wait-NewStart $(if($before){$before.token}else{''}) 2
  if ($initial.paragraph -le 0 -and $initial.character -le 0) {
    # Confirm actual playback beyond heading before exercising Previous.
    Wait-Until { (Read-PlayerLog) -match "JYSPEECH play session=$($initial.token) chapter=2 segment=[1-9]\d* voice=system:13" } 'Chapter 3 has not moved beyond heading' 24
  }
  Wait-Playing $initial.token 2
  Wait-UiNode $Device 'playerSentenceList' 10 | Out-Null
  if ($FloatingControlsOnly) {
    Test-FloatingControls $readerViewport
  } elseif ($ShelfDockOnly) {
    Test-ShelfListeningDock $bookId $initial.token
  } else {
  Click 'playerPreviousChapter'
  $previous=Wait-NewStart $initial.token 1 0 0
  Wait-Playing $previous.token 1 0
  if ($SpanOnly) {
    # Earlier full R3-27 scenario was already run. This optional shorter route
    # navigates the same original fixture to chapter 1 for the Span exercise.
    Click 'playerPreviousChapter'
    $resumed=Wait-NewStart $previous.token 0 0 0
    Wait-Playing $resumed.token 0 0
    Write-Host 'SpanOnly route reached chapter 1; paused-previous regression intentionally not repeated'
  } else {
    Write-Host ('PASS R3-27 playing previous chapter: '+($previous|ConvertTo-Json -Compress))
    Save-Shot 'playing-previous'
    Click 'playerToggle'
    Wait-Paused '第二章'
    $pausedToken=(Last-Start).token
    Click 'playerPreviousChapter'
    Wait-Paused '第一章'
    Start-Sleep -Milliseconds 1100
    if ((Last-Start).token -ne $pausedToken) { throw 'Previous chapter while paused started narration without explicit continue' }
    Save-Shot 'paused-previous'
    Click 'playerToggle'
    $resumed=Wait-NewStart $pausedToken 0 0 0
    Wait-Playing $resumed.token 0 0
    Write-Host ('PASS R3-27 paused previous and resume from chapter start: '+($resumed|ConvertTo-Json -Compress))
  }
  Click 'playerToggle'
  Wait-Paused '第一章'
  $paragraph=Find-Paragraph $targetParagraph
  $paragraphText=Paragraph-Text $paragraph
  Save-Shot 'continuous-paragraph'
  if ($paragraphText -notmatch '青禾说' -or $paragraphText -notmatch '林舟把木尺' -or $paragraphText -notmatch '请你在纸上画一条蓝线') {
    throw 'The native paragraph tree did not expose the expected continuous dialogue and narration; screenshot/manual reachability still needed'
  }
  $span=Node ('playerSentence_'+$targetSpan)
  $coordinateFallback=$false
  $pausedToken=(Last-Start).token
  if ($span -and ($span.bounds[2]-$span.bounds[0]) -gt 0 -and ($span.bounds[3]-$span.bounds[1]) -gt 0) {
    Click-UiNode $Device $span | Out-Null
  } else {
    # Native Text may not expose child Span IDs. This fallback is allowed
    # exclusively for the original screenshot/fixture we already inspected.
    $title=Node 'playerBookTitle'; $status=Node 'playerStatus'; $progress=Node 'playerProgress'
    if ($targetParagraph -ne 1 -or $targetSpan -ne 2 -or $targetCharacter -ne 4 -or $targetSegment -ne 2 -or
        -not $title -or -not ([string]$title.text).StartsWith('round3-player-'+$script:ownedTag.Substring(0,8)) -or
        -not $status -or $status.text -ne '已暂停' -or -not $progress -or
        -not ([string]$progress.text).Contains('第一章 地图') -or
        $paragraphText -notmatch '青禾说[：:]\s*[“"]?\s*今天我们把地图') {
      throw 'This is not the exact previously inspected original chapter/paragraph/dialogue; refuse coordinate fallback'
    }
    $shot=Join-Path $evidence.FullName ('r3-player-'+$script:ownedTag+'-continuous-paragraph.jpeg')
    $point=Get-Round3FixtureDialoguePoint $paragraph $shot
    $currentParagraph=Node 'playerParagraph_1'; $list=Node 'playerSentenceList'
    if (-not $currentParagraph -or -not $list -or
        (($currentParagraph.bounds -join ',') -ne ($point.bounds -join ',')) -or
        $point.x -le $list.bounds[0] -or $point.x -ge $list.bounds[2] -or
        $point.y -le $list.bounds[1] -or $point.y -ge $list.bounds[3]) {
      throw 'The fixture paragraph moved or is outside the live viewport; refuse stale coordinates'
    }
    Write-Host ('R3-13 coordinate fallback restricted to inspected first dialogue line: '+($point|ConvertTo-Json -Compress))
    & hdc -t $Device shell uitest uiInput click $point.x $point.y | Out-Null
    $coordinateFallback=$true
  }
  $clicked=Wait-NewStart $pausedToken 0 $targetParagraph $targetCharacter
  Wait-Playing $clicked.token 0 $targetSegment
  # Verify UI active progress while the known lengthy utterance is still
  # playing. Span absence is never equated with an active accessibility ID.
  $sentenceNumber=$targetSpan+1
  Wait-Until { $progress=Node 'playerProgress'; return $progress -and ([string]$progress.text) -match ('第\s*'+$sentenceNumber+'\s*/') } 'Clicked dialogue did not become the visible active progress' 5
  if (-not $coordinateFallback) {
    Wait-UiNode $Device ('playerSentence_'+$targetSpan+'_active') 5 | Out-Null
  }
  Save-Shot 'clicked-highlight'
  if ($coordinateFallback) {
    Write-Host ('PASS R3-13 continuous paragraph, exact coordinate dialogue anchor, offline segment and visible progress: '+($clicked|ConvertTo-Json -Compress))
    Write-Host 'Span accessibility IDs are not exposed; clicked-highlight screenshot requires visual confirmation of the highlight'
  } else {
    Write-Host ('PASS R3-13 paragraph, exact Span click anchor and active highlight: '+($clicked|ConvertTo-Json -Compress))
  }
  } # End of non-Dock Player/Span scenario.
}
catch {
  $script:failure=$_.Exception.Message
  Write-Host "FAIL $script:failure"
  Write-Host $_.ScriptStackTrace
}
finally {
  if ($script:ownedTag) {
    # Only selected markers from this test app are saved; no raw device logs.
    if ($script:appProcess) {
      try { Read-PlayerLog | Set-Content -LiteralPath (Join-Path $evidence.FullName ('r3-player-'+$script:ownedTag+'-anchors.log')) -Encoding utf8 } catch {}
    }
    try {
      & hdc -t $Device shell aa force-stop $bundle | Out-Null
      Run-Case 'cleanup'
      $removed=Last-Match (Fixture-Markers) ('R3PLAYER_FIXTURE cleanup done tag='+[regex]::Escape($script:ownedTag))
      if (-not $removed) { throw 'Cleanup did not confirm this exact ownership tag' }
    } catch {
      if ($script:failure) { $script:failure += '; ' }
      $script:failure += 'Cleanup failed: '+$_.Exception.Message
    }
  }
}
if ($script:failure) { throw $script:failure }
if ($FloatingControlsOnly) {
  Write-Output 'PASS Round3 Player transcript bounds, floating controls, pause and last line; original fixture removed.'
} elseif ($ShelfDockOnly) {
  Write-Output 'PASS Round3 shelf Dock active/paused return and explicit original-book stop checks; original fixture removed. See individual label/idle route limitations above, and screenshots for icon confirmation.'
} else {
  Write-Output 'PASS Round3 player UI + real offline playback anchor checks; original fixture removed. Confirm visual highlight in the saved screenshot when coordinate fallback was used.'
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const script = readFileSync(new URL('./N73FinalUiRegression.ps1', import.meta.url), 'utf8');
const cast = readFileSync(new URL('../entry/src/main/ets/pages/CastLibrary.ets', import.meta.url), 'utf8');
const analysis = readFileSync(new URL('../entry/src/main/ets/pages/AnalysisSettings.ets', import.meta.url), 'utf8');
const player = readFileSync(new URL('../entry/src/main/ets/pages/Player.ets', import.meta.url), 'utf8');

function between(source, from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, `could not isolate ${from} ... ${to}`);
  return source.slice(start, end);
}

test('N73 device regression: PowerShell 5 script stays ASCII, uses public helpers and keeps the analysis key private', () => {
  assert.match(script, /^[\x00-\x7f]+$/, 'script must stay ASCII for Windows PowerShell 5 without a BOM');
  assert.ok(!script.includes('\uFEFF'));
  assert.ok(script.includes(". (Join-Path $PSScriptRoot 'AudioSessionUi.ps1')"));
  assert.ok(script.includes("[string]$FixtureBook = 'punctuation-layout'"));
  assert.ok(script.includes('$ErrorActionPreference = \'Stop\''));

  // The only profile field the script edits is the display name. It must not
  // reveal or replace the stored credential, or click the visibility control.
  assert.doesNotMatch(script, /Click-(?:Id|UiNode)[^\n]*analysisKeyVisibility/);
  assert.doesNotMatch(script, /SecureStore|analysisKey\b[^\n]*\.text|Write-Host[^\n]*credential/i);
  assert.ok(!script.includes('Get-Content') && !script.includes('Get-ChildItem'));
  assert.ok(script.includes("$tempName = 'N73R-' + (Get-Date -Format 'HHmmss')"));
});

test('N73/R2 device regression: compact-page IDs are pinned and the Player is checked read-only', () => {
  const required = [
    'pageBack', 'castSettingsCard', 'castModelRow', 'castBooksList', 'castDelete_*',
    'analysisNew', 'analysisProviderSelect', 'analysisName', 'analysisBase', 'analysisKey', 'analysisKeyVisibility',
    'analysisRefresh', 'analysisModelSelect', 'analysisProfile_*', 'analysisTest', 'analysisSave', 'analysisStatus', 'analysisDelete',
    'playerPage', 'playerBookTitle', 'playerProgress', 'playerStatus', 'playerSentenceList', 'playerSentence_*',
    'playerControls', 'playerPreviousChapter', 'playerPrevious', 'playerToggle', 'playerNext', 'playerNextChapter', 'playerVoiceRoles'
  ];
  for (const id of required) {
    assert.ok(script.includes("'" + id + "'"), `device script no longer waits for / asserts ${id}`);
  }
  assert.ok(!cast.includes('castEnabledToggle') && !cast.includes('castEnabledRow'), 'N109 switch is retired');
  assert.ok(!script.includes("Wait-UiNode $Device 'castEnabledRow'"), 'device script no longer waits for the retired switch row');
  assert.ok(script.includes('N109 retired multi-role switch is still rendered'), 'device script asserts the switch stays gone');
  assert.match(analysis, /\.id\('analysisName'\)/);
  assert.match(player, /\.id\('playerSentenceList'\)/);

  assert.doesNotMatch(script, /Click-(?:Id|UiNode)[^\n]*(?:analysisDelete|playerToggle|playerPrevious|playerPreviousChapter|playerNext|playerNextChapter|playerVoiceRoles|playerSentence_|shelfDelete)/);
  assert.ok(script.includes("Say 'INFO  Player is checked read-only: no play, pause, previous or next control is pressed.'"));
  assert.ok(script.includes("if ($HasProfile) {"));
});

test('N73/R2 device regression: measured geometry matches the compact N109/N110/N102 boxes', () => {
  const castLayout = between(script, 'function Assert-CastLayout', 'function Check-AnalysisTop');
  assert.ok(castLayout.includes("Assert-NearVp $leftGutter 20 'Cast page left gutter'"));
  assert.ok(castLayout.includes("Assert-NearVp ($rb[0] - $cb[0]) 16 'Cast settings row left inset'") === false);
  assert.ok(castLayout.includes("Assert-NearVp ($mb[0] - $cb[0]) 16 'castModelRow left inset'"));
  assert.ok(castLayout.includes("Assert-NearVp ($lb[0] - $script:VpLeft) 20 'Cast book list left gutter'"));
  assert.ok(castLayout.includes("N109 retired multi-role switch is still rendered"));

  const analysisBottom = between(script, 'function Assert-AnalysisBottom', 'function Scroll-AnalysisToTop');
  assert.ok(analysisBottom.includes('($viewportVp - 40.0 - 32.0 - 12.0) / 2.0'));
  assert.ok(analysisBottom.includes("Assert-NearVp ($tb[0] - $script:VpLeft) 36 'analysisTest left'"));
  assert.ok(analysisBottom.includes("Assert-NearVp (($script:VpLeft + $script:VpWidth) - $sb[2]) 36 'analysisSave right'"));
  assert.ok(analysisBottom.includes("($sb[0] - $tb[2]) 12 'analysisTest to analysisSave gap'"));
  assert.ok(analysisBottom.includes("Assert-MinVp (Get-NodeWidth $test) 44"));
  assert.ok(analysisBottom.includes("Assert-MinVp (Get-NodeWidth $save) 44"));

  const playerLayout = between(script, 'function Assert-PlayerLayout', 'function Restore-AnalysisProfile');
  assert.ok(playerLayout.includes("Assert-NearVp ($lb[0] - $script:VpLeft) 0 'playerSentenceList frame left'"));
  assert.ok(playerLayout.includes("Assert-NearVp ($fb[0] - $script:VpLeft) 20 'first Player sentence left'"));
  assert.ok(playerLayout.includes("Assert-NearVp (Get-NodeWidth $first) ($script:VpWidth / $script:Scale - 40.0) 'Player sentence width'"));
  assert.ok(playerLayout.includes("Assert-NearVp (Get-NodeWidth $toggle) 72 'playerToggle width'"));
  assert.ok(playerLayout.includes("Assert-NearVp (Get-NodeWidth $previousChapter) 44 'playerPreviousChapter width'"));
  assert.ok(playerLayout.includes("Assert-NearVp (Get-NodeWidth $nextChapter) 44 'playerNextChapter width'"));
  assert.ok(playerLayout.includes('N139 Player overview exceeded the 600vp cap'));
  assert.ok(playerLayout.includes("Assert-MinVp (Get-NodeWidth $roles) 44 'playerVoiceRoles width'"));

  // Keep the script's assumptions close to the rendered source.
  assert.ok(cast.includes(".padding({ left: 10, right: 6, top: 8, bottom: 8 }).width('100%').backgroundColor(this.tv().surface).borderRadius(16)"));
  assert.ok(cast.includes("List({ space: 8 })") && cast.includes(".padding({ left: 6, right: 6 })"));
  assert.ok(player.includes(".id('playerSentenceList').width('100%').constraintSize({ maxHeight: PLAYER_LIST_MAX_HEIGHT }).padding({ left: this.sentenceGutter(), right: this.sentenceGutter(), top: 8, bottom: 4 })"));
  assert.ok(player.includes(".id('playerToggle').type(ButtonType.Capsule).height(46).width(72)"));
  assert.ok(!player.includes("Text('点击任意一句，立即从这一句开始朗读').fontSize(12).fontColor('#5f6d5a')"));
  assert.ok(analysis.includes("id('analysisEdit_' + p.id).width(44).height(44)"));
});

test('R2 device regression: the retired switch walkthrough is gone and analysis save/restore stays reversible', () => {
  assert.ok(!script.includes("Wait-ToggleState 'castEnabledToggle'"), 'device flow no longer flips the retired switch');
  assert.ok(!script.includes('$hitX = [int][math]::Round($cx - 21.0 * $script:Scale)'), 'extended hit test for the retired toggle is removed');
  assert.ok(script.includes('N109: the multi-role switch is retired'));
  assert.ok(script.includes("Open-CastFromPanel") && script.includes("Wait-UiNode $Device 'castModelRow' 12"));

  // The remaining write check is the analysis display-name rotation. It stays reversible.
  assert.ok(script.includes('$script:NeedAnalysisRestore = $true'));
  assert.ok(script.includes('$script:NeedAnalysisRestore = $false'));
  assert.ok(script.includes('if ($script:NeedAnalysisRestore -and $script:AnalysisOriginalName)'));
  const editAt = script.indexOf("Set-InputText 'analysisName' $tempName");
  const armAt = script.indexOf('$script:NeedAnalysisRestore = $true', script.indexOf('$null = Scroll-AnalysisToTop'));
  assert.ok(armAt > 0 && editAt > armAt, 'analysis restore must be armed before editing the profile name');
  assert.doesNotMatch(script, /Click-(?:Id|UiNode)[^\n]*analysisProfile_|Click-(?:Id|UiNode)[^\n]*analysisNew/);

  // Reader -> Player flow and read-only checks remain.
  assert.ok(script.includes('$null = Open-FixtureBook $Device $FixtureBook -1'));
  assert.ok(script.includes('Set-ReaderControls $Device $true'));
  assert.ok(script.includes("Wait-ClickableNode 'readerBack'"));
  assert.ok(script.includes("$playerEntry = Wait-ClickableNode 'shelfRecentReading' 12"), 'N134 recent reading enters Reader from the shelf');
  assert.ok(script.includes("$listenCircle = Wait-ClickableNode 'readerFloatingListen' 10"), 'N134 idle Reader circle opens Player');
  assert.ok(script.includes("$null = Wait-UiNode $Device 'playerPage' 20"));
  assert.ok(script.includes("Wait-UiNode $Device 'playerSentenceList' 20"));
  assert.ok(script.includes("Assert-PlayerLayout"));
});

test('N134 device regression: idle circle opens Player and return accepts active or natural-idle circles; analysis editor scrolls back to top', () => {
  const playerFlow = between(script, "    # N134: recent reading opens Reader", "    Say 'N73 FINAL UI DEVICE REGRESSION: PASS");
  assert.ok(playerFlow.includes("$playerEntry = Wait-ClickableNode 'shelfRecentReading' 12"));
  assert.ok(playerFlow.includes("$null = Wait-UiNode $Device 'readerFloatingListen' 12"));
  assert.ok(playerFlow.includes('$null = Set-ReaderControls $Device $true'));
  assert.ok(playerFlow.includes("$entryStop = Get-NodeOrNull 'readerFloatingStop'"));
  assert.ok(playerFlow.includes("$listenCircle = Wait-ClickableNode 'readerFloatingListen' 10"));
  assert.ok(playerFlow.includes('Click-UiNode $Device $listenCircle | Out-Null'));
  assert.ok(playerFlow.includes("$null = Wait-UiNode $Device 'playerPage' 20"));
  assert.ok(playerFlow.includes("$null = Wait-UiNode $Device 'playerSentenceList' 20"));
  assert.ok(playerFlow.includes("$endState = 'active'") && playerFlow.includes("$endState = 'idle'"));
  assert.ok(playerFlow.includes('if (-not $playerNode -and $stopNode -and $circleNode) { $endState = \'active\'; break }'));
  assert.ok(playerFlow.includes('if (-not $playerNode -and -not $stopNode -and $circleNode) { $endState = \'idle\'; break }'));
  assert.ok(!/Wait-(?:UiNode|ClickableNode)[^\n]*readerFloatingStop/.test(playerFlow), 'stop X must never be waited for unconditionally');
  assert.ok(playerFlow.includes('if ($endState -eq \'active\')'));
  assert.ok(playerFlow.includes("Click-UiNode $Device $stopProbe | Out-Null"));
  assert.ok(playerFlow.includes('if (-not $stopLeft -and $circleNow) { $stopped = $true; break }'));
  assert.ok(playerFlow.includes('N134 short fixture was still reading after Player; the opposite-corner stop X ended it and restored the idle listen circle.'));
  assert.ok(playerFlow.includes('N134 short fixture finished naturally during the Player layout checks; returning Reader showed only the idle listen circle with no stop X and no live card.'));
  assert.ok(playerFlow.includes("& hdc -t $Device shell uitest uiInput keyEvent Back | Out-Null"));
  assert.ok(playerFlow.includes("Say 'PASS  Player -> shelf back stack is intact; Player transports stayed read-only and the N134 active/idle Reader return was verified.'"));
  assert.ok(!/Wait-(?:UiNode|ClickableNode)[^\n]*readerFloating(?:Toggle|OpenPlayer)/.test(playerFlow), 'retired Reader card controls are never awaited in the N134 flow');

  const analysisTop = between(script, 'function Check-AnalysisTop', 'function Assert-AnalysisBottom');
  assert.match(analysisTop, /function Check-AnalysisTop \{\s+Scroll-AnalysisEditorToTop\s+\$nodes = @\(Get-UiNodes \$Device\)/);
  for (const id of ['analysisNew', 'analysisProviderSelect', 'analysisName', 'analysisBase', 'analysisKey', 'analysisKeyVisibility', 'analysisRefresh', 'analysisModelSelect']) {
    assert.ok(analysisTop.includes("'" + id + "'"), `analysis top checks still require ${id}`);
  }
  assert.ok(!analysisTop.includes('AllowMissingProfile'), 'missing profiles must not skip the required top geometry');

  const scrollTop = between(script, 'function Scroll-AnalysisEditorToTop', 'function Check-AnalysisTop');
  assert.ok(scrollTop.includes("Swipe-Scroll 'Down'"));
  assert.ok(scrollTop.includes("[string]$_.id -eq 'analysisProviderSelect'"));
  assert.ok(scrollTop.includes('$providerProbe -and (Test-NodeInScrollableArea $providerProbe)'));
  assert.ok(script.includes("Wait-UiNode $Device 'analysisNew' 12"));
  assert.ok(script.includes('N123 empty state stays collapsed until the add key opens a new editor.'));
});

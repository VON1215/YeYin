import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const readTest = (path) => readFileSync(new URL('./' + path, import.meta.url), 'utf8');
const player = read('entry/src/main/ets/pages/Player.ets');
const overlay = read('entry/src/main/ets/components/ListeningPanel.ets');
const manager = read('entry/src/main/ets/pages/VoiceManager.ets');
const cast = read('entry/src/main/ets/pages/CastLibrary.ets');
const analysis = read('entry/src/main/ets/pages/AnalysisSettings.ets');
const settings = read('entry/src/main/ets/pages/Settings.ets');
const speech = read('entry/src/main/ets/service/Speech.ets');
const retiredListening = read('entry/src/main/ets/pages/Listening.ets');

function between(source, from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, `could not isolate ${from} ... ${to}`);
  return source.slice(start, end);
}

function lineOf(source, token) {
  const line = source.split('\n').find((candidate) => candidate.includes(token));
  assert.ok(line, `missing source line containing ${token}`);
  return line;
}

function assertOrder(source, tokens, label) {
  const positions = tokens.map((token) => source.indexOf(token));
  positions.forEach((position, index) => assert.ok(position >= 0, `${label}: missing ${tokens[index]}`));
  for (let index = 1; index < positions.length; index++) {
    assert.ok(positions[index] > positions[index - 1], `${label}: ${tokens[index]} must follow ${tokens[index - 1]}`);
  }
}

test('R2 N100: role voice metadata stays on one aligned row with fixed columns and no dot separators', () => {
  const role = between(overlay, '@Builder roleRow(', '@Builder listView()');
  const start = role.indexOf('// Fixed columns');
  const end = role.indexOf("}.width('100%').alignItems(VerticalAlign.Center)", start);
  assert.ok(start >= 0 && end > start, 'role metadata row must be present');
  const meta = role.slice(start, end);

  const voice = lineOf(meta, "id('roleVoiceName_'");
  assert.match(voice, /\.width\(64\)/);
  assert.match(voice, /\.maxLines\(1\)/);
  const feature = lineOf(meta, "id('roleVoiceFeature_'");
  assert.match(feature, /\.layoutWeight\(1\)/);
  assert.match(feature, /\.maxLines\(1\)/);
  const speed = lineOf(meta, "id('roleSpeedMeta_'");
  assert.match(speed, /\.width\(38\)/);
  assert.match(speed, /\.textAlign\(TextAlign\.End\)/);

  assert.ok(!meta.includes("' \u00b7 '") && !meta.includes("'\u00b7'"), 'metadata row must not render dot separators');
  assert.ok(!/join\([^)]*\u00b7/.test(meta), 'metadata row must not join values with a dot');
  assert.ok(meta.indexOf("id('roleSpeedMeta_'") > meta.indexOf("id('roleVoiceFeature_'"), 'speed stays the right-most column');
});

test('R2 N102: five icon controls fit 320vp exactly, with page header subtitle and role-settings entry', () => {
  const controls = between(player, '@Builder controls()', 'build() {');
  const ids = ['playerPreviousChapter', 'playerPrevious', 'playerToggle', 'playerNext', 'playerNextChapter'];
  assertOrder(controls, ids.map((id) => `id('${id}')`), 'player control order');
  for (const id of ['playerPreviousChapter', 'playerPrevious', 'playerNext', 'playerNextChapter']) {
    const line = lineOf(controls, `id('${id}')`);
    assert.match(line, /\.height\(46\)\.width\(44\)\.padding\(0\)/);
    assert.match(line, /ButtonType\.Normal/);
    assert.match(line, /accessibilityText\(/);
  }
  const toggle = lineOf(controls, "id('playerToggle')");
  assert.match(toggle, /ButtonType\.Capsule\)\.height\(46\)\.width\(72\)/);
  assert.match(controls, /AppIcon\(\{ name: this\.playing \? 'pause' : 'play', iconSize: 23, light: true \}\)/);
  assert.ok(!/(?<![A-Za-z])Text\(/.test(controls), 'five-button controls should be icon-only');
  const bar = lineOf(controls, "id('playerControls')");
  assert.match(bar, /\.justifyContent\(FlexAlign\.SpaceBetween\)/);
  assert.match(bar, /\.width\('100%'\)\.height\(46\)\.justifyContent\(FlexAlign\.SpaceBetween\)\.alignItems\(VerticalAlign\.Center\)/);
  assert.ok(!bar.includes('backgroundColor') && !bar.includes('.border('), 'N137 replaces the surrounding control card with five floating buttons');
  assert.ok(!bar.includes('.layoutWeight(1)'));

  // 320vp viewport minus two 20vp page gutters leaves 280vp of floating-button room.
  // 44 + 44 + 72 + 44 + 44 = 248vp, leaving 32vp for the four gaps on the smallest width.
  const innerAt320 = 320 - 2 * 20;
  assert.equal(innerAt320, 280);
  assert.equal(4 * 44 + 72, 248);
  assert.equal(innerAt320 - (4 * 44 + 72), 32);

  const hint = '\u70b9\u51fb\u4efb\u610f\u4e00\u53e5\uff0c\u7acb\u5373\u4ece\u8fd9\u4e00\u53e5\u5f00\u59cb\u6717\u8bfb';
  const header = lineOf(player, 'PageHeader({ title:');
  assert.ok(header.includes('subtitle:'), 'Player instruction must move into PageHeader.subtitle');
  assert.ok(header.includes('trailing:') && header.includes('this.voiceTrailing()'));
  assert.ok(header.includes(hint));
  assert.equal((player.match(new RegExp(hint, 'g')) || []).length, 1, 'the old bottom hint row must not be duplicated');

  const trailing = between(player, '@Builder voiceTrailing()', '@Builder controls()');
  assert.ok(trailing.includes("id('playerVoiceRoles')"));
  assert.match(lineOf(trailing, "id('playerVoiceRoles')"), /\.width\(44\)\.height\(44\)/);
  assert.ok(trailing.includes('this.openVoiceRoles()'));
  const opener = between(player, 'private openVoiceRoles(): void {', 'private async initialize()');
  assert.ok(opener.includes('this.showListening = true;'), 'N134 opens the listening panel inside the player');
  assert.ok(!opener.includes('pages/Reader'), 'N134 must not navigate away to Reader');
  assert.ok(player.includes('ListeningPanel({'), 'player hosts the shared listening panel');
  assert.ok(player.includes('bindSheet($$this.showListening, this.listeningPanel()'), 'listening panel is a sheet on the player');

  const chapter = between(player, 'private async moveChapter(', '@Builder voiceTrailing()');
  assert.match(chapter, /loadChapter\(nextChapter, 0, 0\)/);
  assert.match(chapter, /direction > 0 \? 0 : this\.sentences\.length - 1/);
  assert.match(player, /const PLAYER_LIST_MAX_HEIGHT: number = 600;/);
  const list = lineOf(player, "id('playerSentenceList')");
  assert.ok(list.includes('.constraintSize({ maxHeight: PLAYER_LIST_MAX_HEIGHT })'));
  assert.ok(list.includes(".padding({ left: this.sentenceGutter(), right: this.sentenceGutter(), top: 8, bottom: 4 })"));
});

test('R2 N108/N114: voice actions sit beside the name above the trait line without squeezing the root row', () => {
  assert.ok(manager.includes("id('voiceRow_' + voice.id)"));
  const cardLine = lineOf(manager, 'minHeight: 76');
  assert.ok(cardLine.includes(".padding({ left: 4, right: 4, top: 4, bottom: 4 })"));
  assert.ok(cardLine.includes(".width('100%')") && !cardLine.includes('.layoutWeight(1)'), 'the root row must not carry layoutWeight');

  const start = manager.indexOf('Text(voice.name)');
  const end = manager.indexOf('Text(voiceSubtitle(voice))', start);
  assert.ok(start >= 0 && end > start, 'voice card name/subtitle block must be present');
  const inline = manager.slice(start, end);
  assertOrder(inline, ["id('voiceSettings_' + voice.id)", "id('voiceEnabled_' + voice.id)", "id('voicePreview_' + voice.id)", "id('voiceRemove_' + voice.id)"], 'action order');
  for (const action of ['voiceSettings_', 'voicePreview_', 'voiceRemove_']) {
    assert.match(lineOf(inline, `id('${action}' + voice.id)`), /\.width\(44\)\.height\(44\)/);
  }
  const enabled = lineOf(inline, "id('voiceEnabled_' + voice.id)");
  assert.match(enabled, /responseRegion\(\{ x: -2, y: -9, width: 44, height: 44 \}\)/);
  assert.match(inline, /if \(!this\.batch && !this\.sorting\) \{/, 'actions stay hidden in batch and sorting modes');
  assert.ok(!inline.includes('justifyContent(FlexAlign.End)'), 'the retired bottom-right action row must be gone');
  assert.match(inline, /if \(!this\.batch && !this\.sorting\) \{\s*Row\(\{ space: 0 \}\)/, 'the four actions share the name row');
  assert.ok(inline.indexOf('voiceSettings_') > inline.indexOf('Row({ space: 0 })'));

  const name = lineOf(manager, 'Text(voice.name)');
  assert.match(name, /\.layoutWeight\(1\)/);
  assert.match(name, /\.maxLines\(2\)/);
  assert.match(name, /\.padding\(\{ left: 2 \}\)/);

  // 320 - list gutters (2*20) - card padding (2*4) - reorder handle (44) - four 44vp actions = 52vp.
  const nameBudgetAt320 = 320 - 2 * 20 - 2 * 4 - 44 - 4 * 44;
  assert.equal(nameBudgetAt320, 52);
  assert.equal(320 - 2 * 20 - 2 * 4 - 44, 228);
  assert.equal(4 * 44, 176);
});

test('R2 N109: CastLibrary has no multi-role toggle, forces cast enabled and keeps one whole-card open hit target', () => {
  assert.ok(!cast.includes('Toggle('), 'the multi-role switch must be retired');
  for (const retired of ['castEnabledToggle', 'castEnabledRow', 'castSaveError', 'castSaving']) {
    assert.ok(!cast.includes(retired), `stale cast control: ${retired}`);
  }
  assert.match(cast, /await Library\.setSetting\('castEnabled', 'true'\); Speech\.refreshVoiceConfig\(\);/);
  assert.match(lineOf(cast, "id('castBooksList')"), /\.padding\(\{ left: 6, right: 6 \}\)/);
  assert.match(cast, /List\(\{ space: 8 \}\)/);

  const card = lineOf(cast, ".padding({ left: 10, right: 6, top: 8, bottom: 8 })");
  assert.ok(card.includes('.borderRadius(16)') && card.includes(".width('100%')"));
  const left = between(cast, 'Row({ space: 10 }) {', "Button({ type: ButtonType.Circle }) { AppIcon({ name: 'trash-2'");
  assert.ok(left.includes('.onClick(() => this.open(item))'), 'the left information area must open the book');
  assert.ok(left.includes('.layoutWeight(1)'));
  assert.ok(left.includes('.width(42).height(48)'));
  assert.ok(left.includes('.constraintSize({ minHeight: 56 })'));
});

test('R2 N123/N133: saved analysis profiles stay compact strips and add/edit open a dedicated editor page', () => {
  const savedAt = analysis.indexOf('if (this.profiles.length > 0) {');
  const emptyAt = analysis.indexOf('} else {', savedAt);
  assert.ok(savedAt >= 0 && emptyAt > savedAt, 'saved strips and the empty hint are mutually exclusive');
  const saved = analysis.slice(savedAt, emptyAt);
  for (const id of ['analysisProfile_', 'analysisCardName_', 'analysisCardModel_', 'analysisCurrent_', 'analysisEdit_']) {
    assert.ok(saved.includes("id('" + id + "'"), `missing analysis card anchor ${id}`);
  }
  assertOrder(saved, ["id('analysisCardName_'", "id('analysisCardModel_'", "id('analysisCurrent_'", "id('analysisEdit_'"], 'analysis strip row order');
  assert.match(lineOf(saved, "id('analysisCardName_'"), /\.fontSize\(16\)/);
  assert.match(lineOf(saved, "id('analysisCardModel_'"), /\.fontSize\(13\)/);
  const current = lineOf(saved, "id('analysisCurrent_'");
  assert.match(current, /p\.id === this\.activeId/);
  assert.match(current, /\.fontSize\(11\)/);
  const edit = lineOf(saved, "id('analysisEdit_'");
  assert.match(edit, /\.width\(44\)\.height\(44\)/);
  assert.match(edit, /\.enabled\(!this\.busy\)/);
  assert.match(edit, /this\.openEdit\(p\)/);
  assert.match(edit, /accessibilityText\('编辑配置 ' \+ p\.name\)/);
  assert.ok(!edit.includes('showToast('), 'opening an editor must not only show a toast');
  assert.ok(!saved.includes('this.editorForm('), 'saved strips must not host the editor inline anymore');
  assert.ok(saved.includes(".padding({ left: 16, right: 8, top: 10, bottom: 10 }).alignItems(VerticalAlign.Center)"), 'N123 keeps the N110 strip header inset');
  const strip = lineOf(saved, "id('analysisProfile_' + p.id)");
  assert.ok(strip.includes("p.id === this.activeId ? this.tv().accentSoft : this.tv().surface"));
  assert.ok(strip.includes('.borderRadius(16)'));
  assert.ok(analysis.slice(emptyAt).includes("id('analysisEmptyHint')"));

  const builderAt = analysis.indexOf('@Builder editorForm(');
  assert.ok(builderAt >= 0, 'the shared editor builder must exist');
  const render = analysis.slice(analysis.indexOf('build() {', builderAt));
  const editorAt = render.indexOf('} else if (this.isEditor) {');
  const listAt = render.indexOf('} else {', editorAt);
  assert.ok(editorAt >= 0 && listAt > editorAt, 'list and editor are separate build branches');
  const editorBranch = render.slice(editorAt, listAt);
  assert.ok(editorBranch.includes("this.editorForm(this.creating ? '' : this.editingId)"), 'the editor page receives the new/edit mode');
  assert.ok(!render.slice(listAt).includes('this.editorForm('), 'the list page no longer expands the editor inline');
  const form = analysis.slice(builderAt);
  for (const field of ["id('analysisName')", "id('analysisBase')", "id('analysisKey')", "id('analysisModelSelect')", "id('analysisTest')", "id('analysisSave')"]) {
    assert.ok(form.includes(field), `the edit form must stay available: ${field}`);
  }
  const add = lineOf(analysis, "id('analysisNew')");
  assert.ok(add.includes('onClick(() => this.openNew())'), 'the add key only navigates; it does not reset the list in place');
  const openNew = between(analysis, 'private openNew(): void {', 'private openEdit(');
  assert.ok(openNew.includes("params: { analysisNew: true } as AnalysisRouteParams"));
  const openEdit = between(analysis, 'private openEdit(', 'private profile(');
  assert.ok(openEdit.includes("params: { analysisEditId: p.id } as AnalysisRouteParams"));
  assert.ok(analysis.includes("id('analysisDelete')"));
});

test('R2 N111/N122: plugin cards stay tight and the three TTS bridge actions fit one centered row', () => {
  const plugin = between(settings, '@Builder pluginManager()', '@Builder pluginEntry(');
  assert.match(plugin, /Column\(\{ space: 8 \}\)/);
  assert.match(plugin, /Row\(\{ space: 2 \}\) \{ ForEach\(record\.manifest\.actions \|\| \[\], \(action: PluginAction\) => \{/);
  assert.ok(plugin.includes(".width('100%').justifyContent(FlexAlign.Center)"), 'the three plugin actions share one centered single-line row');
  assert.ok(!plugin.includes('FlexWrap.Wrap'), 'the voice-bridge actions no longer wrap onto a second line');
  const action = lineOf(plugin, 'clear_synthesis_cache');
  assert.match(action, /\.height\(32\)\.fontSize\(12\)/);
  assert.match(action, /\.padding\(\{ left: 4, right: 4 \}\)\.borderRadius\(16\)/);
  assert.match(action, /\.margin\(\{ left: 1, right: 1 \}\)/);
  assert.match(action, /\.responseRegion\(\{ x: 0, y: -6, width: '100%', height: 44 \}\)/, 'the compact 32vp pills keep a 44vp hit band');
  assert.ok(!action.includes('bottom: 4'), 'no bottom margin remains to push a wrapped row apart');
  assert.equal((action.match(/\.height\(32\)/g) || []).length, 1, 'one compact style covers all three bridge actions');
  const card = lineOf(plugin, ".padding(12).backgroundColor(this.tv().surface).borderRadius(14)");
  assert.ok(card.includes(".width('100%')"));

  const entry = between(settings, '@Builder pluginEntry(', '@Builder readingPreferences()');
  assert.match(entry, /\.padding\(\{ left: 12, right: 12, top: 10, bottom: 10 \}\)/);
  assert.match(entry, /\.borderRadius\(14\)/);
  assert.match(entry, /\.constraintSize\(\{ minHeight: 56 \}\)/);
  assert.ok(!settings.includes('.row({'), 'Settings must not expose a shared row builder for this change');
});

test('R2 N113: concurrent preview is isolated from narration while the retired Listening page keeps its H1 guard', () => {
  const concurrent = between(speech, 'static async previewConcurrent(', 'private static async previewSystem(');
  assert.ok(concurrent.includes('await Speech.stopPreview()'));
  assert.ok(!/Speech\.(?:stop|pause|toggle|start|resume)\(/.test(concurrent), 'concurrent preview must not call narration controls');
  assert.ok(concurrent.includes('mode=concurrent'));
  assert.ok(concurrent.includes('Speech.previewSystem(') && concurrent.includes('Speech.previewFileAudio('));
  assert.ok(concurrent.includes('Speech.synthesize('));
  assert.ok(!concurrent.includes('activeBookId =') && !concurrent.includes('Speech.token ='));
  const previewFile = between(speech, 'private static async previewFileAudio(', 'static async preview(voice: Voice, speed: number = 1, owner:');
  assert.ok(previewFile.includes("console.info('JYSPEECH audio bytes=' + bytes.length + ' format=' + result.outputFormat + ' rate=' + speed)"), 'online preview must emit the audio-bytes marker awaited by the device scripts');

  const stop = between(speech, 'static async stopPreview()', '// N113:');
  assert.ok(stop.includes('Speech.previewGeneration++'));
  assert.ok(stop.includes("JYSPEECH preview stop mode=concurrent session=' + Speech.token"));
  // N113: never shut down a TextToSpeechEngine while narration may be speaking;
  // on the simulator preview shutdown also terminated the narration utterance.
  assert.ok(stop.includes('const active = !!(Speech.previewPlayer || Speech.previewFinish);'));
  assert.ok(stop.includes('if (engine && active)'));
  assert.ok(stop.includes('engine.stop()'));
  assert.ok(!stop.includes('engine.shutdown()'), 'stopPreview must not shut down shared-OS TTS engine');
  assert.ok(stop.includes('await player.release()'));

  const previewSystem = between(speech, 'private static async previewSystem(', 'private static async previewFileAudio(');
  assert.match(speech, /name: 'jianyeNarration'/, 'narration needs its own engine name');
  assert.match(previewSystem, /name: 'jianyePreview'/, 'preview needs a distinct engine name');
  assert.ok(previewSystem.includes('Speech.previewEngine && Speech.previewPerson === person'), 'preview should reuse its engine for the same person');
  assert.ok(!previewSystem.includes('Speech.previewEngine?.shutdown'), 'replacement preview must not shut down a live engine');
  assert.ok(speech.includes('private static previewPerson: number = 0;'));

  assert.match(speech, /static previewBlockedMessage\(\): string/);
  assert.match(speech, /static async preview\(/);
  assert.ok(retiredListening.includes('Speech.previewBlockedMessage()'));
  assert.ok(retiredListening.includes('Speech.preview(voice, speed, owner)'));

  assert.ok(overlay.includes('private previewSeq: number'));
  assert.ok(overlay.includes('Speech.previewConcurrent(voice, speed, owner)'));
  assert.ok(overlay.includes('Speech.stopPreview()'));
  assert.ok(!overlay.includes('Speech.preview('), 'ListeningPanel must not use the legacy blocking preview');
  assert.ok(!overlay.includes('previewBlockedMessage'));
  assert.ok(overlay.includes('if (this.previewSeq === seq)'));

  const managerPreview = between(manager, 'private async preview(voice: Voice)', 'private async dropVoice(');
  assert.ok(managerPreview.includes('Speech.previewConcurrent(voice, voice.speed)'));
  assert.ok(managerPreview.includes('Speech.stopPreview()'));
  assert.ok(!managerPreview.includes('Speech.stop('));
  assert.ok(managerPreview.includes('this.previewSeq++'));
  const hide = lineOf(manager, 'onPageHide(): void');
  assert.ok(hide.includes('Speech.stopPreview()'));
  assert.ok(!manager.includes('Speech.preview('), 'VoiceManager must not use the legacy blocking preview');
});

test('R2 device regressions: concurrent-preview markers and narration-untouched checks replace the old toggle flow', () => {
  const guard = readTest('AudioPreviewGuardRegression.ps1');
  assert.match(guard, /^[\x00-\x7f]+$/, 'device script must stay ASCII');
  assert.ok(!guard.includes('preview-toggle'), 'old single preview owner marker must be gone');
  assert.ok(guard.includes("$previewMarker = 'JYSPEECH preview requested mode=concurrent'"));
  assert.ok(guard.includes('function Assert-NarrationUntouched'));
  assert.ok(guard.includes('mode=concurrent'));
  assert.ok(guard.includes('Assert-NarrationUntouched $previewLog'));
  assert.ok(guard.includes('multiRolePanel'));

  const panelScript = readTest('ListeningPanelRegression.ps1');
  assert.ok(panelScript.includes('preview requested mode=concurrent'));
  assert.ok(!panelScript.includes('preview-toggle'));
  assert.match(panelScript, /preview \(stop mode=concurrent\|finished\)/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  COLOR_WHEEL_INNER_SIZE,
  COLOR_WHEEL_OUTER_SIZE,
  COLOR_WHEEL_RADIUS,
  LISTENING_COLOR_PANEL_HEIGHT,
  LISTENING_GUTTER,
  LISTENING_HIGHLIGHT_DOT,
  LISTENING_HIGHLIGHT_SWATCH,
  LISTENING_PANEL_HEIGHT,
  VOICE_MANAGER_GUTTER,
  highlightSwatchRowWidth,
  listeningPanelHeight,
  voiceCardTextWidth
} from '../entry/src/main/ets/model/ListeningPanelLayout.ts';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const PLAYER_LIST_MAX_HEIGHT = 600;
const reader = read('entry/src/main/ets/pages/Reader.ets');
const panel = read('entry/src/main/ets/components/ListeningPanel.ets');
const color = read('entry/src/main/ets/components/ColorWheel.ets');
const manager = read('entry/src/main/ets/pages/VoiceManager.ets');
const player = read('entry/src/main/ets/pages/Player.ets');

function blockAfter(source, marker) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, 'missing source block: ' + marker);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') { depth++; }
    else if (source[i] === '}') { depth--; if (depth === 0) { return source.slice(start, i + 1); } }
  }
  assert.fail('unbalanced source block: ' + marker);
}
const lineOf = (source, token) => source.split('\n').find((line) => line.includes(token)) || '';

test('N73-C/N84/N150 listening sheet is a 420vp list card and expands to the 480vp card while the color editor is open', () => {
  assert.equal(LISTENING_PANEL_HEIGHT, 420, 'N150: the list no longer takes 90% of the sheet');
  assert.equal(LISTENING_COLOR_PANEL_HEIGHT, 480);
  assert.equal(listeningPanelHeight(false), 420);
  assert.equal(listeningPanelHeight(false, 20), 440, 'N150: the list card adds the same N147 floating chrome');
  assert.equal(listeningPanelHeight(true), 480);
  assert.equal(listeningPanelHeight(true, 20), 500, 'N147: floating chrome is added to the colour card');
  assert.match(reader, /import\s+\{\s*listeningPanelHeight\s*\}\s+from\s+'\.\.\/model\/ListeningPanelLayout'/);
  assert.match(reader, /@State\s+listeningColorOpen:\s*boolean\s*=\s*false/);
  assert.match(reader, /onColorPanel:\s*\(open:\s*boolean\):\s*void\s*=>\s*\{\s*this\.listeningColorOpen\s*=\s*open;\s*\}/);
  assert.match(reader, /bindSheet\(\$\$this\.showListening,\s*this\.listeningPanel\(\),\s*\{\s*height:\s*listeningPanelHeight\(this\.listeningColorOpen,\s*READER_FLOATING_SHEET_CHROME\)/);
  assert.match(reader, /onWillDisappear:\s*\(\):\s*void\s*=>\s*\{\s*this\.listeningColorOpen\s*=\s*false;\s*this\.applyWindowStyle\(\);\s*\}\s*\}\)/);
  // Existing N44 script finds onClose by this exact leading shape: keep showListening first.
  assert.match(reader, /onClose:\s*\(\):\s*void\s*=>\s*\{\s*this\.showListening\s*=\s*false;\s*this\.listeningColorOpen\s*=\s*false;\s*\}/);
  assert.match(panel, /onColorPanel:\s*\(open:\s*boolean\)\s*=>\s*void\s*=\s*\(_open:\s*boolean\):\s*void\s*=>\s*\{\s*\}/);
  assert.match(panel, /this\.view\s*=\s*'color';\s*this\.onColorPanel\(true\);/);
  assert.match(blockAfter(panel, 'private closePanel(): void'), /this\.onColorPanel\(false\)/);
  assert.match(blockAfter(panel, 'private goBack(): void'), /this\.onColorPanel\(false\)/);
});

test('N73-C highlight card stays two-row and 320vp-safe; N101 shrinks the visible dots inside 44vp wrappers', () => {
  assert.equal(LISTENING_GUTTER, 16);
  assert.equal(LISTENING_HIGHLIGHT_DOT, 30);
  assert.equal(LISTENING_HIGHLIGHT_SWATCH, 44);
  assert.ok(LISTENING_HIGHLIGHT_DOT < LISTENING_HIGHLIGHT_SWATCH, 'N101 dot must be visibly smaller than its touch wrapper');
  assert.equal(highlightSwatchRowWidth(), 252);
  const availableAt320 = 320 - 2 * LISTENING_GUTTER - 16 - 12;
  assert.ok(highlightSwatchRowWidth() <= availableAt320, 'five 44vp targets plus gaps must fit a 320vp card');
  const row = blockAfter(panel, '@Builder highlightRow()');
  assert.match(row, /Column\(\{ space: 8 \}\)/);
  assert.match(row, /justifyContent\(FlexAlign\.SpaceBetween\)/);
  assert.match(row, /id\('speechHighlights'\)/);
  assert.match(row, /padding\(\{ left: 16, right: 12, top: 10, bottom: 10 \}\)\.backgroundColor\(this\.tv\(\)\.surface\)\.borderRadius\(18\)/);
  for (const swatch of ['#dce6c9', '#f4dfad', '#d5e6f3', '#efd6e0']) { assert.ok(row.includes(swatch), swatch); }
  assert.match(row, /\.width\(LISTENING_HIGHLIGHT_DOT\)\s*\.height\(LISTENING_HIGHLIGHT_DOT\)\s*\.backgroundColor\(color\)\s*\.borderRadius\(LISTENING_HIGHLIGHT_DOT \/ 2\)/);
  assert.match(row, /\.width\(44\)\s*\.height\(44\)\s*\.accessibilityText\('朗读高亮颜色 '/);
  assert.match(row, /\.border\(\{ width: this\.highlightColor === color \? 2 : 0, color: this\.tv\(\)\.primary \}\)/);
  assert.match(row, /accessibilityText\('朗读高亮颜色 ' \+ color \+ \(this\.highlightColor === color \? '，已选中' : ''\)\)/);
  assert.match(row, /\.id\('speechHighlightColor'\)\s*\.width\(44\)\s*\.height\(44\)/);
  assert.match(row, /onClick\(\(\) => this\.chooseHighlightColor\(color\)\)/);
  assert.match(row, /this\.view = 'color'; this\.onColorPanel\(true\);/);
  assert.match(row, /点按色块立即保存/);
});

test('N73-C/N101 custom color popup uses the shared HSV picker with top actions and a body-width preview', () => {
  assert.match(color, /Column\(\{ space: COLOR_WHEEL_GAP \}\)/);
  assert.match(color, /\.id\('highlightColorCard'\)\s*\.padding\(COLOR_WHEEL_PADDING\)\s*\.width\('100%'\)\s*\.backgroundColor\(this\.tv\(\)\.surface\)\s*\.borderRadius\(20\)/);
  assert.match(color, /id\('highlightColorClose'\)[\s\S]{0,80}?\.width\(40\)\.height\(40\)[\s\S]{0,120}?accessibilityText\('返回高亮颜色列表'\)/);
  assert.match(color, /id\('highlightColorCancel'\)\s*\.width\(44\)\.height\(44\)\s*\.onClick\(\(\) => this\.onCancel\(\)\)/);
  assert.match(color, /onCancel:\s*\(\)\s*=>\s*void\s*=\s*\(\):\s*void\s*=>\s*\{\s*\}/);
  assert.match(color, /onSave:\s*\(color:\s*string\)\s*=>\s*void/);
  assert.match(color, /HsvColorPicker\(\{[\s\S]*?rectId: 'highlightColorWheel'[\s\S]*?brightnessId: 'highlightBrightness'[\s\S]*?hexInputId: 'speechHighlightHex'[\s\S]*?rgbId: 'speechHighlightRgb'[\s\S]*?dotId: 'speechHighlightDot'/);
  assert.match(color, /id\('highlightColorSave'\)[\s\S]{0,120}?\.width\(44\)\.height\(44\)[\s\S]{0,180}?\.onClick\(\(\) => this\.onSave\(this\.draftColor\)\)/);
  assert.match(color, /AppIcon\(\{ name: 'check', iconSize: 22, light: true \}\)/);
  assert.match(color, /Span\('正在朗读这段文字'\)/);
  assert.match(color, /\.textBackgroundStyle\(\{ color: this\.draftColor, radius: 3 \}\)/);
  assert.match(color, /\.padding\(\{ left: this\.previewInset\(\), right: this\.previewInset\(\) \}\)/);
  assert.match(color, /\.lineHeight\(this\.previewLineHeight\(\)\)/);
  assert.match(color, /\.letterSpacing\(this\.previewLetterSpacing\(\)\)/);
  assert.doesNotMatch(color, /Button\('取消'\)|Button\('保存颜色'\)|Text\('正在朗读的句子'\)/);
  assert.doesNotMatch(color, /sweepGradient\(|radialGradient\(|wheelColor\(/);
  assert.doesNotMatch(color, /color:\s*'#415643'/);
});

test('N73-C color view returns the sheet to list height on save, cancel and close', () => {
  const view = blockAfter(panel, '@Builder colorView()');
  assert.match(view, /onCancel:\s*\(\):\s*void\s*=>\s*\{\s*this\.view = 'list';\s*this\.onColorPanel\(false\);\s*\}/);
  assert.match(view, /onSave:\s*\(color:\s*string\):\s*void\s*=>\s*\{\s*this\.saveHighlightColor\(color\);\s*\}/);
  const save = blockAfter(panel, 'private async saveHighlightColor(');
  assert.match(save, /if \(this\.colorSaving\) \{ return; \}/);
  assert.match(save, /await Library\.setSetting\('speechHighlight', color\);/);
  assert.match(save, /this\.highlightColor = color;[\s\S]*?this\.onHighlightColor\(color\);[\s\S]*?this\.view = 'list';[\s\S]*?this\.onColorPanel\(false\);/);
  assert.match(save, /catch \(e\) \{[\s\S]*?showToast\(\{ message: detail \? '颜色保存失败：' \+ detail : '颜色保存失败，请重试' \}\);/);
  assert.match(save, /finally \{\s*this\.colorSaving = false;\s*\}/);
  assert.match(view, /\.id\('highlightColorSheet'\)\s*\.width\('100%'\)\.height\('100%'\)\s*\.scrollBar\(BarState\.Off\)\s*\.padding\(\{\s*left: Math\.max\(0, Math\.min\(16, Library\.style\.horizontalMargin - COLOR_WHEEL_PADDING\)\),\s*right: Math\.max\(0, Math\.min\(16, Library\.style\.horizontalMargin - COLOR_WHEEL_PADDING\)\),\s*top: 6,\s*bottom: 8\s*\}\)\s*\.backgroundColor\(this\.tv\(\)\.bg\)/);
});

test('N73-C role cards keep m10048 semantics, readable metadata and the independent preview', () => {
  const row = blockAfter(panel, '@Builder roleRow(');
  assert.doesNotMatch(row, /\bButton\s*\(/);
  assert.doesNotMatch(row, /[▶▸▾▼]/);
  const name = lineOf(row, "id('roleVoiceName_' + index)");
  const feature = lineOf(row, "id('roleVoiceFeature_' + index)");
  const speed = lineOf(row, "id('roleSpeedMeta_' + index)");
  for (const line of [name, feature, speed]) {
    assert.ok(line.length > 0);
    assert.match(line, /\.fontSize\(12\)/);
  }
  assert.match(name, /Text\(this\.voiceName\(role\.voice\)\)\.id\('roleVoiceName_' \+ index\)/);
  assert.match(feature, /Text\(this\.roleVoiceFeature\(role\.voice,role\)\)\.id\('roleVoiceFeature_' \+ index\)/);
  assert.match(speed, /Text\(role\.speed\.toFixed\(1\) \+ '×'\)\.id\('roleSpeedMeta_' \+ index\)/);
  assert.match(row, /\.borderRadius\(18\)/);
  const cardClick = row.indexOf('.onClick(() => this.startEdit(index, false))');
  const previewCall = row.indexOf('this.previewButton(role.voice, role.speed');
  assert.ok(cardClick >= 0 && previewCall > cardClick);
  assert.equal((row.match(/startEdit\(/g) || []).length, 1);
  assert.match(blockAfter(panel, 'private startEdit('), /this\.view = openVoice \? 'voice' : 'role'/);
  assert.match(row, /id\('roleRow_' \+ index\)/);
});

test('N73-C ListeningPanel replaces low-contrast metadata with readable helper sizes and colors', () => {
  for (const oldColor of ['#929b89', '#8b9781', '#919b88', '#8e9988', '#b0b7a8', '#849077', '#9a764c']) {
    assert.ok(!panel.includes(oldColor), 'old low-contrast color still present: ' + oldColor);
  }
  assert.match(panel, /\.width\('100%'\)\.height\('100%'\)\.padding\(\{ left: 16, right: 16, top: 4, bottom: 12 \}\)\.backgroundColor\(this\.tv\(\)\.bg\)/);
  const list = blockAfter(panel, '@Builder listView()');
  assert.match(list, /id\('listeningManageVoices'\)[\s\S]{0,160}?\.height\(48\)/);
  assert.match(list, /id\('listeningAnalyze'\)[\s\S]{0,80}?\.height\(44\)/);
  assert.match(list, /\.fontColor\(this\.tv\(\)\.muted\)\s*\.lineHeight\(20\)/);
  assert.match(panel, /id\('listeningVoiceCancel'\)[\s\S]{0,100}?\.height\(48\)/);
  assert.match(panel, /id\('listeningRoleSave'\)[\s\S]{0,140}?\.height\(48\)/);
  assert.match(panel, /id\('listeningRoleSave'\)/);
  assert.match(panel, /id\('listeningRoleError'\)\.fontSize\(13\)\.fontColor\(this\.tv\(\)\.dangerText\)/);
});

test('N73-C VoiceManager search card no longer overflows and batch controls meet the 44vp target', () => {
  assert.ok(!manager.includes("width('89%')"));
  assert.ok(!manager.includes('margin({ left: 22, right: 22, bottom: 16 })'));
  assert.equal(VOICE_MANAGER_GUTTER, 20);
  assert.match(manager, /\}\.padding\(16\)\.width\('100%'\)\.backgroundColor\(this\.tv\(\)\.surface\)\.borderRadius\(20\)\s*\}\.width\('100%'\)\.padding\(\{ left: 20, right: 20, bottom: 16 \}\)\.alignItems\(VerticalAlign\.Center\)/);
  const search = lineOf(manager, "id('voiceSearch')");
  assert.match(search, /height\(44\)/);
  const listLine = lineOf(manager, "padding({ left: 20, right: 20, bottom: 24 })");
  assert.ok(listLine.length > 0);
  for (const id of ['voiceSelectAll', 'voiceBatchEnable', 'voiceBatchDisable', 'voiceBatchRemove']) {
    const line = lineOf(manager, "id('" + id + "')");
    assert.match(line, /\.height\(44\)/, id + ' must be at least 44vp tall');
  }
  for (const line of [lineOf(manager, 'voiceSelectAll'), lineOf(manager, 'voiceBatchEnable'), lineOf(manager, 'voiceBatchDisable'), lineOf(manager, 'voiceBatchRemove')]) {
    assert.match(line, /\.padding\(\{ left: 10, right: 10 \}\)/);
  }
  assert.match(manager, /id\('voiceBatchActions'\)\.width\(44\)\.height\(44\)/);
  assert.match(manager, /id\('voiceEditClose'\)[\s\S]{0,120}?\.width\(44\)\.height\(44\)/);
  assert.match(manager, /\.accessibilityText\('关闭音色设置'\)/);
  assert.match(manager, /id\('voiceEditSave'\)\.height\(48\)/);
  for (const oldColor of ['#7f8c79', '#87927f', '#7b8971']) {
    assert.ok(!manager.includes(oldColor), 'old low-contrast helper color still present: ' + oldColor);
  }
});

test('N73-C/R2 voice card inline action and name budgets stay valid at 320vp and 360vp', () => {
  assert.equal(voiceCardTextWidth(320), 214, 'legacy full-width helper remains unchanged');
  const cardInner = (viewport) => viewport - 2 * VOICE_MANAGER_GUTTER - 2 * 4;
  const textColumn = (viewport) => cardInner(viewport) - 44;
  const actionRow = 4 * 44;
  assert.equal(cardInner(320), 272);
  assert.equal(textColumn(320), 228, 'name/action row width after the 44vp handle at 320vp');
  assert.equal(actionRow, 176);
  for (const viewport of [320, 360, 412]) {
    assert.ok(actionRow < textColumn(viewport), 'four action targets fit beside the grip at ' + viewport);
    assert.ok(textColumn(viewport) - actionRow >= 48, 'the name keeps at least three CJK characters beside the actions at ' + viewport);
  }
  assert.equal(textColumn(320) - actionRow, 52, '320vp leaves a 52vp name slot; names may wrap up to two lines');
  const card = manager.slice(manager.indexOf('ListItem() {'), manager.indexOf("}.id('voiceRow_'"));
  assert.match(card, /constraintSize\(\{ minHeight: 76 \}\)/);
  assert.match(card, /\.padding\(\{ left: 4, right: 4, top: 4, bottom: 4 \}\)/);
  assert.match(card, /Text\(voice\.name\)\.fontSize\(17\)/);
  assert.match(card, /Text\(voiceSubtitle\(voice\)\)\.fontSize\(12\)\.fontColor\(this\.tv\(\)\.muted\)/);
  const nameAt = card.indexOf('Text(voice.name)');
  const actionAt = card.indexOf("Row({ space: 0 }) {", nameAt + 1);
  assert.ok(actionAt > nameAt && actionAt < card.indexOf('Text(voiceSubtitle(voice))'), 'N108: action row shares the name line above the trait line');
  assert.match(card.slice(nameAt, card.indexOf('Text(voiceSubtitle(voice))')), /Text\(voice\.name\)[\s\S]*?voiceSettings_[\s\S]*?voiceRemove_[\s\S]*?\.alignItems\(VerticalAlign\.Center\)/);
  assert.ok(!card.includes(".justifyContent(FlexAlign.End)"), 'N108 action row no longer occupies a separate bottom row');
  assert.ok(card.indexOf("id('voiceSettings_'") > card.indexOf("id('voiceRemove_'") - 1400, 'N108 action row still exposes the four stable hooks');
  assert.match(card, /id\('voiceReorder_' \+ voice\.id\)\.width\(44\)\.height\(44\)/);
  for (const id of ['voiceSettings_', 'voiceEnabled_', 'voicePreview_', 'voiceRemove_']) { assert.ok(card.includes(id)); }
});

test('N102/N73-C Player keeps body readability while adding chapter turns, header roles and an overview cap', () => {
  const controls = blockAfter(player, '@Builder controls()');
  assert.match(controls, /id\('playerControls'\)\.width\('100%'\)\.height\(46\)\.justifyContent\(FlexAlign\.SpaceBetween\)\.alignItems\(VerticalAlign\.Center\)/);
  const controlsBar = lineOf(controls, "id('playerControls')");
  assert.ok(!controlsBar.includes('backgroundColor') && !controlsBar.includes('.border(') && !controlsBar.includes('.shadow('), 'N137: controls float without a surrounding card');
  for (const id of ['playerPreviousChapter', 'playerPrevious', 'playerToggle', 'playerNext', 'playerNextChapter']) { assert.match(lineOf(controls, id), /\.height\(46\)/); }
  assert.match(lineOf(controls, "id('playerToggle')"), /\.height\(46\)\.width\(72\)\.padding\(0\)\.borderRadius\(23\)\.backgroundColor\(this\.tv\(\)\.primary\)/);
  for (const id of ['playerPreviousChapter', 'playerPrevious', 'playerNext', 'playerNextChapter']) { assert.ok(lineOf(controls, id).includes('.backgroundColor(this.tv().accentSoft).shadow({ radius: 12'), id + ' shares the soft floating pill style'); }
  const sideWidths = [...controls.matchAll(/id\('(?:playerPreviousChapter|playerPrevious|playerNext|playerNextChapter)'\)[\s\S]*?\.width\((\d+)\)/g)].map((m) => Number(m[1]));
  assert.deepEqual(sideWidths, [44, 44, 44, 44], 'four side buttons must stay 44vp for the 320vp budget');
  assert.equal(4 * 44 + 72, 248, 'five floating controls fit inside the 280vp content width at 320vp');
  assert.match(player, /Row\(\) \{ \}\.width\(2\)\.height\(14\)\.backgroundColor\(this\.tv\(\)\.accent\)\.borderRadius\(1\)/, 'chapter buttons carry the vertical bar cue');
  assert.match(player, /AppIcon\(\{ name: 'audio-lines', iconSize: 22 \}\)/);
  assert.match(lineOf(player, "id('playerVoiceRoles')"), /\.width\(44\)\.height\(44\)/);
  assert.ok(player.includes('PageHeader({ title: \'听书\', subtitle: this.sentences.length > 0 ? \'点击任意一句，立即从这一句开始朗读\' : \'\', trailing: (): void => { this.voiceTrailing(); }'), 'N102 moves the hint under 听书 and puts the role button at top-right');
  assert.ok(!player.includes("Text('点击任意一句，立即从这一句开始朗读').fontSize(12).fontColor('#5f6d5a')"), 'N102 removes the bottom hint row');
  assert.equal(PLAYER_LIST_MAX_HEIGHT, 600, 'N139 expands the overview scroll region to fill the available vertical space');
  assert.match(player, /const PLAYER_LIST_MAX_HEIGHT: number = 600;/);
  assert.match(player, /\.constraintSize\(\{ maxHeight: PLAYER_LIST_MAX_HEIGHT \}\)/);
  assert.match(player, /Column\(\) \{\s*Stack\(\{ alignContent: Alignment\.TopStart \}\) \{\s*List\(\{ space: 0, scroller: this\.scroller \}\)[\s\S]*?\.constraintSize\(\{ maxHeight: PLAYER_LIST_MAX_HEIGHT \}\)[\s\S]*?\}\.width\('100%'\)\.layoutWeight\(1\)\.justifyContent\(FlexAlign\.Center\)/);
  const list = lineOf(player, "id('playerSentenceList')");
  assert.match(list, /\.padding\(\{ left: this\.sentenceGutter\(\), right: this\.sentenceGutter\(\), top: 8, bottom: 4 \}\)/);
  const sentence = player.slice(player.indexOf("id(index === this.activeIndex ? 'playerSentence_'"), player.indexOf('}, (sentence: PlayerSentence, index: number)'));
  assert.match(sentence, /\.fontSize\(this\.sentenceFontSize\(sentence\) \+ 'vp'\)/);
  assert.match(sentence, /\.lineHeight\(this\.sentenceLineHeight\(sentence\)\)/);
  assert.ok(!sentence.includes('.padding({ left: 16'), 'N142 sentence typography comes from the reader style');
  assert.match(lineOf(player, "id('playerProgress')"), /fontColor\(this\.tv\(\)\.muted\)/);
  assert.match(lineOf(player, "id('playerRetry')"), /\.height\(44\)/);
  assert.match(lineOf(player, "id('playerInlineRetry')"), /\.height\(44\)/);
  assert.ok(!player.includes('#879284'));
  for (const id of ['playerSentenceList', 'playerPreviousChapter', 'playerPrevious', 'playerToggle', 'playerNext', 'playerNextChapter', 'playerVoiceRoles', 'playerProgress', 'playerStatus']) { assert.ok(player.includes(id)); }
});

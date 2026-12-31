import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../entry/src/main/ets/', import.meta.url));
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const reader = read('pages', 'Reader.ets');
const panel = read('components', 'ListeningPanel.ets');
const oldPage = read('pages', 'Listening.ets');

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

test('N44 Reader opens the in-page Listening panel instead of navigating', () => {
  assert.match(reader, /import\s+\{\s*ListeningPanel\s*\}\s+from\s+'\.\.\/components\/ListeningPanel'/);
  assert.doesNotMatch(reader, /pages\/Listening/);
  const listen = reader.slice(reader.indexOf(".id('readerListen')"), reader.indexOf(".id('readerMore')"));
  assert.match(listen, /showListening\s*=\s*true/);
  assert.match(listen, /this\.controls\s*=\s*false/);
  assert.doesNotMatch(listen, /pushUrl|replaceUrl/);
  assert.match(reader, /ListeningPanel\(\{[\s\S]*?book:\s*this\.book/);
  assert.match(reader, /onClose:\s*\(\):\s*void\s*=>\s*\{\s*this\.showListening\s*=\s*false;/);
  assert.match(reader, /bindSheet\(\$\$this\.showListening,\s*this\.listeningPanel\(\)/);
});

test('N44 panel participates in Reader modal lifecycle and keeps the reader page mounted', () => {
  assert.match(reader, /@State\s+@Watch\('pauseBackground'\)\s+showListening:\s*boolean\s*=\s*false/);
  const position = reader.slice(reader.indexOf('this.followingSpeech && !this.loading'), reader.indexOf('this.open(chapter, paragraph, character)'));
  assert.match(position, /!this\.showListening/);
  const back = blockAfter(reader, 'onBackPress(): boolean {');
  assert.match(back, /showListening/);
  const volume = reader.slice(reader.indexOf('private syncVolumeKeys(): void'), reader.indexOf('private keepAwake(): void'));
  assert.match(volume, /!this\.showListening/);
  assert.match(reader, /this\.highlightColor\s*=\s*color/);
  assert.match(reader, /this\.showListening\s*=\s*false;[\s\S]*?pushUrl\(\{ url: 'pages\/Settings'/);
});

test('N44 panel previews on a dedicated channel so H1 narration state stays untouched', () => {
  assert.doesNotMatch(panel, /Speech\.onChange\s*=/);
  assert.match(panel, /Speech\.subscribeState\(/);
  const preview = blockAfter(panel, 'private async previewVoice(');
  assert.doesNotMatch(preview, /Speech\.previewBlockedMessage\(\)/, 'N113 preview is allowed while narration plays');
  assert.doesNotMatch(preview, /\bSpeech\.preview\(/, 'compact panel uses the concurrent preview channel');
  assert.doesNotMatch(preview, /Speech\.stop\('preview/, 'preview toggle must not stop the narration session');
  const toggle = preview.indexOf('if (this.previewPlaying && this.previewId === owner)');
  const stopPreview = preview.indexOf('await Speech.stopPreview();');
  const request = preview.indexOf('await Speech.previewConcurrent(voice, speed, owner);');
  assert.ok(toggle >= 0 && stopPreview > toggle && request > stopPreview, 'self-toggle stops only preview, then a new preview uses the dedicated channel');
  assert.match(preview, /catch \(e\) \{[\s\S]*?showToast/);
  assert.match(preview, /this\.previewSeq === seq/);
  assert.match(panel, /this\.previewHint \|\| this\.status/);
  assert.match(panel, /Speech\.stopPreview\(\)/);
  assert.match(panel, /aboutToDisappear\(\): void/);
});

test('N44 role preview keeps distinct owners for rows, picker and editor draft', () => {
  assert.match(panel, /'role:' \+ role\.name/);
  assert.match(panel, /'picker:' \+ voice\.id/);
  assert.match(panel, /'picker:selected'/);
  assert.match(panel, /\.id\('rolePreview_' \+ owner\)/);
  assert.match(panel, /this\.previewId === owner && this\.previewPlaying/);
});

test('N44 compact role row removes the three action buttons and keeps only the preview control', () => {
  const row = blockAfter(panel, '@Builder roleRow(');
  assert.doesNotMatch(row, /\bButton\s*\(/, 'the role card must not render the old voice/speed/custom buttons');
  assert.doesNotMatch(row, /id\('roleVoice_' \+ index\)/);
  assert.doesNotMatch(row, /id\('roleSpeed_' \+ index\)/);
  assert.doesNotMatch(row, /id\('roleCustom_' \+ index\)/);
  assert.doesNotMatch(row, /Text\('音色'\)/);
  assert.doesNotMatch(row, /Button\('语速|Text\('语速/);
  assert.doesNotMatch(row, /Text\('自定义'\)/);
  assert.match(row, /this\.previewButton\(role\.voice, role\.speed, 'role:' \+ role\.name\)/);
  assert.match(row, /id\('roleRow_' \+ index\)/);
  assert.match(row, /textOverflow\(\{ overflow: TextOverflow\.Ellipsis \}\)/);
});

test('N44 role metadata directly shows voice name, feature and speed under the role name', () => {
  const row = blockAfter(panel, '@Builder roleRow(');
  assert.match(row, /Text\(this\.voiceName\(role\.voice\)\)\.id\('roleVoiceName_' \+ index\)/);
  assert.match(row, /Text\(this\.roleVoiceFeature\(role\.voice,role\)\)\.id\('roleVoiceFeature_' \+ index\)/);
  assert.match(row, /Text\(role\.speed\.toFixed\(1\) \+ '×'\)\.id\('roleSpeedMeta_' \+ index\)/);
  assert.doesNotMatch(row, /role\.speed\.toFixed\(1\) \+ '× · 点击/);
  const feature = blockAfter(panel, 'private roleVoiceFeature(');
  assert.match(feature, /this\.voiceDescription\(voice\)/);
  assert.match(feature, /'暂无特点描述'/);
});

test('N44 tapping the whole role card opens the full role editor while preview stays independent', () => {
  const row = blockAfter(panel, '@Builder roleRow(');
  assert.match(row, /\.onClick\(\(\) => this\.startEdit\(index, false\)\)/);
  const cardClick = row.indexOf('.onClick(() => this.startEdit(index, false))');
  const previewCall = row.indexOf('this.previewButton(role.voice, role.speed');
  assert.ok(cardClick >= 0 && previewCall > cardClick, 'the preview button must stay a sibling outside the card edit click subtree');
  assert.equal((row.match(/startEdit\(/g) || []).length, 1);
  const startEdit = blockAfter(panel, 'private startEdit(');
  assert.match(startEdit, /this\.view = openVoice \? 'voice' : 'role'/);
  assert.match(panel, /this\.openVoiceFromEditor\(\)/);
});

test('N44 custom voice list renders descriptions and falls back for legacy descriptions', () => {
  const row = blockAfter(panel, '@Builder voiceRow(');
  assert.match(row, /this\.voiceDescription\(voice\)/);
  assert.match(row, /\.id\('voiceDescription_' \+ voice\.id\)/);
  assert.match(row, /isCustomVoice\(voice\)/);
  assert.match(panel, /自定义音色 · 暂无特点描述/);
  assert.match(panel, /voice\.provider === 'openai'/);
  assert.match(panel, /voice\.description \|\| ''/);
  assert.match(panel, /customVoices\(\)/);
  assert.match(panel, /otherVoices\(\)/);
  assert.match(panel, /附特点描述/);
});

test('N44 custom editor is in the sheet and shows validation inline', () => {
  assert.match(panel, /id\('listeningRoleName'\)/);
  assert.match(panel, /id\('listeningRoleGender'\)/);
  assert.match(panel, /id\('listeningRoleAge'\)/);
  assert.match(panel, /id\('listeningRoleSpeed'\)/);
  assert.match(panel, /id\('listeningRoleVoice'\)/);
  assert.match(panel, /id\('listeningRoleSave'\)/);
  assert.match(panel, /id\('listeningRoleError'\)/);
  const save = blockAfter(panel, 'private async saveRole(');
  assert.match(save, /this\.failEdit\('角色名须为 1～40 个字符'\)/);
  assert.match(save, /this\.failEdit\('角色名称不能重复'\)/);
  assert.match(save, /Speech\.renameRole/);
  assert.match(save, /Speech\.saveCast/);
});

test('N44 highlight color and settings stay live inside the panel', () => {
  assert.match(panel, /ColorWheel\(/);
  assert.match(panel, /id\('speechHighlightColor'\)/);
  assert.match(panel, /id\('speechHighlights'\)/);
  assert.match(panel, /onHighlightColor\(color\)/);
  assert.match(panel, /Library\.setSetting\('speechHighlight'/);
  assert.match(panel, /this\.onOpenSettings\(\)/);
  assert.match(panel, /id\('listeningManageVoices'\)/);
  assert.match(oldPage, /@Entry/);
  assert.match(oldPage, /Speech\.previewBlockedMessage\(\)/);
});

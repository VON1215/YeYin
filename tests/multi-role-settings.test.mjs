import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const settings = readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets', import.meta.url), 'utf8');
const previewGuard = readFileSync(new URL('./AudioPreviewGuardRegression.ps1', import.meta.url), 'utf8');

const panelStart = settings.indexOf('@Builder multiRoleSettingsPanel()');
const panelEnd = settings.indexOf('@Builder pluginManager()', panelStart);
const panel = settings.slice(panelStart, panelEnd);
const mainStart = settings.indexOf("Row() { this.row('audio-lines', '多角色朗读设置'");

test('N42 follow-up: four multi-role entries collapse into one expandable card', () => {
  assert.ok(panelStart > 0 && panelEnd > panelStart, 'multi-role panel builder must exist');
  for (const [id, title] of [
    ['multiRoleVoiceManager', '音色管理'],
    ['multiRoleCastLibrary', '人物档案'],
    ['multiRoleAnalysis', '分析模型'],
    ['multiRolePlugins', '音色导入与插件']
  ]) {
    assert.ok(panel.includes(`.id('${id}')`), `${id} row wrapper must exist in the panel`);
    assert.ok(panel.includes(`'${title}'`), `${title} must exist inside the expandable panel`);
  }
  assert.equal((settings.match(/this\.row\('audio-lines', '音色管理'/g) || []).length, 1, '音色管理 lives only in the panel');
  assert.equal((settings.match(/this\.row\('book-open', '人物档案'/g) || []).length, 1, '人物档案 lives only in the panel');
  assert.equal((settings.match(/this\.row\('sparkles', '分析模型'/g) || []).length, 1, '分析模型 lives only in the panel');
  assert.equal((settings.match(/this\.row\('import', '音色导入与插件'/g) || []).length, 1, '音色导入与插件 lives only in the panel');
  assert.ok(!settings.includes("Text('多角色朗读')"), 'the old loose section heading is gone');
});

test('N42 follow-up: the single multi-role entry opens a panel with a safe back path', () => {
  assert.ok(mainStart > panelEnd, 'collapsed entry belongs to the main personal settings page');
  assert.match(settings, /\.id\('multiRoleExpand'\)/);
  assert.match(settings, /this\.row\('audio-lines', '多角色朗读设置', '音色 · 人物档案 · 分析模型 · 插件', \(\) => \{ this\.openMultiRoleSettings\(\); \}\)/);
  assert.match(settings, /private openMultiRoleSettings\(\): void \{ this\.getUIContext\(\)\.getRouter\(\)\.pushUrl\(\{ url: 'pages\/Settings', params: \{ section: 'multiRole' \} \}\);/);
  assert.doesNotMatch(settings, /multiRolePanelVisible/);
  assert.match(settings, /else if \(this\.section === 'multiRole'\) \{ this\.multiRoleSettingsPanel\(\) \}/);
  assert.match(settings, /\.id\('multiRolePanel'\)/);
  assert.match(settings, /PageHeader\(\{ title: this\.t\('多角色朗读设置'\), subtitle: this\.t\('配置音色、人物档案与分析模型'\), onBack: \(\): void => \{ this\.getUIContext\(\)\.getRouter\(\)\.back\(\); \} \}\)/);
});

test('N42 follow-up: H1 guard regression opens the multi-role group before picking VoiceManager', () => {
  const openGroup = previewGuard.indexOf("Wait-UiNode $Device 'multiRoleExpand' 8");
  const clickGroup = previewGuard.indexOf('Click-UiNode $Device $multiRole', openGroup);
  const waitPanel = previewGuard.indexOf("Wait-UiNode $Device 'multiRolePanel' 8", clickGroup);
  const audioText = previewGuard.indexOf('$audioLines = Wait-UiText $Device $audioLinesLabel 8', waitPanel);
  const clickAudio = previewGuard.indexOf('Click-UiNode $Device $audioLines', audioText);
  assert.ok(openGroup > 0 && clickGroup > openGroup && waitPanel > clickGroup && audioText > waitPanel && clickAudio > audioText,
    'VoiceManager navigation must expand multiRoleExpand, wait for the panel, then pick 音色管理');
});

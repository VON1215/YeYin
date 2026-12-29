import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SETTINGS_ACCORDION_MS,
  SETTINGS_ACCORDION_OFFSET,
  SETTINGS_DIALOG_MS,
  SETTINGS_PANEL_MS,
  SETTINGS_REVEAL_MS
} from '../entry/src/main/ets/service/SettingsMotion.ts';
import { localizeText } from '../entry/src/main/ets/service/AppLanguage.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const settings = read('../entry/src/main/ets/pages/Settings.ets');
const rules = read('../entry/src/main/ets/pages/ReplacementRules.ets');
const motion = read('../entry/src/main/ets/components/SettingsMotion.ets');

test('N89/N90/N118: panels, pushed page-turn page and About dialog share one ease-out motion family', () => {
  assert.ok(SETTINGS_PANEL_MS > 0 && SETTINGS_DIALOG_MS > 0 && SETTINGS_REVEAL_MS > 0);
  assert.equal(SETTINGS_ACCORDION_MS, 160, 'N90 local accordion uses the N88 160ms rhythm');
  assert.equal(SETTINGS_REVEAL_MS, 160, 'N88 local reveals share the same 160ms rhythm');
  assert.equal(SETTINGS_ACCORDION_OFFSET, 8, 'local reveals use only a short 8vp displacement');
  assert.ok(SETTINGS_ACCORDION_MS < SETTINGS_PANEL_MS, 'the accordion is shorter than a full page slide');
  assert.ok(SETTINGS_DIALOG_MS <= SETTINGS_PANEL_MS, 'dialog stays lighter than page-scale transitions');
  assert.match(motion, /function slide\(edge: TransitionEdge, duration: number\): TransitionEffect \{[\s\S]*?TransitionEffect\.asymmetric\([\s\S]*?TransitionEffect\.move\(edge\)[\s\S]*?\.animation\(\{ duration: duration, curve: Curve\.EaseOut \}\)/);
  for (const helper of ['settingsPanelTransition', 'settingsRootTransition', 'settingsAccordionTransition', 'settingsSectionTransition', 'settingsDialogTransition', 'settingsBackdropTransition', 'settingsContentTransition']) {
    assert.ok(motion.includes(`export function ${helper}()`), `${helper} is exported`);
  }
  assert.equal((settings.match(/\.transition\(/g) || []).length, 0, 'settings sections are real pushed pages, not in-page transition overlays');
  for (const helper of ['settingsPanelTransition', 'settingsRootTransition', 'settingsBackdropTransition', 'settingsDialogTransition', 'settingsContentTransition']) {
    assert.ok(!settings.includes(helper), `${helper} is not used by the pushed settings pages (N118)`);
  }
  assert.ok(!settings.includes('pageMotionExpanded'), 'N118 retires the inline page-turn accordion');
  assert.ok(!settings.includes('pageMotionContent'), 'N118 removes the measured accordion wrapper');
  assert.match(settings, /@Builder pageMotionPicker\(\)/);
  assert.match(settings, /else if \(this\.section === 'pageMotion'\) \{ this\.pageMotionPicker\(\) \}/);
  assert.match(settings, /\.id\('pageAnimation_' \+ motion\.id\)/);
  assert.match(settings, /\.id\('pageMotionConfirm'\)/);
  assert.ok(!settings.includes('settingsAccordionTransition'), 'N90 no longer uses a full-window move(TOP) transition');
  assert.doesNotMatch(motion, /TransitionEdge\.TOP/, 'no accordion transition uses the window top edge');
  assert.match(motion, /export function settingsAccordionTransition\(\): TransitionEffect \{[\s\S]*?translate\(\{ y: -SETTINGS_ACCORDION_OFFSET \}\)[\s\S]*?SETTINGS_ACCORDION_MS/);
  assert.match(motion, /export function settingsSectionTransition\(\): TransitionEffect \{[\s\S]*?translate\(\{ y: SETTINGS_ACCORDION_OFFSET \}\)[\s\S]*?SETTINGS_REVEAL_MS/);
  assert.ok(motion.includes('.animation({ duration: SETTINGS_DIALOG_MS, curve: Curve.EaseOut })'));
});

test('N103: Settings holds a stable loading first frame and reveals freshly loaded data', () => {
  assert.match(settings, /@State loading: boolean = false;\s*@State loadError: string = '';\s*@State ready: boolean = false;/);
  const loadStart = settings.indexOf('private async load()');
  const load = settings.slice(loadStart, settings.indexOf('private readSystemLanguage()', loadStart));
  assert.match(load, /finally \{\s*this\.loading = false;\s*this\.ready = true;\s*\}/);
  assert.match(settings, /@State ready: boolean = false;/);
  const assignments = [...settings.matchAll(/this\.ready = ([^;]+);/g)].map((match) => match[1].trim());
  assert.deepEqual(assignments, ['true'], 'ready is only raised after load settles');
  assert.match(settings, /@Builder settingsLoadingState\(\) \{[\s\S]*?LoadingProgress\(\)[\s\S]*?this\.t\('正在读取本地设置'\)[\s\S]*?\.id\('settingsLoadingState'\)/);
  const build = settings.slice(settings.indexOf('build() {'));
  assert.match(build, /if \(!this\.ready\) \{\s*this\.settingsLoadingState\(\)\s*\} else \{\s*Scroll\(this\.scroller\)/);
  assert.ok(build.indexOf('if (!this.ready)') < build.indexOf("if (this.section === 'voices')"), 'default cards are not rendered before the first load settles');
  assert.equal(localizeText('正在读取本地设置', 'en'), 'Loading settings…');
  assert.equal(localizeText('正在读取本地设置', 'zh-Hant'), '正在讀取本機設定');
  assert.ok(!/[\u4e00-\u9fff]/.test(localizeText('正在读取本地设置', 'en')), 'loading copy follows the active UI language');
});

test('N104: personal settings cards are narrower, unified, and the mix toggle leads the list', () => {
  const listIdAt = settings.indexOf("id('personalSettingsList')");
  assert.ok(listIdAt > 0);
  const listStart = settings.lastIndexOf('Column({ space: 10 })', listIdAt);
  const list = settings.slice(listStart, settings.indexOf('if (this.status)', listIdAt));
  assert.match(list, /^Column\(\{ space: 10 \}\) \{/);
  assert.ok(list.includes(".id('personalSettingsList').width('100%').constraintSize({ maxWidth: 304 }).alignSelf(ItemAlign.Center)"));
  assert.ok(!settings.includes('Column({ space: 18 })'), 'the old isolated shelf column is gone');
  const order = ['mixAudioRow', 'shelfStyleEntry', 'globalRulesExpand', 'multiRoleExpand', 'appLanguageEntry', 'settingsAbout'];
  const positions = order.map((id) => list.indexOf(`id('${id}')`));
  assert.ok(positions.every((pos) => pos >= 0), 'all personal entries stay present');
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'mix row is first; remaining order stays shelf→rules→multi-role→language→about');
  for (const token of ["id('shelfStyleEntry').width('100%')", "id('shelfStyleEntry')", "id('appLanguageEntry')", "id('mixAudioRow')"]) {
    assert.ok(list.includes(token), `${token} shares the compact list width`);
  }
  assert.ok(list.includes(".padding(16).width('100%').backgroundColor(this.tv().surface).borderRadius(18)"), 'standard rows keep 16vp inset and 18vp radius');
  assert.ok(list.includes(".padding({ left: 16, right: 16, top: 14, bottom: 14 }).backgroundColor(this.tv().surface).borderRadius(18).width('100%').constraintSize({ minHeight: 54 })"), 'mix row keeps its 54vp minimum target');
  assert.ok(settings.includes(".padding({ left: 20, right: 20, bottom: 24 }).width('100%')"), 'page gutter remains 20vp');
  for (const fontSize of [17, 16, 12]) assert.ok(settings.includes(`.fontSize(${fontSize})`) || settings.includes(`fontSize(${fontSize})`), `${fontSize}sp text stays available`);
  assert.ok(list.includes(".fontSize(17).fontColor(this.tv().text)") && list.includes(".fontSize(12).fontColor(this.tv().muted).maxLines(2)"));
});

test('N107: replacement-rules copy uses the in-book path and removes the bottom format note', () => {
  const top = "Text('默认关闭，可在书籍内更多-本书替换规则中勾选启用。同名规则以书籍内设置为准。').fontSize(12).fontColor(this.tv().muted).lineHeight(20).width('100%').padding({ left: 20, right: 20, bottom: 8 })";
  assert.ok(rules.includes(top));
  assert.ok(!rules.includes('默认关闭，在本书替换规则中勾选启用'));
  assert.ok(!rules.includes('导入 UTF-8 JSON'));
  assert.ok(!rules.includes('仅支持文字规则'));
  assert.ok(rules.indexOf(top) > rules.indexOf("Button('导入')"));
  assert.ok(rules.indexOf(top) < rules.indexOf('List({ space: 10 })'));
  assert.ok(rules.includes("Button('添加规则').id('globalRuleAdd').height(48)"));
  assert.ok(rules.includes(".padding({ left: 20, right: 20, bottom: 20 })"));
});

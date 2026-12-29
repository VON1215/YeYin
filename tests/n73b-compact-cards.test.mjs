import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const settings = readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets', import.meta.url), 'utf8');
const rules = readFileSync(new URL('../entry/src/main/ets/pages/ReplacementRules.ets', import.meta.url), 'utf8');
const records = readFileSync(new URL('../entry/src/main/ets/pages/ReadingRecords.ets', import.meta.url), 'utf8');

function lineOf(source, token) {
  const found = source.split(/\r?\n/).filter((line) => line.includes(token));
  assert.equal(found.length, 1, `${token} must identify one source row`);
  return found[0];
}

function luminance(hex) {
  const channels = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
function contrast(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('N73-B: settings, language, shelf-style, rules and records share a 20vp gutter and 12vp card rhythm', () => {
  for (const source of [settings, rules, records]) {
    assert.ok(source.includes('left: 20, right: 20'), 'standard page gutter is 20vp');
  }
  assert.ok(rules.includes(".padding({ left: 20, right: 20, top: 4 }).scrollBar(BarState.Off)"));
  assert.ok(settings.includes(".padding({ left: 20, right: 20, bottom: 24 }).width('100%')"));
  assert.match(settings, /Column\(\{ space: 12 \}\) \{[\s\S]*?if \(this\.section === 'voices'\)/);
  assert.match(settings, /Row\(\{ space: 12 \}\) \{[\s\S]*?SHELF_MODES\.slice\(0, 2\)/);
  assert.match(settings, /Row\(\{ space: 12 \}\) \{[\s\S]*?APP_LANGUAGE_OPTIONS/);
  assert.match(rules, /List\(\{ space: 10 \}\) \{[\s\S]*?globalRule_/);
  assert.ok(!rules.includes(".divider({ strokeWidth: 1, color: '#e4e9df' })"), 'rules use separated cards instead of hairlines');
  assert.match(rules, /\.padding\(\{ left: 16, right: 12, top: 8, bottom: 8 \}\)\.width\('100%'\)\.backgroundColor\(this\.tv\(\)\.surface\)\.borderRadius\(18\)/);
  assert.ok(records.includes(".id('readingRecord_' + index)"), 'record card id stays intact');
  assert.ok(records.includes(".padding(16).backgroundColor(this.tv().surface).borderRadius(18)"), 'record card keeps 16vp inset and uses the shared 18vp radius');
  assert.ok(records.includes(".id('readingRecordsSummary').width('100%').padding(16).backgroundColor(this.tv().accentSoft).borderRadius(20)"));
  assert.ok(records.includes(".id('readingRecordsList').layoutWeight(1).width('100%').padding({ top: 12 })"));
});

test('N73-B: the standard settings row and its two special rows use matching density without changing entries', () => {
  assert.match(settings, /@Builder row\([\s\S]*?Row\(\{ space: 12 \}\)[\s\S]*?\.padding\(16\)\.width\('100%'\)\.backgroundColor\(this\.tv\(\)\.surface\)\.borderRadius\(18\)\.onClick\(action\)/);
  assert.ok(settings.includes(".fontColor(this.tv().muted).maxLines(2)"), 'row subtitles stay 12sp but meet contrast');
  assert.ok(lineOf(settings, "this.openLanguagePicker(); }).id('appLanguageEntry')").includes(".padding(16).width('100%').backgroundColor(this.tv().surface).borderRadius(18)"));
  assert.ok(settings.includes("Text(appLanguageSummary(this.appLanguage, this.uiLanguage, this.systemLanguage)).fontSize(12).fontColor(this.tv().muted).maxLines(2)"));
  assert.ok(settings.includes(".padding({ left: 16, right: 16, top: 14, bottom: 14 }).backgroundColor(this.tv().surface).borderRadius(18).width('100%').constraintSize({ minHeight: 54 })"));
  assert.ok(settings.includes(".id('shelfModeCard_' + mode.id).width('100%').borderRadius(22)"), 'four-card shelf preview keeps the N42 shell');
  assert.ok(settings.includes(".width('100%').height(116).margin({ left: 8, right: 8, bottom: 8 }).borderRadius(14)"), 'shelf preview loses 16vp of dead height, not information');
  assert.ok(settings.includes(".id('languageOption_' + option.key).width('100%').padding(16).borderRadius(18)"));
  assert.ok(!settings.includes('mode.hint'), 'shelf style cards still have no explanatory captions');
  for (const id of ['shelfStyleEntry', 'shelfStyleConfirm', 'languageConfirm', 'appLanguageEntry', 'multiRoleExpand', 'globalRulesExpand', 'settingsAbout']) {
    assert.ok(settings.includes(`'${id}'`) || settings.includes(`.id('${id}')`), `${id} must remain available`);
  }
});

test('N73-B: interactive targets are at least 44vp and primary actions keep their 48vp CTA', () => {
  for (const [source, token, size] of [
    [rules, "'globalRulesImport'", 'height(44)'],
    [rules, "'globalRuleEdit_' + index", 'height(44)'],
    [rules, "'globalRuleDelete_' + index", 'height(44)'],
    [rules, "'globalRuleSave'", 'height(44)'],
    [rules, "'globalRuleClose'", 'height(44)'],
    [rules, "'globalRuleAdd'", 'height(48)'],
    [settings, "'pageAnimation_' + motion.id", 'minHeight: 44'],
    [settings, "'shelfStyleConfirm'", 'height(48)'],
    [settings, "'languageConfirm'", 'height(48)'],
    [records, "'readingRecordsRetry'", 'height(44)']
  ]) {
    assert.ok(lineOf(source, token).includes(size), `${token} must expose a ${size} target`);
  }
  for (const token of ['globalRuleFrom', 'globalRuleTo']) {
    assert.ok(lineOf(rules, `id('${token}')`).includes('height(44)'), `${token} input is 44vp high`);
  }
  const pluginDelete = lineOf(settings, 'name: \'trash-2\'');
  assert.ok(pluginDelete.includes('.width(44).height(44)') && pluginDelete.includes('accessibilityText'), 'plugin delete is 44vp and named');
  assert.ok(lineOf(settings, "'volumePageSwitch'").includes('constraintSize({ minHeight: 44 })'));
  assert.ok(settings.includes("Select([{ value: this.t('1 分钟') }"), 'screen timeout selector stays intact');
  assert.ok(lineOf(settings, "Select([{ value: this.t('1 分钟') }").includes('.height(44)'), 'screen timeout selector gets a 44vp target');
  assert.ok(lineOf(rules, "'globalRuleClose'").includes(".accessibilityText('关闭规则编辑')"), 'icon-only rule close has a readable name');
  assert.match(settings, /@Builder readingPreferences\(\)[\s\S]*?Toggle\(\{ type: ToggleType\.Switch, isOn: this\.volumePages \}\)[\s\S]*?constraintSize\(\{ minHeight: 44 \}\)/);
});

test('N73-B: reading records and rule helper copy stay at 12sp or above, with stronger secondary text', () => {
  const sizes = [...records.matchAll(/\.fontSize\((\d+)\)/g)].map((match) => Number(match[1]));
  assert.ok(sizes.length > 0);
  assert.ok(Math.min(...sizes) >= 12, 'record metadata and bottom hint must not drop below 12sp');
  assert.ok(!records.includes('.fontSize(10)') && !records.includes('.fontSize(11)'));
  assert.ok(records.includes("Text('阅读进度').fontSize(12).fontColor(this.tv().muted)"));
  assert.ok(records.includes("Text('累计阅读 ' + readingDuration(record.readMs)).id('readingRecordTime_' + index).fontSize(12).fontColor(this.tv().muted).layoutWeight(1)"));
  assert.ok(records.includes("Text('阅读时长仅统计本机阅读页处于前台的时间').fontSize(12).fontColor(this.tv().muted)"));
  assert.ok(rules.includes("Text('默认关闭，可在书籍内更多-本书替换规则中勾选启用。同名规则以书籍内设置为准。').fontSize(12).fontColor(this.tv().muted).lineHeight(20)"));
  assert.ok(!rules.includes('导入 UTF-8 JSON'), 'N107 removes the retired bottom format note');
  assert.ok(settings.includes("Button(action.label).height(32).fontSize(12).backgroundColor(this.tv().accentSoft).fontColor(this.tv().accent).padding({ left: 4, right: 4 }).borderRadius(16).margin({ left: 1, right: 1 }).responseRegion({ x: 0, y: -6, width: '100%', height: 44 })"), 'N122 plugin action labels stay at 12sp in compact single-row pills with a 44vp response band');
  assert.ok(settings.includes("Button(this.t('确定')).id('shelfStyleConfirm').width('100%').height(48).fontSize(17)"));
  assert.ok(settings.includes("Button(this.t('应用并保存')).id('languageConfirm').width('100%').height(48).fontSize(17)"));
});

test('N73-B: retired light text colours are gone from the three touched pages and replacements reach WCAG AA', () => {
  const combined = settings + rules + records;
  for (const old of ['#909b87', '#929b88', '#829078', '#8a9487', '#7d897b', '#8b9584', '#9a805a', '#718169', '#87917d', '#ae705c']) {
    assert.ok(!combined.includes(old), `${old} must not remain as a text colour on the touched pages`);
  }
  const pairs = [
    ['settings row subtitle on white', '#5f6d5b', '#ffffff'],
    ['settings row subtitle on card', '#5f6d5b', '#fbfcf9'],
    ['settings intro on page', '#5b6854', '#f3f5f2'],
    ['reading records metadata on card', '#5e6b58', '#fbfcf9'],
    ['reading records metadata on page', '#5e6b58', '#f3f5f2'],
    ['reading records bookmark count', '#556450', '#fbfcf9'],
    ['reading records accent', '#4f6a48', '#fbfcf9'],
    ['reading records finished pill', '#486240', '#e7efe1'],
    ['reading records reading pill', '#6d5941', '#f2eee6'],
    ['reading records summary caption', '#5c6a57', '#eaf1e5'],
    ['reading records error/status amber', '#775c39', '#f3f5f2'],
    ['rules delete button', '#8a513c', '#f5ede7'],
    ['rule editor labels', '#586652', '#f3f5f2'],
    ['unselected animation chip', '#586652', '#f1f3ef'],
    ['primary button label', '#ffffff', '#526954']
  ];
  for (const [name, foreground, background] of pairs) {
    const ratio = contrast(foreground, background);
    assert.ok(ratio >= 4.5, `${name} must be >= 4.5:1, got ${ratio.toFixed(2)}:1`);
  }
});

test('N73-B: preserved contracts and page states from N40/N42/N47/N50/N53/N79 remain wired', () => {
  for (const token of [
    "Button('导入').id('globalRulesImport')", "this.editor()", 'height: 240', 'SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE',
    "id('globalRuleFrom')", "id('globalRuleTo')", "id('globalRuleAdd')", "id('globalRuleSave')", "id('globalRuleClose')",
    "id('globalRulesList')", "id('globalRulesStatus')", "id('globalRulesPage')"
  ]) assert.ok(rules.includes(token), `rules contract missing: ${token}`);
  for (const token of [
    'TxtCover({ title: record.book.title || \'\', bookId: record.book.id, compact: true })',
    "AppIcon({ name: 'book-open', iconSize: 25 })", "Image('file://' + record.book.cover)",
    '.width(44).height(60).backgroundColor(this.tv().accentSoft)', "id('readingRecordsPage')", "id('readingRecordsSummary')",
    "id('readingRecordsTotalTime')", "id('readingRecordsCount')", "id('readingRecordsError')", "id('readingRecordsRetry')"
  ]) assert.ok(records.includes(token), `records contract missing: ${token}`);
  for (const token of [
    "id('shelfStyleEntry')", "id('shelfStyleConfirm')", "id('languageConfirm')", "id('appLanguageEntry')",
    "id('multiRoleExpand')", "id('globalRulesExpand')", "id('settingsAbout')",
    "ForEach(PAGE_MOTIONS", "id('pageMotionEntry')", "id('pageMotionConfirm')", "id('pageMotionPanel')"
  ]) assert.ok(settings.includes(token), `settings contract missing: ${token}`);
  assert.ok(!settings.includes('shelfStyleTitle'), 'removed N42 prompt stays removed');
  assert.ok(!settings.includes('请选择您偏好的书架样式'));
});

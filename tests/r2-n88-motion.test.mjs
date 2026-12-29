import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SETTINGS_ACCORDION_MS,
  SETTINGS_ACCORDION_OFFSET,
  SETTINGS_PANEL_MS,
  SETTINGS_REVEAL_MS
} from '../entry/src/main/ets/service/SettingsMotion.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const motion = read('../entry/src/main/ets/components/SettingsMotion.ets');
const settings = read('../entry/src/main/ets/pages/Settings.ets');
const reader = read('../entry/src/main/ets/pages/Reader.ets');
const rules = read('../entry/src/main/ets/pages/ReplacementRules.ets');
const voice = read('../entry/src/main/ets/pages/VoiceManager.ets');
const panel = read('../entry/src/main/ets/components/ListeningPanel.ets');
const index = read('../entry/src/main/ets/pages/Index.ets');

const lineContaining = (source, needle) => {
  const found = source.split('\n').find((line) => line.includes(needle));
  assert.ok(found, `expected a line containing ${needle}`);
  return found;
};

test('N88: local vertical reveals use 160ms EaseOut and only a short 8vp displacement', () => {
  assert.equal(SETTINGS_REVEAL_MS, 160);
  assert.equal(SETTINGS_ACCORDION_MS, 160);
  assert.equal(SETTINGS_ACCORDION_OFFSET, 8);
  assert.ok(SETTINGS_REVEAL_MS < SETTINGS_PANEL_MS, 'local reveal stays shorter than a page-scale slide');
  assert.doesNotMatch(motion, /TransitionEdge\.TOP/);
  assert.match(motion, /export function settingsAccordionTransition\(\): TransitionEffect \{[\s\S]*?translate\(\{ y: -SETTINGS_ACCORDION_OFFSET \}\)[\s\S]*?SETTINGS_ACCORDION_MS/);
  assert.match(motion, /export function settingsSectionTransition\(\): TransitionEffect \{[\s\S]*?translate\(\{ y: SETTINGS_ACCORDION_OFFSET \}\)[\s\S]*?SETTINGS_REVEAL_MS/);
  assert.match(motion, /export function settingsAccordionTransition\(\): TransitionEffect \{[\s\S]*?curve: Curve\.EaseOut/);
  assert.match(motion, /export function settingsSectionTransition\(\): TransitionEffect \{[\s\S]*?curve: Curve\.EaseOut/);
});

test('N90/N118: page-turn animation uses a pushed page instead of the old local accordion', () => {
  assert.ok(!settings.includes('pageMotionContentHeight'), 'measured accordion height is retired with the inline sheet');
  assert.ok(!settings.includes('settingsAccordionTransition'), 'Settings must not use the old window-top transition');
  assert.ok(!settings.includes('pageMotionExpanded'), 'page-turn choices are a real page, not a local expand state');
  const picker = settings.slice(settings.indexOf('@Builder pageMotionPicker()'), settings.indexOf('@Builder loadErrorBanner()'));
  assert.ok(picker.length > 0, 'pageMotionPicker builder exists');
  assert.match(picker, /PageHeader\(\{ title: this\.t\('翻页动画'\)/);
  assert.match(picker, /ForEach\(PAGE_MOTIONS, \(motion: PageMotionInfo\) => \{/);
  assert.match(picker, /\.id\('pageAnimation_' \+ motion\.id\)/);
  assert.match(picker, /\.onClick\(\(\) => \{ this\.pageMotionDraft = motion\.id; \}\)/);
  assert.match(picker, /\.id\('pageMotionConfirm'\)/);
  assert.match(settings, /else if \(this\.section === 'pageMotion'\) \{ this\.pageMotionPicker\(\) \}/);
});

test('N88: Reader table-of-contents groups animate chevron and row reveal in 160ms', () => {
  assert.match(reader, /import \{ settingsContentTransition \} from '\.\.\/components\/SettingsMotion';/);
  assert.match(reader, /private toggleTocGroup\(id: string\): void \{\s*this\.getUIContext\(\)\.animateTo\(\{ duration: 160, curve: Curve\.EaseOut \}, \(\) => \{\s*this\.tocCollapsed = toggleCollapsedToc\(this\.tocCollapsed, id\);\s*this\.refreshToc\(\);\s*\}\);/);
  assert.match(reader, /\.rotate\(\{ angle: this\.tocGroupExpanded\(entry\.id\) \? 0 : -90 \}\)\.animation\(\{ duration: 160, curve: Curve\.EaseOut \}\)/);
  assert.match(reader, /\.transition\(settingsContentTransition\(\)\)\s*\n\s*\}\s*\n\s*@Builder tocLeafRow\(/);
  const leaf = reader.slice(reader.indexOf('@Builder tocLeafRow(entry: EpubTocEntry)'), reader.indexOf('@Builder catalog()'));
  assert.match(leaf, /\.transition\(settingsContentTransition\(\)\)/);
});

test('F-06: Reader and VoiceManager sheet window styling follows onWillAppear/onWillDisappear', () => {
  for (const id of ['showStyle', 'showReplace', 'showListening', 'showSearch', 'showNote']) {
    const call = lineContaining(reader, `bindSheet($$this.${id}`);
    assert.doesNotMatch(call, /\bonDisappear\s*:/, `${id} must not wait for onDisappear`);
    assert.match(call, /onWill(?:Appear|Disappear)\s*:/, `${id} must prepare window style before the system sheet moves`);
  }
  const more = lineContaining(reader, 'bindSheet($$this.showMore');
  assert.match(more, /onWillAppear: \(\): void => this\.applyWindowStyle\(\), onWillDisappear: \(\): void => this\.applyWindowStyle\(\)/, 'showMore keeps its window-style hooks');
  assert.match(more, /onDisappear: \(\): void => \{ this\.applyWindowStyle\(\); this\.openPendingBookSettings\(\); \}/, 'N118 opens the pushed book-settings page only after showMore has closed');
  const listening = lineContaining(reader, 'bindSheet($$this.showListening');
  assert.match(listening, /onWillDisappear: \(\): void => \{ this\.listeningColorOpen = false; this\.applyWindowStyle\(\); \}/);
  const search = lineContaining(reader, 'bindSheet($$this.showSearch');
  assert.match(search, /onWillAppear: \(\): void => \{ this\.onSearchAppear\(\); this\.applyWindowStyle\(\); \}/);
  assert.match(voice, /private sheetStyle\(open: boolean\): void \{\s*if \(!this\.pageShown\) \{ return; \}\s*const t: AppThemeTokens = this\.tv\(\);\s*const top: string = open \? scrimOver\(t\.bg, '#33000000'\) : t\.bg;\s*const topInk: string = open \? ensureThemeContrast\(t\.text, top, 4\.5\) : t\.statusInk;\s*WindowStyle\.apply\(top, topInk, open \? t\.surface : t\.bg, open \? t\.text : t\.statusInk\);\s*\}/);
  const voiceSheet = lineContaining(voice, 'bindSheet($$this.editVisible');
  assert.doesNotMatch(voiceSheet, /\bonDisappear\s*:/);
  assert.match(voiceSheet, /onWillAppear: \(\): void => this\.sheetStyle\(true\), onWillDisappear: \(\): void => this\.sheetStyle\(false\)/);
});

test('F-07/N88: ReplacementRules reveals undo status in-page and uses one embedded scrimmed sheet', () => {
  assert.match(rules, /import \{ settingsSectionTransition \} from '\.\.\/components\/SettingsMotion';/);
  const statusBlock = rules.slice(rules.indexOf('if (this.status || this.undoVisible)'), rules.indexOf('List({ space: 10 })'));
  assert.match(statusBlock, /\.transition\(settingsSectionTransition\(\)\)/);
  const sheet = lineContaining(rules, 'bindSheet($$this.showEditor');
  assert.match(sheet, /mode: SheetMode\.EMBEDDED/);
  assert.match(sheet, /maskColor: this\.tv\(\)\.scrim/);
  assert.match(sheet, /onWillDisappear: \(\): void => \{ WindowStyle\.apply\(this\.tv\(\)\.bg, this\.tv\(\)\.statusInk\); \}/);
  assert.doesNotMatch(sheet, /\bonDisappear\s*:/);
});

test('N88: ListeningPanel views and Index in-page bars switch with the shared local reveal', () => {
  assert.match(panel, /import \{ settingsSectionTransition \} from '\.\/SettingsMotion';/);
  for (const view of ['voiceView', 'roleEditor', 'colorView', 'listView']) {
    assert.match(panel, new RegExp(`Column\\(\\) \\{ this\\.${view}\\(\\) \\}\\.width\\('100%'\\)\\.height\\('100%'\\)\\.transition\\(settingsSectionTransition\\(\\)\\)`));
  }
  assert.match(index, /import \{ settingsSectionTransition \} from '\.\.\/components\/SettingsMotion';/);
  assert.equal((index.match(/\.transition\(settingsSectionTransition\(\)\)/g) || []).length, 5);
  assert.match(index, /\.id\('groupPickerPage'\)[^\n]*\.transition\(settingsSectionTransition\(\)\)/);
  for (const id of ['folderSelectionBar', 'shelfBatchBar']) {
    assert.match(lineContaining(index, `id('${id}')`), /\.transition\(settingsSectionTransition\(\)\)/);
  }
});

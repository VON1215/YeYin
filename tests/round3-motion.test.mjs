import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as motion from '../entry/src/main/ets/service/SettingsMotion.ts';
import { PAGE_MOTIONS } from '../entry/src/main/ets/model/PageTurn.ts';

const source = (path) => readFileSync(new URL('../entry/src/main/ets/' + path, import.meta.url), 'utf8');
const reader = source('pages/Reader.ets');
const settings = source('pages/Settings.ets');
const effects = source('components/SettingsMotion.ets');

test('R3-5: deeper More destinations are admitted once with native destination handoff', () => {
  assert.equal(typeof motion.ReaderMoreHandoff, 'function');
  const pending = new motion.ReaderMoreHandoff();
  assert.equal(pending.request('replacement'), true);
  assert.equal(pending.request('settings'), false);
  assert.equal(pending.hasPending(), true);
  assert.equal(pending.take(true), 'replacement');
  assert.equal(pending.take(true), '');
  assert.equal(pending.request('settings'), true);
  assert.equal(pending.take(false), '');
  assert.equal(pending.hasPending(), false);
  assert.equal(pending.request('replacement'), true);
  pending.cancel();
  assert.equal(pending.take(true), '');
  assert.equal(pending.request('settings'), true);
  assert.equal(pending.take(true), 'settings');
});

test('R3-5: More releases local overlay immediately and uses only the destination motion', () => {
  assert.match(reader, /new ReaderMoreHandoff\(\)/);
  assert.match(reader, /\.request\('replacement'\)/);
  assert.match(reader, /\.request\('settings'\)/);
  assert.match(reader, /\.take\(this\.pageVisible\)/);
  assert.match(reader, /consumeReaderBack\(\): boolean \{[\s\S]{0,350}moreHandoff\.hasPending\(\)/);
  assert.doesNotMatch(reader, /\.bindSheet\(\$\$this\.showMore,/);
  assert.match(reader, /private openPendingMoreAction\(\)[\s\S]+?bookSettingsNavigationPending = true;[\s\S]+?this\.route\.push\('Settings'/);
  assert.match(reader, /private finishSettingsNavigation\(\)[\s\S]+?this\.clearReaderPrimaryFlags\(\); this\.controls = false;/);
  assert.doesNotMatch(reader.match(/private dismissReaderMoreForAction\(\)[\s\S]*?private openPendingMoreAction\(/)[0], /animateTo|setTimeout/);
  assert.doesNotMatch(reader, /id\('readerMore'\)[^\n]+\.bindSheet/);
});

test('R3-5/6: controls and menus retain short easing; anchored primary panels use opacity-only', () => {
  assert.equal(motion.READER_TOOLBAR_MS, 120);
  assert.equal(motion.READER_TOOLBAR_OFFSET, 10);
  assert.equal(motion.READER_TOP_TOOLBAR_OFFSET, 8);
  assert.equal(motion.DIRECTORY_MENU_MS, motion.READER_TOOLBAR_MS);
  assert.ok(motion.DIRECTORY_MENU_SCALE < 1 && motion.DIRECTORY_MENU_SCALE >= 0.94);
  assert.match(effects, /function toolbarRiseTransition\(\)[\s\S]+?translate\(\{ y: READER_TOOLBAR_OFFSET \}\)/);
  assert.match(effects, /function menuRevealTransition\(\)[\s\S]+?DIRECTORY_MENU_SCALE/);
  assert.match(effects, /function menuRevealTransition\(\)[\s\S]+?curve: Curve\.FastOutSlowIn/);
  assert.match(effects, /function menuBackdropTransition\(\)[\s\S]+?curve: Curve\.FastOutSlowIn/);
  assert.match(reader, /private switchReaderPrimaryPanel[\s\S]+?duration: DIRECTORY_MENU_MS, curve: Curve\.FastOutSlowIn/);
  assert.match(reader, /private closeReaderPrimaryPanel[\s\S]+?duration: DIRECTORY_MENU_MS, curve: Curve\.FastOutSlowIn/);
  assert.match(reader, /\.transition\(TransitionEffect\.OPACITY\.animation\(\{ duration: DIRECTORY_MENU_MS, curve: Curve\.FastOutSlowIn \}\)\)/);
  assert.match(reader, /\.transition\(menuBackdropTransition\(\)\)/);
  assert.equal((reader.match(/\.animation\(\{ duration: READER_TOOLBAR_MS, curve: Curve\.EaseOut \}\)/g) || []).length, 5);
  assert.match(reader, /private toggleTocGroup\(id: string\): void \{\s*this\.getUIContext\(\)\.animateTo\(\{ duration: SETTINGS_ACCORDION_MS/);
});

test('R3-6/26: current reachable Settings routes and the two dropdowns retain one native pattern', () => {
  assert.deepEqual(PAGE_MOTIONS.map(m => m.id), ['cover','curl','slide','fade','scroll','none']);
  assert.match(settings, /\.id\('pageMotionSelect'\)\.height\(36\)\.constraintSize\(\{ minWidth: 48, maxWidth: '58%' \}\)[\s\S]*?\.bindMenu\(this\.pageMotionMenu/);
  assert.match(settings, /\.id\('screenTimeoutSelect'\)\.height\(36\)\.constraintSize\(\{ minWidth: 48, maxWidth: '58%' \}\)[\s\S]*?\.bindMenu\(this\.screenTimeoutMenu/);
  assert.match(settings, /this\.onOpen\('ReplacementRules', settingsIslandParams\(\)\)/);
  assert.match(settings, /this\.rulesPath\.pushPath\(\{ name, param: params \}\)/);
  assert.match(settings, /onOpen\('Settings', settingsIslandParams\('shelf'\)\)/);
  assert.match(settings, /onOpen\('Settings', settingsIslandParams\('language'\)\)/);
  assert.match(settings, /onOpen\('Settings', settingsIslandParams\('multiRole'\)\)/);
  assert.match(reader, /this\.route\.push\('Settings', \{ section: 'reader' \}\)/);
  assert.match(settings, /await Library\.saveSettingsPreference\('animation', choice\.id\); Library\.style\.animation = choice\.id/);
  assert.match(settings, /this\.pageMotion = previous;/);
  assert.doesNotMatch(settings, /\.id\('pageMotionPanel'\)/);
});


test('R3-5: local listening cleanup and independent search dismissal preserve lifecycle', () => {
  const listening = reader.split('\n').find(line => line.includes('.bindSheet($$this.showListening'));
  const search = reader.split('\n').find(line => line.includes('.bindSheet($$this.showSearch'));
  assert.equal(listening, undefined); assert.equal(search, undefined);
  assert.match(reader, /if \(this\.showListening\) \{ this\.listeningPanelGeneration\+\+; this\.listeningColorOpen = false; this\.listeningBackHandler = undefined; \}/);
  assert.match(reader, /onClearBackHandler: .*generation === this\.listeningPanelGeneration/);
  assert.match(reader, /id\('readerSearchMask'\)[\s\S]*?onClick\(\(\) => this.closeSearch\(\)\)/);
  assert.match(reader, /onDisAppear\(\(\): void => this.onSearchDisappeared\(\)\)/);
  assert.match(reader, /@Watch\('onSearchVisibilityChanged'\) showSearch/);
});

test('R3-26: opening either native dropdown highlights the persisted current option, not only the button label', () => {
  assert.match(settings, /centeredSelectOption\(this\.t\(motion\.label\), index, motion\.id === this\.pageMotion,/);
  assert.match(settings, /centeredSelectOption\(this\.screenTimeoutLabel\(value\), index, value === this\.screenTimeout,/);
});


test('R3-26: actual save handler updates visible mode immediately and rolls back on failed persistence', async () => {
  const match = settings.match(/private async savePageMotion\(index: number\): Promise<void> \{([\s\S]*?)\n  \}/);
  assert.ok(match, 'capture the actual Settings save handler');
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const save = new AsyncFunction('index', 'Library', 'PAGE_MOTIONS', match[1]);
  const toasts = [];
  const ctx = { pageMotion: 'none', pageMotionSaving: false, settingsUsable:()=>true, settingsSaving(){return this.pageMotionSaving}, t: x=>x, toast: x=>toasts.push(x) };
  let release;
  let writes = 0;
  const library = { style: { animation: 'none' }, saveSettingsPreference: (key,value) => { assert.equal(key,'animation'); assert.ok(PAGE_MOTIONS.some(m=>m.id===value)); writes++; return new Promise((resolve, reject) => { release = { resolve, reject }; }); } };
  const first = save.call(ctx, 1, library, PAGE_MOTIONS);
  assert.equal(ctx.pageMotion, 'curl');
  assert.equal(library.style.animation, 'none','shared renderer changes only after successful persistence');
  assert.equal(ctx.pageMotionSaving, true);
  await save.call(ctx, 2, library, PAGE_MOTIONS);
  assert.equal(writes, 1);
  release.reject(new Error('synthetic write failure'));
  await first;
  assert.equal(ctx.pageMotion, 'none');
  assert.equal(library.style.animation, 'none');
  assert.equal(ctx.pageMotionSaving, false);
  assert.equal(toasts.length, 1);
  const second = save.call(ctx, 2, library, PAGE_MOTIONS);
  release.resolve();
  await second;
  assert.equal(ctx.pageMotion, 'slide');
  assert.equal(library.style.animation, 'slide');
  await save.call(ctx, 999, library, PAGE_MOTIONS);
  assert.equal(writes, 2);
});

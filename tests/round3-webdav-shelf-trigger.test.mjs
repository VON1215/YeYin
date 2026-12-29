import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = (file) => readFileSync(new URL('../entry/src/main/ets/' + file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const shelf = source('pages/Index.ets');
const turn = () => new Promise(setImmediate);
function loadClass(file, name, dependencies) {
  const code = source(file).replace(/^import[\s\S]*?;\n/gm, '')
    .replace('export class ', 'class ')
    .replace("import('./ReadingAutoSync')", 'loadReadingAutoSync()')
    .replace("import('./HuaweiAccountReadingSync')", 'loadAccountScopeProvider()');
  return vm.runInNewContext(stripTypeScriptTypes(code + '\n' + name), dependencies);
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function harness(init = async () => {}, migrate = async () => {}) {
  const calls = [];
  let loads = 0;
  let pending = deferred();
  const app = loadClass('service/AppServices.ets', 'AppServices', {
    Library: { init, setAccountReadingRestore() {}, async readSettingsPreference() { return ''; } },
    HUAWEI_ACCOUNT_READING_CONSENT_KEY: 'account',
    ProgressAutoProvider: { retireLegacyWebDavConsent: migrate },
    loadReadingAutoSync: () => { loads++; return pending.promise; }
  });
  const resolved = () => pending.resolve({ setReadingAutoSync: (callback) => calls.push(callback) });
  const setup = async () => {
    app.prepare('ability'); await app.whenReady(); app.setForeground(true);
    return app.registerShelf();
  };
  return { app, calls, resolved, setup, loads: () => loads };
}

test('ability prepares local services without holding window load; shelf only waits for initialization', async () => {
  assert.match(shelf, /await AppServices\.whenReady\(\)/);
  assert.doesNotMatch(shelf, /Library\.init\(|retireLegacyWebDavConsent\(|setShelfVisible\(/);
  const ability = source('entryability/EntryAbility.ets');
  assert.match(ability, /WindowStyle\.bindMainWindow\([^\n]+\);[^]*?AppServices\.prepare\(this.context\);\s*AppAppearance\.init\(this.context\)\.then/);
  assert.match(ability, /AppAppearance\.init\(this.context\)\.then[^]*?await WindowStyle\.prepareFullWindowLayout\([^\n]+\);[^]*?if \(generation !== this.stageGeneration\) \{ return; \}\s*windowStage\.loadContent/);
  assert.doesNotMatch(ability, /await AppServices\.prepare\(/);
  assert.match(ability, /onWindowStageDestroy\(\)[\s\S]*?AppServices\.clearShelf\(\)/);
  assert.match(ability, /onDestroy\(\)[\s\S]*?AppServices\.dispose\(\)/);
  const events = [];
  const local = deferred();
  const { app, loads } = harness(async context => { events.push(context); await local.promise; },
    async () => { events.push('migration'); });
  await assert.rejects(app.whenReady(), /ability context/);
  app.prepare('ability');
  const wait = app.whenReady();
  assert.equal(wait, app.whenReady());
  assert.deepEqual(events, []);
  await Promise.resolve();
  assert.deepEqual(events, ['ability']);
  const owner = app.registerShelf();
  app.setForeground(true); app.reportIdleShelf(owner, () => {});
  assert.equal(loads(), 0, 'no provider module until local data ready');
  local.resolve();
  await wait;
  assert.equal(loads(), 1);
  app.prepare('ability');
  await app.whenReady();
  assert.deepEqual(events, ['ability', 'migration']);
});

test('failed local initialization is shared by current waiters and retryable', async () => {
  let attempts = 0;
  const { app } = harness(async () => { if (++attempts === 1) throw Error('synthetic failure'); });
  app.prepare('ability');
  const initial = app.whenReady();
  await assert.rejects(initial, /synthetic failure/);
  await app.whenReady();
  assert.equal(attempts, 2);
});

test('destroyed Ability cannot retire consent or revive its old pending startup after replacement', async () => {
  const original = deferred(); const next = deferred(); const events = [];
  const { app, loads } = harness(async context => { events.push('init:' + context); await (context === 'old' ? original.promise : next.promise); },
    async () => { events.push('migration'); });
  app.prepare('old'); const old = app.whenReady();
  await Promise.resolve();
  app.dispose();
  app.prepare('new'); const current = app.whenReady();
  app.setForeground(true); const owner = app.registerShelf(); app.reportIdleShelf(owner, () => {});
  original.resolve();
  await assert.rejects(old, /context changed/);
  assert.deepEqual(events, ['init:old', 'init:new']);
  assert.equal(loads(), 0);
  next.resolve(); await current; assert.deepEqual(events, ['init:old', 'init:new', 'migration']);
  assert.equal(loads(), 1);
});

test('late module cannot activate hidden or released shelf; new owner ignores old reports', async () => {
  const { app, calls, setup, resolved, loads } = harness();
  const old = await setup();
  const applied = [];
  const oldRefresh = () => applied.push('old');
  const newRefresh = () => applied.push('new');
  app.reportIdleShelf(old, oldRefresh);
  app.reportIdleShelf(old, oldRefresh);
  assert.equal(loads(), 1);
  app.setForeground(false);
  resolved(); await turn();
  assert.deepEqual(calls, []);
  app.setForeground(true); assert.deepEqual(calls, []);
  const owner = app.registerShelf();
  app.reportIdleShelf(old, oldRefresh); app.unregisterShelf(old);
  assert.deepEqual(calls, []);
  app.reportIdleShelf(owner, newRefresh); app.reportIdleShelf(owner, newRefresh);
  assert.equal(calls.length, 1); calls[0]();
  assert.deepEqual(applied, ['new']);
  assert.equal(loads(), 1);
});

test('foreground, picker and owner changes synchronously revoke provider; old refresh callbacks stay inert', async () => {
  const { app, calls, setup, resolved } = harness();
  const owner = await setup(); let hits = 0;
  const refresh = () => hits++;
  app.reportIdleShelf(owner, refresh); resolved(); await turn();
  const first = calls.at(-1); first(); assert.equal(hits, 1);
  app.reportIdleShelf(owner);
  assert.equal(calls.at(-1), undefined);
  first(); assert.equal(hits, 1);
  app.reportIdleShelf(owner, refresh); const second = calls.at(-1);
  first(); second(); assert.equal(hits, 2);
  app.setForeground(false); assert.equal(calls.at(-1), undefined);
  second(); assert.equal(hits, 2);
  app.setForeground(true); assert.equal(calls.at(-1), undefined, 'require fresh foreground report');
  app.reportIdleShelf(owner, refresh);
  const third = calls.at(-1);
  app.clearShelf(); assert.equal(calls.at(-1), undefined);
  third(); app.reportIdleShelf(owner, refresh); assert.equal(calls.at(-1), undefined);
  assert.equal(hits, 2);
  const newOwner = app.registerShelf(); app.reportIdleShelf(newOwner, refresh);
  assert.notEqual(calls.at(-1), undefined);
  app.dispose(); assert.equal(calls.at(-1), undefined);
});

test('actual idle-shelf method excludes reading, import, export, searches, folders, mutations, and pending local scans', () => {
  const method = shelf.slice(shelf.indexOf('  private syncShelfIdle()'), shelf.indexOf('  private updateAutoSyncVisibility()'));
  const speech = { activeBookId: '', playing: false, pausing: false };
  const clazz = vm.runInNewContext(stripTypeScriptTypes('class Shelf {' + method + '}\nShelf'), { Speech: speech });
  const view = new clazz();
  Object.assign(view, {
    disposed: false, foreground: true, appActive: true, hostVisible: true, ready: true, shelfLoaded: true,
    initializingShelf: false, busy: false, openingReader: false, pickerOpen: false, exportPickerOpen: false,
    incomingUri: '', searching: false, managing: false, folderAnimating: false, folderMotion: 'idle',
    groupSheet: false, pendingSortSheet: false, pendingSortWrites: 0, deleteBusy: false, dissolveBusy: false,
    renameBusy: false, groupBusy: false, exportBusy: false, shareBusy: false, syncJobs: new Map(),
    folder: false, sheet: false, showingFolder() { return this.folder; }, shelfSheetVisible() { return this.sheet; }
  });
  assert.equal(view.syncShelfIdle(), true);
  for (const [key, invalid] of [
    ['disposed', true], ['foreground', false], ['appActive', false], ['hostVisible', false], ['ready', false], ['shelfLoaded', false],
    ['initializingShelf', true], ['busy', true], ['openingReader', true], ['pickerOpen', true], ['exportPickerOpen', true],
    ['incomingUri', 'synthetic'], ['searching', true], ['managing', true], ['folder', true], ['folderAnimating', true],
    ['folderMotion', 'closing'], ['sheet', true], ['pendingSortSheet', true], ['pendingSortWrites', 1], ['groupBusy', true],
    ['exportBusy', true], ['shareBusy', true], ['deleteBusy', true], ['dissolveBusy', true], ['renameBusy', true]
  ]) {
    const before = view[key]; view[key] = invalid;
    assert.equal(view.syncShelfIdle(), false, key); view[key] = before;
  }
  view.syncJobs.set('synthetic', Promise.resolve()); assert.equal(view.syncShelfIdle(), false); view.syncJobs.clear();
  for (const [key, invalid] of [['activeBookId', 'synthetic'], ['playing', true], ['pausing', true]]) {
    const before = speech[key]; speech[key] = invalid;
    assert.equal(view.syncShelfIdle(), false, key); speech[key] = before;
  }
  assert.equal(view.syncShelfIdle(), true);
  assert.match(shelf, /private hidePage\(\): void \{[\s\S]*?this\.foreground = false;[\s\S]*?this\.updateAutoSyncVisibility\(\)/);
  assert.match(shelf, /this\.openingReader = true; this\.updateAutoSyncVisibility\(\);[\s\S]*?this\.route\.push\('Reader'/);
  assert.match(shelf, /this\.pickerOpen = true; this\.updateAutoSyncVisibility\(\)/);
  assert.match(shelf, /this\.syncJobs\.set\(root, job\); this\.updateAutoSyncVisibility\(\)/);
  assert.match(shelf, /AppServices\.unregisterShelf\(this\.syncShelfOwner\)/);
});

const keys = {
  HUAWEI_ACCOUNT_READING_CONSENT_KEY: 'new-account',
  HUAWEI_AUTO_PROGRESS_CONSENT_KEY: 'old-huawei',
  HUAWEI_AUTO_READING_DATA_CONSENT_KEY: 'older-huawei',
  HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY: 'old-huawei-composite',
  WEBDAV_AUTO_PROGRESS_CONSENT_KEY: 'old-web',
  WEBDAV_AUTO_READING_DATA_CONSENT_KEY: 'older-web',
  WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY: 'old-web-v3',
  WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY: 'web-v4'
};
function dispatch(values = {}, blocked = undefined, fail = false) {
  const calls = []; const reads = [];
  const fake = (name) => ({ setShelfVisible: (visible, callback) => calls.push([name, visible, callback]) });
  let queue = Promise.resolve();
  const ctx = {
    ...keys,
    Library: { readSettingsPreference: async key => {
      reads.push(key);
      if (blocked && reads.length === 1) { await blocked.promise; }
      if (fail) { throw Error('preference unavailable'); }
      return values[key] || '';
    } },
    ProgressAutoProvider: { exclusive: op => { const next = queue.then(op); queue = next.catch(() => {}); return next; } },
    WebDavAutoProgress: fake('oldProgress'), WebDavAutoReadingData: fake('oldReading'),
    WebDavAutoCompositeV3: fake('webdav'), HuaweiCloudProgress: fake('progress'), HuaweiAccountReadingSync: fake('account')
  };
  const code = source('service/ReadingAutoSync.ets').replace(/^import[\s\S]*?;\n/gm, '').replace('export function ', 'function ');
  const apply = vm.runInNewContext(stripTypeScriptTypes(code + '\nsetReadingAutoSync'), ctx);
  const active = () => calls.filter(call => call[1]);
  return { apply, calls, reads, active };
}

test('only existing exact local grants activate the corresponding one provider, no retired protocols', async () => {
  for (const [values, expected] of [
    [{}, []], [{ 'web-v4': 'configured' }, ['webdav']],
    [{ 'old-huawei': 'enabled' }, ['progress']],
    [{ 'new-account': 'a'.repeat(64) }, ['account']],
    [{ 'new-account': 'invalid' }, []], [{ 'old-huawei': 'invalid' }, []],
    [{ 'web-v4': 'configured', 'new-account': 'a'.repeat(64) }, []],
    [{ 'new-account': 'a'.repeat(64), 'old-huawei': 'enabled' }, []],
    [{ 'web-v4': 'configured', 'old-huawei': 'enabled' }, []],
    [{ 'web-v4': 'configured', 'old-web-v3': 'legacy' }, []],
    [{ 'new-account': 'a'.repeat(64), 'old-huawei-composite': 'legacy' }, []]
  ]) {
    const h = dispatch(values);
    h.apply(() => {}); await turn();
    assert.deepEqual(h.active().map(call => call[0]), expected, JSON.stringify(values));
    assert.equal(h.calls.some(call => ['oldProgress','oldReading'].includes(call[0]) && call[1]), false);
  }
  const broken = dispatch({}, undefined, true);
  broken.apply(() => {}); await turn(); assert.deepEqual(broken.active(), []);
});

test('asynchronous consent classification cannot revive canceled or superseded lease', async () => {
  const pending = deferred();
  const a = dispatch({ 'web-v4': 'configured' }, pending);
  a.apply(() => {}); await Promise.resolve();
  a.apply(); pending.resolve(); await turn(); assert.deepEqual(a.active(), []);
  assert.equal(a.calls.at(-1)[1], false);
  const delayed = deferred();
  const values = { 'web-v4': 'configured' };
  const b = dispatch(values, delayed);
  let hits = 0;
  b.apply(() => hits++); await Promise.resolve();
  delete values['web-v4']; values['new-account'] = 'b'.repeat(64);
  b.apply(() => hits += 2); delayed.resolve(); await turn();
  assert.deepEqual(b.active().map(call => call[0]), ['account']);
  const callback = b.active()[0][2]; callback(); assert.equal(hits, 2);
  b.apply(); callback(); assert.equal(hits, 2);
});

function scopeHarness({ saved = '', loadProvider, verify, init } = {}) {
  const events = []; let callback; let reads = 0; let loads = 0;
  const app = loadClass('service/AppServices.ets', 'AppServices', {
    HUAWEI_ACCOUNT_READING_CONSENT_KEY: 'account-consent',
    Library: {
      init: init || (async () => {}),
      setAccountReadingRestore(value) { callback = value; },
      async readSettingsPreference(key) { assert.equal(key,'account-consent'); reads++; return saved; }
    },
    ProgressAutoProvider: { retireLegacyWebDavConsent: async () => {} },
    // Foreground verification is independent of the cloud-scheduling
    // module and must not activate a provider from the Reader itself.
    loadReadingAutoSync() { assert.fail('no idle-shelf lease was granted'); },
    loadAccountScopeProvider() {
      loads++;
      const module = { HuaweiAccountReadingSync: {
        async restoreLocalScope(context, active) {
          assert.ok(active()); events.push({ context, active });
          await verify?.(context, active);
        }
      } };
      return loadProvider ? loadProvider(module) : Promise.resolve(module);
    }
  });
  return { app, events, callback: () => callback, reads: () => reads, loads: () => loads };
}

test('unconfigured foreground startup remains local: no AccountKit/provider module even for early Reader waiters', async () => {
  for (const saved of ['', 'malformed']) {
    const h = scopeHarness({ saved });
    h.app.setForeground(true); // onForeground may precede the prepared stage.
    assert.equal(h.loads(), 0);
    h.app.prepare('ability'); await h.app.whenReady();
    const callback = h.callback(); assert.equal(typeof callback,'function');
    const a = callback(), b = h.app.restoreLocalAccountScope();
    assert.equal(a,b); await a;
    assert.equal(h.reads(), 1); assert.equal(h.loads(), 0); assert.equal(h.events.length,0);
  }
  const sourceText = source('service/AppServices.ets');
  assert.doesNotMatch(sourceText,/^import\s+\{[^}]*HuaweiAccountReadingSync[^}]*\}\s+from/m);
});

test('existing account grant rehydrates independently of idle shelf; pending Reader work awaits same attempt', async () => {
  const hold = deferred();
  const h = scopeHarness({ saved:'a'.repeat(64), verify: async () => { await hold.promise; } });
  h.app.setForeground(true);
  h.app.prepare('ability'); await h.app.whenReady();
  const first = h.callback()(); const repeated = h.app.restoreLocalAccountScope();
  assert.equal(first,repeated);
  await turn();
  assert.equal(h.loads(),1); assert.equal(h.events.length,1); assert.equal(h.events[0].context,'ability');
  let finished = false; first.then(() => finished = true);
  await turn(); assert.equal(finished,false);
  // Navigation to Reader/other routes does not end local verified ownership.
  const owner = h.app.registerShelf(); h.app.reportIdleShelf(owner); h.app.unregisterShelf(owner);
  assert.ok(h.events[0].active());
  hold.resolve(); await first; assert.ok(finished); assert.equal(h.reads(),1);
});

test('background before slow module load prevents native rehydrate; new foreground may retry once', async () => {
  const modules = [];
  const h = scopeHarness({ saved:'a'.repeat(64), loadProvider(module) {
    const pending = deferred(); modules.push({ pending, module }); return pending.promise;
  } });
  h.app.prepare('ability'); await h.app.whenReady(); h.app.setForeground(true);
  const old = h.callback()(); await turn(); assert.equal(modules.length,1);
  h.app.setForeground(false);
  modules[0].pending.resolve(modules[0].module); await old;
  assert.equal(h.events.length,0);
  await h.callback()(); assert.equal(h.loads(),1);
  h.app.setForeground(true); const next = h.callback()(); await turn(); assert.equal(modules.length,2);
  modules[1].pending.resolve(modules[1].module); await next;
  assert.equal(h.events.length,1); assert.ok(h.events[0].active());
});

test('in-flight native identity guard invalidates immediately on background/dispose and fresh Ability registers next callback', async () => {
  const holds = [];
  const h = scopeHarness({ saved:'a'.repeat(64), verify: async () => {
    const hold = deferred(); holds.push(hold); await hold.promise;
  } });
  h.app.prepare('old'); await h.app.whenReady(); h.app.setForeground(true);
  const old = h.callback()(); await turn();
  assert.equal(h.events.length,1); assert.ok(h.events[0].active());
  h.app.setForeground(false); assert.ok(!h.events[0].active());
  holds[0].resolve(); await old;
  h.app.setForeground(true); const foreground = h.callback()(); await turn();
  assert.ok(h.events[1].active());
  h.app.dispose(); assert.equal(h.callback(),undefined); assert.ok(!h.events[1].active());
  holds[1].resolve(); await foreground;
  h.app.setForeground(true); h.app.prepare('new'); await h.app.whenReady();
  const fresh=h.callback()(); await turn();
  assert.equal(h.events[2].context,'new'); assert.ok(h.events[2].active());
  holds[2].resolve(); await fresh;
});

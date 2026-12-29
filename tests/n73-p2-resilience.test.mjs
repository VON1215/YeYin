import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const settings = read('entry/src/main/ets/pages/Settings.ets');
const manager = read('entry/src/main/ets/pages/VoiceManager.ets');
const language = read('entry/src/main/ets/service/AppLanguage.ts');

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
const lineWith = (source, token) => source.split('\n').find((line) => line.includes(token)) || '';

test('N73 P2: Settings load has a terminal state, visible error and retry on both entries', () => {
  assert.match(settings, /@State loading: boolean = false;\s*@State loadError: string = '';/);
  const load = blockAfter(settings, 'private async load()');
  assert.match(load, /this\.loading = true;\s*this\.loadError = '';\s*try \{/, 'load must enter a clean loading state inside try/finally');
  const multiRole = blockAfter(load, "if (this.section === 'multiRole')");
  assert.match(multiRole, /try \{ this\.analysisModel = \(await AnalysisClient\.active\(\)\)\.model; \} catch \(_\) \{ this\.analysisModel = '配置角色分析接口'; \}/, 'multiRole must still load the active analysis model');
  assert.match(multiRole, /this\.voiceCount = \(await Speech\.voices\(\)\)\.length;/, 'multiRole must still load the voice count for its summary');
  const voices = blockAfter(load, "else if (this.section === 'voices')");
  assert.match(voices, /this\.plugins = await Plugins\.list\(\);/, 'voices must still load installed plugins');
  // Reader and the default personal-settings page render none of this metadata. Each call must appear
  // exactly once in load() and inside its section branch, so the unguarded/default path never awaits it.
  assert.equal((load.match(/await Speech\.voices\(\)/g) || []).length, 1, 'reader/default must not load voices; only the multiRole branch may await Speech.voices()');
  assert.equal((load.match(/await AnalysisClient\.active\(\)/g) || []).length, 1, 'reader/default must not load the analysis model; only the multiRole branch may await AnalysisClient.active()');
  assert.equal((load.match(/await Plugins\.list\(\)/g) || []).length, 1, 'reader/default must not load plugins; only the voices branch may await Plugins.list()');
  assert.match(load, /catch \(e\) \{\s*this\.loadError = \(e as Error\)\.message \|\| this\.t\('请检查本地存储后重试'\);\s*\} finally \{\s*this\.loading = false;\s*this\.ready = true;\s*\}/);
  assert.ok(load.lastIndexOf('} finally {') > load.indexOf('catch (e)'), 'loading must be reset even after a failure');

  const banner = blockAfter(settings, '@Builder loadErrorBanner()');
  assert.match(banner, /id\('settingsLoadErrorCard'\)/);
  assert.match(banner, /id\('settingsLoadErrorTitle'\)/);
  assert.match(banner, /id\('settingsLoadError'\)/);
  const retry = lineWith(banner, "id('settingsLoadRetry')");
  assert.match(retry, /\.height\(44\)/);
  assert.match(retry, /\.enabled\(!this\.loading\)/);
  assert.match(retry, /onClick\(\(\) => \{ this\.load\(\); \}\)/);
  assert.equal((settings.match(/if \(this\.loadError\) \{ this\.loadErrorBanner\(\) \}/g) || []).length, 3, 'error banner must appear on the main Settings page, its multi-role panel, and the page-turn animation page');

  const summary = blockAfter(settings, 'private voiceSummary(): string');
  assert.ok(summary.indexOf('if (this.loading)') >= 0 && summary.indexOf('if (this.loading)') < summary.indexOf('if (this.loadError)'));
  assert.ok(summary.indexOf('if (this.loadError)') < summary.indexOf('if (this.voiceCount < 0)'));
  assert.match(summary, /音色加载失败，请重试/);
  assert.match(summary, /this\.voiceCount \+ this\.t\(' 款可用声音 · 排序、设置与试听'\)/);
  assert.doesNotMatch(settings, /this\.voiceCount < 0 \? this\.t\('正在加载本地音色…'\)/, 'a failed load must not keep rendering the loading copy');
  assert.match(settings, /@Builder multiRoleSettingsPanel[\s\S]*?this\.voiceSummary\(\)/);
});

test('N73 P2: Settings write handlers await persistence, roll back optimistic state and toast on failure', () => {
  const open = blockAfter(settings, 'private openPageMotion(');
  assert.match(open, /this\.pageMotionDraft = this\.pageMotion;/);
  assert.match(open, /params: \{ section: 'pageMotion' \}/);
  const motion = blockAfter(settings, 'private async confirmPageMotion(');
  assert.match(motion, /if \(this\.pageMotionSaving\) \{ return; \}/);
  assert.match(motion, /const next: string = normalizePageMotion\(this\.pageMotionDraft\);/);
  assert.match(motion, /const previous: string = this\.pageMotion;/);
  assert.match(motion, /this\.pageMotion = next; Library\.style\.animation = next; this\.pageMotionSaving = true;/);
  assert.match(motion, /try \{\s*await Library\.styleSave\(\);/);
  assert.match(motion, /this\.pageMotionDraft = next;/);
  assert.match(motion, /catch \(_\) \{\s*this\.pageMotion = previous; Library\.style\.animation = previous; this\.pageMotionDraft = previous;\s*this\.toast\(this\.t\('设置未保存，请重试'\)\);\s*\}/);

  for (const [method, state, setting] of [
    ['saveVolumePages', 'this.volumePages', 'volumePages'],
    ['saveMixAudio', 'this.mix', 'mixAudio']
  ]) {
    const body = blockAfter(settings, 'private async ' + method + '(');
    assert.match(body, new RegExp('const previous: boolean = ' + state.replace('.', '\\.') + ';'));
    assert.match(body, new RegExp(state.replace('.', '\\.') + ' = value;'));
    assert.match(body, new RegExp("try \\{ await Library\\.setSetting\\('" + setting + "', String\\(value\\)\\); \\}"));
    assert.match(body, new RegExp('catch \\(_\\) \\{ ' + state.replace('.', '\\.') + ' = previous; this\\.toast\\(this\\.t\\(\'设置未保存，请重试\'\\)\\); \\}'));
  }

  const timeout = blockAfter(settings, 'private async saveScreenTimeout(');
  assert.match(timeout, /const values: number\[\] = SCREEN_TIMEOUT_VALUES;/);
  assert.match(timeout, /if \(index < 0 \|\| index >= values\.length\) \{ return; \}/);
  assert.match(timeout, /const previous: number = this\.screenTimeout;\s*this\.screenTimeout = values\[index\];/);
  assert.match(timeout, /try \{ await Library\.setSetting\('screenTimeout', String\(this\.screenTimeout\)\); \}/);
  assert.match(timeout, /catch \(_\) \{ this\.screenTimeout = previous; this\.toast\(this\.t\('设置未保存，请重试'\)\); \}/);

  const reading = blockAfter(settings, '@Builder readingPreferences()');
  assert.doesNotMatch(reading, /Library\.(setSetting|styleSave)\(/, 'UI handlers must go through guarded save helpers');
  for (const call of ['this.openPageMotion()', 'this.saveVolumePages(value)', 'this.saveScreenTimeout(index)']) {
    assert.ok(reading.includes(call), 'missing guarded handler call: ' + call);
  }
  assert.match(settings, /Toggle\(\{ type: ToggleType\.Switch, isOn: this\.mix \}\)[\s\S]*?this\.saveMixAudio\(value\)/);
});

test('N73 P2: plugin removal is awaited, caught with a retryable toast and reloads state', () => {
  const plugin = blockAfter(settings, '@Builder pluginManager()');
  assert.match(plugin, /\.onClick\(\(\) => \{ this\.removePlugin\(record\); \}\)/);
  assert.doesNotMatch(plugin, /onClick\(async/, 'plugin removal must not be left as an uncaught async event handler');
  const remove = blockAfter(settings, 'private async removePlugin(');
  assert.match(remove, /await Speech\.stop\('plugin-remove'\);\s*await Plugins\.remove\(record\.manifest\.id\);\s*await this\.load\(\);/);
  assert.match(remove, /catch \(e\) \{\s*const message = \(e as Error\)\.message \|\| this\.t\('插件移除失败，请重试'\);\s*this\.toast\(message\);\s*await this\.load\(\);/);
  assert.doesNotMatch(settings, /onClick\(async|onSelect\(async|onChange\(async/, 'event handlers must not return unawaited async work');
});

test('N73 P2: VoiceManager save/remove failures roll back optimistic UI and never skip error feedback', () => {
  const setEnabled = blockAfter(manager, 'private async setEnabled(');
  assert.match(setEnabled, /const previousEnabled: boolean = voice\.enabled;\s*const previousDisabled: string\[\] = this\.disabledIds\.slice\(\);/);
  assert.match(setEnabled, /try \{ await VoiceLibrary\.save\(voice\); \}/);
  assert.match(setEnabled, /catch \(e\) \{\s*voice\.enabled = previousEnabled;\s*this\.disabledIds = previousDisabled;\s*this\.filter\(\);\s*this\.toast\(\(e as Error\)\.message \|\| '音色开关未保存，请重试'\);\s*return;/);
  assert.ok(setEnabled.lastIndexOf('Speech.refreshVoiceConfig();') > setEnabled.indexOf('} catch (e)'), 'refresh only after persistence succeeds');

  const remove = blockAfter(manager, 'private async remove(');
  assert.match(remove, /const previousHidden: boolean = voice\.hidden;\s*voice\.hidden = true;\s*try \{ await VoiceLibrary\.save\(voice\); \}/);
  assert.match(remove, /catch \(e\) \{\s*voice\.hidden = previousHidden;\s*this\.filter\(\);\s*this\.toast\(\(e as Error\)\.message \|\| '移除音色失败，请重试'\);\s*return;/);
  assert.match(remove, /if \(this\.previewId === voice\.id\) \{\s*this\.previewSeq\+\+;\s*this\.previewId = ''; this\.previewPlaying = false;\s*try \{ await Speech\.stopPreview\(\); \}\s*catch \(_\) \{ this\.toast\('音色已移除，但试听未能停止'\); \}\s*\}/);
  assert.match(remove, /Speech\.refreshVoiceConfig\(\);\s*await this\.load\(\);\s*\} catch \(e\) \{\s*this\.toast\(\(e as Error\)\.message \|\| '移除音色失败，请重试'\);\s*\}/);

  const bulk = blockAfter(manager, 'private async bulk(');
  assert.match(bulk, /catch \(e\) \{ this\.toast\(\(e as Error\)\.message \|\| '批量操作未保存，请重试'\); await this\.load\(\); \} finally \{ this\.batchBusy = false; \}/);
});

test('N73 P2: restore failure is handled, menu stays sync and all fire-and-forget preview paths are caught', () => {
  const restore = blockAfter(manager, 'private async restoreRemoved(');
  assert.match(restore, /try \{\s*await VoiceLibrary\.restore\(\);\s*Speech\.refreshVoiceConfig\(\);\s*await this\.load\(\);\s*if \(!this\.loadError\) \{ this\.toast\('已恢复音色'\); \}/);
  assert.match(restore, /catch \(e\) \{\s*await this\.load\(\);\s*this\.toast\(\(e as Error\)\.message \|\| '恢复已移除音色失败，请重试'\);\s*\}/);
  const menu = blockAfter(manager, '@Builder menu()');
  assert.match(menu, /恢复已移除音色[\s\S]*?\.onClick\(\(\) => \{ this\.restoreRemoved\(\); \}\)/);
  assert.doesNotMatch(menu, /onClick\(async/);

  const hide = lineWith(manager, 'onPageHide(): void');
  assert.match(hide, /Speech\.stopPreview\(\)\.catch\(\(\) => \{\}\);/);
  assert.match(hide, /this\.previewPlaying = false;/);
  const previewButton = lineWith(manager, "id('voicePreview_' + voice.id)");
  assert.match(previewButton, /this\.preview\(voice\)\.catch\(\(e: Error\) => \{ this\.previewPlaying = false; this\.toast\(e\?\.message \|\| '试听操作失败，请重试'\); \}\)/);
  assert.doesNotMatch(manager, /onClick\(async|onSelect\(async|onChange\(async/, 'event handlers must not return unawaited async work');
});

test('N73 P2: new Settings fallback copy has Traditional Chinese and English translations', () => {
  for (const key of ['个人设置加载失败', '请检查本地存储后重试', '重试', '音色加载失败，请重试', '设置未保存，请重试', '插件移除失败，请重试']) {
    assert.ok(language.includes("'" + key + "': {"), 'missing localization key: ' + key);
  }
  assert.equal((language.match(/'正在加载本地音色…':/g) || []).length, 1, 'existing loading localization key must not be duplicated');
});

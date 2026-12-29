import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DownloadFailureCache,
  OFFICIAL_FEMALE_VOICE_ID,
  OFFICIAL_MALE_VOICE_ID,
  chooseAssignmentVoice,
  chooseRoleVoice,
  fallbackOfficialPerson,
  isMainlandChinese,
  isOfficialVoiceId,
  isOfficialVoiceListed,
  narrationFallbackPerson,
  normalizeOfficialPerson,
  officialNeedsDownload,
  officialVoiceConfirmedInstalled,
  officialVoiceGender,
  officialVoiceId,
  officialVoiceName,
  officialVoiceState,
  roleGenderCandidates,
} from '../entry/src/main/ets/service/BuiltinVoices.ts';

const sourceRoot = fileURLToPath(new URL('../entry/src/main/ets/', import.meta.url));
const readSource = (...parts) => readFileSync(join(sourceRoot, ...parts), 'utf8');
const builtin = readSource('service', 'BuiltinVoices.ts');
const speech = readSource('service', 'Speech.ets');
const metadata = readSource('service', 'VoiceMetadata.ts');
const voiceModel = readSource('model', 'Voice.ts');
const settings = readSource('pages', 'Settings.ets');
const voiceManager = readSource('pages', 'VoiceManager.ets');
const analysisClient = readSource('service', 'AnalysisClient.ets');

function methodBody(source, signature) {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, 'missing source signature: ' + signature);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') { depth++; }
    else if (source[i] === '}') { depth--; if (depth === 0) { return source.slice(open + 1, i); } }
  }
  throw new Error('unbalanced braces for ' + signature);
}

const system = (id, extra = {}) => ({ id, provider: 'system', voiceId: id.replace('system:', ''), ...extra });
const plugin = (id) => ({ id, provider: 'plugin', voiceId: id.split(':').slice(1).join(':') });
const custom = (id) => ({ id, provider: 'openai', voiceId: 'v' });
const pick = (choice) => ({ voiceId: choice.voiceId, reason: choice.reason });

test('official voice statuses: only INSTALLED and GA are listed; EOM is unavailable and en-US stays out', () => {
  assert.equal(officialVoiceState('INSTALLED'), 'installed');
  assert.equal(officialVoiceState('installed'), 'installed');
  assert.equal(officialVoiceState('GA'), 'downloadable');
  assert.equal(officialVoiceState('ga'), 'downloadable');
  assert.equal(officialVoiceState('downloadable'), 'downloadable');
  assert.equal(officialVoiceState('EOM'), 'unavailable');
  assert.equal(officialVoiceState(''), 'installed');
  assert.equal(officialVoiceState(undefined), 'installed');
  assert.equal(officialVoiceState('DOWNLOADED'), 'installed');
  assert.equal(officialVoiceState('local'), 'installed');
  assert.equal(officialVoiceState('not_installed'), 'downloadable');
  assert.equal(officialVoiceState('some-future-status'), 'unavailable', 'unknown non-empty statuses must not be offered as ready');

  assert.equal(isOfficialVoiceListed('zh_CN', 'INSTALLED'), true);
  assert.equal(isOfficialVoiceListed('zh-CN', 'GA'), true);
  assert.equal(isOfficialVoiceListed('zh_CN', 'EOM'), false);
  assert.equal(isOfficialVoiceListed('zh_CN', 'some-future-status'), false);
  assert.equal(isOfficialVoiceListed('en_US', 'GA'), false);
  assert.equal(isOfficialVoiceListed('en-US', 'INSTALLED'), false);
  assert.equal(isOfficialVoiceListed('', 'INSTALLED'), false);
  assert.equal(isMainlandChinese('zh_CN'), true);
  assert.equal(isMainlandChinese('zh-CN'), true);
  assert.equal(isMainlandChinese('zh_TW'), false);

  assert.equal(officialVoiceConfirmedInstalled('INSTALLED'), true);
  assert.equal(officialVoiceConfirmedInstalled('DOWNLOADED'), true);
  assert.equal(officialVoiceConfirmedInstalled('local'), true);
  assert.equal(officialVoiceConfirmedInstalled(''), false, 'missing status is optimistic for listing but must not skip a 21 download attempt');
  assert.equal(officialVoiceConfirmedInstalled('GA'), false);
  assert.equal(officialVoiceConfirmedInstalled('EOM'), false);
  assert.equal(officialVoiceConfirmedInstalled('some-future-status'), false);

  assert.equal(officialNeedsDownload(21, ''), true, 'older SDKs without status still try the official download for 21');
  assert.equal(officialNeedsDownload(21, 'INSTALLED'), false);
  assert.equal(officialNeedsDownload(21, 'GA'), true);
  assert.equal(officialNeedsDownload(13, ''), false);
  assert.equal(officialNeedsDownload(13, 'INSTALLED'), false);
  assert.equal(officialNeedsDownload(13, 'GA'), true);
  assert.equal(officialNeedsDownload(21, 'EOM'), false);
  assert.equal(officialNeedsDownload(21, 'some-future-status'), false);
});

test('download failure cache retries once per session and drops stale attempts', () => {
  const cache = new DownloadFailureCache();
  assert.equal(cache.get(21, 1), '');
  cache.remember(21, 1, 'network');
  assert.equal(cache.get(21, 1), 'network');
  assert.equal(cache.get(13, 1), '', 'a failure is cached per person');
  assert.equal(cache.get(21, 2), '', 'a new playback/preview token retries once');
  assert.equal(cache.get(21, 1), '', 'stale token entries are dropped on read');
  cache.remember(21, 2, 'again');
  cache.remember(13, 2, 'other');
  assert.equal(cache.get(21, 2), 'again');
  assert.equal(cache.get(13, 2), 'other');
  cache.remember(21, 3, 'new session');
  assert.equal(cache.get(13, 2), '', 'old session entries are pruned on remember');
  assert.equal(cache.get(21, 2), '');
  assert.equal(cache.get(21, 3), 'new session');
  cache.remember(21, 3, 'updated');
  assert.equal(cache.get(21, 3), 'updated');
  cache.clear();
  assert.equal(cache.get(21, 3), '');
});

test('official voices map person ids, names and genders without depending on a plugin catalogue', () => {
  assert.equal(normalizeOfficialPerson(0), 13);
  assert.equal(normalizeOfficialPerson(13), 13);
  assert.equal(normalizeOfficialPerson(21), 21);
  assert.equal(officialVoiceId(13), 'system:13');
  assert.equal(officialVoiceId(21), 'system:21');
  assert.equal(officialVoiceId(0), 'system:13');
  assert.equal(isOfficialVoiceId('system:13'), true);
  assert.equal(isOfficialVoiceId('system:21'), true);
  assert.equal(isOfficialVoiceId('celia:cl_14'), false);
  assert.equal(officialVoiceName(13, '中文 聆小珊女声'), '中文 聆小珊女声');
  assert.equal(officialVoiceName(21, ''), '凌飞哲');
  assert.equal(officialVoiceName(13, '  '), '聆小珊');
  assert.equal(officialVoiceName(0, ''), '聆小珊');
  assert.equal(officialVoiceName(99, ''), '系统音色');
  assert.equal(officialVoiceGender('Female'), '女');
  assert.equal(officialVoiceGender('Male'), '男');
  assert.equal(officialVoiceGender('male'), '男');
  assert.equal(officialVoiceGender(''), '未知');
  assert.deepEqual(roleGenderCandidates('男'), ['system:21', 'system:13']);
  assert.deepEqual(roleGenderCandidates('女'), ['system:13', 'system:21']);
  assert.deepEqual(roleGenderCandidates('未知'), ['system:13', 'system:21']);
});

test('clean install with no plugin keeps narrator on 13 and routes a male role to the downloadable official male voice', () => {
  const voices = [system('system:13'), system('system:21', { downloadable: true })];
  const roles = [
    { name: '旁白', gender: '', voice: 'system:13' },
    { name: '林晓', gender: '女', voice: 'plugin:celia:cl_14' },
    { name: '陈默', gender: '男', voice: 'plugin:celia:cl_101' },
    { name: '老周', gender: '男', voice: 'plugin:hw:sg' },
    { name: '未知角色', gender: '', voice: 'plugin:celia:cl_102' },
  ];
  const chosen = roles.map((role) => chooseRoleVoice(role.voice, role.gender, roles[0].voice, voices));
  assert.deepEqual(chosen.map((item) => item.voiceId), ['system:13', 'system:13', 'system:21', 'system:21', 'system:13']);
  assert.deepEqual(chosen.map((item) => item.reason), ['assigned', 'builtin-gender', 'builtin-gender', 'builtin-gender', 'builtin-gender']);
  assert.equal(new Set(chosen.map((item) => item.voiceId)).size, 2, 'two official built-in voices must stay distinguishable');
});

test('old plugin/custom assignments still win while present; missing ones fall through in the documented order', () => {
  const voices = [system('system:13'), system('system:21'), plugin('celia:cl_14'), custom('custom:book')];
  assert.deepEqual(pick(chooseRoleVoice('celia:cl_14', '女', 'system:13', voices)), { voiceId: 'celia:cl_14', reason: 'assigned' });
  assert.deepEqual(pick(chooseRoleVoice('custom:book', '女', 'system:13', voices)), { voiceId: 'custom:book', reason: 'assigned' });
  assert.deepEqual(pick(chooseRoleVoice('plugin:hw:sg', '男', 'system:13', voices)), { voiceId: 'system:21', reason: 'builtin-gender' });
  assert.deepEqual(pick(chooseRoleVoice('plugin:hw:sg', '女', 'system:13', voices)), { voiceId: 'system:13', reason: 'builtin-gender' });

  const customNarrator = [custom('custom:first'), custom('custom:narrator')];
  assert.deepEqual(pick(chooseRoleVoice('plugin:missing', '男', 'custom:narrator', customNarrator)), { voiceId: 'custom:narrator', reason: 'narrator' });
  assert.deepEqual(pick(chooseRoleVoice('plugin:missing', '男', 'plugin:missing-narrator', customNarrator)), { voiceId: 'custom:first', reason: 'first' });
  assert.deepEqual(pick(chooseRoleVoice('plugin:missing', '女', 'system:13', [])), { voiceId: '', reason: 'none' });
  assert.deepEqual(pick(chooseRoleVoice('', '未知', 'plugin:missing', [system('system:21')])), { voiceId: 'system:21', reason: 'builtin-gender' });
});

test('disabling the female official voice still lets female/unknown roles use the remaining official male voice, then custom voices', () => {
  const onlyMale = [system('system:21'), custom('custom:book')];
  assert.deepEqual(pick(chooseRoleVoice('plugin:missing', '女', 'custom:book', onlyMale)), { voiceId: 'system:21', reason: 'builtin-gender' });
  assert.deepEqual(pick(chooseRoleVoice('plugin:missing', '未知', 'custom:book', onlyMale)), { voiceId: 'system:21', reason: 'builtin-gender' });
  const onlyCustom = [custom('custom:book')];
  assert.deepEqual(pick(chooseRoleVoice('plugin:missing', '男', 'custom:book', onlyCustom)), { voiceId: 'custom:book', reason: 'narrator' });
});

test('fallbackOfficialPerson only falls back to the preinstalled female voice when the male voice is not ready', () => {
  assert.equal(fallbackOfficialPerson(21, [13]), 13);
  assert.equal(fallbackOfficialPerson(21, [13, 21]), 21);
  assert.equal(fallbackOfficialPerson(21, [21]), 21);
  assert.equal(fallbackOfficialPerson(21, []), 21);
  assert.equal(fallbackOfficialPerson(13, [13]), 13);
  assert.equal(fallbackOfficialPerson(13, []), 13);
  assert.equal(fallbackOfficialPerson(0, [13]), 13);
});

test('narrationFallbackPerson only substitutes 13 for active narration, never for preview', () => {
  assert.equal(narrationFallbackPerson(21, true, 'book-1'), 13);
  assert.equal(narrationFallbackPerson(21, false, 'book-1'), 21);
  assert.equal(narrationFallbackPerson(21, true, ''), 21, 'preview must keep the requested 21 and surface the real error');
  assert.equal(narrationFallbackPerson(13, true, 'book-1'), 13, '13 has no lower fallback');
  assert.equal(narrationFallbackPerson(13, false, 'book-1'), 13);
  assert.equal(narrationFallbackPerson(0, true, 'book-1'), 13);
});

test('clean-install role assignment prefers gender over ages the two official voices do not list', () => {
  const official = [
    system('system:13', { gender: '女', ages: ['青年', '中年'] }),
    system('system:21', { gender: '男', ages: ['青年', '中年'], downloadable: true }),
  ];
  const narrator = ['system:13'];
  assert.equal(chooseAssignmentVoice('男', '青年', official, narrator), 'system:21');
  assert.equal(chooseAssignmentVoice('男', '中年', official, narrator), 'system:21');
  assert.equal(chooseAssignmentVoice('男', '老年', official, narrator), 'system:21', '老年 is not in the official ages list, so age-only matching used to fall back to the female voice');
  assert.equal(chooseAssignmentVoice('男', '儿童', official, narrator), 'system:21');
  assert.equal(chooseAssignmentVoice('男', '少年', official, narrator), 'system:21');
  assert.equal(chooseAssignmentVoice('男', '', official, narrator), 'system:21');
  assert.equal(chooseAssignmentVoice('女', '青年', official, narrator), 'system:13');
  assert.equal(chooseAssignmentVoice('女', '老年', official, narrator), 'system:13');
  assert.equal(chooseAssignmentVoice('女', '', official, narrator), 'system:13');
  assert.equal(chooseAssignmentVoice('未知', '青年', official, narrator), 'system:13');
  assert.equal(chooseAssignmentVoice('', '老年', official, narrator), 'system:13');
  assert.equal(chooseAssignmentVoice('男', '青年', official, ['system:13', 'system:21']), 'system:21', 'a single male voice is reused when another male is already taken');
  assert.equal(chooseAssignmentVoice('女', '青年', official, ['system:13']), 'system:13');
  assert.equal(chooseAssignmentVoice('男', '青年', [], narrator), '');
});

test('legacy plugin/custom catalogues keep exact age preference and unused-voice spreading before generic gender fallback', () => {
  const older = { ...system('celia:older'), gender: '男', ages: ['老年', '中年'], speed: 1.15 };
  const youngA = { ...system('celia:youngA'), gender: '男', ages: ['青年'], speed: 1.05 };
  const youngB = { ...system('celia:youngB'), gender: '男', ages: ['青年'], speed: 1.1 };
  const youngFemale = { ...system('celia:female'), gender: '女', ages: ['青年'], speed: 0.95 };
  const official = [
    system('system:13', { gender: '女', ages: ['青年', '中年'] }),
    system('system:21', { gender: '男', ages: ['青年', '中年'], downloadable: true }),
  ];
  const legacy = official.concat([youngA, youngB, older, youngFemale]);

  assert.equal(chooseAssignmentVoice('男', '老年', legacy, ['system:13']), 'celia:older', 'an exact older male plugin voice still beats the generic official male');
  assert.equal(chooseAssignmentVoice('男', '老年', legacy, ['system:13', 'celia:older']), 'celia:older', 'age match is reused before an age-mismatched generic voice');
  assert.equal(chooseAssignmentVoice('男', '青年', [official[0], youngA, youngB, older], ['system:13']), 'celia:youngA', 'exact + unused still spreads roles across plugin voices');
  assert.equal(chooseAssignmentVoice('男', '青年', [official[0], youngA, youngB, older], ['system:13', 'celia:youngA']), 'celia:youngB');
  assert.equal(chooseAssignmentVoice('女', '青年', [official[0], youngFemale, youngA], ['system:13']), 'celia:female', 'unused exact female plugin voice keeps old spreading');
  assert.equal(chooseAssignmentVoice('未知', '青年', legacy, ['system:13']), 'system:13', 'unknown gender keeps the first voice fallback');
});

test('N74 wiring: voices() keeps both installed and downloadable official Chinese voices, plus plugins and custom voices', () => {
  const voices = methodBody(speech, 'static async voices(');
  assert.match(voices, /textToSpeech\.listVoices\(\{ requestId: 'jianyeVoices', online: 1 \}\)/);
  assert.match(voices, /isOfficialVoiceListed\(info\.language, info\.status \|\| ''\)/);
  assert.ok(!/info\.status !== 'INSTALLED'/.test(voices), 'GA (downloadable, e.g. person 21) must no longer be filtered out');
  assert.match(voices, /normalizeOfficialPerson\(info\.person\)/);
  assert.match(voices, /voice\.downloadable = state === 'downloadable'/);
  assert.match(voices, /if \(officialVoiceConfirmedInstalled\(info\.status \|\| ''\)\) \{ Speech\.installedOfficial\.add\(person\); \}/);
  assert.ok(!/if \(state === 'installed'\) \{ Speech\.installedOfficial\.add/.test(voices), 'a blank-status voice must not be cached as installed before the 21 download attempt');
  assert.match(voices, /for \(const record of await Plugins\.list\(\)\)/, 'legacy plugin voices stay available');
  assert.match(voices, /VoiceLibrary\.apply\(/, 'custom/imported voices and user profiles stay available');
  assert.match(voices, /includeDisabled \? voices : voices\.filter/, 'disabled filter remains');
  assert.match(voices, /return includeDisabled \? voices : voices\.filter\(\(voice: Voice\) => voice\.enabled\);/);
});

test('N74 wiring: system synthesis prepares official voices, downloads GA once and falls back for narration only', () => {
  const systemBody = methodBody(speech, 'private static async system(');
  assert.match(systemBody, /const requested = await Speech\.prepareSystemVoice\(voice, token\);/);
  assert.match(systemBody, /if \(token !== Speech\.token\) \{ return; \}/);
  assert.match(systemBody, /await Speech\.speakOfficial\(text, requested, speed, token\);/);
  assert.ok(!/textToSpeech|Speech\.engine =/.test(systemBody), 'system() only coordinates prepare/fallback; the engine lives in speakOfficial');

  const speakBody = methodBody(speech, 'private static async speakOfficial(');
  // N113: narration and concurrent preview must use different engine names. Two
  // unnamed TTS engines collide on the simulator and preview shutdown silences
  // the narration utterance.
  assert.match(speakBody, /textToSpeech\.createEngine\(\{ language: 'zh-CN', person: person, online: 1, extraParams: \{ style: 'interaction-broadcast', locate: 'CN', isBackStage: true, name: 'jianyeNarration' \} \}\)/);
  assert.match(speakBody, /engine\.speak\(text, \{ requestId: id, extraParams:/);
  assert.match(speakBody, /onError: \(request: string, code: number\): void => \{ if \(request === id\)/);
  assert.match(speakBody, /reject\(new Error\('系统朗读暂不可用（' \+ code/);
  assert.match(speakBody, /if \(token !== Speech\.token\) \{ engine\.shutdown\(\); return; \} Speech\.engine = engine; Speech\.person = person;/);

  const female = methodBody(speech, 'private static async femaleOfficialAvailable(');
  assert.match(female, /if \(Speech\.installedOfficial\.has\(13\)\) \{ return true; \}/, 'confirmed installed female skips another full listVoices query');

  const prepare = methodBody(speech, 'private static async prepareSystemVoice(');
  assert.match(prepare, /normalizeOfficialPerson\(Number\(voice\.voiceId\) \|\| 13\)/);
  assert.match(prepare, /const playbackFailure = Speech\.playbackFailures\.get\(person, token\);/);
  assert.ok(prepare.indexOf('playbackFailures.get') < prepare.indexOf('installedOfficial.has(person)'), 'a known playback failure must win over the installed cache');
  assert.match(prepare, /Speech\.installedOfficial\.has\(person\)/);
  assert.match(prepare, /const cachedFailure = Speech\.downloadFailures\.get\(person, token\);/);
  assert.match(prepare, /if \(cachedFailure\) \{/);
  assert.match(prepare, /JYSPEECH builtin download skipped person=' \+ person \+ ' session=' \+ token \+ ' error=' \+ cachedFailure/);
  assert.match(prepare, /return await Speech\.afterOfficialDownloadFailed\(person, token, cachedFailure\);/);
  assert.match(prepare, /textToSpeech\.listVoices\(\{ requestId: 'jianyeVoiceState' \+ Date\.now\(\), online: 1 \}\)/);
  assert.match(prepare, /const downloadNeeded = !!info && officialNeedsDownload\(person, info\.status \|\| ''\);/);
  assert.match(prepare, /if \(state === 'installed' && !downloadNeeded\) \{ Speech\.installedOfficial\.add\(person\); return person; \}/);
  assert.match(prepare, /if \(downloadNeeded && info\) \{/);
  assert.match(prepare, /await Speech\.downloadOfficialVoice\(info, person, token\)/);
  assert.match(prepare, /Speech\.installedOfficial\.add\(person\)/);
  assert.match(prepare, /Speech\.downloadFailures\.remember\(person, token, errorMessage\);/);
  assert.match(prepare, /await Speech\.afterOfficialDownloadFailed\(person, token, errorMessage\)/);
  assert.match(prepare, /const message = '官方内置音色暂不可用，请改用其他音色';\s*Speech\.downloadFailures\.remember\(person, token, message\);\s*return await Speech\.afterOfficialDownloadFailed\(person, token, message\);/);
  assert.match(prepare, /const message = '官方内置男声音色尚未下载';/);
  assert.match(prepare, /Speech\.downloadFailures\.remember\(person, token, message\);/);
  assert.match(prepare, /return await Speech\.afterOfficialDownloadFailed\(person, token, message\);/);
  assert.ok(!/textToSpeech\.createEngine|http\.createHttp|SecureStore/.test(prepare), 'official voice preparation never creates an engine or reads a credential');

  const download = methodBody(speech, 'private static async downloadOfficialVoice(');
  assert.match(download, /const existing = Speech\.downloadJobs\.get\(person\);/);
  assert.match(download, /if \(existing\) \{ return await existing; \}/);
  assert.match(download, /Speech\.downloadJobs\.set\(person, job\)/);
  assert.match(download, /Speech\.downloadJobs\.delete\(person\)/);

  const run = methodBody(speech, 'private static runOfficialDownload(');
  assert.match(run, /textToSpeech\.downloadVoice\(params, \(error: BusinessError, downloadResponse: textToSpeech\.DownloadResponse\): void => \{/);
  assert.match(run, /const params: textToSpeech\.VoiceDownload = \{ requestId: 'jianyeDownload' \+ person \+ Date\.now\(\), language: info\.language \|\| 'zh-CN', person: person, style: info\.style \|\| 'interaction-broadcast' \};/);
  assert.match(run, /error\.code === 1002300010/, 'already-downloaded must be treated as success');
  assert.match(run, /120000/, 'download has a timeout so narration cannot hang forever');
  assert.match(run, /response\.on\('start', startCallback\); response\.on\('progress', progressCallback\); response\.on\('complete', completeCallback\); response\.on\('cancel', cancelCallback\); response\.on\('error', errorCallback\);/);
  assert.match(run, /response\.off\('error', errorCallback\)/);
  assert.match(run, /JYSPEECH builtin download started person=/);
  assert.match(run, /JYSPEECH builtin download completed person=/);
  assert.match(run, /JYSPEECH builtin download failed person=/);
  assert.ok(!/createHttp|http:\/\/|https:\/\/|SecureStore|Authorization|Bearer/.test(run), 'download uses only the official SDK, never a custom endpoint or credential');

  const failed = methodBody(speech, 'private static async afterOfficialDownloadFailed(');
  assert.match(failed, /if \(!Speech\.activeBookId\) \{ throw new Error\(message\); \}/, 'preview reports the real download error instead of playing another voice');
  assert.match(failed, /await Speech\.femaleOfficialAvailable\(\)/);
  assert.match(failed, /const chosen = narrationFallbackPerson\(person, female, Speech\.activeBookId\);/);
  assert.match(failed, /JYSPEECH builtin fallback from=' \+ person \+ ' to=' \+ chosen \+ ' session=' \+ token/);
  assert.match(failed, /throw new Error\(message \+ \(message\.includes\('下载'\) \? '，请检查网络后重试' : ''\)\);/);
});

test('N74 B2.2: EOM is cached per session and createEngine/speak failures retry 13 for narration, never for preview', () => {
  // Pure decision: an active narration may retry 13; preview never substitutes a voice.
  assert.equal(narrationFallbackPerson(21, true, 'book-1'), 13, 'createEngine/speak failure of 21 in narration retries 13');
  assert.equal(narrationFallbackPerson(21, true, ''), 21, 'preview keeps 21 so system() rethrows the real error');
  assert.equal(narrationFallbackPerson(21, false, 'book-1'), 21, 'without a ready female voice there is nothing to fall back to');

  const systemBody = methodBody(speech, 'private static async system(');
  assert.match(systemBody, /const female = requested === 13 \? false : await Speech\.femaleOfficialAvailable\(\);/);
  assert.match(systemBody, /const fallback = narrationFallbackPerson\(requested, female, Speech\.activeBookId\);/);
  assert.match(systemBody, /if \(fallback === requested\) \{ throw error as Error; \}/);
  assert.match(systemBody, /Speech\.playbackFailures\.remember\(requested, token, \(error as Error\)\.message\);/);
  assert.match(systemBody, /JYSPEECH builtin fallback from=' \+ requested \+ ' to=' \+ fallback \+ ' session=' \+ token \+ ' reason=playback'/);
  assert.match(systemBody, /Speech\.update\('正在朗读 · ' \+ \(Speech\.position\.role \|\| '旁白'\) \+ '（内置男声暂不可用，已用女声）', true\);/);
  assert.match(systemBody, /await Speech\.speakOfficial\(text, fallback, speed, token\);/);

  const speakBody = methodBody(speech, 'private static async speakOfficial(');
  assert.match(speakBody, /onError: \(request: string, code: number\): void => \{ if \(request === id\)/);
  assert.match(speakBody, /reject\(new Error\('系统朗读暂不可用（' \+ code/);
  assert.match(speakBody, /engine\.speak\(text, \{ requestId: id, extraParams:/);

  const prepare = methodBody(speech, 'private static async prepareSystemVoice(');
  const playback = /const playbackFailure = Speech\.playbackFailures\.get\(person, token\);\s*if \(playbackFailure\) \{\s*console\.info\('JYSPEECH builtin playback skipped person=' \+ person \+ ' session=' \+ token \+ ' error=' \+ playbackFailure\);\s*return await Speech\.afterOfficialDownloadFailed\(person, token, playbackFailure\);\s*\}/;
  assert.match(prepare, playback, 'subsequent male segments skip the failing 21 engine before installedOfficial');
  const eom = prepare.slice(prepare.indexOf("if (state === 'unavailable')"), prepare.indexOf('// listVoices failed'));
  assert.match(eom, /Speech\.downloadFailures\.remember\(person, token, message\);\s*return await Speech\.afterOfficialDownloadFailed\(person, token, message\);/, 'EOM is cached per session before the narration fallback');

  // No alternative online path is used when the official voice cannot play.
  assert.ok(!/http\.createHttp|SecureStore|provider === 'openai'|provider = 'openai'/.test(systemBody + speakBody), 'fallback stays inside official Core Speech Kit');
});

test('N126 auto-cast: parts reuses saved chapter assignments, auto-analyzes missing/stale chapters, and falls back to narrator on failure', () => {
  const parts = methodBody(speech, 'private static async parts(');
  assert.match(parts, /let cast = await Speech\.cast\(book\.id\); const segments = speechSegments\(await BookTasks\.chapter\(book, chapter\)\); let turns: SpeechSegment\[\] = \[\]; let recognized = false;/, 'parts starts unresolved so the saved cache is checked before any model call');
  assert.match(parts, /const loadSaved = async \(\): Promise<void> => \{[\s\S]*?if \(Array\.isArray\(saved\) && speechCacheMatches\(segments, saved\) && saved\.every\(\(turn: SpeechSegment\) => cast\.roles\.some\(\(role: Role\) => role\.name === turn\.role\)\)\) \{ turns = saved; recognized = true; \}[\s\S]*?\};[\s\S]*?await loadSaved\(\);/, 'a valid saved chapter assignment is reused without analysis');
  assert.match(parts, /if \(!recognized\) \{[\s\S]*?const target = JSON\.parse\(JSON\.stringify\(book\)\) as Book; target\.chapter = chapter;[\s\S]*?await Speech\.analyze\(target, \(\): void => \{\}\);[\s\S]*?cast = await Speech\.cast\(book\.id\);[\s\S]*?await loadSaved\(\);/);
  assert.match(parts, /console\.info\('JYANALYSIS auto-fallback chapter=' \+ chapter \+ ' book=' \+ book\.id \+ ' error=' \+ \(error as Error\)\.message\);/);
  assert.match(parts, /if \(!recognized\) \{ turns = segments; \}/, 'unknown chapters still plan narrator fallback when automatic analysis fails');
  assert.match(parts, /const multirole = (?:recognized && await Library\.setting\('castEnabled', 'true'\) === 'true'|multiroleEnabled\(recognized, await Library\.setting\('castEnabled', 'true'\)\));/, 'without recognized turns every role falls back to the narrator');
  assert.match(parts, /if \(recognized && await Library\.setting\('castEnabled', 'true'\) === 'false'\) \{ await Library\.setSetting\('castEnabled', 'true'\); \}[\s\S]*?const multirole = multiroleEnabled/, 'N126/N109: a stale castEnabled=false migrates once valid assignments exist');

  const run = methodBody(speech, 'private static async run(');
  assert.ok(!/analyzeChapter|AnalysisClient/.test(run), 'automatic analysis stays in parts() so the live chapter and the next-chapter prefetch share one path');
  assert.match(run, /\/\/ N126: parts\(\) reuses saved chapter assignments and auto-analyzes a missing chapter before planning\./);
  assert.match(run, /if \(chapter \+ 1 < book\.chapters\.length\) \{ partsFor\(chapter \+ 1\)\.catch\(\(\) => \{\}\); \}/, 'next-chapter prefetch calls parts() and therefore pre-analyzes the next chapter ahead of playback');

  const analyze = methodBody(speech, 'private static async analyzeChapter(');
  assert.match(analyze, /if \(batches\.length\) \{ await AnalysisClient\.active\(\); \}/, 'analysis needs a configured model before any chapter is analyzed');
  assert.match(analyze, /status\(batches\.length \? '正在识别本章人物与对白…' : '本章为旁白，无需在线识别'\)/);
  assert.match(analyze, /await Library\.setSetting\('turns:' \+ book\.id \+ ':' \+ chapter, JSON\.stringify\(turns\)\)/, 'the automatic path uses the same analyzeChapter save that unlocks multi-role');
});

test('N74 wiring: analyzeChapter assigns new roles through gender-aware builtin choice, not age-only filtering', () => {
  const analyze = methodBody(speech, 'private static async analyzeChapter(');
  assert.match(analyze, /const chosenId = chooseAssignmentVoice\(role\.gender, role\.age, voices, cast\.roles\.map\(\(existing: Role\): string => existing\.voice\)\);/);
  assert.match(analyze, /const chosen = voices\.find\(\(voice: Voice\) => voice\.id === chosenId\);/);
  assert.match(analyze, /if \(chosen\) \{ role\.voice = chosen\.id; role\.speed = chosen\.speed; \} cast\.roles\.push\(role\);/);
  assert.ok(!/const matching = voices\.filter/.test(analyze), 'age-only matching must not collapse clean-install male roles onto the female voice');
  assert.match(analyze, /role\.gender = \['男', '女'\]\.includes\(info\?\.gender \|\| ''\) \? info!\.gender! : '未知'; role\.age = \['儿童', '少年', '青年', '中年', '老年'\]\.includes\(info\?\.age \|\| ''\) \? info!\.age! : '';/);
});

test('N74 boundary: built-in voices are default-on and credential-free; plugins and Custom OpenAI stay opt-in BYOK', () => {
  assert.match(speech, /(?:recognized && await Library\.setting\('castEnabled', 'true'\) === 'true'|multiroleEnabled\(recognized, await Library\.setting\('castEnabled', 'true'\)\))/, 'multi-role narration stays enabled by default');
  assert.match(speech, /const key = await SecureStore\.get\('voice:' \+ voice\.id\);/);
  assert.match(speech, /'Authorization': key \? 'Bearer ' \+ key : ''/);
  assert.match(voiceManager, /this\.editKey = '';/);
  assert.match(voiceManager, /await SecureStore\.set\('voice:' \+ voice\.id, this\.editKey\.trim\(\)\); await VoiceLibrary\.upsertCustom\(voice\);/);
  assert.match(voiceManager, /MenuItem\(\{ content: '添加在线音色' \}\)/);
  assert.match(voiceManager, /Text\('OpenAI 兼容 TTS'\)/);
  assert.match(analysisClient, /await SecureStore\.get\('analysis:' \+ p\.id\)/);
  for (const [name, source] of [['BuiltinVoices.ts', builtin], ['Speech.ets', speech], ['VoiceManager.ets', voiceManager], ['AnalysisClient.ets', analysisClient]]) {
    assert.ok(!/sk-[A-Za-z0-9_-]{8,}|Bearer [A-Za-z0-9._-]{12,}|api[_-]?key\s*[:=]\s*['"][^'"]+['"]/i.test(source), name + ' must not embed an API key or bearer token');
  }
  assert.ok(!/https?:\/\/[^\s'"`]+/i.test(builtin), 'BuiltinVoices.ts contains no endpoint');
  assert.ok(!/https?:\/\/[a-z0-9]/i.test(speech), 'Speech.ets uses the user-supplied endpoint, not an embedded endpoint');
  assert.ok(!/https?:\/\/[^\s'"`]*openai/i.test(voiceManager), 'VoiceManager.ets ships no default OpenAI endpoint');
  assert.ok(!/https?:\/\/[^\s'"`]*openai/i.test(analysisClient), 'AnalysisClient.ets ships no default OpenAI endpoint');
  assert.ok(!/provider\s*=\s*'openai'/.test(builtin), 'official built-in voices never get the Custom OpenAI provider');
  assert.ok(!/SystemTtsReader|qingye|celia|edge:|hw:/.test(builtin), 'the built-in path does not depend on an authorized third-party voice catalogue');
  assert.match(settings, /this\.row\('import', '音色导入与插件', '内置音色开箱可用，插件与自定义接口按需导入'/);
  assert.match(voiceManager, /Text\(voiceSubtitle\(voice\)\)/);
});

test('N74 wiring: parts() resolves role voices through chooseRoleVoice and logs missing-plugin fallbacks', () => {
  const parts = methodBody(speech, 'private static async parts(');
  assert.match(parts, /const selected = chooseRoleVoice\(part\.role\.voice, part\.role\.gender, cast\.roles\[0\]\.voice, voices\);/);
  assert.match(parts, /const voice = voices\.find\(\(item: Voice\) => item\.id === selected\.voiceId\);/);
  assert.ok(!/voices\.find\(\(item: Voice\) => item\.id === part\.role\.voice\)/.test(parts), 'role voice must go through gender-aware built-in fallback');
  assert.match(parts, /if \(selected\.reason !== 'assigned'\) \{ console\.info\('JYSPEECH voice fallback session=' \+ Speech\.token \+ ' role=' \+ part\.role\.name \+ ' assigned=' \+ \(part\.role\.voice \|\| 'none'\) \+ ' using=' \+ voice\.id \+ ' reason=' \+ selected\.reason\); \}/);
  assert.match(parts, /const multirole = (?:recognized && await Library\.setting\('castEnabled', 'true'\) === 'true'|multiroleEnabled\(recognized, await Library\.setting\('castEnabled', 'true'\)\));/);
  assert.match(parts, /if \(!voice\) \{ throw new Error\('没有可用音色，请启用或导入一个音色'\); \}/);
});

test('N74 wiring: system voice rows explain built-in download/offline state, and the plugin page is optional rather than a prerequisite', () => {
  assert.match(voiceModel, /export class Voice \{[\s\S]*?downloadable: boolean = false;[\s\S]*?\}/);
  assert.match(metadata, /voice\.provider === 'system'.*voice\.description = voice\.downloadable \? '官方内置 · 首次使用自动下载' : '官方内置 · 离线可用'/);
  assert.match(settings, /this\.row\('import', '音色导入与插件', '内置音色开箱可用，插件与自定义接口按需导入'/);
  assert.match(settings, /this\.row\('audio-lines', '音色管理'/);
  assert.match(speech, /import \{ chooseAssignmentVoice, chooseRoleVoice, DownloadFailureCache, isMainlandChinese, isOfficialVoiceListed, narrationFallbackPerson, normalizeOfficialPerson, officialNeedsDownload, officialVoiceConfirmedInstalled, officialVoiceGender, officialVoiceId, officialVoiceName, officialVoiceState \} from '\.\/BuiltinVoices';/);
  assert.match(builtin, /^import type \{ Voice \} from '\.\.\/model\/Voice';/);
  assert.ok(!/https?:\/\/|Bearer|Authorization|api[_-]?key|secret|sk-[A-Za-z0-9]/i.test(builtin), 'built-in voice helper has no endpoint or embedded credential');
  assert.ok(!/SystemTtsReader|qingye|celia|edge:|hw:/.test(builtin), 'no plugin/third-party catalogue is needed for the official path');
});

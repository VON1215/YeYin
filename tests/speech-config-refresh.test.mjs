import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { multiroleEnabled } from '../entry/src/main/ets/service/SpeechSession.ts';

const sourceRoot = fileURLToPath(new URL('../entry/src/main/ets/', import.meta.url));
const readSource = (...parts) => readFileSync(join(sourceRoot, ...parts), 'utf8');
const speech = readSource('service', 'Speech.ets');
const castLibrary = readSource('pages', 'CastLibrary.ets');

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

// Mirrors start()/run(): the baseline is either the revision captured before the async
// "正在准备" window (fixed) or a fresh snapshot taken when run() reaches its first check (old).
function firstSentenceRefresh(startRevision, refreshDuringPrepare, snapshotAtRunStart) {
  let generation = startRevision;
  const capturedInStart = generation;
  if (refreshDuringPrepare) { generation += 1; }
  const baseline = snapshotAtRunStart ? generation : capturedInStart;
  return { baseline, current: generation, refreshOnFirstSentence: generation !== baseline };
}

test('N75 M1 model: a voice refresh during the 正在准备 window is seen on the first sentence', () => {
  assert.deepEqual(firstSentenceRefresh(0, true, false), { baseline: 0, current: 1, refreshOnFirstSentence: true });
  assert.deepEqual(firstSentenceRefresh(0, true, true), { baseline: 1, current: 1, refreshOnFirstSentence: false });
  assert.deepEqual(firstSentenceRefresh(0, false, false), { baseline: 0, current: 0, refreshOnFirstSentence: false });
});

test('N75 M1 wiring: start captures voiceRevision before the prepare window and run starts from it', () => {
  const start = methodBody(speech, 'static async start(book: Book)');
  const activeAt = start.indexOf('Speech.activeBookId = book.id;');
  const captureAt = start.indexOf('const voiceRevision = Speech.voiceGeneration;');
  const voicesAt = start.indexOf('Speech.voicePromise = Speech.voices();');
  assert.ok(activeAt >= 0 && captureAt > activeAt && voicesAt > captureAt, 'voiceRevision must be captured after activeBookId is owned and before the async voice load');
  assert.ok(start.indexOf("Speech.update('正在准备', true);") > voicesAt, 'the capture must precede the visible prepare window');
  assert.ok(start.includes('await Speech.run(JSON.parse(JSON.stringify(book)) as Book, token, voiceRevision)'), 'start must hand the captured revision to run');

  const run = methodBody(speech, 'private static async run(book: Book, token: number, voiceRevision: number)');
  assert.match(run, /let voiceGeneration = voiceRevision;/);
  assert.ok(!run.includes('let voiceGeneration = Speech.voiceGeneration;'), 'run must not re-snapshot at its first check and swallow the prepare-window refresh');
  assert.match(run, /const voicesChanged = voiceGeneration !== Speech\.voiceGeneration;/);
  assert.match(run, /if \(voicesChanged\) \{ const revision = Speech\.voiceGeneration; voices = await Speech\.voices\(\); voiceGeneration = revision; \}/);
});

test('N75 M3 model: switching castEnabled changes the next plan only once a voice refresh triggers re-planning', () => {
  assert.equal(multiroleEnabled(true, 'true'), true);
  assert.equal(multiroleEnabled(true, 'false'), false);
  assert.equal(multiroleEnabled(true, '1'), false);
  assert.equal(multiroleEnabled(false, 'true'), false);
  assert.equal(multiroleEnabled(false, 'false'), false);

  function nextSentencePlan(recognized, castEnabled, switchRefreshes) {
    // Before the switch the chapter plays a multirole plan (recognized cached turns + enabled).
    if (!switchRefreshes) { return 'stale-multirole'; }
    return multiroleEnabled(recognized, castEnabled) ? 'multirole' : 'narrator';
  }
  assert.equal(nextSentencePlan(true, 'false', true), 'narrator');
  assert.equal(nextSentencePlan(true, 'false', false), 'stale-multirole');
  assert.equal(nextSentencePlan(true, 'true', true), 'multirole');
  assert.equal(nextSentencePlan(false, 'true', true), 'narrator');
});

test('N109/N75 M3 wiring: CastLibrary forces multi-role on during load, then refreshes the active voice config', () => {
  assert.ok(!castLibrary.includes('castEnabledToggle') && !castLibrary.includes('changeCastEnabled'), 'N109 retires the multi-role switch and its handler');
  const load = methodBody(castLibrary, 'private async load(');
  const setAt = load.indexOf("Library.setSetting('castEnabled', 'true')");
  const refreshAt = load.indexOf('Speech.refreshVoiceConfig()');
  assert.ok(setAt >= 0 && refreshAt > setAt, 'refreshVoiceConfig must run after the persisted castEnabled write');
  assert.match(load, /try \{ await Library\.setSetting\('castEnabled', 'true'\); Speech\.refreshVoiceConfig\(\); \} catch \(_\) \{\}/);
  assert.equal(multiroleEnabled(true, 'true'), true);

  assert.match(speech, /import \{[^}]*multiroleEnabled[^}]*\} from '\.\/SpeechSession';/);
  const parts = methodBody(speech, 'private static async parts(');
  assert.ok(parts.includes("const multirole = multiroleEnabled(recognized, await Library.setting('castEnabled', 'true'));"), 'parts must use the shared multirole rule');
  assert.ok(!parts.includes("recognized && await Library.setting('castEnabled', 'true') === 'true'"));
});

test('N75 L3 wiring: loading a saved cast no longer forces enabled=true; castEnabled stays the live switch', () => {
  const cast = methodBody(speech, 'static async cast(');
  assert.ok(!cast.includes('cast.enabled = true'), 'cast() must not overwrite the saved enabled flag on load');
  assert.ok(!speech.includes('cast.enabled'), 'Speech must not read or write the legacy cast.enabled field');
  assert.ok(cast.includes("if (!cast.roles.some((role: Role) => role.name === '旁白')) { const narrator = new Role(); narrator.name = '旁白'; cast.roles.unshift(narrator); }"));
  assert.ok(cast.includes("cast.roles.forEach((role: Role) => { role.age = role.age || ''; });"));
});

test('N75 M2 wiring: analyzeChapter delegates scheduling, retries and progress to runAnalysisBatches', () => {
  assert.match(speech, /import \{[^}]*runAnalysisBatches[^}]*analysisDelay[^}]*ANALYSIS_BATCH_WORKERS[^}]*ANALYSIS_BATCH_ATTEMPTS[^}]*ANALYSIS_BATCH_RETRY_MS[^}]*\} from '\.\/SpeechSegments';/);
  const analyze = methodBody(speech, 'private static async analyzeChapter(');
  assert.ok(!analyze.includes('const worker = async'), 'the ad-hoc worker must be replaced by the pure scheduler');
  assert.ok(!analyze.includes('Promise.all(workers)'), 'a failed batch must not leave siblings running behind the old barrier');
  assert.ok(!analyze.includes('let next = 0'));
  assert.ok(!analyze.includes('let completed = 0'));
  assert.ok(!analyze.includes('assignments.push('), 'assignments come from the scheduler result, not per-worker mutation');
  assert.match(analyze, /const assignments: Assignment\[\] = await runAnalysisBatches\(batches\.length, ANALYSIS_BATCH_WORKERS, ANALYSIS_BATCH_ATTEMPTS, ANALYSIS_BATCH_RETRY_MS,/);

  const initialStatusAt = analyze.indexOf("status(batches.length ? '正在识别本章人物与对白…' : '本章为旁白，无需在线识别');");
  const schedulerAt = analyze.indexOf('await runAnalysisBatches(');
  assert.ok(initialStatusAt >= 0 && schedulerAt > initialStatusAt, 'the initial status must be visible before awaiting the scheduler');
  assert.ok(analyze.indexOf('await AnalysisClient.active();') < initialStatusAt, 'provider validation still happens before analysis starts');
  assert.match(analyze, /\(done: number, total: number\): void => \{ status\('角色分析 ' \+ Math\.round\(done \/ total \* 100\) \+ '%'\); \},/);
  assert.match(analyze, /analysisDelay\);/);
  assert.match(analyze, /console\.info\('JYANALYSIS batch=' \+ \(batch \+ 1\) \+ '\/' \+ batches\.length \+ ' attempt=' \+ attempt\);/);
  assert.match(analyze, /return parsed\.assignments\.filter\(\(a: Assignment\) => Number\.isInteger\(a\.id\) && targets\.has\(a\.id\)\);/);
  assert.match(analyze, /if \(Array\.from\(targets\)\.some\(\(id: number\) => !covered\.has\(id\)\)\) \{ throw new Error\('模型标注不完整，未覆盖本章对白；请重试或更换模型'\); \}/);
  assert.ok(analyze.indexOf('const assignments: Assignment[] = await runAnalysisBatches') < analyze.indexOf('const voices = await voicesPromise;'));
  assert.match(analyze, /console\.info\('JYANALYSIS segments=' \+ segments\.length \+ ' requests=' \+ batches\.length \+ ' elapsedMs=' \+ \(Date\.now\(\) - started\)\);/);
});

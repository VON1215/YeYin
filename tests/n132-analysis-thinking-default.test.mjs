import test from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import { fileURLToPath } from 'node:url';
import {
  ANALYSIS_THINKING_DEFAULT,
  AnalysisProfile,
  AnalysisRequest,
  analysisThinkingOrDefault,
  normalizeAnalysisProfiles,
  applyAnalysisThinking,
} from '../entry/src/main/ets/model/Analysis.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = (relative) => readFileSync(root + relative, 'utf8');
const settings = source('entry/src/main/ets/pages/AnalysisSettings.ets');
const client = source('entry/src/main/ets/service/AnalysisClient.ets');
const lineOf = (text, needle) => {
  const line = text.split(/\r?\n/).find((candidate) => candidate.includes(needle));
  assert.ok(line, 'missing line containing ' + needle);
  return line;
};

test('N132: new analysis profiles default to high', () => {
  assert.equal(ANALYSIS_THINKING_DEFAULT, 'high');
  assert.equal(new AnalysisProfile().thinking, 'high');
});

test('N132: explicit saved off/low/high/max are preserved; missing, empty or stale values fall back to high', () => {
  for (const saved of ['off', 'low', 'high', 'max']) {
    assert.equal(analysisThinkingOrDefault(saved), saved, 'saved ' + saved + ' must survive');
  }
  for (const missing of [undefined, null, '', 'legacy', 'HIGH']) {
    assert.equal(analysisThinkingOrDefault(missing), 'high', 'missing value ' + String(missing) + ' must fall back to high');
  }
});

test('N132: legacy profile JSON without thinking normalizes to high while explicit off and max stay intact', () => {
  const parsed = JSON.parse('[{"id":"legacy","name":"旧配置","baseUrl":"https://api.deepseek.com","model":"deepseek-chat"},{"id":"quiet","name":"关","baseUrl":"https://api.deepseek.com","model":"deepseek-chat","thinking":"off"},{"id":"deepest","name":"最高","baseUrl":"https://api.deepseek.com","model":"deepseek-chat","thinking":"max"}]');
  const profiles = normalizeAnalysisProfiles(parsed);
  assert.equal(profiles[0].thinking, 'high');
  assert.equal(profiles[1].thinking, 'off');
  assert.equal(profiles[2].thinking, 'max');
  assert.equal(profiles[0].id, 'legacy');
  assert.equal(new AnalysisProfile().thinking, 'high', 'legacy migration path built from new AnalysisProfile() also starts high');
});

test('N132: DeepSeek thinking mapping sends default high as enabled + reasoning_effort high', () => {
  const defaulted = new AnalysisRequest();
  applyAnalysisThinking(defaulted, undefined);
  assert.equal(defaulted.thinking.type, 'enabled');
  assert.equal(defaulted.reasoning_effort, 'high');
  assert.equal(defaulted.max_tokens, 12000);

  const off = new AnalysisRequest();
  off.max_tokens = 8000;
  applyAnalysisThinking(off, 'off');
  assert.equal(off.thinking.type, 'disabled');
  assert.equal(off.reasoning_effort, undefined);
  assert.equal(off.max_tokens, 8000, 'off must not turn on the 12000 thinking budget');

  for (const saved of ['low', 'high', 'max']) {
    const request = new AnalysisRequest();
    applyAnalysisThinking(request, saved);
    assert.equal(request.thinking.type, 'enabled');
    assert.equal(request.reasoning_effort, saved);
    assert.equal(request.max_tokens, 12000);
  }
});

test('N132: profile reads, saves and legacy migration normalize thinking at the model boundary', () => {
  assert.match(client, /normalizeAnalysisProfiles\(JSON\.parse\(await Library\.setting\('analysisProfiles', '\[\]'\)\) as AnalysisProfile\[\]\)/, 'profiles() normalizes every parsed profile');
  assert.ok(lineOf(client, 'profile.thinking = analysisThinkingOrDefault(profile.thinking);'), 'save() persists a valid thinking value');
  assert.ok(client.includes('const p = new AnalysisProfile(); p.id = \'legacy\';'), 'legacy migration still builds an AnalysisProfile');
  assert.ok(client.includes('applyAnalysisThinking(request, p.thinking);'), 'DeepSeek complete() uses the shared mapping');
  assert.ok(!client.includes("p.thinking === 'off'"), 'no inline off check remains in AnalysisClient');
  assert.ok(!client.includes('request.reasoning_effort = p.thinking'), 'no raw unnormalized effort is sent');
});

test('N132: AnalysisSettings starts and resets to high, keeps saved values when selecting, and shows high selected', () => {
  const importLine = lineOf(settings, "from '../model/Analysis';");
  assert.ok(importLine.includes('ANALYSIS_THINKING_DEFAULT') && importLine.includes('analysisThinkingOrDefault'), 'settings imports both helpers');
  const stateLine = lineOf(settings, '@State thinking: string =');
  assert.ok(stateLine.includes('ANALYSIS_THINKING_DEFAULT'), 'initial editor state is the high default');
  const resetLine = lineOf(settings, 'private reset(): void');
  assert.ok(resetLine.includes('this.thinking = ANALYSIS_THINKING_DEFAULT;'), 'reset() returns to high');
  assert.ok(!resetLine.includes("this.thinking = 'off'"), 'reset() no longer forces off');
  const selectBlock = settings.slice(settings.indexOf('private async select('), settings.indexOf('private openNew('));
  assert.ok(selectBlock.includes('this.thinking = analysisThinkingOrDefault(p.thinking);'), 'select() preserves saved strengths and backfills missing ones');
  const profileLine = lineOf(settings, 'private profile(): AnalysisProfile');
  assert.ok(profileLine.includes('p.thinking = this.thinking;'), 'save payload still uses the selected strength');
  assert.doesNotMatch(settings, /this\.thinking\s*=\s*'off'/, 'no assignment still resets thinking to off');

  const optionLine = lineOf(settings, "['关闭', '低', '高', '最高']");
  const labels = ['关闭', '低', '高', '最高'];
  const efforts = ['off', 'low', 'high', 'max'];
  assert.equal(labels.indexOf('高'), efforts.indexOf('high'), '高 maps to the high effort');
  assert.ok(lineOf(settings, "ForEach(['off', 'low', 'high', 'max']").includes('(effort: string, index: number)'), 'all four saved strengths remain selectable');
  assert.ok(optionLine.includes('this.thinking === effort ? this.tv().primary : Color.Transparent'), 'the selected strength keeps its primary highlight');
  assert.ok(optionLine.includes('this.thinking = effort'), 'clicking a strength still saves it in the draft');
});

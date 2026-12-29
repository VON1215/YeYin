import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { localizeText } from '../entry/src/main/ets/service/AppLanguage.ts';

const about = fs.readFileSync(new URL('../entry/src/main/ets/pages/About.ets', import.meta.url), 'utf8');
const fallback = 'https://agreement-drcn.hispace.dbankcloud.cn/index.html?lang=zh&agreementId=2114601557117952448';
const updated = 'https://agreement-drcn.hispace.dbankcloud.cn/index.html?agreementId=987654321&lang=zh';
function fn(start, end, replacement, context) {
  const a = about.indexOf(start), b = about.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return vm.runInNewContext(stripTypeScriptTypes('(' + about.slice(a, b).trim().replace(replacement, replacement.source.includes('async') ? 'async function(' : 'function(') + ')'), context);
}
test('the official privacy manager returns only the hosted HTTPS privacy statement; unsupported or invalid records use the verified fallback', () => {
  let calls = 0, supported = true, failure = false, type = 1, links = [];
  const privacyManager = {
    AppPrivacyMgmtType: { FULL_MODE: 1 },
    AppPrivacyLinkType: { PRIVACY_STATEMENT_LINK: 1 },
    getAppPrivacyMgmtInfo() { calls++; if (failure) throw Error('not available'); return {type, privacyInfo: links}; }
  };
  const resolve = fn('private hostedPrivacyUrl(', 'private async openHostedPrivacyPolicy(', /^private hostedPrivacyUrl\(/, {privacyManager, canIUse: () => supported});
  links = [{type: 2, url: updated}, {type: 1, url: updated}];
  assert.equal(resolve(), updated);
  links = [{type: 2, url: updated}]; assert.equal(resolve(), fallback);
  for (const url of [
    updated.replace('https:', 'http:'), updated.replace('.cn/', '.cn.evil.example/'),
    updated.replace('https://', 'https://evil.example@'), updated.replace('.cn/', '.cn:444/'),
    updated.replace('/index.html', '/redirect'), updated + '&redirect=https://evil.example',
    updated + '\n', updated + '#other', updated.replace('987654321', 'bad')
  ]) {
    links = [{type: 1, url}];
    assert.equal(resolve(), fallback, url);
  }
  links = [{type: 1, url: updated}]; type = 0; assert.equal(resolve(), fallback);
  type = 1; failure = true; assert.equal(resolve(), fallback);
  failure = false; supported = false; const before = calls; assert.equal(resolve(), fallback); assert.equal(calls, before);
});
test('the policy opens only on explicit click, blocks duplicate launches, handles browser failure, and keeps local data notice', async () => {
  const open = fn('private async openHostedPrivacyPolicy(', '@Builder privacyDataPage()', /^private async openHostedPrivacyPolicy\(/, {});
  const launches = [], messages = [];
  let complete;
  const state = {
    disposed: false, pageShown: true, section: 'privacy', openingPrivacyPolicy: false,
    hostedPrivacyUrl: () => updated, t: x => x, toast: x => messages.push(x),
    context: () => ({openLink: (url, options) => {launches.push([url, options.appLinkingOnly]); return new Promise(r => {complete = r;}); } })
  };
  state.pageShown = false; await open.call(state); assert.equal(launches.length, 0);
  state.pageShown = true; const first = open.call(state); await open.call(state);
  assert.deepEqual(launches, [[updated, false]]); complete(); await first; assert.equal(state.openingPrivacyPolicy, false);
  state.context = () => ({openLink: async () => {throw Error('no browser');}});
  await open.call(state); assert.deepEqual(messages, ['无法打开隐私政策']); assert.equal(state.openingPrivacyPolicy, false);
  assert.match(about, /id\('hostedPrivacyPolicyEntry'\)[\s\S]*?\.onClick\(\(\) => \{ this\.openHostedPrivacyPolicy\(\); \}\)/);
  assert.equal((about.match(/this\.openHostedPrivacyPolicy\(\)/g) || []).length, 1);
  assert.equal((about.match(/this\.hostedPrivacyUrl\(\)/g) || []).length, 1);
  assert.doesNotMatch(about, /privacyManager\.(?:getAppPrivacyResult|disableService|requestUserConsent)/);
  assert.match(about, /id\('privacyDataPage'\)/);
  for (const lang of ['zh-Hant', 'en']) for (const key of ['隐私政策','无法打开隐私政策']) assert.notEqual(localizeText(key, lang), key);
});

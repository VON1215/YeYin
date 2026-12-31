import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('registered app identity and background playback Want target use same package',()=>{
 const app=read('AppScope/app.json5');
 const name=/["']bundleName["']\s*:\s*["']([^"']+)["']/.exec(app)?.[1];
 assert.equal(name,'com.yeyin.reader');
 const audio=read('entry/src/main/ets/service/AudioBackground.ets');
 assert.match(audio,/bundleName:\s*'com\.yeyin\.reader'/);
 assert.doesNotMatch(audio,/com\.jianye\.reader/);
});
test('test fixture uses new bundle, no stale runtime launch target',()=>{
 const fixture=read('entry/src/ohosTest/ets/test/Round3Import.test.ets');
 assert.match(fixture,/bundleName:\s*'com\.yeyin\.reader'/);
 const device=read('tests/round3-player-device.ps1');
 assert.match(device,/com\.yeyin\.reader/);
});

test('new identity uses only the registered Account Kit client and its separately deployed production Cloud marker',()=>{const mod=read('entry/src/main/module.json5');assert.equal((mod.match(/client_id/g)||[]).length,1);assert.match(mod,/6917625911675454292/);assert.equal((mod.match(/yuetingAccountReadingCloud/g)||[]).length,1);assert.match(mod,/\"name\"\s*:\s*\"yuetingAccountReadingCloud\"\s*,\s*\"value\"\s*:\s*\"production-v2\"/);assert.doesNotMatch(mod,/6917625494573757241|development-v2|client_secret|clientSecret|client-secret/i);});

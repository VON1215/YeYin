import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('registered app identity and background playback Want target use same package',()=>{
 const app=read('AppScope/app.json5');
 const name=/["']bundleName["']\s*:\s*["']([^"']+)["']/.exec(app)?.[1];
 assert.equal(name,'com.yueting.reader');
 const audio=read('entry/src/main/ets/service/AudioBackground.ets');
 assert.match(audio,/bundleName:\s*'com\.yueting\.reader'/);
 assert.doesNotMatch(audio,/com\.jianye\.reader/);
});
test('test fixture uses new bundle, no stale runtime launch target',()=>{
 const fixture=read('entry/src/ohosTest/ets/test/Round3Import.test.ets');
 assert.match(fixture,/bundleName:\s*'com\.yueting\.reader'/);
 const device=read('tests/round3-player-device.ps1');
 assert.match(device,/com\.yueting\.reader/);
});

test('registered public Account Kit client identifier is configured only in entry metadata',()=>{const mod=read('entry/src/main/module.json5');assert.match(mod,/\x22name\x22:\s*\x22client_id\x22,\s*\x22value\x22:\s*\x226917625494573757241\x22/);assert.doesNotMatch(mod,/client_secret|clientSecret|client-secret/i);});

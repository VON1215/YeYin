import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../entry/src/ohosTest/ets/'+p,import.meta.url),'utf8');
const fixture=read('test/Round3HuaweiCloudFixture.test.ets');
const runner=read('testrunner/Round3HuaweiCloudFixtureRunner.ets');
test('Huawei cloud fixture cannot run via normal test suite or release signatures',()=>{
 assert.doesNotMatch(read('test/List.test.ets'),/HuaweiCloudFixture/);
 assert.doesNotMatch(read('testrunner/OpenHarmonyTestRunner.ets'),/HuaweiCloudFixture/);
 assert.match(runner,/round3HuaweiCloudFixture/);
 assert.match(fixture,/args\.parameters\['cloudFixtureConsent'\] !== token/);
 assert.match(fixture,/info\.appInfo\.appProvisionType !== 'debug'/);
 assert.match(fixture,/cloudStructuredDataSyncEnabled !== true/);
 assert.match(fixture,/!HuaweiCloudProgressStore\.supported\(\)/);
 assert.ok(fixture.indexOf('await confirmedContext(consent)')<fixture.indexOf('HuaweiCloudProgressStore.exchange('));
});
test('fixture does not open actual app or local Library, uploads only fixed synthetic progress and verifies through separate empty pull',()=>{
 assert.doesNotMatch(fixture,/import .*Library|Library\.(?:snapshot|restore|init)|\.startAbility\(/);
 assert.match(fixture,/application\.createModuleContext\([^\n]+, 'entry'\)/);
 assert.match(fixture,/if \(push\) \{ snapshot\.records\.push\(fixtureRecord\(\)\); \}/);
 assert.match(fixture,/exchangeFixture\('approved-pull-only-v1', false\)/);
 assert.match(fixture,/exchangeFixture\('approved-synthetic-push-v1', true\)/);
 assert.match(fixture,/exchangeFixture\('approved-pull-verify-v1', false\)/);
 assert.match(fixture,/expect\(result\.uploaded\)\.assertEqual\(1\)/);
 assert.equal((fixture.match(/expect\(result\.uploaded\)\.assertEqual\(0\)/g)||[]).length,2);
});

test('fixture uses exact derived synthetic key/payload and requires empty remote stage before push',()=>{
 const constant=name=>fixture.match(new RegExp("const "+name+": string = '([^']+)';"))[1];
 const key=createHash('sha256').update('yueting-huawei-v1:'+constant('FIXTURE_WRITER')+':'+constant('FIXTURE_ID')+':999999').digest('hex');
 assert.equal(constant('FIXTURE_ROW_KEY'),key);
 assert.match(fixture,/const isolation = new HuaweiProgressFixturePolicy\(\);[\s\S]*?if \(!push\) \{\s*isolation\.allowedRecordKey = FIXTURE_ROW_KEY;\s*isolation\.allowedPayload = JSON\.stringify\(fixtureRecord\(\)\);\s*\}/);
 assert.match(fixture,/\}, \(\): boolean => true, isolation\);/);
 const store=readFileSync(new URL('../entry/src/main/ets/service/HuaweiCloudProgressStore.ets',import.meta.url),'utf8');
 assert.ok(store.indexOf('row.recordKey !== fixturePolicy.allowedRecordKey')<store.indexOf('row.payload = rows.getString(1)'));
 assert.ok(store.indexOf('readRows(store, guard, fixturePolicy)')<store.indexOf('await snapshot()'));
 assert.ok(!/DELETE FROM readingProgress|DROP TABLE readingProgress/.test(store));
});
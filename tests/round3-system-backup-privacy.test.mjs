import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('system sandbox backup is disabled independently of app-controlled cloud sync and backup extension registration',()=>{
  const config=JSON.parse(read('entry/src/main/resources/base/profile/backup_config.json'));
  assert.equal(config.allowToBackupRestore,false);
  const app=JSON.parse(read('AppScope/app.json5')).app;
  assert.equal(app.cloudStructuredDataSyncEnabled,true);
  const module=read('entry/src/main/module.json5');
  assert.match(module,/"type"\s*:\s*"backup"/);
  assert.match(module,/"name"\s*:\s*"ohos\.extension\.backup"/);
  assert.match(module,/"resource"\s*:\s*"\$profile:backup_config"/);
});

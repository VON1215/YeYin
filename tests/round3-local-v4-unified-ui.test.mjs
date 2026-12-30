import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const local=fs.readFileSync(new URL('../entry/src/main/ets/pages/DataStorage.ets',import.meta.url),'utf8');
test('local backup uses a version-neutral default filename and a single workflow',()=>{
 assert.match(local,/页音-阅读数据-/);
 assert.doesNotMatch(local,/Yueting-reading-data-v4-|unresolved\.records\.length\?'4':'3'|\(local only\)|仅本机|仅本地留存/);
 assert.equal((local.match(/\.id\('readingCompositeV3Import'\)/g)||[]).length,1);
 assert.equal((local.match(/\.id\('readingCompositeV3Export'\)/g)||[]).length,1);
});

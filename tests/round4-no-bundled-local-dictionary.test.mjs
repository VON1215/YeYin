import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const root=new URL('../entry/src/main/', import.meta.url);
test('cloud-only selected text no longer packages the old local dictionary or invokes it',()=>{
 for(const p of ['resources/rawfile/dictionary/entries.bin','resources/rawfile/dictionary/index.bin','ets/service/Dictionary.ets','ets/service/DictionaryIndex.ts']){
  assert.equal(fs.existsSync(new URL(p,root)),false,p);
 }
 const reader=fs.readFileSync(new URL('ets/pages/Reader.ets',root),'utf8');
 assert.doesNotMatch(reader,/from ['"]..\/service\/Dictionary['"]|\bDictionary\.lookup\(/);
 assert.match(reader,/CloudSelectionDictionary\.lookup\(/);
 const catalog=fs.readFileSync(new URL('ets/model/AboutCatalog.ts',root),'utf8');
 assert.doesNotMatch(catalog,/cccedict|cc-cedict-ATTRIBUTION/);
});
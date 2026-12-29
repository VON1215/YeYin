import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dictionaryBucket, dictionaryEntries} from '../entry/src/main/ets/service/DictionaryIndex.ts';
test('dictionary binary index locates a selected character without loading all definitions',()=>{
  const index=new Uint8Array(24); const view=new DataView(index.buffer);
  view.setUint32(0,'书'.codePointAt(0),true);view.setUint32(4,0,true);view.setUint32(8,20,true);
  view.setUint32(12,'的'.codePointAt(0),true);view.setUint32(16,20,true);view.setUint32(20,40,true);
  assert.deepEqual(dictionaryBucket(index,'的'),[20,40]);
  assert.deepEqual(dictionaryBucket(index,'无'),[]);
});
test('dictionary lookup selects complete words and preserves multiple pronunciations',()=>{
  const content='的\t的\tde5\tpossessive particle\n的\t的\tdi4\ttarget\n目的\t目的\tmu4 di4\tpurpose\n';
  const rows=dictionaryEntries(content,'的');
  assert.equal(rows.length,2);assert.equal(rows[0].pinyin,'de5');assert.equal(rows[1].meaning,'target');
});

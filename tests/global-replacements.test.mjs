import {test} from 'node:test';
import assert from 'node:assert/strict';
import {importReplacementRules, combinedRules, normalizeRules, replaceText} from '../entry/src/main/ets/service/Replacements.ts';

test('imports BOM JSON, wrapped rules, literal external fields and TXT deletion rules',()=>{
  assert.deepEqual(importReplacementRules('\uFEFF[{"from":"a.b","to":"甲"}]').map(r=>[r.from,r.to]),[['a.b','甲']]);
  assert.deepEqual(importReplacementRules('{"rules":[{"pattern":"旧","replacement":"新","isRegex":false}]}').map(r=>[r.from,r.to]),[['旧','新']]);
  assert.deepEqual(importReplacementRules('# 注释\n广告=>\n旧\t新\n旧=>更新').map(r=>[r.from,r.to]),[['广告',''],['旧','更新']]);
});
test('invalid or regex imports fail rather than silently changing rules',()=>{
  for(const text of ['', '{}','[{"from":"","to":"x"}]','[{"from":"a"}]','[{"pattern":"a.*","replacement":"b","isRegex":true}]','没有分隔符','[{"from":"a","to":null}]']) assert.throws(()=>importReplacementRules(text));
  assert.throws(()=>normalizeRules(Array.from({length:501},(_,i)=>({from:String(i),to:''}))));
  assert.throws(()=>normalizeRules([{from:'a'.repeat(201),to:''}]));
});
test('book overrides global conflicts, disabling global keeps book rules and source anchors',()=>{
  const global=[{from:'小舟',to:'全局'},{from:'广告',to:''},{from:'旧书',to:'新书'}];
  const local=[{from:'小舟',to:'本书'}], source='小舟看旧书，广告结束。';
  const enabled=replaceText(source,combinedRules(global,local,true));
  assert.equal(enabled.text,'本书看新书，结束。');
  assert.equal(enabled.anchors.at(-1),source.length);
  assert.equal(enabled.anchors[enabled.text.indexOf('结')],source.indexOf('结'));
  assert.equal(replaceText(source,combinedRules(global,local,false)).text,'本书看旧书，广告结束。');
  assert.equal(source,'小舟看旧书，广告结束。');
});

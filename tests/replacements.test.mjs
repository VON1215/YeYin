import {test} from 'node:test';
import assert from 'node:assert/strict';
import {replaceText, restoreRemovedRule} from '../entry/src/main/ets/service/Replacements.ts';
test('book replacements are literal and retain source anchors',()=>{
  const original='小舟说：a.b，去书房。';
  const result=replaceText(original,[{from:'a.b',to:'你好'},{from:'书房',to:'旧书房'}]);
  assert.equal(result.text,'小舟说：你好，去旧书房。');
  assert.equal(result.anchors[result.text.indexOf('，')],original.indexOf('，'));
  assert.equal(result.anchors.at(-1),original.length);
  assert.equal(original,'小舟说：a.b，去书房。');
});
test('empty match rules are ignored and replacements are not recursive',()=>{
  assert.equal(replaceText('a',[{from:'',to:'x'},{from:'a',to:'aa'}]).text,'aa');
});
test('undo restores a removed rule at its old position without mutating the current list',()=>{
  const rules=[{from:'甲',to:'一'},{from:'乙',to:'二'},{from:'丙',to:'三'}];
  const remaining=rules.filter(r=>r.from!=='乙');
  const restored=restoreRemovedRule(remaining,{from:'乙',to:'二'},1);
  assert.deepEqual(restored.map(r=>[r.from,r.to]),[['甲','一'],['乙','二'],['丙','三']]);
  assert.deepEqual(remaining.map(r=>r.from),['甲','丙']);
  assert.deepEqual(rules.map(r=>r.from),['甲','乙','丙']);
  assert.deepEqual(restoreRemovedRule([{from:'甲',to:'一'}],{from:'乙',to:''},99).map(r=>r.from),['甲','乙']);
  assert.deepEqual(restoreRemovedRule([{from:'甲',to:'一'}],{from:'乙',to:''},-3).map(r=>r.from),['乙','甲']);
});
test('undo lets a newer rule with the same source win instead of creating a duplicate',()=>{
  const restored=restoreRemovedRule([{from:'旧',to:'旧值'},{from:'新',to:'新值'}],{from:'新',to:'旧值'},0);
  assert.deepEqual(restored.map(r=>[r.from,r.to]),[['新','旧值'],['旧','旧值']]);
});

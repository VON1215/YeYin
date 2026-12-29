import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speechSegments, applyAssignments, analysisBatches, dialogueAnalysisBatches, speechCacheMatches } from '../entry/src/main/ets/service/SpeechSegments.ts';
test('speech segments preserve exact source text and stable paragraph offsets', () => {
  const paragraphs = ['旁白。小雨说：“你好！”', '🌤️'.repeat(200)];
  const segments = speechSegments(paragraphs);
  for (let p = 0; p < paragraphs.length; p++) assert.equal(segments.filter(s => s.paragraph === p).map(s => s.text).join(''), paragraphs[p]);
  assert.ok(segments.every(s => s.text.length <= 180));
  assert.ok(segments.every(s => !/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(s.text)));
});
test('analysis assigns speakers without changing or dropping the source text', () => {
  const segments = speechSegments(['她说：“你好。”他没有回答。']);
  const turns = applyAssignments(segments, [{id:0,role:'小雨'}, {id:999,role:'不存在'}, {id:1,role:''}]);
  assert.equal(turns.map(t => t.text).join(''), '她说：“你好。”他没有回答。');
  assert.equal(turns[0].role, '旁白');
  assert.ok(turns.every(t => t.role));
});

test('narration cannot be assigned to a character and dialogue continues across sentences and paragraphs',()=>{
 const parts=speechSegments(['周伯点头。林夏说：“你好。','明天再见。”周伯回答：“好。”']);
 const turns=applyAssignments(parts,parts.map(s=>({id:s.id,role:'林夏'})));
 assert.equal(turns.find(s=>s.text.includes('周伯点头')).role,'旁白');
 assert.equal(turns.find(s=>s.text.includes('林夏说')).role,'旁白');
 assert.equal(turns.find(s=>s.text.includes('明天再见')).role,'林夏');
 assert.equal(turns.find(s=>s.text.includes('周伯回答')).role,'旁白');
 assert.deepEqual(parts.map(s=>s.dialogue),[false,false,true,true,false,true]);
});
test('quotation marks stay with dialogue and never become audio-only punctuation', () => {
  const text = '小雨说：“你好！今天真好。”他点了点头。';
  const parts = speechSegments([text]);
  assert.equal(parts.map(s => s.text).join(''), text);
  assert.ok(parts.every(s => /[\p{L}\p{N}]/u.test(s.text)));
  assert.equal(parts[0].text, '小雨说：');
  assert.equal(parts[1].text, '“你好！');
  assert.equal(parts[2].text, '今天真好。”');
});
test('analysis batches reduce requests while preserving all ordered segment IDs and context limits',()=>{
 const segments=speechSegments(Array.from({length:672},()=> '山间的书店在清晨开门。'));
 const batches=analysisBatches(segments);
 assert.equal(batches.length,3);assert.equal(Math.ceil(segments.length/48),14);
 assert.deepEqual(batches.flat().map(s=>s.id),segments.map(s=>s.id));
 assert.ok(batches.every(b=>b.length<=224 && b.reduce((n,s)=>n+s.text.length,0)<=6500 && b.filter(s=>s.dialogue).length<=140));
});
test('analysis batches keep dialogue targets bounded while reducing a mixed large chapter to one wave',()=>{
 const mixed=Array.from({length:672},(_,i)=>({id:i,paragraph:i,start:0,text:'山间的书店在清晨开门。',role:'旁白',dialogue:i%4===0}));
 const batches=analysisBatches(mixed);
 assert.equal(batches.length,3);assert.equal(batches.flat().filter(s=>s.dialogue).length,168);
 assert.deepEqual(batches.flat().map(s=>s.id),mixed.map(s=>s.id));
 assert.ok(batches.every(b=>b.length<=224 && b.filter(s=>s.dialogue).length<=140));
 const dense=Array.from({length:672},(_,i)=>({id:i,paragraph:i,start:0,text:'“你好。”',role:'旁白',dialogue:true}));
 const denseBatches=analysisBatches(dense);
 assert.equal(denseBatches.length,5);
 assert.ok(denseBatches.every(b=>b.filter(s=>s.dialogue).length<=140));
 assert.equal(denseBatches.flat().length,672);
});
test('speaker cache rejects legacy, changed-source and narration-as-character entries',()=>{
 const source=speechSegments(['林夏说：“你好。”']);
 const valid=applyAssignments(source,source.map(s=>({id:s.id,role:'林夏'})));
 assert.ok(speechCacheMatches(source,valid));
 assert.equal(speechCacheMatches(source,valid.map(({dialogue,...legacy})=>legacy)),false);
 assert.equal(speechCacheMatches(speechSegments(['林夏说：“再见。”']),valid),false);
 const bad=structuredClone(valid);bad[0].role='林夏';assert.equal(speechCacheMatches(source,bad),false);
 assert.equal(speechCacheMatches(source,[null,null]),false);
});
test('pure narration needs no model requests, mixed batches keep attribution context',()=>{
 const paragraphs=Array.from({length:672},()=> '山间的书店在清晨开门。');
 assert.equal(dialogueAnalysisBatches(speechSegments(paragraphs)).length,0);
 paragraphs[290]='林夏走进书店，她说：“早上好。”周伯放下报纸。';
 const source=speechSegments(paragraphs);const batches=dialogueAnalysisBatches(source);
 assert.equal(batches.length,1);assert.ok(batches[0].some(s=>s.text==='林夏走进书店，她说：' && !s.dialogue));
 assert.deepEqual(batches.flat().filter(s=>s.dialogue),source.filter(s=>s.dialogue));
 const turns=applyAssignments(source,source.filter(s=>s.dialogue).map(s=>({id:s.id,role:'林夏'})));
 assert.equal(turns.map(s=>s.text).join(''),paragraphs.join(''));
 assert.ok(turns.every(s=>s.role===(s.dialogue?'林夏':'旁白')));
});
test('straight quoted dialogue separates attribution and preserves all source characters',()=>{
 const text='林夏说："你好！明天见。"周伯点头。';const parts=speechSegments([text]);
 assert.equal(parts.map(s=>s.text).join(''),text);
 assert.deepEqual(parts.map(s=>s.dialogue),[false,true,true,false]);
});

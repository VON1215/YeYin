import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chapterHeadings,paragraphSlices} from '../entry/src/main/ets/service/TxtStructure.ts';
import {speechSegments} from '../entry/src/main/ets/service/SpeechSegments.ts';
test('dedicated dialogue book has three real chapters and every independent speaker check maps to source text',()=>{
 const source=readFileSync(new URL('./fixtures/多角色听书回归.txt',import.meta.url),'utf8');
 const answer=JSON.parse(readFileSync(new URL('./fixtures/多角色听书回归.roles.json',import.meta.url),'utf8'));
 const headings=chapterHeadings(source);assert.equal(headings.length,3);assert.equal(answer.roles.length,5);
 assert.ok(answer.checks.length>=28);
 const chapters=headings.map((h,i)=>source.slice(h.offset,headings[i+1]?.offset));
 const known=new Set(answer.roles.map(r=>r.name));
 for(const check of answer.checks){
  assert.ok(known.has(check.role));assert.ok(chapters[check.chapter].includes(check.text),check.text);
  const paragraphs=paragraphSlices(chapters[check.chapter]).map(p=>p.text);
  const segments=speechSegments(paragraphs);
  assert.equal(segments.filter(s=>s.text.includes(check.text)).length,1,check.text);
  for(let p=0;p<paragraphs.length;p++)assert.equal(segments.filter(s=>s.paragraph===p).map(s=>s.text).join(''),paragraphs[p]);
 }
});

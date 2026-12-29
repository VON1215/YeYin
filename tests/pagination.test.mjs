import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paginate, pageAt, restorePageCounts, chapterHeading } from '../entry/src/main/ets/service/Pagination.ts';

const height = (text, indent) => Math.ceil((Array.from(text).length + (indent ? 2 : 0)) / 10) * 20;
test('pagination preserves every character across pages and paragraph boundaries', async () => {
  const paragraphs = ['春风'.repeat(45) + '🌤️', '书店里的一盏灯。'.repeat(8)];
  const pages = await paginate(paragraphs, 65, 8, height);
  assert.ok(pages.length > 2);
  for (let p = 0; p < paragraphs.length; p++) {
    const blocks = pages.flatMap(page => page.blocks).filter(block => block.paragraph === p);
    assert.equal(blocks.map(block => block.text).join(''), paragraphs[p]);
    assert.equal(blocks.filter(block => block.indent).length, 1);
    for (const b of blocks) assert.ok(!/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(b.text));
  }
  for (const page of pages) assert.ok(page.height <= 65);
});
test('a saved character anchor survives a font-size driven repagination', async () => {
  const paragraphs = ['甲乙丙丁戊己庚辛壬癸'.repeat(20)];
  const small = await paginate(paragraphs, 70, 8, height);
  const anchor = small[2].blocks[0];
  const large = await paginate(paragraphs, 45, 8, height);
  const page = large[pageAt(large, anchor.paragraph, anchor.start)];
  assert.ok(page.blocks.some(b => b.start <= anchor.start && b.end > anchor.start));
});
test('fitting short paragraphs avoid repeated native text measurement',async()=>{
 const paragraphs=Array.from({length:80},(_,i)=>'第'+i+'段。窗边的书页轻轻翻动，故事还在继续。');let calls=0;
 const pages=await paginate(paragraphs,100000,8,(text,indent)=>{calls++;return height(text,indent)});
 assert.equal(pages.length,1);assert.equal(pages[0].blocks.length,80);
 assert.ok(calls<=paragraphs.length+1,`native measurement calls: ${calls}`);
});
test('whole-book counts resume valid partial work and discard malformed or mismatched caches',()=>{
 assert.deepEqual(restorePageCounts('[76,0,76,0]',4),[76,0,76,0]);
 assert.deepEqual(restorePageCounts('[76,76]',2),[76,76]);
 for(const raw of ['oops','null','{}','[76]','[76,-1]','[76,1.5]','[76,"1"]'])assert.deepEqual(restorePageCounts(raw,2),[0,0]);
});
test('chapter heading uses larger unindented measurement and reserves its divider without changing source anchors',async()=>{
 const paragraphs=['第 55 章','正文。'.repeat(70),'第55章是正文里的引用。'];
 assert.equal(chapterHeading(paragraphs,'第55章'),0);assert.equal(chapterHeading(['普通正文'],'章节名'),-1);
 const calls=[];const pages=await paginate(paragraphs,180,8,(text,indent,heading)=>{calls.push({indent,heading});return heading?40:height(text,indent)},undefined,0,37);
 const blocks=pages.flatMap(p=>p.blocks);assert.ok(blocks[0].heading);assert.equal(blocks[0].indent,false);assert.equal(blocks.filter(b=>b.endsHeading).length,1);
 assert.equal(pages[0].height,77+8+height(pages[0].blocks[1].text,true));
 assert.ok(calls.filter(c=>c.heading).every(c=>!c.indent));assert.ok(blocks.find(b=>b.paragraph===1).indent);
 for(let p=0;p<paragraphs.length;p++)assert.equal(blocks.filter(b=>b.paragraph===p).map(b=>b.text).join(''),paragraphs[p]);
 assert.ok(pages.every(p=>p.height<=180));const anchored=blocks.find(b=>b.paragraph===1 && b.start>0);assert.ok(pages[pageAt(pages,1,anchored.start)].blocks.includes(anchored));
});
test('page boundaries keep closing marks with a preceding character and mark continued paragraphs',async()=>{
 for(const text of ['甲乙丙丁戊己庚辛壬癸。接着向前走。','甲'.repeat(9)+'“乙丙丁戊己庚辛壬。”','春风🌤️'.repeat(100)+'。”']){
  const pages=await paginate([text],10,0,t=>Array.from(t).length);
  const blocks=pages.flatMap(p=>p.blocks);assert.equal(blocks.map(b=>b.text).join(''),text);
  assert.ok(blocks.every(b=>b.height>0 && b.height<=10));
  assert.ok(blocks.slice(1).every(b=>! /^[，。！？；：、,.!?;:%）)》〉」』】’”]/.test(b.text)));
  for(const b of blocks){assert.equal(b.continues,b.end<text.length);}
 }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchParagraphs, searchChapterTitles } from '../entry/src/main/ets/service/BookSearch.ts';

test('book search returns literal matches in source order with exact Unicode anchors', () => {
  const paragraphs = ['清晨🌤️，山路通向远方。远方有一家书店。', 'A+B 是字面文本，不是正则。'];
  const hits = searchParagraphs(paragraphs, 3, '远方', 20);
  assert.equal(hits.length, 2);
  for (const hit of hits) {
    assert.equal(hit.chapter, 3);
    assert.equal(paragraphs[hit.paragraph].substring(hit.character, hit.character + hit.length), '远方');
    assert.equal(hit.match, '远方');
  }
  assert.ok(hits[0].character < hits[1].character);
  assert.equal(searchParagraphs(paragraphs, 0, 'A+B', 20)[0].match, 'A+B');
});
test('English search ignores ASCII case without shifting Unicode source offsets', () => {
  const text = 'İ🙂Reading lets us READ.';
  const hits = searchParagraphs([text], 0, ' read ', 10);
  assert.deepEqual(hits.map(hit => hit.match), ['Read', 'READ']);
  assert.deepEqual(hits.map(hit => hit.character), [text.indexOf('Read'), text.indexOf('READ')]);
});
test('book search bounds its result size and ignores blank queries', () => {
  assert.equal(searchParagraphs(['山路'.repeat(1000)], 0, '山', 25).length, 25);
  assert.deepEqual(searchParagraphs(['正文'], 0, '   ', 10), []);
  assert.deepEqual(searchParagraphs(['正文'], 0, '正', 0), []);
});

test('metadata-only chapter title matches retain chapter-start anchors and exact highlighted text',()=>{
 const hits=searchChapterTitles(['Chapter One','第一卷 山路','第二卷 山路'],'山路',50);
 assert.deepEqual(hits.map(h=>[h.isChapterTitle,h.chapter,h.paragraph,h.character,h.match]),[[true,1,0,0,'山路'],[true,2,0,0,'山路']]);
 assert.equal(searchChapterTitles(['Chapter One'],'ONE',50)[0].match,'One');
});
test('cooperative cancellation stops bounded source scan',()=>{
 let checked=0;
 const hits=searchParagraphs(Array.from({length:2000},()=> '无匹配内容'),0,'山路',300,()=>++checked>5);
 assert.equal(hits.length,0);assert.equal(checked,6);
});
test('synthetic long Chinese book literal search stays bounded and preserves anchors',()=>{
 const paragraphs=Array.from({length:12000},(_,i)=>'晨光落在书桌上。'.repeat(50)+(i===11999?'唯一书签':''));
 const started=performance.now();
 const found=searchParagraphs(paragraphs,0,'唯一书签',300);
 const elapsed=performance.now()-started;
 assert.equal(found.length,1);assert.equal(found[0].paragraph,11999);
 assert.equal(paragraphs[11999].substring(found[0].character,found[0].character+found[0].length),'唯一书签');
 assert.ok(elapsed<2000,elapsed+' ms'); console.log('synthetic 4.8M chars search:',elapsed.toFixed(2),'ms');
});

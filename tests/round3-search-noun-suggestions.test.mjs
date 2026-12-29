import test from 'node:test';
import assert from 'node:assert/strict';
import {searchSuggestionTerms} from '../entry/src/main/ets/service/SearchSuggestions.ts';

test('current page noun suggestions contain real people, place and object names but never arbitrary repeated action fragments',()=>{
 const page='清晨，林晚走进松月湖公园。周伯说道：“快点跑过去！”林晚拿起一把青铜钥匙，地图和信封放在木盒里。她匆忙奔跑，匆忙奔跑；继续前进，继续前进。';
 const terms=searchSuggestionTerms(['林晚','周伯','未出场的人物'],page,20);
 for(const name of ['林晚','周伯','松月湖公园','青铜钥匙','地图','信封','木盒'])assert.ok(terms.includes(name),name+' got '+terms);
 for(const name of ['匆忙','奔跑','匆忙奔跑','继续前进','快点跑过去','过去','青铜','钥匙','公园'])assert.ok(!terms.includes(name),name);
 assert.ok(terms.every(t=>page.includes(t)));
});
test('do not fabricate nouns from repeated descriptions, particles, arbitrary quotations or broad object slices',()=>{
 const text='他慢慢靠近，慢慢靠近。忽然笑起来，忽然笑起来。“不要着急。”接着说了一句话。她把事情处理好，走得很快。';
 assert.deepEqual(searchSuggestionTerms(['旁白','未知角色','他微笑','不要着急','走路','Narrator'],text,20),[]);
});
test('proper titles and context-supported names still work; no guess for surname homographs or unrelated known names',()=>{
 const text='周伯说：“放心吧。”林晚看向《山风与书页》。周末说起来很轻松。高兴地望着远方。';
 const terms=searchSuggestionTerms(['从未出现的人'],text);
 assert.ok(terms.includes('周伯'));assert.ok(terms.includes('林晚'));assert.ok(terms.includes('山风与书页'));
 assert.ok(!terms.includes('周末'));assert.ok(!terms.includes('高兴'));
});
test('input bounds, deterministic ranking and empty result are maintained even with long repeated unknown text',()=>{
 assert.deepEqual(searchSuggestionTerms([], '匆匆跑上去忽然停下来。'.repeat(3000),20),[]);
 assert.deepEqual(searchSuggestionTerms(['林晚'],'林晚在书店。',0),[]);
 const a=searchSuggestionTerms(['林晚','林晚','周伯'],'林晚和周伯来到书店。',20);
 assert.equal(a.length,new Set(a).size);assert.deepEqual(a,searchSuggestionTerms(['林晚','林晚','周伯'],'林晚和周伯来到书店。',100));
});

test('bounded work cannot promote an entity beyond page cap; valid one-character known role and named place remain searchable',()=>{
 const huge='无意义重复片段。'.repeat(3000)+'周伯说：“晚安。”青铜钥匙';
 assert.deepEqual(searchSuggestionTerms(['周伯'],huge,20),[]);
 const start=performance.now();
 const expected=searchSuggestionTerms([],huge,20);
 const elapsed=performance.now()-start;
 assert.deepEqual(expected,[]);assert.ok(elapsed<1000,'bounded 16k synthetic page should not scan unbounded text');
 assert.ok(searchSuggestionTerms(['宁'],'宁来到西湖。').includes('宁'));
 assert.ok(!searchSuggestionTerms([],'来到一座城。',10).includes('一座城'));
});
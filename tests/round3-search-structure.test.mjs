import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { searchSuggestionTerms } from '../entry/src/main/ets/service/SearchSuggestions.ts';
test('R3-10: current-page characters, places and objects outrank frequent generic phrases',()=>{
 const page='其实其实，这个时候大家觉得事情应该继续。林澈说：“出发。”沈宁回答：“去青岚镇。”林澈抵达青岚镇，将铜钥匙放在桌上，捡起旧地图。其实其实，事情事情，时候时候。';
 const terms=searchSuggestionTerms(['旁白','沈宁','林澈','未出场'],page,6);
 for(const noun of ['林澈','沈宁','青岚镇','铜钥匙','旧地图'])assert.ok(terms.includes(noun),noun+': '+terms.join('|'));
 for(const generic of ['其实','时候','事情','大家','应该','继续','未出场'])assert.ok(!terms.includes(generic),generic);
 assert.ok(terms.indexOf('铜钥匙')<terms.indexOf('出发')||!terms.includes('出发'));
});
test('R3-10: evidence patterns generalize to different people, destination and object words',()=>{
 const page='顾遥低声问：“明天出发吗？”欧阳辰回答：“去南岭博物馆。”顾遥前往南岭博物馆，拿出蓝色信封，把银怀表交给朋友。';
 const terms=searchSuggestionTerms([],page,10);
 for(const noun of ['顾遥','欧阳辰','南岭博物馆','蓝色信封','银怀表'])assert.ok(terms.includes(noun),noun+': '+terms.join('|'));
 assert.ok(!terms.includes('明天出发吗'));
});
test('R3-10: quoted book titles preserve particles, while conversational filler is excluded',()=>{
 const page='陈先生拿起《桥边的灯》，说道：“知道了。”“其实”“这个时候”。';
 const terms=searchSuggestionTerms([],page,10);assert.ok(terms.includes('桥边的灯'));
 for(const filler of ['知道了','其实','这个时候'])assert.ok(!terms.includes(filler));
 assert.deepEqual(searchSuggestionTerms([], '事情事情事情，时候时候时候，感觉感觉感觉。'),[]);
});
test('R3-10: all suggestions are page substrings, unique, bounded and deterministic on long input',()=>{
 const page=('林澈问：“如何继续？”其实这个时候事情就是这样。铜钥匙铜钥匙。').repeat(3000);
 const before=performance.now();const result=searchSuggestionTerms(['林澈'],page,100000);const elapsed=performance.now()-before;
 assert.ok(result.length<=20);assert.equal(new Set(result).size,result.length);assert.ok(result.every(t=>page.includes(t)));
 assert.deepEqual(result,searchSuggestionTerms(['林澈'],page,100000));assert.ok(elapsed<1000,elapsed+'ms');
 assert.deepEqual(searchSuggestionTerms([],page,0),[]);assert.deepEqual(searchSuggestionTerms([],page,-1),[]);
 console.log('R3-10 bounded input test '+elapsed.toFixed(1)+' ms');
});

test('R3-10 explicitly identified one-character speaker names remain searchable without adding pronouns',()=>{
  const page='\u6797\u8bf4\uff1aA\u4e5f\u8ba4\u8bc6\u6211\u3002';
  const result=searchSuggestionTerms(['\u6797','A','\u6211','\u4ed6'],page,10);
  assert.ok(result.includes('\u6797')); assert.ok(result.includes('A')); assert.ok(!result.includes('\u6211')); assert.ok(!result.includes('\u4ed6'));
});

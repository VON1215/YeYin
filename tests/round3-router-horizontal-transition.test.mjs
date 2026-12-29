import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const base=new URL('../entry/src/main/',import.meta.url);const read=p=>fs.readFileSync(new URL(p,base),'utf8');
test('all 13 registered ordinary Router pages preserve true golden native transitions without custom overrides',()=>{
 const pages=JSON.parse(read('resources/base/profile/main_pages.json')).src;assert.equal(pages.length,13);
 for(const name of pages){const source=read('ets/'+name+'.ets');
  const special=name==='pages/Reader'||name==='pages/Player';
  assert.equal((source.match(/pageTransition\(\)\s*\{/g)||[]).length,special?1:0,name);
  assert.equal((source.match(/PageTransition(?:Enter|Exit)\(/g)||[]).length,special?1:0,name);
  assert.doesNotMatch(source,/\bROUTER_PAGE_SLIDE_MS\b/);
  if(!special)continue;
  const normalized=source.replace(/\r\n/g,'\n'); const start=normalized.indexOf('pageTransition()'),end=normalized.indexOf('\n  }',start),motion=normalized.slice(start,end);
  const flag=name==='pages/Reader'?'fromShelfReturn()':'markedReturn';
  const direction=name==='pages/Reader'?'Left':'Right'; const phase=name==='pages/Reader'?'Enter':'Exit';
  assert.ok(motion.includes(`if (this.${flag}) {`),name);
  const exact=`PageTransition${phase}({ type: RouteType.Push, duration: 220, curve: Curve.FastOutSlowIn }).slide(SlideEffect.${direction})`;
  assert.ok(motion.includes(exact),name);
  assert.doesNotMatch(motion,/RouteType\.Pop|\.translate\(|\.opacity\(|\.scale\(|\.backgroundColor\(|setWindow|repaginate|setTimeout/);
  assert.match(motion,/\n    \}\s*$/);
 }
});

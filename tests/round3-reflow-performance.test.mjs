import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {EpubRichChapter,EpubRichParagraph,EpubRichExtra,paginateEpubRich} from '../entry/src/main/ets/model/EpubRichText.ts';

test('rich pagination visits extra anchors only once, preserving repeated extras and exact paragraph order', async()=>{
  const chapter=new EpubRichChapter();chapter.valid=true;
  const n=1200;chapter.items=Array.from({length:n},(_,i)=>Object.assign(new EpubRichParagraph(),{paragraph:i,text:'x'}));
  chapter.paragraphs=chapter.items.map(x=>x.text);
  let reads=0;const expected=[];
  for(let i=n;i>=0;i--){for(let j=0;j<2;j++){
    const e=Object.assign(new EpubRichExtra(),{kind:'image',imageWidth:20,imageHeight:20,path:`/fixture/${i}-${j}.png`});
    Object.defineProperty(e,'paragraph',{get(){reads++;return i}});chapter.extras.push(e);
  }}
  for(let i=0;i<=n;i++){for(let j=0;j<2;j++)expected.push(`/fixture/${i}-${j}.png`)}
  const pages=await paginateEpubRich(chapter,200,90,0,()=>({height:18,lineCount:1}),async()=>{});
  const blocks=pages.flatMap(p=>p.blocks);
  assert.deepEqual(blocks.filter(b=>b.kind==='image').map(b=>b.imagePath),expected);
  assert.equal(blocks.filter(b=>b.kind==='text').length,n);
  assert.ok(pages.every(p=>p.height<=90.01));
  assert.ok(reads<=chapter.extras.length*8,`extra anchor reads ${reads}`);
});

test('source-validated fallback carries canonical paragraphs rather than rereading or redecoding them',()=>{
  const parser=readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets',import.meta.url),'utf8');
  const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
  assert.match(parser,/if\(!rich\.valid\|\|rich\.paragraphs\.length!==data\.paragraphs\.length\)\{rich\.valid=false;rich\.plainFallback=data\.paragraphs;return rich;/);
  assert.match(parser,/if \(plain\[i\] !== rich\.paragraphs\[i\]\) \{ rich\.valid = false; rich\.plainFallback = plain; return rich;/);
  assert.match(reader,/canonical = source\.valid \? source\.paragraphs : source\.plainFallback;/);
  assert.match(reader,/entry\.paragraphs = canonical \|\| await BookTasks\.chapter/);
});

test('completed page counter uses exact prefix in constant-time during repeated page turns; a changed revision recomputes',async()=>{
  const vm=await import('node:vm');const {stripTypeScriptTypes}=await import('node:module');
  const {tocPageStarts}=await import('../entry/src/main/ets/model/EpubToc.ts');
  const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
  const start=reader.indexOf('  private updateCounter()');const end=reader.indexOf('\n  private ',start+4);
  const ctx={tocPageStarts};vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class R{'+reader.slice(start,end)+'};globalThis.R=R;'),ctx);
  let reads=0;const raw=Array.from({length:10000},()=>10),counts=new Proxy(raw,{get(t,p,r){if(/^\d+$/.test(String(p)))reads++;return Reflect.get(t,p,r)}});
  const r=new ctx.R();Object.assign(r,{counts,countsRevision:1,counterRevision:-1,wholeTotal:0,book:{chapter:5000},page:0});
  r.updateCounter();assert.equal(r.wholeTotal,100000);assert.equal(r.wholePage,50001);
  reads=0;for(let n=0;n<9;n++){r.page=n;r.updateCounter();assert.equal(r.wholePage,50001+n)}assert.equal(reads,0);
  raw[0]=11;r.countsRevision++;r.updateCounter();assert.ok(reads>0);assert.equal(r.wholeTotal,100001);assert.equal(r.wholePage,50010);
  raw[1]=0;r.countsRevision++;r.updateCounter();assert.equal(r.wholeTotal,0);
});

test('background count ranges only cover missing small MOBI chapters and recheck fingerprint before consumption',async()=>{
  const vm=await import('node:vm');const {stripTypeScriptTypes}=await import('node:module');
  const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
  const start=reader.indexOf('  private async countAll('),end=reader.indexOf('\n  private ',start+4);
  const calls=[],ctx={setTimeout:f=>{f();return 1;},BookTasks:{async mobiRichBatch(b,a,z){calls.push(['batch',a,z]);return Array.from({length:z-a},(_,i)=>({index:a+i}))},async info(){return '7:1'}}};
  vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class R{'+reader.slice(start,end)+'};globalThis.R=R;'),ctx);
  const r=new ctx.R();Object.assign(r,{book:{format:'mobi',uri:'fixture',fingerprint:'7:1',chapters:Array.from({length:8},(_,i)=>({start:i*100,end:(i+1)*100}))},counts:[5,0,0,0,0,5,0,0],layoutGeneration:1,countRunningLayout:-1,inflight:new Map(),backgroundPaused:()=>false,
    async chapterPages(i,l,b,loaded){calls.push(['page',i,loaded?.index]);this.counts[i]=3},updateCounter(){},persistCounts(){},save(){}});
  await r.countAll(1);assert.deepEqual(calls.filter(c=>c[0]==='batch'),[['batch',1,5],['batch',6,8]]);assert.deepEqual(calls.filter(c=>c[0]==='page'),[1,2,3,4,6,7].map(i=>['page',i,i]));assert.equal(r.countFailed,false);
  r.counts=[5,0,0,0,0,5,0,0];calls.length=0;ctx.BookTasks.info=async()=> 'changed';await r.countAll(1);
  assert.equal(r.countFailed,true);assert.deepEqual(calls,[['batch',1,5]]);assert.deepEqual(r.counts,[5,0,0,0,0,5,0,0]);
});

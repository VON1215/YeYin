import test from 'node:test';
import assert from 'node:assert/strict';
import { EpubRichChapter,EpubRichParagraph,EpubRichRun,paginateEpubRich } from '../entry/src/main/ets/model/EpubRichText.ts';
const chapter=(text,kind='uniform')=> {
 const c=new EpubRichChapter(),p=new EpubRichParagraph();p.text=text;
 if(kind==='heading')p.headingLevel=1;
 if(kind==='variable'){const run=new EpubRichRun();run.start=Math.floor(text.length/2);run.end=text.length;run.fontScale=1.5;p.runs.push(run);}
 if(kind==='single'){const run=new EpubRichRun();run.start=0;run.end=text.length;p.runs.push(run);}
 c.items.push(p);c.paragraphs.push(text);return c;
};
const measured=(mode,stats={chars:0,max:0,calls:0})=> (_item,s,_start,room)=>{
 stats.chars+=s.length;stats.max=Math.max(stats.max,s.length);stats.calls++;
 const height=s.length,lineCount=s.length;
 const result={height,lineCount};
 if(typeof room==='number'&&height>room&&mode!=='none') result.fitHint=mode==='invalid'?s.length+10:Math.max(0,Math.floor(room)-(mode==='approx'?3:0));
 return result;
};
test('long uniform rich EPUB/MOBI paragraph avoids quadratic shape budget while matching every prior page',async()=>{
 const text='a'.repeat(60000),c=chapter(text,'single'),before={chars:0,max:0,calls:0},after={chars:0,max:0,calls:0};
 const legacy=await paginateEpubRich(c,320,500,0,measured('none',before),async()=>{});
 const optimized=await paginateEpubRich(c,320,500,0,measured('exact',after),async()=>{});
 assert.deepEqual(optimized,legacy);assert.equal(optimized.length,120);
 assert.ok(after.chars<before.chars/10,JSON.stringify({before,after}));assert.ok(after.max<=4096,JSON.stringify(after));
 assert.equal(optimized.flatMap(p=>p.blocks.map(b=>b.text)).join(''),text);
 console.log(JSON.stringify({baseline:before,optimized:after}));
});
test('approximate/invalid hints preserve Unicode punctuation fit and original spans; oversized viewport may expand probe',async()=>{
 const text=('甲乙（中文）abcd! ').repeat(650);
 for(const mode of ['exact','approx','invalid']){
   const c=chapter(text),legacy=await paginateEpubRich(c,320,312,0,measured('none'),async()=>{});
   const next=await paginateEpubRich(c,320,312,0,measured(mode),async()=>{});
   assert.deepEqual(next,legacy);
 }
 for(const room of [2600,9000]){
  const c=chapter(text); assert.deepEqual(await paginateEpubRich(c,320,room,0,measured('exact'),async()=>{}),await paginateEpubRich(c,320,room,0,measured('none'),async()=>{}));
 }
});
test('complex Unicode, mixed style and heading still follow original full probe',async()=>{
 for(const [text,kind] of [['a😀é甲'.repeat(1300),'uniform'],['甲'.repeat(6000),'variable'],['甲'.repeat(6000),'heading']]){
  const c=chapter(text,kind),calls=[];
  const result=await paginateEpubRich(c,320,500,0,(_i,s,_start,room)=>{calls.push([s.length,room]);return {height:s.length,lineCount:s.length,fitHint:0}},async()=>{});
  assert.equal(calls[0][0],text.length);assert.equal(calls[0][1],undefined);assert.equal(result.flatMap(p=>p.blocks.map(b=>b.text)).join(''),text);
 }
});

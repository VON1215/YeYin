import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {tocPageStarts} from '../entry/src/main/ets/model/EpubToc.ts';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const method=(name)=>{const a=reader.indexOf('  private '+name),b=reader.indexOf('\n  private ',a+4);assert.ok(a>=0&&b>a);return reader.slice(a,b)};
function fresh(counts){const ctx={tocPageStarts,setTimeout:f=>{f();return 1}};vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class R{'+method('updateCounter()')+'\n'+method('async countAll(')+'};globalThis.R=R;'),ctx);
 return Object.assign(new ctx.R(),{counts,countsRevision:0,counterRevision:-1,wholeTotal:0,book:{chapter:Math.floor(counts.length/2),format:'epub',chapters:Array(counts.length).fill({})},page:0,layoutGeneration:1,countRunningLayout:-1,backgroundPaused:()=>false,persistCounts(){},save(){}});
}
test('release Reader counts 1000 chapters without quadratic count-vector scans',async()=>{
 const n=1000,raw=Array(n).fill(0);let reads=0;const counts=new Proxy(raw,{get(t,p,r){if(/^\d+$/.test(String(p)))reads++;return Reflect.get(t,p,r)}});
 const r=fresh(counts);r.chapterPages=async function(i){raw[i]=2;this.countsRevision++};
 r.updateCounter();const started=performance.now();await r.countAll(1);
 assert.equal(r.wholeTotal,2000);assert.equal(r.wholePage,1001);assert.equal(r.countedChapters,n);
 console.info('release count reads='+reads+' ms='+(performance.now()-started).toFixed(1));assert.ok(reads<=n*15,'repeated full scans '+reads);
 reads=0;for(let i=0;i<8;i++){r.page=i;r.updateCounter();assert.equal(r.wholePage,1001+i)}assert.equal(reads,0);
});
test('exact summary handles randomized changes, foreground navigation, restored layout and competing revisions',()=>{
 const n=64,r=fresh(Array(n).fill(0));let seed=111;const rand=m=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%m};
 function verify(){r.updateCounter();const known=r.counts.filter(c=>c>0).length,total=r.counts.reduce((a,b)=>a+b,0),before=r.counts.slice(0,r.book.chapter).reduce((a,b)=>a+b,0);
  assert.equal(r.countedChapters,known);assert.equal(r.wholeTotal,known===n?total:0);assert.equal(r.wholePage,before+r.page+1);
  if(r.wholeTotal)assert.deepEqual(Array.from(r.tocPagePrefix),Array.from(tocPageStarts(r.counts)));
 }
 function change(i,count,withDelta=true){const old=r.counts[i],revision=r.countsRevision,vector=r.counts;if(old!==count){r.counts[i]=count;r.countsRevision++}
  if(withDelta)Object.assign(r,{counterDeltaVector:vector,counterDeltaRevision:revision,counterDeltaIndex:i,counterDeltaOldCount:old});
 }
 verify();for(let i=0;i<n;i++){change(i,2);verify();}
 for(let k=0;k<2000;k++){const op=rand(6),i=rand(n);if(op===0){r.counts=Array(n).fill(0)}
  else if(op===1){r.book.chapter=rand(n);r.page=rand(5)}
  else if(op===2){change(i,rand(5),false);change((i+1)%n,rand(5),false)}
  else{change(i,rand(5));}verify();}
});

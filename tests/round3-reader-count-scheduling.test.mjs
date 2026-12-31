import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const method=name=>{const a=source.indexOf('  private '+name),b=source.indexOf('\n  private ',a+4);assert.ok(a>=0&&b>a);return source.slice(a,b)};
function harness({drawer=false,interactive=false,onTimer=()=>{}}={}){
 let now=0,steps=0,id=0;const delays=[],completed=[];
 const ctx={Date:class extends Date{static now(){return now}},setTimeout(fn,ms){const t=++id; if(++steps>250)throw Error('pagination starved');delays.push(ms);queueMicrotask(()=>{now+=ms;onTimer(r,ms,now);if(interactive)r.lastInteraction=now;fn()});return t},clearTimeout(){}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class R{'+['async countAll(','async yieldChapter(','backgroundPaused(','wakeChapter('].map(method).join('\n')+'};globalThis.R=R;'),ctx);
 const r=Object.assign(new ctx.R(),{pageVisible:true,drawer,book:{format:'epub',chapter:0,chapters:Array(12).fill({})},counts:Array(12).fill(0),countsRevision:0,layoutGeneration:1,countRunningLayout:-1,countWorkIndex:-1,requestedChapter:0,lastInteraction:interactive?0:-1000,inflight:new Map(),chapterWake:new Map(),async chapterPages(i,layout,background){await this.yieldChapter(i,layout,background);await this.yieldChapter(i,layout,background);this.counts[i]=i+1;this.countsRevision++;completed.push(i);return {}},updateCounter(){this.wholeTotal=this.counts.every(n=>n>0)?this.counts.reduce((a,b)=>a+b,0):0},persistCounts(){},save(){}});
 return {r,delays,completed};
}
test('whole-book counting advances while directory remains open and receives continuous interaction',async()=>{
 const h=harness({drawer:true,interactive:true}); await h.r.countAll(1);
 assert.equal(h.r.wholeTotal,78);assert.equal(h.completed.length,12);assert.equal(h.r.drawer,true);
 assert.ok(h.delays.some(ms=>ms>0&&ms<40),'background slices yield during directory interaction');assert.equal(h.delays.includes(80),false);
});
test('ordinary reading and repeated page interaction do not starve full-book counting',async()=>{
 const h=harness({interactive:true});await h.r.countAll(1);
 assert.equal(h.r.wholeTotal,78);assert.equal(h.delays.includes(80),false);
});
test('actual hidden screen, foreground navigation, style changes and seek drag still gate background counts',async()=>{
 for(const flag of ['loading','showStyle','progressSeekDragging','showSearch','hasSelection']){
  const h=harness({onTimer:(r,ms)=>{if(ms===80){assert.equal(r.counts.some(Boolean),false);r[flag]=false}}});h.r[flag]=true;await h.r.countAll(1);assert.equal(h.r.wholeTotal,78);assert.ok(h.delays.includes(80),flag);
 }
 const h=harness({onTimer:(r,ms)=>{if(ms===80)r.pageVisible=true}});h.r.pageVisible=false;await h.r.countAll(1);assert.equal(h.r.wholeTotal,78);assert.ok(h.delays.includes(80));
});
test('obsolete or exiting count stops without publishing or leaving a running marker',async()=>{
 const h=harness({drawer:true,onTimer:r=>{r.exitingReaderRoute=true}});await h.r.countAll(1);assert.equal(h.completed.length,0);assert.equal(h.r.countRunningLayout,-1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const source=fs.readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
const start=source.indexOf('  private static async run(book: Book');
assert.ok(start>=0);
const run=source.slice(start,source.lastIndexOf('\n}'));
const defer=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j});return{promise,resolve,reject}};
const tick=()=>new Promise(setImmediate);
function harness({fail=false,disabled=false}={}){
 const events=[],jobs=[],first=defer(),analysis=defer(); let model=1;
 const part=chapter=>({voice:{id:'fixture',provider:'plugin'},turn:{id:chapter,paragraph:0},role:{name:'narrator',speed:1},character:0,spoken:'fixture',display:'fixture'});
 const ctx={console:{info(){}},LocalSynthesis:{cancel(){}},Plugins:{release(){}},AudioBackground:{async start(){},async stop(){}},
  AnalysisClient:{activationGeneration:()=>model},Library:{async setting(){return disabled?'false':'true'},async progress(){}},ReplacementStore:{async snapshot(){return{rules:[]}}},
  AudioBuffer:class{prefetch(key){events.push('warm:'+key)}async take(key){events.push('take:'+key);return {value:{key}}}cancel(){}},
  resumeBookClearsAfterFinish:()=>false,Date};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Speech{'+run+'};globalThis.Speech=Speech;'),ctx);
 const speech=ctx.Speech;Object.assign(speech,{token:1,voiceGeneration:0,replacementGeneration:0,audioGeneration:0,clients:new Set(),activeBookId:'book',playing:true,position:{},voices:async()=>[],focus:async()=>{},update(){},releaseFocus:async()=>{},notifyPosition(){},
  async parts(_book,ch,_v,_r,_sc,_p,_c,active,lookahead){jobs.push({ch,active,lookahead});events.push('plan:'+ch+':'+!!lookahead);
    if(ch===1&&lookahead){await analysis.promise;if(fail)throw Error('fixture failure');if(!active())throw Error('cancelled');}
    return [part(ch)];},
  async fileAudio(result){events.push('play:'+result.key);if(result.key==='0:0')await first.promise;},prepareAudio:async()=>({})});
 const book={id:'book',title:'fixture',chapter:0,paragraph:0,character:0,chapters:[{},{}]};
 return{speech,book,events,jobs,first,analysis,changeModel(){model++},run:()=>speech.run(book,1,0)};
}
test('multi-role pre-analysis runs while first chapter audio is playing and is reused at transition',async()=>{
 const h=harness(),p=h.run();await tick();
 assert.ok(h.events.includes('play:0:0'));assert.equal(h.jobs.filter(j=>j.ch===1&&j.lookahead).length,1);
 assert.equal(h.book.chapter,0);h.analysis.resolve();await tick();
 assert.ok(h.events.includes('warm:1:0'));assert.equal(h.book.chapter,0);
 h.first.resolve();await p;assert.equal(h.jobs.filter(j=>j.ch===1).length,1);assert.ok(h.events.includes('play:1:0'));
});
test('a failed speculative chapter retries through the ordinary current entry only when needed',async()=>{
 const h=harness({fail:true}),p=h.run();await tick();h.analysis.resolve();await tick();h.first.resolve();await p;
 assert.deepEqual(h.jobs.filter(j=>j.ch===1).map(j=>!!j.lookahead),[true,false]);
});
test('stopping playback or changing analysis configuration makes an in-flight next chapter inactive',async()=>{
 for(const change of [h=>h.speech.token++,h=>h.changeModel(),h=>h.speech.voiceGeneration++,h=>h.speech.replacementGeneration++]){
  const h=harness(),p=h.run();await tick();const next=h.jobs.find(j=>j.ch===1&&j.lookahead);assert.ok(next);assert.ok(next.active());
  change(h);assert.equal(next.active(),false);h.analysis.resolve();await tick();h.first.resolve();await p;
 }
});
test('single-voice path does not initiate speculative AI analysis',async()=>{
 const h=harness({disabled:true}),p=h.run();await tick();assert.equal(h.jobs.some(j=>j.lookahead),false);h.first.resolve();await p;assert.equal(h.jobs.filter(j=>j.ch===1).length,1);
});
test('speculative automatic analysis commit does not invalidate audible voice plan',async()=>{
 const a=source.indexOf('  private static async castEdit<'),b=source.indexOf('  // Both preference writes are local.',a);
 let refreshes=0;const values=new Map();const ctx={Library:{async setSetting(k,v){values.set(k,v)},async setting(k,f){return values.get(k)??f}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Speech{'+source.slice(a,b)+'};globalThis.Speech=Speech;'),ctx);
 Object.assign(ctx.Speech,{activeBookId:'book',castEditTail:Promise.resolve(),refreshVoiceConfig(){refreshes++}});
 await ctx.Speech.saveCast('book',{roles:[{name:'new'}]},false);assert.equal(refreshes,0);assert.ok(values.has('cast:book'));
 await ctx.Speech.saveCast('book',{roles:[{name:'manual'}]});assert.equal(refreshes,1);
 assert.match(source,/await Speech\.writeCast\(book\.id, cast, false, true, removalVersion\)/);
 assert.match(source,/if\(!lookahead&&book\.id===Speech\.activeBookId\)\{Speech\.refreshVoiceConfig\(book\.id\);\}/);
});

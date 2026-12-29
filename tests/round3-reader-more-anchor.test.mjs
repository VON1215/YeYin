import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {globalPageTarget} from '../entry/src/main/ets/service/Pagination.ts';
const src=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const start=src.indexOf('  private '+name+'(');if(start<0)return '';return src.slice(start,src.indexOf('\n  private ',start+3));}
function harness(overrides={}){
 const slider=src.split('\n').find(l=>l.includes("id('readerPageSeek')"));
 const callback=slider.trimEnd().slice(slider.indexOf('.onChange(')+10,-1);
 const timers=new Map();let seq=0; const ctx={globalPageTarget,SliderChangeMode:{Begin:0,End:2,Click:3,Moving:1},Date,console:{info(){}},setTimeout(fn){timers.set(++seq,fn);return seq},clearTimeout(id){timers.delete(id)}};
 vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes('class Reader{'+['navigatePage','progressControlsActive','progressSeekActive','cancelProgressSeek','onProgressSeek','tap'].map(method).join('\n')+'\n};globalThis.Reader=Reader;globalThis.callback=function(reader){return ('+callback+').bind(reader)};'),ctx);
 // Arrow lexical this is established by calling the callback factory with r.
 const opens=[],turns=[];
 const r=new ctx.Reader();
 Object.assign(r,{controls:true,pageVisible:true,loading:false,error:'',wholeTotal:10,wholePage:2,counts:[3,5,2],book:{chapter:0,paragraph:1,character:12},page:1,currentPages:[],generation:1,layoutGeneration:1,progressSeekDraft:0,progressSeekTarget:0,progressSeekInFlight:false,progressSeekDragging:false,progressSeekTimer:-1,progressSeekTicket:0,bodyWidth:300,horizontalMargin:0,moreHandoff:{hasPending:()=>false},readerPrimaryPanelActive:()=>false,readerOverlayActive:()=>false,
  open(chapter,paragraph,character,last,reflow,page){opens.push({chapter,page});return Promise.resolve();},turn(d){turns.push(d);},pauseBackground(){},...overrides});
 return {r,opens,turns,seek:ctx.callback.call(r,r),async flush(){for(const [id,fn] of [...timers]){timers.delete(id);fn();}await new Promise(resolve=>setImmediate(resolve));}};
}
test('hidden persistent slider maximum event while More settings is visible never changes the reading anchor',()=>{
 const h=harness({controls:false,readerPrimaryPanelActive:()=>true,readerOverlayActive:()=>true});
 h.seek(10,3);
 assert.deepEqual(h.opens,[]);
 assert.deepEqual(h.r.book,{chapter:0,paragraph:1,character:12});
});
test('delayed slider callback after More handoff or page hide cannot seek',()=>{
 for(const options of [{controls:true,moreHandoff:{hasPending:()=>true}},{pageVisible:false},{loading:true},{controls:false}]){
  const h=harness(options);h.seek(10,2);assert.deepEqual(h.opens,[]);
 }
});
test('visible active progress supports real Click and End, not movement',async()=>{
 const h=harness(); h.seek(3,1);assert.deepEqual(h.opens,[]);
 h.seek(7,3);await h.flush();h.seek(10,2);await h.flush();
 assert.deepEqual(h.opens,[{chapter:1,page:3},{chapter:2,page:1}]);
});
test('More action pending blocks body touch-through after the panel cleared',()=>{
 const h=harness({controls:false,moreHandoff:{hasPending:()=>true},suppressTapUntil:0});
 h.r.tap(285);assert.deepEqual(h.turns,[]);
});
test('all mounted progress card subcontrols disable when hidden while visible progress remains intact',()=>{
 const row=src.slice(src.indexOf("id('readerCountProgress')")-400,src.indexOf("id('readerProgressControls')")+1000);
 assert.match(row,/\.enabled\(this\.progressSeekActive\(\) && this\.wholeTotal > 1\)/);
 assert.match(row,/\.enabled\(this\.chapterProgressControlsActive\(\) \|\| this\.progressSeekActive\(\)\)[\s\S]*?id\('readerProgressControls'\)/);
});

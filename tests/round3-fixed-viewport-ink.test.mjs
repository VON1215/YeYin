import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {fixedViewportInk,FIXED_VIEWPORT_SCALE} from '../entry/src/main/ets/model/FixedViewportInk.ts';
const w=100,h=200;
function pixels(top,bottom,alpha=255){
 const bytes=new Uint8Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=(y*w+x)*4,value=y<h/2?top:bottom;
   bytes.set([value,value,value,alpha],i);
 }
 return bytes;
}
test('comic and PDF transparent bars use actual light/dark rendered edge and independent navigation ink',()=>{
 let pair=fixedViewportInk(pixels(255,0),w,h,.05,.025,true);
 assert.equal(pair.status,'#000000');assert.equal(pair.navigation,'#FFFFFF');
 pair=fixedViewportInk(pixels(0,255),w,h,.05,.025,false);
 assert.equal(pair.status,'#FFFFFF');assert.equal(pair.navigation,'#000000');
});
test('unrendered translucent surface and invalid size retain actual backing, no invented independent status strip',()=>{
 for(const comic of [true,false]){
  const fallback=comic?'#FFFFFF':'#000000';
  const a=fixedViewportInk(pixels(100,100,0),w,h,.05,.025,comic),b=fixedViewportInk(new Uint8Array(10),w,h,.05,.025,comic);
  for(const pair of [a,b]){assert.equal(pair.status,fallback);assert.equal(pair.navigation,fallback);}
 }
 assert(FIXED_VIEWPORT_SCALE<0.1);
});
test('small anti-flicker band preserves preceding icon colour for near crossover content',()=>{
 const bytes=pixels(117,117);
 assert.equal(fixedViewportInk(bytes,w,h,.05,.025,true,'#FFFFFF','#FFFFFF').status,'#FFFFFF');
 assert.equal(fixedViewportInk(bytes,w,h,.05,.025,true,'#000000','#000000').status,'#000000');
});
test('actual fixed reader sample only uses scoped component, cancels stale snapshots, releases even after back, and uses existing native queue',async()=>{
 const s=fs.readFileSync(new URL('../entry/src/main/ets/pages/FixedReader.ets',import.meta.url),'utf8');
 const methods=s.slice(s.indexOf('  private cancelBarSample('),s.indexOf('  private paletteActive(')).replace(/private /g,'');
 const ctx=vm.createContext({FIXED_VIEWPORT_SCALE,FIXED_VIEWPORT_MAX_WIDTH:512,FIXED_VIEWPORT_MAX_HEIGHT:1024,
   fixedViewportInk,WindowStyle:{cachedWindowHeightPx:()=>200},setTimeout,clearTimeout});
 vm.runInContext(stripTypeScriptTypes('class R{'+methods+'};globalThis.R=R;'),ctx);
 let releases=0,reads=0,apply=0,getGate,ids=[];
 const sample={async getImageInfo(){return {size:{width:w,height:h}};},async readPixels(area){
   reads++;new Uint8Array(area.pixels).set(pixels(255,0));},async release(){releases++;}};
 const v=Object.assign(new ctx.R(),{barSampleBusy:false,barSampleGeneration:1,barSampleTimer:-1,book:{id:'a'},fixedComic:true,
   fixedInsetsReady:true,barPointerActive:false,advancePending:false,fixedTopInset:10,fixedBottomInset:5,visible:()=>true,statusInk:'',navigationInk:'',
   applyFixedWindow(){apply++;},getUIContext:()=>({vp2px:x=>x,getComponentSnapshot:()=>({get:(id,options)=>{
     ids.push(id);assert(options.scale<.1);return new Promise(resolve=>getGate=()=>resolve(sample));
   }})})});
 let run=v.sampleBarInk(1);v.cancelBarSample();v.visible=()=>false;getGate();await run;
 assert.equal(reads,0);assert.equal(apply,0);assert.equal(releases,1);
 v.visible=()=>true;v.barSampleGeneration=3;run=v.sampleBarInk(3);getGate();await run;
 assert.equal(v.statusInk,'#000000');assert.equal(v.navigationInk,'#FFFFFF');assert.equal(apply,1);assert.equal(releases,2);
 v.fixedComic=false;v.book={id:'b'};v.barSampleGeneration=4;run=v.sampleBarInk(4);getGate();await run;
 assert.deepEqual(ids,['comicContinuousList','comicContinuousList','pdfContinuousSurface']);assert.equal(releases,3);assert.equal(apply,1,'unchanged colors are not replayed');
 v.barSampleGeneration=5;run=v.sampleBarInk(5);v.onPointerActivity('b',true);getGate();await run;
 assert.equal(apply,1);assert.equal(releases,4,'in-flight snapshot during new touch is released without native write');
 const before=ids.length;await v.sampleBarInk(v.barSampleGeneration);assert.equal(ids.length,before);
 v.scheduleBarSample();assert.equal(v.barSampleTimer,-1,'no timer while finger down');
 v.onPointerActivity('b',false);assert(v.barSampleTimer!==-1);v.cancelBarSample();
 assert.match(s,/WindowStyle.apply\(this.fixedInsetsReady\?'#00000000':base,ink,'#00000000',navInk/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const source=fs.readFileSync(new URL('../entry/src/main/ets/components/PdfFixedPageView.ets',import.meta.url),'utf8');
const fn=source.slice(source.indexOf('  private zoomAt()'),source.indexOf('  @Builder pdfToolbar')).replace('private ','');
test('PDF toggles official native zoom / fit, never recreates the document or manually jumps page',()=>{
 const fit={FIT_NONE:0,FIT_WIDTH:2},calls=[];const c=vm.createContext({pdfService:{PageFit:fit}});
 vm.runInContext(stripTypeScriptTypes('class View{'+fn+'};globalThis.View=View;'),c);
 const v=new c.View();let mode=fit.FIT_WIDTH;
 const controller={getPageFit:()=>mode,getPageZoom:()=>1.4,setPageZoom:z=>{calls.push(['zoom',z]);mode=fit.FIT_NONE;},setPageFit:m=>{calls.push(['fit',m]);mode=m;}};
 Object.assign(v,{lease:{controller},loaded:true,active:()=>true,generation:1});
 v.zoomAt();v.zoomAt();assert.deepEqual(calls,[['zoom',2.8],['fit',2]]);
 v.directoryOpen=true;v.zoomAt();assert.equal(calls.length,2);v.directoryOpen=false;
 v.active=()=>false;v.zoomAt();assert.equal(calls.length,2);
 assert.match(source,/GestureGroup\(GestureMode.Exclusive,\s*TapGesture\(\{count:2,fingers:1\}\)[^\r\n]*\r?\n\s*TapGesture\(\{count:1,fingers:1\}\)/);
 assert.doesNotMatch(fn,/loadDocument|goToPage|getPagePixelMap/);
});

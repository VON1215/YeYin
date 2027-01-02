import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/DataStorage.ets',import.meta.url),'utf8');
const method=source.slice(source.indexOf('  private async exportCompositeV3'),source.indexOf('  private duokanProgressText'));
function harness({confirm=1,choose=true,fail=false,leave=false}={}){
 const steps=[],archive={listening:{latest:{ms:1234}}},unresolved={records:[{}]};
 let page,playing=true;
 const ctx={nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,AppServices:{whenReady:async()=>{}},compositeV3Scope:()=>'', $r:()=>'',picker:{DocumentSaveOptions:class{}},
 ReadingDataCompositeOperationsV3:{idle(){assert.fail('manual file export must not call cloud idle guard')},
 async snapshot(){assert.fail('manual export must not use ordinary idle snapshot')},
 async snapshotLocal(active){assert.ok(active());assert.ok(playing);steps.push('snapshot');if(fail)throw Error('fixture');
  if(leave)page.generation++;return {portable:archive,unresolved}}},
 LocalBackupLocationPicker:{async save(_context,opts,active){assert.ok(active());assert.ok(playing);assert.match(opts.newFileNames[0],/\.json$/);
 steps.push('picker');return choose?['fixture://selected']:[]}},
 LocalReadingDataFileV4:{async writeFile(uri,actual,hist){assert.equal(uri,'fixture://selected');assert.equal(actual,archive);assert.equal(hist,unresolved);
 assert.ok(playing);steps.push('write')}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Page{'+method+'};globalThis.Page=Page;'),ctx);
 page=new ctx.Page;Object.assign(page,{busy:false,pageShown:true,generation:0,status:'',statusError:false,operationStage:'',
  v3:(_s,_t,e)=>e,context:()=>({}),getUIContext:()=>({getPromptAction:()=>({async showDialog(){steps.push('confirm');return{index:confirm}}})})});
 return{page,steps,isPlaying:()=>playing};
}
test('actual DataStorage button handler snapshots and writes the chosen file while speech keeps playing',async()=>{
 const h=harness();await h.page.exportCompositeV3();
 assert.deepEqual(h.steps,['confirm','snapshot','picker','write']);assert.equal(h.page.status,'Export complete.');assert.equal('unresolvedCount' in h.page,false);
 assert.equal(h.page.busy,false);assert.equal(h.page.statusError,false);assert.equal(h.isPlaying(),true);
});
test('canceled confirm or picker writes nothing; stale page generation does not open picker',async()=>{
 for(const [opt,steps] of [[{confirm:0},['confirm']],[{choose:false},['confirm','snapshot','picker']],[{leave:true},['confirm','snapshot']]]){
  const h=harness(opt);await h.page.exportCompositeV3();assert.deepEqual(h.steps,steps);assert.equal(h.isPlaying(),true);assert.equal(h.page.statusError,false);
 }
});
test('snapshot failure leaves listening active, no destination opened, and no stop-listening prompt',async()=>{
 const h=harness({fail:true});await h.page.exportCompositeV3();assert.deepEqual(h.steps,['confirm','snapshot']);
 assert.equal(h.page.statusError,true);assert.doesNotMatch(h.page.status,/stop listening/i);assert.equal(h.page.busy,false);assert.equal(h.isPlaying(),true);
});
test('only explicit local DataStorage export calls the new route; cloud/restore routes cannot use it',()=>{
 const root=new URL('../entry/src/main/ets/',import.meta.url);
 for(const file of ['pages/WebDavSettings.ets','service/WebDavSync.ets','service/WebDavAutoCompositeV3.ets','service/ReadingDataSyncOperationsV4.ets','service/HuaweiCloudProgress.ets']){
   assert.doesNotMatch(fs.readFileSync(new URL(file,root),'utf8'),/snapshotLocal|snapshotListeningForLocalExport/);
 }
 const imported=source.slice(source.indexOf('  private async importCompositeV3'),source.indexOf('  build()'));
 assert.match(imported,/ReadingDataCompositeOperationsV3\.restoreBlockReason/);assert.match(imported,/ReadingDataCompositeOperationsV3\.restoreLocal/);
 assert.doesNotMatch(imported,/snapshotLocal/);assert.match(source,/readingCompositeV3Export.*?onClick\(\(\)=>this\.exportCompositeV3\(\)\)/);
});

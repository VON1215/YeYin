import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const archive={reading:{books:[]},listening:{value:1},systemVoices:{value:2},toc:{value:3},shelfSort:{value:4}};
function harness({fail='',huawei=false,dav=false,idle=true,autoAllowed=false,cancelAt='',audioPreview=false,startAudioDuringCheck=false,nativeBusyDuringCheck=false,cancelSidecar=false,sidecarConflicts=0,domainConflicts=0}={}){
 const events=[];let active=true;let locked=false,nativeBusy=false;
 const domain=(name,preview,restore)=>({async snapshot(g){assert.ok(g());events.push('snapshot:'+name);return archive[name]},
 async preview(a,g){assert.ok(g());assert.equal(a.value,archive[name].value);events.push('preview:'+name);if(fail==='preview:'+name)throw Error('conflict');if(cancelAt===name)active=false;return preview},
 async restore(a,g){assert.ok(g());assert.equal(a.value,archive[name].value);events.push('restore:'+name);if(fail==='restore:'+name)throw Error('failed');return restore},async previewLocal(a,g){const result=await this.preview(a,g);return typeof result==='number'?{changes:result,conflicts:domainConflicts}:{...result,conflicts:domainConflicts}},async restoreLocal(a,g){const result=await this.restore(a,g);return typeof result==='number'?{changes:result,conflicts:domainConflicts}:{...result,conflicts:domainConflicts}}});
 const ctx={ReadingDataCompositeV3:class{},ReadingDataRestorePreview:class{},parseReadingDataCompositeV3:s=>JSON.parse(s),ReadingDataValidationTasks:{async composite(v){return JSON.parse(JSON.stringify(v))}},
 ReadingDataOperations:{idle:()=>idle,async snapshot(g){assert.ok(g());events.push('snapshot:reading');return archive.reading},async preview(a,p,g){assert.ok(g());events.push('preview:reading:'+p);return {}},
 async restore(a,p,g){assert.ok(g());events.push('preview:reading:'+p);if(fail==='preview:reading')throw Error('conflict');events.push('restore:reading:'+p);return{complete:fail!=='restore:reading'}}},
 ListeningDataV3Store:domain('listening',{changed:true,pending:true,anchorAvailable:false},{changed:true,pending:true,anchorAvailable:false}),
 SystemVoiceDataV3Store:domain('systemVoices',2,2),ReadingDataTocV3:domain('toc',3,3),ReadingDataShelfSortV3:domain('shelfSort',4,4),
 Speech:{playing:audioPreview,activeBookId:'',pausing:false,async snapshotListeningForLocalExport(g){assert.ok(g());events.push('local:listening');if(cancelAt==='local:listening')active=false;return archive.listening;}},LocalReadingDataV4:class{portable={};unresolved={}},UnresolvedAnnotationStore:{async snapshot(){events.push('unresolved');return {records:[]}},async previewLocal(_a,g){assert.ok(locked&&g());events.push('preview:sidecar');return {added:1,updated:0,conflicts:sidecarConflicts}},async restoreLocal(_a,g){assert.ok(locked&&g());events.push('restore:sidecar');if(cancelSidecar)throw Error('cancel');return {added:1,updated:0,conflicts:sidecarConflicts}}},ProgressAutoProvider:{exclusive:async fn=>{locked=true;if(!idle)events.push('lock');try{return await fn()}finally{locked=false;if(!idle)events.push('unlock')}},huaweiConfigured:async()=>huawei,webDavConfigured:async()=>{if(startAudioDuringCheck)idle=false;if(nativeBusyDuringCheck)nativeBusy=true;return dav},accountReadingInFlight:()=>nativeBusy},WebDavSync:{compositeV3ConfigurationCurrent:(key,epoch)=>autoAllowed&&key==='fixture'&&epoch===7,async authorizeCompositeV3Apply(key,dest,epoch,guard){if(!guard()||dest!=='https://fixture.invalid/v3'||!autoAllowed)throw Error('unauthorized');events.push('authorize')}}};
 const s=fs.readFileSync(new URL('../entry/src/main/ets/service/ReadingDataCompositeOperationsV3.ets',import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(s)+';globalThis.ops=ReadingDataCompositeOperationsV3;globalThis.select=CompositeRestoreSelectionV3;',ctx);
 return{ops:ctx.ops,selection:new ctx.select(),events,active:()=>active,disable:()=>{active=false}};
}
test('V3 snapshot includes every concrete domain and reading organization is measured first',async()=>{
 const h=harness();const a=await h.ops.snapshot(h.active);
 assert.deepEqual(JSON.parse(JSON.stringify(a)),archive);
 assert.deepEqual(h.events,['snapshot:reading','snapshot:listening','snapshot:systemVoices','snapshot:toc','snapshot:shelfSort']);
});
test('selected domains preflight before any writes, separated preference/listening opt-ins and failure report',async()=>{
 const h=harness({fail:'preview:toc'});Object.assign(h.selection,{preferences:true,listening:true,systemVoices:true,toc:true,shelfSort:true});
 await assert.rejects(h.ops.restoreLocal(archive,h.selection,h.active));assert.ok(h.events.every(e=>e.startsWith('preview')));
 const partial=harness({fail:'restore:systemVoices'});Object.assign(partial.selection,{preferences:true,listening:true,systemVoices:true,toc:true,shelfSort:true});
 const result=await partial.ops.restoreLocal(archive,partial.selection,partial.active);
 assert.equal(result.complete,false);assert.equal(result.readingStatus,'applied');assert.equal(result.listeningStatus,'applied');assert.equal(result.listening.pending,true);
 assert.equal(result.systemVoiceStatus,'failed');assert.equal(result.tocStatus,'canceled');assert.ok(!partial.events.includes('restore:toc'));
});
test('legacy absence and default selection do not overwrite added records, competing automatic providers/audio fail closed',async()=>{
 const h=harness();const done=await h.ops.restoreLocal({reading:archive.reading},h.selection,h.active);
 assert.equal(done.complete,true);assert.equal(done.listeningStatus,'empty');assert.deepEqual(h.events,['preview:reading:false','restore:reading:false']);
 const g=harness();const kept=await g.ops.restoreLocal(archive,g.selection,g.active);assert.equal(kept.listeningStatus,'preserved');assert.equal(kept.systemVoiceStatus,'preserved');
 for(const opts of [{huawei:true},{dav:true},{idle:false}]){const denied=harness(opts);await assert.rejects(denied.ops.restoreLocal(archive,denied.selection,denied.active));assert.deepEqual(denied.events,opts.idle===false?['lock','unlock']:[]);}
});
test('production V3 file and WebDAV routes expose separate consent, no automatic dispatcher uses new APIs',()=>{
 const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
 const file=read('pages/DataStorage.ets'),dav=read('pages/WebDavSettings.ets');
 assert.match(file,/readingCompositeV3Export/);assert.match(file,/readingCompositeV3Import/);
 assert.match(file,/LocalReadingDataFileV4\.readFile[\s\S]*chooseV3[\s\S]*ReadingDataCompositeOperationsV3\.preview[\s\S]*answer\.index!==1[\s\S]*restoreLocal/);
 const upload=dav.slice(dav.indexOf('private async uploadCompositeV3'),dav.indexOf('private async downloadCompositeV3'));
 assert.match(upload,/config\.destination[\s\S]*first\.index!==1[\s\S]*prepareCompositeV3Upload[\s\S]*answer\.index!==1[\s\S]*commitCompositeV3Upload/);
 assert.match(dav,/readCompositeV3Download[\s\S]*chooseV3[\s\S]*preview[\s\S]*answer\.index!==1[\s\S]*applyCompositeV3Download/);
 for(const p of ['service/WebDavAutoProgress.ets','service/WebDavAutoReadingData.ets','service/HuaweiCloudProgress.ets'])assert.doesNotMatch(read(p),/CompositeV3|ReadingDataCompositeOperationsV3/);
});
test('automatic coordinator requires an active exact V3 consent/epoch before applying all selected domains',async()=>{
 const h=harness({dav:true,autoAllowed:true});Object.assign(h.selection,{preferences:true,listening:true,systemVoices:true,toc:true,shelfSort:true});
 const result=await h.ops.restoreAutoLocked(archive,h.selection,'fixture','https://fixture.invalid/v3',7,h.active);
 assert.equal(result.complete,true);assert.equal(h.events[0],'authorize');assert.ok(h.events.includes('restore:shelfSort'));
 for(const [allowed,key,dest,epoch] of [[false,'fixture','https://fixture.invalid/v3',7],[true,'foreign','https://fixture.invalid/v3',7],[true,'fixture','https://other.invalid',7],[true,'fixture','https://fixture.invalid/v3',6]]){
  const denied=harness({autoAllowed:allowed});await assert.rejects(denied.ops.restoreAutoLocked(archive,denied.selection,key,dest,epoch,denied.active));assert.deepEqual(denied.events,[]);
 }
});test('storage and WebDAV everyday notes stay concise while complete disclosure remains in confirmation dialogs',()=>{
 const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/pages/'+p,import.meta.url),'utf8');
 const file=read('DataStorage.ets'),dav=read('WebDavSettings.ets');
 for(const [source,warning] of [[file,'备份文件未加密'],[dav,'服务器备份未加密']]){
  const ui=source.slice(source.indexOf('  build()'));
  assert.ok(ui.includes('不含原书、路径、凭据'));assert.ok(ui.includes(warning));
  assert.doesNotMatch(ui,/Text\(compositeV3Scope|Text\(readingDataScopeText/);
  if(source===file){assert.doesNotMatch(ui,/兼容 V2|兼容旧版|旧版数据兼容/);assert.doesNotMatch(source,/decoded\.legacyVersion\?/);assert.match(source,/LocalReadingDataFileV4\.readFile\(uris\[0\]\)/);}else{assert.doesNotMatch(ui,/兼容 V2|兼容旧版|旧版数据兼容/);assert.match(source,/ProgressAutoProvider\.retireLegacyWebDavConsent\(\)/);}
  const before=source.slice(0,source.indexOf('  build()'));if(source===file){assert.match(before,/阅读\/听书位置与时长、书签笔记/);}else{assert.match(before,/compositeV3Scope\(this\.uiLanguage\)/);}
  assert.match(before,/未加密 JSON/);
 }
 const enable=dav.slice(dav.indexOf('private async changeCompositeAuto('),dav.indexOf('private async uploadCompositeV3('));
 assert.match(enable,/config|c\.destination/);assert.match(enable,/与其他自动同步互斥/);assert.match(enable,/可随时关闭/);assert.match(enable,/可能含私人笔记及外部恢复数据/);assert.doesNotMatch(enable,/旧授权不自动升级|旧版自动同步/);
});
test('fresh reading preflight exactly once after all extra-domain checks; preflight conflict and cancellation never enter writes',async()=>{const selection={preferences:true,listening:true,systemVoices:true,toc:true,shelfSort:true};const ok=harness();Object.assign(ok.selection,selection);await ok.ops.restoreLocal(archive,ok.selection,ok.active);assert.deepEqual(ok.events.slice(0,6),['preview:listening','preview:systemVoices','preview:toc','preview:shelfSort','preview:reading:true','restore:reading:true']);assert.equal(ok.events.filter(e=>e==='preview:reading:true').length,1);const conflict=harness({fail:'preview:reading'});Object.assign(conflict.selection,selection);const blocked=await conflict.ops.restoreLocal(archive,conflict.selection,conflict.active);assert.equal(blocked.complete,false);assert.equal(blocked.readingStatus,'failed');assert.ok(conflict.events.every(e=>e.startsWith('preview:')));const canceled=harness({cancelAt:'toc'});Object.assign(canceled.selection,selection);await assert.rejects(canceled.ops.restoreLocal(archive,canceled.selection,canceled.active));assert.ok(canceled.events.every(e=>e.startsWith('preview:')));});

test('local file snapshot is allowed while playing but normal cloud snapshot/preview/restore remain idle guarded',async()=>{
 const h=harness({idle:false});const result=await h.ops.snapshotLocal(h.active);
 assert.deepEqual(JSON.parse(JSON.stringify(result.portable)),archive);
 assert.deepEqual(h.events,['lock','local:listening','snapshot:reading','snapshot:systemVoices','snapshot:toc','snapshot:shelfSort','unresolved','unlock']);
 h.events.length=0;await assert.rejects(h.ops.snapshot(h.active),/stop listening/);
 await assert.rejects(h.ops.preview(archive,h.selection,h.active),/stop listening/);
 await assert.rejects(h.ops.restoreLocal(archive,h.selection,h.active),/stop listening/);
 assert.ok(!h.events.some(e=>e.startsWith('snapshot')||e.startsWith('restore')));
});
test('local snapshot cancellation stops before remaining domains and releases provider lock',async()=>{
 const h=harness({idle:false,cancelAt:'local:listening'});
 await assert.rejects(h.ops.snapshotLocal(h.active),/Local export canceled/);
 assert.deepEqual(h.events,['lock','local:listening','unlock']);
});

test('fresh unconfigured and idle passes while paused/actual playing and provider flags identify the real blocker',async()=>{
 const ready=harness();assert.equal(await ready.ops.restoreBlockReason(),'ready');assert.equal(await ready.ops.canRestore(),true);
 for(const [opts,block] of [[{idle:false},'listening'],[{huawei:true},'huawei'],[{dav:true},'webdav']]){
  const blocked=harness(opts);assert.equal(await blocked.ops.restoreBlockReason(),block);assert.equal(await blocked.ops.canRestore(),false);
 }
});

test('late listening or native sync during async preference checking blocks restore; voice audition reports audition only',async()=>{
 assert.equal(await harness({idle:false,audioPreview:true}).ops.restoreBlockReason(),'preview');
 assert.equal(await harness({startAudioDuringCheck:true}).ops.restoreBlockReason(),'listening');
 assert.equal(await harness({nativeBusyDuringCheck:true}).ops.restoreBlockReason(),'huawei');
});
test('local sidecar validates and writes under same provider lock; partial failure remains truthful',async()=>{
 const h=harness();const unresolved={records:[{legacyIdentity:'fixture'}]};
 const result=await h.ops.restoreLocal(archive,h.selection,h.active,false,unresolved);
 assert.equal(result.complete,true);assert.equal(result.unresolvedChanges,1);
 assert.equal(h.events[0],'preview:sidecar');assert.equal(h.events.at(-1),'restore:sidecar');
 const fail=harness({cancelSidecar:true}),partial=await fail.ops.restoreLocal(archive,fail.selection,fail.active,false,unresolved);
 assert.equal(partial.readingStatus,'applied');assert.equal(partial.complete,false);assert.equal(partial.unresolvedFailed,true);
});

test('explicit local unresolved conflicts remain partial without preventing independent portable domains',async()=>{
 const h=harness({sidecarConflicts:2});const unresolved={records:[{legacyIdentity:'fixture'}]};
 const result=await h.ops.restoreLocal(archive,h.selection,h.active,false,unresolved);
 assert.equal(result.complete,true);assert.equal(result.unresolvedChanges,1);assert.equal(result.unresolvedConflicts,2);assert.equal(result.unresolvedFailed,false);
});
test('local composite reports conflicts across independent extras but completes other domains; strict provider remains unchanged',async()=>{
 const h=harness({domainConflicts:2});Object.assign(h.selection,{preferences:true,listening:true,systemVoices:true,toc:true,shelfSort:true});
 const pre=await h.ops.preview(archive,h.selection,h.active,true);assert.equal(pre.listening.conflicts,2);assert.equal(pre.systemVoiceConflicts,2);assert.equal(pre.tocConflicts,2);assert.equal(pre.shelfSortConflicts,2);
 const result=await h.ops.restoreLocal(archive,h.selection,h.active,true);assert.equal(result.complete,true);assert.equal(result.systemVoiceConflicts,2);assert.equal(result.tocConflicts,2);assert.equal(result.shelfSortConflicts,2);assert.equal(result.listening.conflicts,2);
 const strict=await h.ops.preview(archive,h.selection,h.active);assert.equal(strict.systemVoiceConflicts,0);
 const technical=harness({fail:'preview:toc'});Object.assign(technical.selection,{toc:true});await assert.rejects(technical.ops.preview(archive,technical.selection,technical.active,true),/local-preview-toc/);
});
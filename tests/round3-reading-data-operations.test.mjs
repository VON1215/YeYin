import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
function harness(){
 const events=[],Speech={activeBookId:'',playing:false,pausing:false};let huawei=false,dav=false;
 const domain=n=>class{domain=n};
 const context={Speech,ReadingDataOrganizationV2:domain('organization'),ReadingDataReplacementV2:domain('rules'),ReadingDataPreferencesV2:domain('preferences'),
 ProgressAutoProvider:{exclusive:async f=>f(),huaweiConfigured:async()=>huawei,webDavConfigured:async()=>dav},
 ReadingDataArchiveService:{async snapshot(a,g){assert.ok(g());events.push(a.map(x=>x.domain));return 'snapshot'},async preview(a,domains,p,g){assert.ok(g());events.push('preview')},async restore(a,domains,p,g){if(!g())throw Error('busy');events.push(['restore',p]);return{complete:true}}}};
 const raw=readFileSync(new URL('../entry/src/main/ets/service/ReadingDataOperations.ets',import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
 vm.createContext(context);vm.runInContext(stripTypeScriptTypes(raw)+';globalThis.ops=ReadingDataOperations;',context);
 return{ops:context.ops,events,Speech,huawei:v=>huawei=v,dav:v=>dav=v};
}
test('one concrete adapter per mandatory domain for every portable operation',async()=>{
 const h=harness();assert.equal(await h.ops.snapshot(()=>true),'snapshot');assert.deepEqual(Array.from(h.events[0]),['organization','rules','preferences']);
 await h.ops.restoreLocal({},false,()=>true);assert.deepEqual(h.events.at(-1),['restore',false]);
});
test('local imports fail closed under any automatic grant or active audio session',async()=>{
 const h=harness();h.huawei(true);await assert.rejects(h.ops.restoreLocal({},true,()=>true),/Disable/);
 h.huawei(false);h.dav(true);await assert.rejects(h.ops.restoreLocal({},true,()=>true),/Disable/);
 h.dav(false);h.Speech.activeBookId='fixture';await assert.rejects(h.ops.restoreLocal({},true,()=>true),/busy/);
 assert.deepEqual(h.events,[]);
});
test('default local UI provides one complete format pair and compatible decoder; auto sends require new exact target confirmation',()=>{
 const local=readFileSync(new URL('../entry/src/main/ets/pages/DataStorage.ets',import.meta.url),'utf8');
 const dav=readFileSync(new URL('../entry/src/main/ets/pages/WebDavSettings.ets',import.meta.url),'utf8');
 for(const id of ['readingCompositeV3Export','readingCompositeV3Import'])assert.ok(local.includes(id));
 for(const id of ['readingDataLegacyDisclosure','readingDataV2Export','readingDataV2Import','readingBackupExport','readingBackupImport'])assert.ok(!local.includes(id));
 assert.match(local,/LocalReadingDataFileV4\.readFile\(uris\[0\]\)/);assert.doesNotMatch(local,/decoded\.legacyVersion\?/);const decoder=readFileSync(new URL('../entry/src/main/ets/model/LocalReadingDataV4.ts',import.meta.url),'utf8');assert.match(decoder,/decodeReadingDataCompositeV3\(raw\)/);
 for(const id of ['webDavReadingDataUpload','webDavReadingDataDownload','webDavAutoReadingData','webDavAutoProgress','webDavLegacyDisclosure'])assert.ok(!dav.includes(id));
 const enable=dav.slice(dav.indexOf('private async changeFullAuto'),dav.indexOf('private async uploadComplete'));
 assert.match(enable,/showDialog\([\s\S]*config\.destination[\s\S]*answer\.index !== 1[\s\S]*setReadingDataAutoConsent\(true,config\.destination,config\.key\)/);
 const upload=dav.slice(dav.indexOf('private async uploadComplete'),dav.indexOf('private async downloadComplete'));
 assert.match(upload,/first\.index !== 1[\s\S]*prepareReadingDataUpload\([\s\S]*second\.index !== 1[\s\S]*commitReadingDataUpload/);
 assert.match(local,/ReadingDataArchiveFile\.readFile[\s\S]*ReadingDataOperations\.preview[\s\S]*answer\.index !== 1[\s\S]*ReadingDataOperations\.restoreLocal/);
});

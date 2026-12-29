import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {DEFAULT_LOCAL_BACKUP_DIRECTORY,backupDefaultLocationLabel,backupPickerPathError} from '../entry/src/main/ets/model/LocalBackupLocation.ts';
const service=fs.readFileSync(new URL('../entry/src/main/ets/service/LocalBackupLocationPicker.ets',import.meta.url),'utf8').replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
function fixture(results){
 const calls=[];
 class DocumentViewPicker{
   async save(opts){
     calls.push({hint:opts.defaultFilePathUri,names:[...opts.newFileNames],suffix:[...opts.fileSuffixChoices]});
     const result=results.shift();if(result instanceof Error)throw result;return result;
   }
 }
 const api=vm.runInNewContext(stripTypeScriptTypes(service)+'\nLocalBackupLocationPicker',{picker:{DocumentViewPicker,DocumentPickerMode:{DEFAULT:0,DOWNLOAD:1}},canIUse:()=>false,DEFAULT_LOCAL_BACKUP_DIRECTORY,backupPickerPathError});
 return {api,calls};
}
const options=()=>({newFileNames:['backup.json'],fileSuffixChoices:['JSON|.json']});
test('fixed Huawei document URI hint and display label use the requested backup directory',()=>{
 assert.equal(decodeURIComponent(DEFAULT_LOCAL_BACKUP_DIRECTORY),'file://docs/storage/Users/currentUser/Download/阅听/备份');
 assert.equal(backupDefaultLocationLabel('zh-Hans'),'我的手机 / Download / 阅听 / 备份');
 assert.equal(backupDefaultLocationLabel('en'),'My phone / Download / 阅听 / 备份');
});
test('each save suggests the same default but accepts the user-chosen destination and filename',async()=>{
 const moved=['file://docs/storage/Users/currentUser/Documents/custom-name.json'];
 const h=fixture([moved,[]]);const provided=options();
 assert.deepEqual(await h.api.save({},provided,()=>true),moved);
 assert.deepEqual(await h.api.save({},provided,()=>true),[]);
 assert.equal(h.calls.length,2);
 for(const c of h.calls){assert.equal(c.hint,DEFAULT_LOCAL_BACKUP_DIRECTORY);assert.deepEqual(c.names,['backup.json']);assert.deepEqual(c.suffix,['JSON|.json']);}
});
test('only path failure retries once through normal picker; cancel and unrelated error never reopen',async()=>{
 const err=Object.assign(new Error('path missing'),{code:13900002});
 const h=fixture([err,[]]);assert.deepEqual(await h.api.save({},options(),()=>true),[]);
 assert.deepEqual(h.calls.map(c=>c.hint),[DEFAULT_LOCAL_BACKUP_DIRECTORY,undefined]);
 const unrelated=fixture([Object.assign(new Error('unknown'),{code:999}),[]]);
 await assert.rejects(unrelated.api.save({},options(),()=>true));assert.equal(unrelated.calls.length,1);
 const canceled=fixture([[]]);assert.deepEqual(await canceled.api.save({},options(),()=>true),[]);assert.equal(canceled.calls.length,1);
 const inactive=fixture([[]]);assert.equal((await inactive.api.save({},options(),()=>false)).length,0);assert.equal(inactive.calls.length,0);
});
test('unified importer stays unchanged; export writes only the system picker result',()=>{
 const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/DataStorage.ets',import.meta.url),'utf8');
 const exportBody=source.slice(source.indexOf('private async exportCompositeV3'),source.indexOf('private duokanProgressText'));
 assert.match(exportBody,/LocalBackupLocationPicker\.save\(this\.context\(\),options,active\)/);
 assert.match(exportBody,/LocalReadingDataFileV4\.writeFile\(uris\[0\],archive,unresolved\)/);
 const importBody=source.slice(source.indexOf('private async importCompositeV3'),source.indexOf('  build() {'));
 assert.match(importBody,/new picker\.DocumentViewPicker\(this\.context\(\)\)\.select\(options\)/);
 assert.doesNotMatch(importBody,/LocalBackupLocationPicker|defaultFilePathUri/);
 assert.doesNotMatch(service,/fileShare|fs\.open|persistPermission|saveSettingsPreference|fs\.write|fs\.unlink|fs\.rename/);
});

test('app download root request is independent of DEFAULT-selected backup data and adds no broad permissions',()=>{
 assert.match(service,/request\.pickerMode = picker\.DocumentPickerMode\.DOWNLOAD/);
 assert.match(service,/options\.pickerMode = picker\.DocumentPickerMode\.DEFAULT/);
 assert.doesNotMatch(service,/request\.(newFileNames|defaultFilePathUri|fileSuffixChoices)|DownloadFileButton|fileManagerService|Environment\.getUserDownloadDir/);
 const manifest=fs.readFileSync(new URL('../entry/src/main/module.json5',import.meta.url),'utf8');
 assert.doesNotMatch(manifest,/READ_WRITE_DOWNLOAD_DIRECTORY|SYNC_ROOT_MANAGER|"type"\s*:\s*"fileManager"/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as location from '../entry/src/main/ets/model/LocalBackupLocation.ts';
const service=fs.readFileSync(new URL('../entry/src/main/ets/service/LocalBackupLocationPicker.ets',import.meta.url),'utf8').replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
const ctx={abilityInfo:{bundleName:'com.yeyin.reader'}};
const root='file://docs/storage/Users/currentUser/Download/com.yeyin.reader';
const child=root+'/%E5%A4%87%E4%BB%BD';
const path='/storage/Users/currentUser/Download/com.yeyin.reader';
const subpath=path+'/\u5907\u4efd';
const error=code=>Object.assign(new Error('synthetic error'),{code});
function fixture(download,standard,{existing='missing',rootType='directory',mkdirError,afterDownload=()=>{}}={}){
 const calls=[],stats=[],created=[];let childType=existing;
 class DocumentSaveOptions{}
 class DocumentViewPicker{async save(opts){
  calls.push({...opts});const isDownload=opts.pickerMode===1;const result=(isDownload?download:standard).shift();
  if(isDownload)afterDownload();if(result instanceof Error)throw result;return result;
 }}
 const platform={lstatSync(p){stats.push(p);const t=p===path?rootType:p===subpath?childType:'unknown';if(t==='missing')throw error(13900002);if(t==='denied')throw error(13900012);if(t==='unknown')throw Error('outside exact grant');return {isDirectory:()=>t==='directory',isSymbolicLink:()=>t==='link'};},mkdirSync(p){if(p!==subpath)throw Error('outside exact grant');created.push(p);if(mkdirError)throw mkdirError;childType='directory';}};
 const api=vm.runInNewContext(stripTypeScriptTypes(service)+'\nLocalBackupLocationPicker',{picker:{DocumentViewPicker,DocumentSaveOptions,DocumentPickerMode:{DEFAULT:0,DOWNLOAD:1}},fileUri:{FileUri:class{constructor(u){if(u!==root)throw Error('invalid URI');this.path=path;}}},fs:platform,...location,canIUse:()=>true});
 return {api,calls,stats,created};
}
function options(){return {newFileNames:['fixture.json'],fileSuffixChoices:['JSON|.json']};}
test('official app DOWNLOAD root, directory create only inside checked package, then DEFAULT user-selected result',async()=>{
 const picked=['file://docs/storage/Users/currentUser/Documents/renamed.json'];const h=fixture([[root+'/']],[picked]);
 assert.deepEqual(await h.api.save(ctx,options(),()=>true),picked);
 assert.deepEqual(h.created,[subpath]);assert.deepEqual(h.stats,[path,subpath,subpath]);
 assert.deepEqual(h.calls,[{pickerMode:1},{pickerMode:0,newFileNames:['fixture.json'],fileSuffixChoices:['JSON|.json'],defaultFilePathUri:child}]);
});
test('existing child directory reused; collision file/symbolic link/denied access never modified',async()=>{
 for(const type of ['directory','file','link','denied']){
  const h=fixture([[root]],[[]],{existing:type});await h.api.save(ctx,options(),()=>true);
  assert.deepEqual(h.created,[]);assert.equal(h.calls[1].defaultFilePathUri,type==='directory'?child:location.DEFAULT_LOCAL_BACKUP_DIRECTORY);
 }
});
test('unexpected URI, malicious paths, wrong root type or multiple roots only use ordinary DEFAULT fallback',async()=>{
 for(const result of [[],[root,root],[root+'/extra'],[root+'?query=x'],[root+'#fragment'],[root.replace('com.yeyin.reader','com.other.app')],[root.replace('com.yeyin.reader','com.yueting.reader')],[root.replace('com.yeyin.reader','%2e%2e/other')],[root.replace('docs','else')],error(13900012)]){
  const h=fixture([result],[[]]);await h.api.save(ctx,options(),()=>true);assert.deepEqual(h.stats,[]);assert.deepEqual(h.created,[]);assert.equal(h.calls[1].defaultFilePathUri,location.DEFAULT_LOCAL_BACKUP_DIRECTORY);
 }
 for(const rootType of ['link','file','denied']){
  const h=fixture([[root]],[[]],{rootType});await h.api.save(ctx,options(),()=>true);assert.deepEqual(h.stats,[path]);assert.deepEqual(h.created,[]);
 }
});
test('directory permission failure and picker hint failure fall back without overwriting; only known path errors retry',async()=>{
 const mkdir=fixture([[root]],[[]],{mkdirError:error(13900012)});await mkdir.api.save(ctx,options(),()=>true);assert.equal(mkdir.calls[1].defaultFilePathUri,location.DEFAULT_LOCAL_BACKUP_DIRECTORY);
 const h=fixture([[root]],[error(13900002),error(13900012),[]]);await h.api.save(ctx,options(),()=>true);assert.deepEqual(h.calls.map(c=>c.defaultFilePathUri),[undefined,child,location.DEFAULT_LOCAL_BACKUP_DIRECTORY,undefined]);
 const unrelated=fixture([[root]],[error(999)]);await assert.rejects(unrelated.api.save(ctx,options(),()=>true));assert.equal(unrelated.calls.length,2);
});
test('cancel and lifecycle invalidation never reopen or write into any directory',async()=>{
 const cancel=fixture([[root]],[[]]);assert.deepEqual(await cancel.api.save(ctx,options(),()=>true),[]);assert.equal(cancel.calls.length,2);
 let active=true;const stale=fixture([[root]],[[]],{afterDownload:()=>active=false});assert.equal((await stale.api.save(ctx,options(),()=>active)).length,0);assert.equal(stale.calls.length,1);assert.deepEqual(stale.created,[]);
 const inactive=fixture([],[]);assert.equal((await inactive.api.save(ctx,options(),()=>false)).length,0);assert.deepEqual(inactive.calls,[]);
});

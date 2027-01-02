import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const library=fs.readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
const index=fs.readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
const parent='file://docs/storage/Users/currentUser/Books';
const target=parent+'/original.txt';
const path='/storage/Users/currentUser/Books/original.txt';
const book={id:'original-book-hash',uri:target,folderUri:'',format:'txt',fingerprint:'10:100'};
function extract(src,name){const m=src.match(new RegExp('^  (?:private )?(?:static )?async '+name+'\\(([^\\n]*?)\\): Promise<boolean> \\{','m'));assert.ok(m,name);let pos=m.index+m[0].length,depth=1,end=pos;for(;end<src.length;end++){if(src[end]==='{')depth++;if(src[end]==='}'&&--depth===0)break;}return src.slice(m.index,end+1);}
class FileUri {
 constructor(uri){this.uri=uri;this.path=uri.replace('file://docs','');}
 isRemoteUri(){return this.uri.includes('remote=1');}
 getFullDirectoryUri(){return this.uri.slice(0,this.uri.lastIndexOf('/'));}
 equalsTo(other){return this.uri===other.uri;}
}
function fixture({persistedWrite=false,legacyPermission=false,missingPath=false}={}){
 let current={...book},granted=legacyPermission,identity=book.id,fingerprint=book.fingerprint,ino=123n,symlink=false,denied=false;const requests=[],activated=[],unlinks=[],persisted=[];
 const stat=()=>({ino,size:10,mtime:100,mtimeNs:100000000000n,isFile:()=>!symlink,isSymbolicLink:()=>symlink});
 const context={fileUri:{FileUri},fileShare:{OperationMode:{READ_MODE:1,WRITE_MODE:2,DELETE_MODE:8},async checkPersistentPermission(){return [persistedWrite]},async activatePermission(p){activated.push(p);if(persistedWrite&&p[0].uri===parent&&p[0].operationMode===2){granted=true;return;}throw Error('not persisted')},async persistPermission(p){persisted.push(p);throw Error('invalid persistence')}},
 BookTasks:{async identity(){return identity},async info(){return fingerprint}},
 fs:{OpenMode:{READ_ONLY:0,NOFOLLOW:1},openSync:()=>({fd:17,path}),statSync:()=>stat(),lstatSync:()=>{if(missingPath&&!granted)throw Object.assign(Error("masked path missing"),{code:13900002});return stat()},closeSync(){},async unlink(t){if(t!==path)throw Object.assign(Error('not sandbox path'),{code:13900020});if(!granted||denied)throw Object.assign(Error('permission'),{code:13900012});unlinks.push(t);}}};
 vm.createContext(context);vm.runInContext(stripTypeScriptTypes('class Library{'+extract(library,'deleteLocalBookFile')+'};globalThis.Lib=Library;'),context);
 const lib=context.Lib;lib.find=async()=>({...current});lib.prepare=async()=>({...current});
 return {lib,requests,activated,unlinks,persisted,request:async p=>{requests.push(p);granted=true;return true},changeUri(){current.uri=parent+'/different.txt'},changeIdentity(){identity='different'},changeFingerprint(){fingerprint='12:110'},symlink(){symlink=true},denyUnlink(){denied=true}};
}
test('direct local file deletion must not elevate missing permissions or launch Picker',async()=>{
 const f=fixture();assert.equal(await f.lib.deleteLocalBookFile(book),false);
 assert.deepEqual(f.requests,[]);assert.deepEqual(f.unlinks,[]);assert.deepEqual(f.persisted,[]);
 assert.doesNotMatch(extract(library,'deleteLocalBookFile'),/authorizeTarget|DocumentViewPicker|persistPermission\(/);
});
test('already-authorized source or existing parent write activation uses no Picker',async()=>{
 for(const options of [{legacyPermission:true},{persistedWrite:true}]){
  const f=fixture(options);assert.equal(await f.lib.deleteLocalBookFile(book),true);
  assert.deepEqual(f.requests,[]);assert.deepEqual(f.unlinks,[path]);assert.equal(f.persisted.length,0);
  if(options.persistedWrite)assert.equal(f.activated.length,1);
 }
});
test('source replacement, changed bytes, symlink, masked path, and denied unlink never delete',async()=>{
 for(const variant of ['changedUri','changedContent','symlink','denied','missingPath']){
  const f=fixture(variant==='missingPath'?{missingPath:true}:{legacyPermission:true});
  if(variant==='changedUri')f.changeUri();
  if(variant==='changedContent')f.changeIdentity();
  if(variant==='symlink')f.symlink();
  if(variant==='denied')f.denyUnlink();
  assert.equal(await f.lib.deleteLocalBookFile(book),false,variant);
  assert.deepEqual(f.unlinks,[],variant);assert.equal(f.persisted.length,0,variant);
 }
});
test('shelf confirmation never launches deletion Picker and retains failed books',()=>{
 const confirm=index.slice(index.indexOf('  private async confirmDelete()'),index.indexOf('  private async forgetGroups('));
 assert.doesNotMatch(index,/authorizeLocalDeleteFiles|deleteFileGrants|deleteAuthorizationAttempted/);
 assert.match(confirm,/Library\.deleteLocalBookFile\(book\)/);
 assert.doesNotMatch(confirm,/Picker|请选择要删除的原书/);
 assert.match(confirm,/if \(!deleted\) \{[\s\S]*?failedIds\.push\(book\.id\);[\s\S]*?continue;[\s\S]*?await Library\.remove\(book, clearReadingData\)/);
 assert.match(confirm,/系统.*删除权限/);
});

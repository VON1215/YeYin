import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
function harness({accepted=true,late=false}={}){
 const source=read('service/ComicImageSave.ets').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export /gm,'').replace('@Concurrent','');
 const staged='/fixture/comic/'+'a'.repeat(64)+'/.page-temp-12345678-1234-4234-8234-123456789abc/page',events=[];let visible=true,alive=true;
 const c={setInterval,clearInterval,ComicZipIndex:class{},ImageSaveSource:class{},
  stageComicZipPage:async(uri,index,entry,root,fd,active)=>{assert.equal(uri,'original');assert.equal(index.fingerprint,'100:1');assert.equal(index.directoryStart,99);assert.equal(entry.crc,77);assert.equal(fd,-1);assert(active());events.push('stage');return {transferPath(){events.push('transfer');return staged;},close(){events.push('closed');}}},
  releaseComicSaveStage(root,path){assert.equal(path,staged);events.push('cleanup');},
  ImageLocalSave:{async save(_ctx,source,active){assert.equal(source.path,staged);assert(source.name.endsWith('3\u9875'));events.push('file');visible=false;assert(active(),'picker background must not cancel same owner');return accepted;},async saveGallery(_ctx,source,active){assert.equal(source.path,staged);assert(source.name.endsWith('3\u9875'));events.push('gallery');visible=false;assert(active(),'gallery authorization must not cancel same owner');return accepted;}},
  taskpool:{Task:class{constructor(fn,...args){this.fn=fn;this.args=args}static isCanceled(){return false}},cancel(){events.push('cancel')},execute:async t=>{if(late){return await new Promise((resolve,reject)=>setTimeout(()=>reject({data:{result:staged}}),90));}return await t.fn(...t.args);}}
 };vm.runInNewContext(stripTypeScriptTypes(source+'\nglobalThis.C=ComicImageSave;'),c);
 return {events,inactive:()=>{alive=false},hidden:()=>{visible=false},run:(gallery=true)=>c.C.save({},'original','100:1',99,{crc:77},'/fixture/comic/'+'a'.repeat(64),2,()=>alive,()=>visible,gallery)};
}
test('user-selected original save uses exactly one verified stage and cleans up after success or picker cancellation',async()=>{
 for(const accepted of [true,false]){for(const gallery of [true,false]){const h=harness({accepted});assert.equal(await h.run(gallery),accepted);assert.deepEqual(h.events,['stage','transfer',gallery?'gallery':'file','cleanup']);}}
 const inactive=harness();inactive.inactive();assert.equal(await inactive.run(),false);assert.deepEqual(inactive.events,[]);
 const hidden=harness();hidden.hidden();assert.equal(await hidden.run(),false);assert.deepEqual(hidden.events,[]);
});
test('obsolete/late TaskPool result is cleaned without opening the picker',async()=>{const h=harness({late:true});const promise=h.run();h.inactive();assert.equal(await promise,false);assert.deepEqual(h.events,['cancel','cleanup']);});
test('native context menu belongs only to actual visible comic image and uses original entry not current center pixels',()=>{
 const view=read('components/ComicFixedPageView.ets');assert.match(view,/if\(this\.pixels\)\{Image\(this\.pixels\)[\s\S]*?bindContextMenu\(this\.imageSaveMenu\(\),ResponseType\.LongPress/);
 assert.match(view,/onClick\(\(\)=>this\.onSave\(this\.index,true\)\)/);assert.match(view,/onClick\(\(\)=>this\.onSave\(this\.index,false\)\)/);assert(view.indexOf('保存到图库')<view.indexOf('保存到文件'));assert.match(view,/book\.chapters\[index\]\.comicEntry/);
 assert.match(view,/ComicImageSave\.save\(ctx,book\.uri,book\.fingerprint,book\.comicDirectoryStart,entry,book\.cache,index/);
 assert.match(view,/TapGesture\(\{count:2,fingers:1\}\)/);assert.match(view,/TapGesture\(\{count:1,fingers:1\}\)/);assert.match(view,/PanGesture\(\{direction:PanDirection\.Horizontal/);
 assert.match(view,/if\(this\.imageMenuOpen\)\{this\.chromeTap\.cancel\(\);this\.cancelDrag\(\);return;\}/);
});

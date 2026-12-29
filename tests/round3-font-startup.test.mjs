import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import * as fonts from '../entry/src/main/ets/model/ReaderTypography.ts';
const code=readFileSync(new URL('../entry/src/main/ets/service/ReaderFontStore.ets',import.meta.url),'utf8').replace(/^import[\s\S]*?;\r?\n/gm,'').replace(/^export /gm,'')+'\nglobalThis.store=ReaderFontStore;';
function setup() {
 const events=[],files=new Map(),registered=new Set(),symlinks=new Set();
 const root='/fixture';
 const downloaded=fonts.DOWNLOAD_READER_FONTS[0];
 const downloadPath=root+'/'+fonts.DOWNLOADED_READER_FONT_DIR+'/'+fonts.downloadFontFileName(downloaded.key);
 files.set(downloadPath,downloaded.size);
 const external=[1,2,3,4,5].map(n=>{const family='JYExtFont'+n,fileName=family+'.ttf';return{family,fileName,key:fonts.externalFontKey(family),label:'Test '+n,size:2048,sourceName:fileName};});
 for(const font of external)files.set(root+'/'+fonts.IMPORTED_READER_FONT_DIR+'/'+font.fileName,font.size);
 const c={...fonts,ArrayBuffer,Uint8Array,fs:{
  lstatSync(path){events.push(['lstat',path]);if(!files.has(path))throw Error('missing');return{size:files.get(path),isFile:()=>true,isSymbolicLink:()=>symlinks.has(path)};},
  accessSync(path){events.push(['access',path]);return files.has(path);},
  openSync(path){events.push(['open',path]);return{fd:1};},closeSync(){},
  readSync(_fd,buffer){new Uint8Array(buffer).set([0,1,0,0]);return 4;},
  unlinkSync(){},
  OpenMode:{READ_ONLY:0},
 },Library:{async setting(){events.push(['registry']);return JSON.stringify(external);}},
 SystemFontCatalog:{
   systemOption:()=>({key:'system',family:''}),downloadOption:(f,installed,registered=installed)=>({...f,installed,registered}),
   isRegistered:family=>registered.has(family),
   registerFont(_ui,family){if(!registered.has(family)){events.push(['register',family]);registered.add(family);}return true;},
 },
 setTimeout(resolve,ms){events.push(['settle',ms]);resolve();}};
 vm.runInNewContext(stripTypeScriptTypes(code),c);
 return{store:c.store,root,downloaded,downloadPath,external,files,events,registered,symlinks};
}
test('system startup performs no file, registry, registration or timeout work',async()=>{
 const h=setup();const options=await h.store.restoreSelected({},h.root,'');
 assert.equal(options.length,1);assert.equal(options[0].family,'');assert.equal(h.events.length,0);
});
test('selected installed download touches only its own file and missing stays unavailable',async()=>{
 const h=setup();let options=await h.store.restoreSelected({},h.root,h.downloaded.family);
 assert.equal(options.length,2);assert.equal(options[1].installed,true);
 assert.equal(h.events.filter(e=>e[0]==='lstat').length,1);
 assert.deepEqual(h.events.filter(e=>e[0]==='register').map(e=>e[1]),[h.downloaded.family]);
 assert.ok(!h.events.some(e=>e[0]==='registry'||e[0]==='settle'));
 h.files.delete(h.downloadPath);h.events.length=0;
 options=await h.store.restoreSelected({},h.root,h.downloaded.family);
 assert.equal(options[1].installed,false);assert.ok(!h.events.some(e=>e[0]==='register'));
});
test('selected imported font registers only that alias and has no 40ms per-font wait',async()=>{
 const h=setup(),selected=h.external[2].family;
 let options=await h.store.restoreSelected({},h.root,selected);
 assert.equal(options.length,2);assert.equal(options[1].family,selected);
 assert.deepEqual(h.events.filter(e=>e[0]==='register').map(e=>e[1]),[selected]);
 assert.ok(!h.events.some(e=>e[0]==='settle'));
 h.files.delete(h.root+'/'+fonts.IMPORTED_READER_FONT_DIR+'/'+h.external[2].fileName);
 options=await h.store.restoreSelected({},h.root,selected);assert.equal(options.length,1);
});
test('complete metadata directory always has zero registrations or waits, before and after selection',async()=>{
 const h=setup();
 let options=await h.store.listOptions(h.root);
 assert.equal(options.length,11);
 assert.equal(options.find(o=>o.family===h.downloaded.family).installed,true);
 assert.equal(options.find(o=>o.family===h.downloaded.family).registered,false);
 for(const f of h.external){assert.equal(options.find(o=>o.family===f.family).registered,false);}
 assert.ok(!h.events.some(e=>e[0]==='register'||e[0]==='settle'));
 const selected=h.external[2].family;
 await h.store.restoreSelected({},h.root,selected);
 h.events.length=0;options=await h.store.listOptions(h.root);
 assert.equal(options.find(o=>o.family===selected).registered,true);
 assert.equal(options.find(o=>o.family===h.external[0].family).registered,false);
 assert.ok(!h.events.some(e=>e[0]==='register'||e[0]==='settle'));
});
test('previous registration never bypasses missing, wrong-size or linked file checks',async()=>{
 const h=setup(),font=h.external[0],path=h.root+'/'+fonts.IMPORTED_READER_FONT_DIR+'/'+font.fileName;
 await h.store.restoreSelected({},h.root,font.family);
 h.events.length=0;h.files.set(path,font.size+1);
 assert.equal((await h.store.restoreSelected({},h.root,font.family)).length,1);
 h.files.set(path,font.size);h.symlinks.add(path);
 assert.equal((await h.store.restoreSelected({},h.root,font.family)).length,1);
 assert.ok(!h.events.some(e=>e[0]==='register'||e[0]==='settle'));
});
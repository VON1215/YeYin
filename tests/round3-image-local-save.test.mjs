import { readUiContractSource } from './ui-contract-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {imageSaveSuffix,imageSaveName,imageSavePrivatePath} from '../entry/src/main/ets/model/ImageSaveName.ts';
const read=p=>readUiContractSource(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const png=Uint8Array.from([137,80,78,71,13,10,26,10,1,2,3,4,5,6,7,8,9,10]);
function fixture({uris=['file://docs/new.png'],existing=0,change=false,writeFail=false,cancelAfter=false,gallery=false,formats=['png','jpg','webp','gif'],name='../../original.jpg',declineBefore=false}={}){
 const calls=[],files=new Map(),head=png;let serial=0,opens=0,active=true;
 const source='/private/cache/stage/page';let destSize=existing;
 const api={
  OpenMode:{READ_ONLY:1,CREATE:2,WRITE_ONLY:4},
  open:async(path,mode)=>{calls.push(['open',path,mode]);const file={fd:++serial,path};files.set(file.fd,file);if(path===source)opens++;return file;},
  stat:async(fd)=>{const file=files.get(fd);return {size:file.path===source?head.length:destSize,mtime:change&&opens>1?8:7,ino:file.path===source?1:2,isFile:()=>true};},
  read:async(fd,buffer)=>{new Uint8Array(buffer).set(head.subarray(0,buffer.byteLength));return buffer.byteLength;},
  close:async(file)=>{calls.push(['close',file.fd]);files.delete(file.fd);},
  copyFile:async(src,dest)=>{calls.push(['copy',src,dest]);destSize=head.length;if(cancelAfter)active=false;if(writeFail)throw Error('copy');},
  fsync:async()=>calls.push(['sync']),
  truncate:async(fd,size)=>{calls.push(['truncate',size]);destSize=size;}
 };
 const picker={DocumentSaveOptions:class{},DocumentPickerMode:{DEFAULT:0},DocumentViewPicker:class{async save(options){calls.push(['picker',options]);return uris;}}};
 const photoAccessHelper={PhotoType:{IMAGE:1},getPhotoAccessHelper:()=>({
   async getSupportedPhotoFormats(){calls.push(['formats']);return formats;},
   async showAssetsCreationDialog(sources,configs){calls.push(['gallery',sources,configs]);if(declineBefore)active=false;return uris;},
   async release(){calls.push(['gallery-release']);}
 })};
 const fileUri={getUriFromPath:path=>{calls.push(['uri',path]);return 'file://private'+path;}};
 const raw=read('service/ImageLocalSave.ets').replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
 const ctx=vm.createContext({fs:api,picker,photoAccessHelper,fileUri,deviceInfo:{sdkApiVersion:26},canIUse:()=>true,imageSaveName,imageSavePrivatePath,imageSaveSuffix});
 vm.runInContext(stripTypeScriptTypes(raw)+';globalThis.Save=ImageLocalSave;',ctx);
 const save=()=>ctx.Save[gallery?'saveGallery':'save']({filesDir:'/private/files',cacheDir:'/private/cache'},{path:source,name},()=>active);
 return {save,calls,size:()=>destSize,files};
}
test('image names use actual encoded MIME, safe filename and private app source containment',()=>{
 assert.equal(imageSaveSuffix(png),'.png');assert.equal(imageSaveSuffix(new Uint8Array([0xff,0xd8,0xff])),'.jpg');
 assert.equal(imageSaveSuffix(new TextEncoder().encode('GIF89a')),'.gif');
 assert.equal(imageSaveSuffix(new TextEncoder().encode('RIFFxxxxWEBP')),'.webp');assert.equal(imageSaveSuffix(new TextEncoder().encode('text')),'');
 assert.equal(imageSaveName('evil/path\\book?.jpg','.png'),'book_.png');assert.equal(imageSaveName('chapter.jpeg','.jpg'),'chapter.jpeg');
 assert.equal(imageSaveName('...','.png'),'图片.png');assert.equal(imageSavePrivatePath('/private/cache/stage/page','/private/files','/private/cache'),true);
 assert.equal(imageSavePrivatePath('/private/cache/../other','/private/files','/private/cache'),false);
});
test('native picker returns grant before original-byte FD copy; source reopened at byte zero and every FD closes',async()=>{
 const f=fixture();assert.equal(await f.save(),true);assert.equal(f.size(),png.length);assert.equal(f.files.size,0);
 const picker=f.calls.find(x=>x[0]==='picker');assert.deepEqual(Array.from(picker[1].newFileNames),['original.png']);assert.equal(picker[1].autoCreateEmptyFile,false);
 const open=f.calls.filter(x=>x[0]==='open');assert.equal(open.length,3);
 assert.ok(f.calls.findIndex(x=>x[0]==='picker')<f.calls.findIndex(x=>x[0]==='copy'));
 assert.equal(f.calls.some(x=>x[0]==='truncate'),false);
});
test('cancel never opens destination; collisions and source races fail closed; failed copy only clears own empty output',async()=>{
 let f=fixture({uris:[]});assert.equal(await f.save(),false);assert.equal(f.calls.filter(x=>x[0]==='open').length,1);
 f=fixture({existing:7});await assert.rejects(f.save());assert.equal(f.size(),7);assert.equal(f.calls.some(x=>x[0]==='truncate'||x[0]==='copy'),false);
 f=fixture({change:true});await assert.rejects(f.save());assert.equal(f.calls.some(x=>x[0]==='copy'),false);
 f=fixture({writeFail:true});await assert.rejects(f.save());assert.equal(f.size(),0);assert.equal(f.files.size,0);
 f=fixture({cancelAfter:true});assert.equal(await f.save(),false);assert.equal(f.size(),0);assert.equal(f.files.size,0);
});
test('actual inline image and zoom surface each expose native long-press save menu, no change to double tap',()=>{
 const r=read('pages/Reader.ets'),v=read('components/InlineImagePreview.ets');
 assert.match(r,/bindContextMenu\(this.inlineImageMenu\(block\),ResponseType.LongPress\)/);
 assert.match(r,/MenuItem\(\{content:'保存到图库'\}\)[\s\S]*?saveInlineImage\(block.imageSrc,true\)[\s\S]*?MenuItem\(\{content:'保存到文件'\}\)[\s\S]*?saveInlineImage\(block.imageSrc,false\)/);
 assert.match(v,/bindContextMenu\(this.imageSaveMenu\(\),ResponseType.LongPress\)/);
 assert.match(v,/TapGesture\(\{count:2,fingers:1\}\)/);
 assert.match(r,/ImageLocalSave.saveGallery\(this.context\(\),source,active\):await ImageLocalSave.save\(this.context\(\),source,active\)/);
 assert.match(v,/MenuItem\(\{content:'保存到图库'\}\)[\s\S]*?onSave\(true\)[\s\S]*?MenuItem\(\{content:'保存到文件'\}\)[\s\S]*?onSave\(false\)/);
});

test('Gallery obtains system authorization for a single native URI, checks supported MIME, no directory picker or gallery-wide permission',async()=>{
 const uri='file://media/Photo/1/IMG_1234/original.png';
 const f=fixture({gallery:true,uris:[uri],name:"[a]'{b}.jpg"});
 assert.equal(await f.save(),true);assert.equal(f.size(),png.length);assert.equal(f.files.size,0);
 const grant=f.calls.find(x=>x[0]==='gallery');assert.equal(grant[1][0],'file://private/private/cache/stage/page');
 assert.deepEqual(JSON.parse(JSON.stringify(grant[2])),[{title:'_a___b_',fileNameExtension:'png',photoType:1}]);
 assert.ok(f.calls.findIndex(x=>x[0]==='gallery')<f.calls.findIndex(x=>x[0]==='copy'));
 assert.equal(f.calls.some(x=>x[0]==='picker'),false);assert.equal(f.calls.at(-1)[0],'gallery-release');
 const unsupported=fixture({gallery:true,uris:[uri],formats:['jpg']});
 await assert.rejects(unsupported.save());assert.equal(unsupported.calls.some(x=>x[0]==='gallery'||x[0]==='picker'||x[0]==='copy'),false);
 const cancelled=fixture({gallery:true,uris:[]});
 assert.equal(await cancelled.save(),false);assert.equal(cancelled.calls.some(x=>x[0]==='copy'||x[0]==='picker'),false);assert.equal(cancelled.files.size,0);
 const closed=fixture({gallery:true,uris:[uri],declineBefore:true});
 assert.equal(await closed.save(),true,'after system approval finish selected save even when reader goes background');
 assert.equal(closed.size(),png.length);
 const wrongURI=fixture({gallery:true,uris:['file://docs/new.png']});await assert.rejects(wrongURI.save());assert.equal(wrongURI.calls.some(x=>x[0]==='copy'),false);
 const manifest=readUiContractSource(new URL('../entry/src/main/module.json5',import.meta.url),'utf8');
 assert.doesNotMatch(manifest,/ohos.permission.(READ|WRITE|SHORT_TERM_WRITE)_IMAGEVIDEO/);
});

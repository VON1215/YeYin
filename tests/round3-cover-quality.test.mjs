import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import * as quality from '../entry/src/main/ets/model/CoverQuality.ts';
import * as formats from '../entry/src/main/ets/model/BookFormats.ts';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
test('portrait, landscape, square, extreme strip and high-DPR thumbnail sizes retain aspect without upsampling raster',()=>{
 for(const [w,h] of [[2000,3000],[3000,2000],[4000,4000],[32000,120],[120,32000],[128,186],[4,20000]]){
  const [x,y]=quality.coverDecodeSize(w,h);
  assert(x>=1&&y>=1&&x<=quality.COVER_WIDTH&&y<=quality.COVER_HEIGHT&&x*y<=quality.COVER_PIXELS);
  assert(x<=w&&y<=h);
  // The only allowed deviation is one output pixel when rounding a very thin source.
  assert(Math.abs(x-y*w/h)<=Math.max(1,w/h));
 }
 assert.deepEqual(quality.coverDecodeSize(2000,3000),[768,1152]);
 assert.deepEqual(quality.coverDecodeSize(3000,2000),[768,512]);
 assert.deepEqual(quality.coverDecodeSize(128,186),[128,186]);
 assert.deepEqual(quality.coverDecodeSize(612,792,true),[768,993]);
 assert.throws(()=>quality.coverDecodeSize(0,100));assert.throws(()=>quality.coverDecodeSize(Infinity,200));
 assert(quality.COVER_PIXELS*4<=4*1024*1024);
});
test('current derived paths are distinct from legacy and from other source cover names',()=>{
 const root='/app/cache/'+'a'.repeat(64);
 const a=quality.coverDerivativePath(root,root+'/a.jpg'),b=quality.coverDerivativePath(root,root+'/b.jpg');
 assert.notEqual(a,b);assert(quality.currentCoverPath(a)&&quality.currentCoverPath(b));
 assert(quality.currentCoverPath(root+quality.COVER_CURRENT));assert(!quality.currentCoverPath(root+quality.COVER_LEGACY));
});
function harness(){
 let calls=[],native=0,permit=true;
 const src=read('service/CoverThumbnails.ets').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export /gm,'').replace('@Concurrent','');
 const c={...quality,...formats,Book:class{},setTimeout,util:{generateRandomUUID:()=> 'fixture'},fs:{async access(){return false}},taskpool:{Task:class{constructor(fn,...args){this.fn=fn;this.args=args}static isCanceled(){return false}},execute:async t=>{native++;return await t.fn(...t.args)}},upgradeComicCover:async b=>{calls.push(['zip',b.uri,b.fingerprint]);return permit?b.cache+quality.COVER_CURRENT:'';},PdfBookService:{async cover(uri,id,fingerprint,cache){calls.push(['pdf',uri,fingerprint]);return permit?cache+quality.COVER_CURRENT:'';}}};
 vm.runInNewContext(stripTypeScriptTypes(src+'\nglobalThis.C=CoverThumbnails;'),c);
 return{C:c.C,calls,count:()=>native,denied:()=>{permit=false}};
}
const book=(i,format='zip')=>{const id=i.toString(16).padStart(64,'0'),cache='/app/'+(format==='pdf'?'pdf/':'comic/')+id;return{id,cache,cover:cache+quality.COVER_LEGACY,uri:'file://fixture/'+i+'.'+format,format,fingerprint:'2147483648:5',folderPreview:[]}};
test('991 existing v1 comic covers: cache-only opens zero, bounded visible window upgrades only requested old covers, untouched legacy stays intact',async()=>{
 const h=harness(),books=Array.from({length:991},(_,i)=>book(i)),updates=[];
 const detach=h.C.observe(books[0],p=>updates.push(p));
 await h.C.prepare(books,16,()=>true,true);assert.equal(h.count(),0);
 await h.C.prepare(books,48,()=>true);assert.equal(h.count(),48);assert.equal(h.calls.length,48);
 assert.equal(h.C.displayPath(books[0]),books[0].cache+quality.COVER_CURRENT);assert.equal(books[0].cover,books[0].cache+quality.COVER_LEGACY);
 assert.equal(h.C.displayPath(books[48]),books[48].cover);assert.equal(updates.length,2);
 await h.C.prepare(books,48,()=>false);assert.equal(h.count(),48);detach();
});
test('original source grant denied or missing: legacy cover fallback persists; no custom path mutation or repeated retry storm',async()=>{
 const h=harness(),b=book(1,'pdf');h.denied();
 await h.C.prepare([b],1);await h.C.prepare([b],1);assert.equal(h.count(),1);assert.equal(h.C.displayPath(b),b.cover);
 const custom={...book(2),cover:'/authorized/custom.jpg'};await h.C.prepare([custom],1);assert.equal(h.count(),1);assert.equal(h.C.displayPath(custom),custom.cover);
});
test('real cover rendering uses natural aspect, existing frame size and theme fallback; no forced target ratio',()=>{
 const cover=read('components/FolderCoverImage.ets'),index=read('pages/Index.ets'),comic=read('service/ComicBook.ets');
 assert.match(cover,/autoResize\(true\).*objectFit\(this\.frameFit\(\)\)/);assert.doesNotMatch(cover,/sourceSize/);
 assert.match(index,/\.aspectRatio\(aspect\)/);assert.match(index,/FolderCoverImage\(\{book:book,coverBackground:this\.tv\(\)\.field/);
 assert.match(index,/CoverThumbnails\.prepare\(all,48,active\)/);
 assert.match(comic,/scanComicZipFd\(file.fd,active\)/);assert.match(comic,/index.fingerprint!==book.fingerprint/);
 assert.doesNotMatch(comic,/unzipFile|copyFile|extractAll/);
});

test('All real cover formats use native aspect-preserving Cover, including panorama and strip',()=>{
 const source=read('components/FolderCoverImage.ets'),match=source.match(/private frameFit\(\):ImageFit\{([^\n]+)\}/);assert(match);
 const c={isComicFormat:formats.isComicFormat,ImageFit:{Cover:'cover',Contain:'contain'}};
 const fit=vm.runInNewContext('(function(){'+match[1]+'})',c);
 for(const f of ['zip','cbz','epub','pdf','mobi','azw3','txt'])assert.equal(fit.call({book:{format:f}}),'cover');
 const frame=[170,246];for(const [w,h] of [[3000,2000],[2000,3000],[32000,120],[120,32000]]){
  const [x,y]=quality.coverDecodeSize(w,h),scale=Math.max(frame[0]/x,frame[1]/y);
  const rendered=[x*scale,y*scale];assert(rendered[0]>=frame[0]-1e-9&&rendered[1]>=frame[1]-1e-9);
  assert(Math.abs(rendered[0]/rendered[1]-x/y)<1e-9);
  const cropped=[(rendered[0]-frame[0])/2,(rendered[1]-frame[1])/2];assert(cropped[0]>=-1e-9&&cropped[1]>=-1e-9);
  assert(Math.abs(Math.min(cropped[0],cropped[1]))<1e-9);
 }
 assert.equal(quality.COVER_WIDTH,768);assert.equal(quality.COVER_HEIGHT,1152);assert.doesNotMatch(source,/sourceSize|ImageFit\.Fill/);
 const index=read('pages/Index.ets');assert.match(index,/FolderCoverImage\(\{book:book,coverBackground:this\.tv\(\)\.field,mini:true,frames:this\.rootFrames\}\)/);
 assert.match(index,/else if\(book.cover&&folderPage\)\{FolderCoverImage/);assert.match(index,/else if \(book.cover\) \{ this.shelfEpubCover\(book,!selectable\)/);
});

test('warmed real covers of every format request crop-quality sizing; wide or tall sources fall back before decoding',async()=>{
 const src=read('service/FolderCoverFrames.ets');
 const code=src.slice(src.indexOf('class FolderFrameRow')).replace('export class','class');
 const calls=[];
 const c={Set,Map,setTimeout,console:{info(){}},FRAME_BYTES:16*1024*1024,FRAME_MAX:48,isComicFormat:formats.isComicFormat,CoverThumbnails:{displayPath:b=>b.cover},
 taskpool:{Priority:{HIGH:1},Task:class{constructor(_fn,...args){this.args=args}},execute:async(t)=>{calls.push(t.args);return undefined;}},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const cache=new c.C(),books=['zip','cbz','txt','epub','pdf','mobi','azw3'].map((format,i)=>({format,cover:'cache/c'+i,cache:'cache'}));
 cache.prepare(books,200,300,()=>true);await new Promise(r=>setTimeout(r,20));
 assert.equal(calls.length,7);assert(calls.every(args=>args[4]===true));
 const decoderSource=src.slice(src.indexOf('@Concurrent'),src.indexOf('class FolderFrameRow')).replace('@Concurrent','');
 let size,decoded=[];
 const d={taskpool:{Task:{isCanceled:()=>false}},fs:{lstatSync:()=>({isFile:()=>true,isSymbolicLink:()=>false,size:100})},image:{PixelMapFormat:{RGBA_8888:1},createImageSource:()=>({getImageInfo:async()=>({size}),createPixelMap:async o=>{decoded.push(o.desiredSize);return{setTransferDetached(){}};},release:async()=>{}})}};
 vm.runInNewContext(stripTypeScriptTypes(decoderSource+';globalThis.decode=decodeFolderCoverFrame;'),d);
 for(const [width,height] of [[1152,100],[100,1152]]){size={width,height};assert.equal(await d.decode('cache/a','cache',200,300,true),undefined);}
 assert.equal(decoded.length,0);
 size={width:768,height:1152};assert(await d.decode('cache/a','cache',200,300,true));assert.deepEqual({...decoded[0]},{width:200,height:300});
 const records=read('pages/ReadingRecords.ets'),index=read('pages/Index.ets');
 assert.match(records,/FolderCoverImage\(\{book:record.book,coverBackground:this\.tv\(\)\.accentSoft,mini:true,allowUpgrade:false\}\)/);
 assert.match(index,/isDefaultTxtCover\(book.format, book.cover, book.folderUri\)\) \{ TxtCover/);
});
test('center region preserves pixels needed by every existing cover frame, bounded output and no upsampling',()=>{
 for(const [w,h] of [[3200,800],[800,3200],[120,32000],[32000,120],[2000,3000],[128,186]]){
  const r=quality.coverRegion(w,h);assert(r.x>=0&&r.y>=0&&r.x+r.width<=w&&r.y+r.height<=h);
  assert(r.outputWidth<=r.width&&r.outputHeight<=r.height&&r.outputWidth*r.outputHeight<=quality.COVER_PIXELS);
  for(const ratio of [0.5,0.69,0.714,0.73,1]){
   const neededW=Math.min(w,h*ratio),neededH=Math.min(h,w/ratio);
   assert(r.width>=Math.floor(neededW)&&r.height>=Math.floor(neededH));
  }
 }
 const wide=quality.coverRegion(3200,800);assert.deepEqual([wide.x,wide.y,wide.width,wide.height,wide.outputWidth,wide.outputHeight],[1200,0,800,800,768,768]);
 const tall=quality.coverRegion(800,3200);assert.deepEqual([tall.x,tall.y,tall.width,tall.height,tall.outputWidth,tall.outputHeight],[0,800,800,1600,576,1152]);
 assert(!quality.coverRegionNeeded(768,1152));assert(quality.generatedCoverPath('/cache','/cache'+quality.COVER_PREVIOUS));assert(!quality.currentCoverPath('/cache'+quality.COVER_PREVIOUS));
 assert.match(read('service/ComicBook.ets'),/cropAndScaleStrategy:image\.CropAndScaleStrategy\.CROP_FIRST/);
 assert.match(read('service/CoverThumbnails.ets'),/cropAndScaleStrategy:image\.CropAndScaleStrategy\.CROP_FIRST/);
});
test('existing non-extreme v2 generated cover is probed but never reopens original',async()=>{
 const src=read('service/CoverThumbnails.ets').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export /gm,'').replace('@Concurrent','');
 let reopens=0,probes=0;const h={...quality,...formats,Book:class{},setTimeout,fs:{async access(){return false},accessSync(){return true},lstatSync(){return{isFile:()=>true,isSymbolicLink:()=>false,size:100}}},
 image:{createImageSource(){probes++;return{getImageInfo:async()=>({size:{width:768,height:1152}}),getFrameCount:async()=>1,release:async()=>{}}}},upgradeComicCover:async()=>{reopens++;return''},
 taskpool:{Task:class{constructor(fn,...args){this.fn=fn;this.args=args}static isCanceled(){return false}},execute:async t=>t.fn(...t.args)}};
 vm.runInNewContext(stripTypeScriptTypes(src+'\nglobalThis.C=CoverThumbnails;'),h);const b=book(32);b.cover=b.cache+quality.COVER_PREVIOUS;
 await h.C.prepare([b],1);await h.C.prepare([b],1);assert.equal(probes,1);assert.equal(reopens,0);assert.equal(h.C.displayPath(b),b.cover);
});

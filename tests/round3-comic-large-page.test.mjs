import * as diagnostics from '../entry/src/main/ets/model/ComicNativeDiagnostics.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import z from 'node:zlib';
import {stripTypeScriptTypes} from 'node:module';
import * as zipModel from '../entry/src/main/ets/model/ComicZip.ts';
import * as formats from '../entry/src/main/ets/model/BookFormats.ts';
import {imageDimensions} from '../entry/src/main/ets/model/EpubRichText.ts';
const {comicCrc32,ComicZipIndex,indexComicZip,COMIC_ZIP_MAX_PAGE,COMIC_ZIP_INLINE_PAGE}=zipModel;
const readCode=p=>fs.readFileSync(new URL('../entry/src/main/ets/service/'+p,import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export /gm,'');
const MiB=1024*1024;
// Valid true-color PNG with actual random pixels; native image decode is separately
// exercised on device. Use low PNG deflate effort to keep a legitimate large image.
function png(width,height){
 const row=width*3+1,raw=crypto.randomBytes(row*height);
 for(let i=0;i<height;i++)raw[i*row]=0;
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=2;
 function chunk(type,data){const kind=Buffer.from(type),len=Buffer.alloc(4),crc=Buffer.alloc(4);len.writeUInt32BE(data.length);crc.writeUInt32BE(comicCrc32(Buffer.concat([kind,data])));return Buffer.concat([len,kind,data,crc]);}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',z.deflateSync(raw,{level:1})),chunk('IEND',Buffer.alloc(0))]);
}
function archive(page,method,{badCrc=false,trailing=false,declared=page.length}={}){
 const name=Buffer.from('page.png'),payload=method===8?z.deflateRawSync(page,{level:1}):page;
 const comp=trailing?Buffer.concat([payload,Buffer.from([1,2,3])]):payload,crc=(comicCrc32(page)^(badCrc?1:0))>>>0;
 const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(0x800,6);local.writeUInt16LE(method,8);local.writeUInt32LE(crc,14);local.writeUInt32LE(comp.length,18);local.writeUInt32LE(declared,22);local.writeUInt16LE(name.length,26);
 const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(0x800,8);central.writeUInt16LE(method,10);central.writeUInt32LE(crc,16);central.writeUInt32LE(comp.length,20);central.writeUInt32LE(declared,24);central.writeUInt16LE(name.length,28);
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(central.length+name.length,12);end.writeUInt32LE(local.length+name.length+comp.length,16);
 return Buffer.concat([local,name,comp,central,name,end]);
}
function harness(bytes,expectedInput,expectedOutput,{shortWrite=false,nativeMode=""}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yueting-large-comic-')),source=path.join(dir,'original.zip'),root='/fixture/comic/'+'a'.repeat(64),localRoot=path.join(dir,'cache');
 fs.writeFileSync(source,bytes);const descriptors=new Map(),position=new Map(),logs=[];let maxRead=0,maxWrite=0,writes=0,ended=0,closed=0,created=0;
 const map=p=>p==='original'?source:p.startsWith(root)?localRoot+p.slice(root.length).replaceAll('/',path.sep):(()=>{throw Error('outside temp fixture')})();
 const adapter={OpenMode:{READ_ONLY:0,READ_WRITE:2,CREATE:64},openSync(p,mode){const fd=fs.openSync(map(p),mode?'w+':'r');descriptors.set(fd,p);position.set(fd,0);return{fd,path:p}},closeSync(f){assert(descriptors.delete(f.fd));position.delete(f.fd);fs.closeSync(f.fd)},statSync(fd){const s=fs.fstatSync(fd);return{size:s.size,mtime:1,isFile:()=>true}},lstatSync:p=>fs.lstatSync(map(p)),accessSync:p=>fs.existsSync(map(p)),mkdirSync(p,recursive=false){fs.mkdirSync(map(p),{recursive})},readSync(fd,b,o){maxRead=Math.max(maxRead,o.length);position.set(fd,o.offset+o.length);return fs.readSync(fd,new Uint8Array(b),0,o.length,o.offset)},writeSync(fd,b,o){maxWrite=Math.max(maxWrite,o.length);writes++;const length=shortWrite?o.length-1:o.length;return fs.writeSync(fd,new Uint8Array(b),0,length,o.offset??0)},unlinkSync(p){fs.unlinkSync(map(p))},rmdirSync(p){fs.rmdirSync(map(p))}};
 // Real incremental raw-deflate through Node's native test binding, adapting
 // consumed/produced/remaining counts to the documented HarmonyOS ZStream shape.
 // This test adapter is not included in the application or its dependency tree.
 const zlib={ReturnStatus:{OK:0,STREAM_END:1},CompressFlushMode:{NO_FLUSH:0,FINISH:4}};
 class ComicRawInflater{
   constructor(){this.codec=z.createInflateRaw();this.totalOut=0;this.calls=0;this.pendingEnd=false;}
   step(s,output,finish){this.calls++;assert.equal(output.byteLength,512*1024);if(this.output)assert.strictEqual(output,this.output);else this.output=output;
     if(nativeMode==='stalled')return{status:-5,consumed:0,produced:0,output};
     if(this.pendingEnd){assert.equal(finish,true);return{status:1,consumed:0,produced:0,output};}
     const input=Buffer.from(s),out=Buffer.from(output);
     this.codec._handle.writeSync(z.constants.Z_NO_FLUSH,input,0,input.length,out,0,out.length);
     const [remainingOut,remainingIn]=this.codec._writeState,consumed=input.length-remainingIn,produced=out.length-remainingOut;
     this.totalOut+=produced;
     if(this.totalOut===expectedOutput&&remainingOut>0){if(nativeMode==='finish'){this.pendingEnd=true;return{status:-5,consumed,produced,output};}return{status:1,consumed,produced,output};}
     return{status:nativeMode==='progress'&&this.calls===1?-5:0,consumed,produced,output};
   }
   close(){ended++;this.codec.close();}
 }
 const ctx={...diagnostics,...zipModel,...formats,imageDimensions,zlib,ComicRawInflater,fs:adapter,util:{generateRandomUUID:()=>crypto.randomUUID(),TextDecoder:{create:(_e,_o)=>({decodeToString:x=>new TextDecoder().decode(x)})}},console:{warn(s){logs.push(s)},info(s){logs.push(s)}},image:{createImageSource(fd){assert.equal(typeof fd,'number');assert.equal(position.get(fd),0,'native image receives fresh position-zero FD');created++;const head=Buffer.alloc(32);fs.readSync(fd,head,0,head.length,0);const dims=imageDimensions(head);return{async getImageInfo(){return{size:dims}},async getFrameCount(){return 1},async createPixelMap(opts){assert(opts.desiredSize.width<=768);return{async release(){}}},async release(){closed++;}}}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(readCode('ComicZip.ets')+'\n'+readCode('ComicBook.ets')),ctx);
 const index=indexComicZip(bytes.length,(o,n)=>bytes.subarray(o,o+n),b=>new TextDecoder().decode(b));index.fingerprint=bytes.length+':1';
 return {root,index,entry:index.entries[0],ctx,source,logs,readStage:p=>fs.readFileSync(map(p)),stats:()=>({maxRead,maxWrite,writes,ended,closed,created,open:descriptors.size,temps:fs.existsSync(localRoot)?fs.readdirSync(localRoot):[]}),cleanup(){assert.equal(descriptors.size,0);fs.unlinkSync(source);if(fs.existsSync(localRoot))fs.rmdirSync(localRoot);fs.rmdirSync(dir);}};
}
test('32–64MiB legal STORE + DEFLATE pages use bounded staging, real CRC and cleanup including native decode route',async t=>{
 for(const [w,h,method] of [[3500,3500,0],[4500,4500,8]]){
  const page=png(w,h),bytes=archive(page,method),fixture=harness(bytes,0,page.length);try{
   assert(page.length>=32*MiB&&page.length<=64*MiB);assert(fixture.entry.compressedSize>COMIC_ZIP_INLINE_PAGE&&fixture.entry.compressedSize<=COMIC_ZIP_MAX_PAGE);
   const p=await fixture.ctx.decodeComicPage('original',fixture.index.fingerprint,fixture.index.directoryStart,fixture.entry,768,1152,-1,()=>true,fixture.root);await p.release();
   const s=fixture.stats();assert(s.maxRead<=512*1024);assert(s.maxWrite<=512*1024);assert.equal(s.open,0);assert.deepEqual(s.temps,[]);assert.equal(s.created,1);assert.equal(s.closed,1);assert.equal(s.ended,method===8?1:0);assert(fixture.logs.includes('R3COMIC_LARGE image=ok'));assert(fixture.logs.includes('R3COMIC_LARGE cleanup=ok'));assert.deepEqual(fs.readFileSync(fixture.source),bytes);t.diagnostic('STORE/DEFLATE method='+method+' source page bytes='+page.length+' packed='+fixture.entry.compressedSize+' max read/write='+s.maxRead+'/'+s.maxWrite+' chunk writes='+s.writes+'; actual Node codec, native ImageKit stub');
  }finally{fixture.cleanup()}
 }
});
test('CRC corruption, trailing data, short-write and cancellation cannot leave staged page or FD',async()=>{
 const page=png(2800,2500);
 for(const [spec,shortWrite,cancel] of [[{badCrc:true},false,false],[{trailing:true},false,false],[{},true,false],[{},false,true]]){
   const f=harness(archive(page,8,spec),0,page.length,{shortWrite});try{
    await assert.rejects(f.ctx.stageComicZipPage('original',f.index,f.entry,f.root,-1,()=>!cancel||f.stats().writes<2));
    const s=f.stats();assert(f.logs.some(line=>line.startsWith("R3COMIC_LARGE failure stage=")));assert.equal(s.open,0);assert.deepEqual(s.temps,[]);assert.equal(s.ended,1);assert(s.maxWrite<=512*1024);
   }finally{f.cleanup()}
 }
});
test('64MiB page cap and original ratio limit reject oversized and bomb-like declarations',()=>{
 const page=Buffer.alloc(10,7);for(const declared of [64*MiB+1,32*MiB]){const b=archive(page,8,{declared});assert.throws(()=>indexComicZip(b.length,(o,n)=>b.subarray(o,o+n),x=>new TextDecoder().decode(x)),/zip_ratio_limit/);}
});

test('large native diagnostic stage/codes/counters cannot echo arbitrary input or private error text',()=>{
 const secret='file:///private/secret-book.zip';
 assert.equal(diagnostics.comicLargeStage(secret,1234567),'R3COMIC_LARGE failure stage=unknown code=0');
 assert.equal(diagnostics.comicLargeStage('image_source',62980110),'R3COMIC_LARGE failure stage=image_source code=62980110');
 assert.equal(diagnostics.comicLargeTotalFailure(-1,2,3,4,5,Number.MAX_SAFE_INTEGER),'R3COMIC_LARGE totals in=-1 out=2 remainingIn=3 remainingOut=4 expectedIn=5 expectedOut=-1');
});

test('Native bounded output reuse, progress-returning BUF_ERROR and explicit final FINISH retain exact CRC',async()=>{
 const page=png(2800,2500);
 for(const nativeMode of ['progress','finish']){
  const f=harness(archive(page,8),0,page.length,{nativeMode});
  try{const staged=await f.ctx.stageComicZipPage('original',f.index,f.entry,f.root,-1,()=>true);staged.close();const s=f.stats();assert.equal(s.open,0);assert.deepEqual(s.temps,[]);assert(f.logs.includes('R3COMIC_LARGE staged=ok method=8'));}
  finally{f.cleanup();}
 }
});
test('native BUF_ERROR with unconsumed input and no progress is rejected immediately, with bounded status and cleanup',async()=>{
 const page=png(2800,2500),f=harness(archive(page,8),0,page.length,{nativeMode:'stalled'});
 try{await assert.rejects(f.ctx.stageComicZipPage('original',f.index,f.entry,f.root,-1,()=>true),/zip_native_inflate_stalled/);assert(f.logs.some(x=>x==='R3COMIC_LARGE inflate status=-5 consumed=0 produced=0 in=0 out=0 remaining=524288'));assert.equal(f.stats().writes,0);assert.equal(f.stats().open,0);assert.deepEqual(f.stats().temps,[]);}
 finally{f.cleanup();}
});

test('explicit original image save transfers a closed private stage, exact bytes and CRC, never decodes or alters archive',async()=>{
 for(const [w,h,method] of [[320,480,0],[2500,2500,8]]){const page=png(w,h),bytes=archive(page,method),f=harness(bytes,0,page.length);try{
  const stage=await f.ctx.stageComicZipPage('original',f.index,f.entry,f.root,-1,()=>true),saved=stage.transferPath();
  assert.equal(f.stats().open,0);assert.equal(f.stats().created,0);assert.deepEqual(f.readStage(saved),page);assert.equal(comicCrc32(f.readStage(saved)),f.entry.crc);assert.deepEqual(fs.readFileSync(f.source),bytes);
  assert(f.stats().maxRead<=512*1024&&f.stats().maxWrite<=512*1024);stage.close();assert.equal(f.stats().temps.length,1);
  f.ctx.releaseComicSaveStage(f.root,f.root+'/../source.zip');assert.equal(f.stats().temps.length,1);f.ctx.releaseComicSaveStage(f.root,saved);assert.deepEqual(f.stats().temps,[]);
 }finally{f.cleanup()}}
});

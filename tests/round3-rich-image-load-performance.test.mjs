import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { imageDimensions } from '../entry/src/main/ets/model/EpubRichText.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const code=read('service/BookParsing.ets');
const functions=code.slice(code.indexOf('function readBytes('),code.indexOf('function decode('))+'\n'+
  code.slice(code.indexOf('const RICH_CSS_MAX_BYTES'),code.indexOf('function richStyles('))+'\n'+
  code.slice(code.indexOf('function richImageHeader('),code.indexOf('/** Bounded background-only range:'));
function harness(files){
 const metrics={reads:[],opens:0,closes:0,stats:0,copies:0},dirs=new Set(['/book']),fds=new Map();let serial=0;
 const native={OpenMode:{READ_ONLY:0},openSync(path){const h={fd:++serial};fds.set(h.fd,path);metrics.opens++;return h;},closeSync(h){metrics.closes++;fds.delete(h.fd);},readSync(fd,b,o){const actual=files.get(fds.get(fd)).bytes.subarray(o.offset,o.offset+o.length);metrics.reads.push(o.length);new Uint8Array(b).set(actual);return actual.length;},statSync(path){metrics.stats++;const x=files.get(path);if(!x)throw Error('missing');return {size:x.bytes.length,mtime:x.mtime||1,ino:x.ino||1,isFile:()=>true};},accessSync(path){return files.has(path)||dirs.has(path);},mkdirSync(path){dirs.add(path);},copyFileSync(src,dst){metrics.copies++;files.set(dst,{...files.get(src)});}};
 const ctx={fs:native,resolve:(root,base,src)=>root+'/'+(base?base+'/':'')+src,imageDimensions};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(functions)+';globalThis.api={richImageHeader,enrichRichExtras,richImageSizeCache};',ctx);
 return {api:ctx.api,metrics};
}
function png(width=64,height=128){const b=Buffer.alloc(4*1024*1024);b.writeUInt32BE(0x89504e47,0);b.writeUInt32BE(width,16);b.writeUInt32BE(height,20);return b;}
function jpeg(long){const b=Buffer.alloc(300*1024);b.writeUInt16BE(0xffd8,0);let pos=2;if(long){b.writeUInt16BE(0xffe1,pos);b.writeUInt16BE(60000,pos+2);pos+=60002;}b.writeUInt16BE(0xffc0,pos);b.writeUInt16BE(17,pos+2);b[pos+4]=8;b.writeUInt16BE(768,pos+5);b.writeUInt16BE(480,pos+7);return b;}
function extra(n,src='a.png'){return {kind:'image',src,paragraph:n,alt:'image'+n};}
test('actual header routine reads 4KiB for ordinary PNG and early JPEG, falls back within original bound for late SOF',()=>{
 const files=new Map([['/book/a.png',{bytes:png()}],['/book/short.jpg',{bytes:jpeg(false)}],['/book/long.jpg',{bytes:jpeg(true)}]]);
 const h=harness(files);
 for(const [path,file] of files){const got=imageDimensions(h.api.richImageHeader(path,file.bytes.length));const old=imageDimensions(file.bytes.subarray(0,262144));assert.deepEqual(got,old);}
 assert.deepEqual(h.metrics.reads,[4096,4096,4096,262144]);assert.equal(h.metrics.opens,3);assert.equal(h.metrics.closes,3);
});
test('repeated resolved images share header/stat and alias while preserving every paragraph and original path identity',()=>{
 const file={bytes:png(600,900)};const path='/book/插图.png';const files=new Map([[path,file]]);const h=harness(files);
 const orig=Array.from({length:100},(_,n)=>extra(n,'插图.png'+(n%2?'#x':'')));
 const images=h.api.enrichRichExtras({cache:'/book'},{path:'/book/c.xhtml'},orig);
 assert.equal(images.length,100);assert.deepEqual(Array.from(images,e=>e.paragraph),Array.from({length:100},(_,n)=>n));assert.ok(images.every(e=>e.imageWidth===600&&e.imageHeight===900&&e.path.startsWith('/book/.rich/')));
 // One source stat and one alias stat, one header/open/copy.
 assert.equal(h.metrics.stats,2);assert.equal(h.metrics.reads.length,1);assert.equal(h.metrics.copies,1);assert.equal(h.metrics.opens,1);assert.equal(h.metrics.closes,1);assert.equal(files.get(path),file);
});
test('dimension metadata remains bounded and a changed source stat does not reuse old dimensions',()=>{
 const small=Buffer.alloc(24);small.writeUInt32BE(0x89504e47,0);small.writeUInt32BE(12,16);small.writeUInt32BE(24,20);
 const files=new Map(Array.from({length:520},(_,i)=>['/book/i'+i+'.png',{bytes:small,ino:i+1}]));
 const h=harness(files),book={cache:'/book'},chapter={path:'/book/c.xhtml'};
 const got=h.api.enrichRichExtras(book,chapter,Array.from({length:520},(_,i)=>extra(i,'i'+i+'.png')));
 assert.equal(got.length,520);assert.ok(h.api.richImageSizeCache.size<=512);
 const changed=Buffer.from(small);changed.writeUInt32BE(99,16);files.set('/book/i519.png',{bytes:changed,mtime:2,ino:520});
 assert.equal(h.api.enrichRichExtras(book,chapter,[extra(0,'i519.png')])[0].imageWidth,99);
});
test('native Image stays asynchronous, predeclares source decode dimensions, and retains geometry and existing page rendering',()=>{
 const r=read('pages/Reader.ets');const block=r.slice(r.indexOf('@Builder richImageBlock('),r.indexOf('@Builder richRuleBlock('));
 assert.match(block,/Image\(block.imageSrc\).*width\(block.imageWidth\)\.height\(block.imageHeight\)\.objectFit\(ImageFit.Contain\)/);
 assert.match(block,/sourceSize\(\{ width: Math.max\(1, Math.ceil\(block.imageWidth \* 1.25\)\), height: Math.max\(1, Math.ceil\(block.imageHeight \* 1.25\)\) \}\)/);
 assert.match(block,/syncLoad\(false\)/);assert.match(block,/height\(this.blockHeight\(block, gap\)\)/);
 assert.equal((r.match(/this\.richImageBlock\(block,/g)||[]).length,2);
});

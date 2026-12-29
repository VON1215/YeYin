import * as quality from '../entry/src/main/ets/model/CoverQuality.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as model from '../entry/src/main/ets/model/PdfBookModel.ts';
const src=fs.readFileSync(new URL('../entry/src/main/ets/service/PdfBookService.ets',import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
const code=stripTypeScriptTypes(src)+'\n({PdfBookService,PdfSourceLease,PdfTextReadSession})';
const fixtureBytes=Buffer.from('%PDF-1.7\n%fictional test fixture (platform parser mocked)\n');
const id=crypto.createHash('sha256').update(fixtureBytes).digest('hex');
const uri='file://docs/synthetic.pdf',cache='/data/cache',fingerprint=fixtureBytes.length+':10';
const parse={PARSE_SUCCESS:0,PARSE_ERROR_FILE:1,PARSE_ERROR_FORMAT:2,PARSE_ERROR_PASSWORD:3};
function fixture({api=26,cap=true,results=[0],pages=3,text='source line',change=false,copyId=id}={}){
 let md,mTime=10,loadCount=0,textCount=0,pageRelease=0,release=0,readCount=0,renderCount=0,pixelRelease=0,packerRelease=0; const loaded=[],closes=[],writes=[],dirs=[],unlinks=[],rmdirs=[];let staged=Buffer.alloc(0);
 const stat=(size,mtime=10)=>({size,mtime,isFile:()=>true,isDirectory:()=>true,isSymbolicLink:()=>false});
 const root=[{getDestInfo:()=>({pageIndex:1}),getBookmarkInfo:()=>({title:'Chapter A'}),getChildren:()=>[{getDestInfo:()=>({pageIndex:2}),getBookmarkInfo:()=>({title:'Nested B'}),getChildren:()=>[]}]},{getDestInfo:()=>({pageIndex:0}),getBookmarkInfo:()=>({title:'Root sibling'}),getChildren:()=>[]},{getDestInfo:()=>({pageIndex:99}),getBookmarkInfo:()=>({title:'invalid'}),getChildren:()=>[]}];
 class PdfDocument{loadDocument(p){loaded.push(p);return results[loadCount++]??0;}releaseDocument(){release++;}getPageCount(){return pages;}getMetadata(){return {title:'Test PDF',author:'Synthetic author'};}getRootBookmarks(){return root;}getPage(i){assert.ok(i<pages);return {getTextContent(){textCount++;return text;},getWidth(){return 12000;},getHeight(){return 24000;},getAreaPixelMap(matrix,w,h){renderCount++;assert(w<=768&&h<=1152&&w/h===0.5);return{async release(){pixelRelease++;}}},release(){pageRelease++;}};}}
 const f={OpenMode:{READ_ONLY:0,WRITE_ONLY:1,CREATE:2},openSync(p,m){if(p===uri){assert.equal(m,0);return {fd:1,path:'/granted/source.pdf'};}assert(p.startsWith(cache+'/pdf/'+id+'/.cover-thumbnail-v3.png.'));assert.equal(m,3);return{fd:2,path:p};},closeSync(q){closes.push(q.fd);},statSync(fd){return fd===1?stat(fixtureBytes.length,mTime):stat(staged.length);},readSync(fd,b,o){assert.equal(fd,1);new Uint8Array(b).set(fixtureBytes.subarray(o.offset,o.offset+o.length));return b.byteLength;},lstatSync(p){assert(p===cache||p===cache+'/pdf/'+id);return stat(0);},accessSync(){return false;},renameSync(p,t){assert(p.endsWith('.tmp'));assert(t.endsWith('/.cover-thumbnail-v3.png'));},mkdirSync(p){assert.ok(p.startsWith(cache+'/pdf-lease-'));dirs.push(p);},async open(p,m){assert.ok(p.startsWith(cache+'/pdf-lease-'));assert.equal(m,3);return {fd:2,path:p};},async read(fd,b,o){assert.equal(fd,1);if(change)mTime=11;readCount++;new Uint8Array(b).set(fixtureBytes.subarray(o.offset,o.offset+o.length));return b.byteLength;},async write(fd,b){assert.equal(fd,2);writes.push(b.byteLength);staged=Buffer.concat([staged,Buffer.from(b)]);return b.byteLength;},async close(q){closes.push(q.fd);},async fsync(){},unlinkSync(p){assert.ok(p.startsWith(cache+'/pdf-lease-'));unlinks.push(p);},rmdirSync(p){assert.ok(p.startsWith(cache+'/pdf-lease-'));rmdirs.push(p);}};
 const c={...model,...quality,canIUse:()=>cap,deviceInfo:{sdkApiVersion:api},fs:f,util:{generateRandomUUID:()=> '12345678-1234-4123-8123-123456789abc'},image:{createImagePacker(){return{async packToFile(_pixels,fd){assert.equal(fd,2);staged=Buffer.alloc(25);},async release(){packerRelease++;}}}},pdfService:{PdfDocument,ParseResult:parse,PdfMatrix:class{}},cryptoFramework:{createMd(){md=crypto.createHash('sha256');return {async update(b){md.update(b.data);},async digest(){return {data:md.digest()};}};}}};
 const result=vm.runInNewContext(code,c),service=result.PdfBookService;
 return {service,TextSession:result.PdfTextReadSession,copyId,loaded,closes,writes,dirs,unlinks,rmdirs,stats:()=>({loadCount,textCount,pageRelease,release,readCount,renderCount,pixelRelease,packerRelease})};
}
const active=()=>true;
const inspect=(h)=>h.service.inspect(uri,h.copyId,fingerprint,cache,active);
test('native metadata, page count and nested outline; direct read-only source no temporary copy',async()=>{
 const h=fixture();const m=await inspect(h);assert.equal(m.sourceId,id);assert.equal(m.fingerprint,fingerprint);assert.equal(m.pageCount,3);assert.equal(m.title,'Test PDF');assert.equal(m.author,'Synthetic author');assert.equal(m.textExtractionAvailable,true);assert.deepEqual(JSON.parse(JSON.stringify(m.outline)),[{title:'Chapter A',pageIndex:1,depth:0},{title:'Nested B',pageIndex:2,depth:1},{title:'Root sibling',pageIndex:0,depth:0}]);
 assert.deepEqual(h.loaded,['/granted/source.pdf']);assert.deepEqual(h.dirs,[]);assert.deepEqual(h.closes,[1]);assert.equal(h.stats().release,1);
});
test('native file-open failure does not copy or re-open original',async()=>{
 const h=fixture({results:[parse.PARSE_ERROR_FILE,0]});await assert.rejects(inspect(h));assert.equal(h.loaded.length,1);assert.equal(h.writes.length,0);assert.equal(h.dirs.length,0);assert.equal(h.stats().release,1);assert.deepEqual(h.closes,[1]);
});
test('invalid source, password or format never stages/tries to bypass encryption; oversized page count rejects',async()=>{
 for(const opts of [{results:[2]},{results:[3]},{pages:0},{pages:model.PDF_MAX_PAGES+1},{cap:false}]){const h=fixture(opts);await assert.rejects(inspect(h));assert.deepEqual(h.dirs,[]);}
});
test('API23 text uses correct page and releases it; older device not loaded, image-only returns actual empty string',async()=>{
 const old=fixture({api:20});await assert.rejects(old.service.readPageText(uri,id,fingerprint,cache,0,active));assert.equal(old.loaded.length,0);
 const current=fixture({api:23});assert.equal(await current.service.readPageText(uri,id,fingerprint,cache,2,active),'source line');assert.equal(current.stats().textCount,1);assert.equal(current.stats().pageRelease,1);
 const imageOnly=fixture({text:''});assert.equal(await imageOnly.service.readPageText(uri,id,fingerprint,cache,0,active),'');
 const invalid=fixture();await assert.rejects(invalid.service.readPageText(uri,id,fingerprint,cache,3,active));assert.equal(invalid.stats().textCount,0);
 const huge=fixture({text:'x'.repeat(model.PDF_MAX_TEXT_CHARS+1)});await assert.rejects(huge.service.readPageText(uri,id,fingerprint,cache,0,active));assert.equal(huge.stats().pageRelease,1);
});
test('import metadata plus bounded 768x1152 cover shares one native document',async()=>{
 const h=fixture({pages:300});const info=await h.service.inspect(uri,id,fingerprint,cache,active,cache+'/pdf/'+id);
 assert.equal(info.cover,cache+'/pdf/'+id+'/.cover-thumbnail-v3.png');assert.equal(info.pageCount,300);
 assert.equal(h.stats().loadCount,1);assert.equal(h.stats().renderCount,1);assert.equal(h.stats().pageRelease,1);assert.equal(h.stats().pixelRelease,1);assert.equal(h.stats().packerRelease,1);assert.equal(h.stats().release,1);
});
test('500-page export keeps one native PDF open, one page at a time; canceled read does not touch native page',async()=>{
 const h=fixture({pages:500});const session=await h.TextSession.open(uri,id,fingerprint,cache,active);
 for(let i=0;i<500;i++)assert.equal(session.pageText(i,active),'source line');
 assert.throws(()=>session.pageText(0,()=>false));session.close();session.close();
 assert.equal(h.stats().loadCount,1);assert.equal(h.stats().textCount,500);assert.equal(h.stats().pageRelease,500);assert.equal(h.stats().release,1);
});
test('outline-only legacy refresh reads root siblings without cover or page materialization',async()=>{
 const h=fixture();const list=await h.service.readOutline(uri,id,fingerprint,3,active);
 assert.deepEqual(Array.from(list,x=>x.title),['Chapter A','Nested B','Root sibling']);
 assert.equal(h.stats().loadCount,1);assert.equal(h.stats().renderCount,0);assert.equal(h.stats().textCount,0);assert.equal(h.stats().release,1);assert.deepEqual(h.closes,[1]);
});

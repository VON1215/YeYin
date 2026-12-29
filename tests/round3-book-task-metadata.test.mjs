import * as mobiFormats from '../entry/src/main/ets/model/BookFormats.ts';
import {MOBI_PARSER_VERSION,MOBI_TOC_VERSION} from '../entry/src/main/ets/model/MobiBookModel.ts';
const formatHelpers={...mobiFormats,MOBI_PARSER_VERSION,MOBI_TOC_VERSION};
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {extractEpubText} from '../entry/src/main/ets/service/EpubText.ts';
import {EpubRichChapter,extractEpubRich,imageDimensions,epubInternalHref} from '../entry/src/main/ets/model/EpubRichText.ts';
import {decodeNcxText} from '../entry/src/main/ets/model/EpubToc.ts';
import {paragraphSlices} from '../entry/src/main/ets/service/TxtStructure.ts';
import {searchParagraphs} from '../entry/src/main/ets/service/BookSearch.ts';

const tasksSource=readFileSync(new URL('../entry/src/main/ets/service/BookTasks.ets',import.meta.url),'utf8');
const parser=readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets',import.meta.url),'utf8');
const taskCode=tasksSource.replace(/^import[^;]+;\s*/gm,'').replace(/^@Concurrent\s*/gm,'').replace(/^export /gm,'');
const parserCode=(
  parser.slice(parser.indexOf('function readBytes('),parser.indexOf('// Validate the central directory'))+
  parser.slice(parser.indexOf('export function loadChapter('),parser.indexOf('/** Preserve actual source positions'))+
  parser.slice(parser.indexOf('export function sourceInfo('),parser.indexOf('/** Reconstruct and verify a cached EPUB'))
).replace(/^export /gm,'');
const clean=value=>JSON.parse(JSON.stringify(value));
const id='a'.repeat(64), uri='file://authorized/test.txt', cache='/cache/'+id;
const epubUri='file://authorized/test.epub', aPath=cache+'/OEBPS/a.xhtml', bPath=cache+'/OEBPS/b.xhtml';
const prefix='Synthetic first paragraph.\n\n', targetText='Synthetic second paragraph: \u7532\u4e59\uD83D\uDE00.\n\nThird paragraph.';
const txtBytes=Buffer.from(prefix+targetText,'utf8'), xmlA='<html><head><link rel="stylesheet" href="style.css"/></head><body><p>First <b>chapter</b>.</p><p id="a">A note.</p><img src="fixture.png"/></body></html>';
const xmlB='<html><body><p>Other chapter.</p><p>前<span id="target">中文😀</span>后</p></body></html>';
const srcEpub=Buffer.from('Synthetic EPUB source metadata');
const png=Buffer.alloc(24); png.writeUInt32BE(0x89504e47,0);png.writeUInt32BE(0x0d0a1a0a,4);png.writeUInt32BE(13,8);png.write('IHDR',12);png.writeUInt32BE(40,16);png.writeUInt32BE(60,20);
function harness(){
  const files=new Map([[uri,txtBytes],[epubUri,srcEpub],[aPath,Buffer.from(xmlA)],[bPath,Buffer.from(xmlB)],
    [cache+'/OEBPS/style.css',Buffer.from('b { color: red; }')],[cache+'/OEBPS/fixture.png',png]]);
  const opened=new Map(), reads=[], calls=[]; let nextFd=1;
  const lookup=fd=>typeof fd==='number'?opened.get(fd):fd;
  const fs={OpenMode:{READ_ONLY:1},openSync(path){if(!files.has(path))throw new Error('not found');const fd=nextFd++;opened.set(fd,path);reads.push(path);return {fd};},
    statSync(value){const bytes=files.get(lookup(value));if(!bytes)throw new Error('not found');return {size:bytes.length,mtime:101};},
    readSync(fd,buffer,{offset,length}){const bytes=files.get(lookup(fd)).subarray(offset,offset+length);new Uint8Array(buffer).set(bytes);return bytes.length;},
    closeSync(value){opened.delete(typeof value==='number'?value:value.fd);},accessSync(path){return files.has(path);},
    mkdirSync(){},copyFileSync(src,dest){files.set(dest,files.get(src));}};
  class Task{constructor(fn,...args){this.fn=fn;this.args=args;calls.push({name:fn.name,args});}static isCanceled(){return false;}}
  class BookAnchor{chapter=0;paragraph=0;character=0;}
  const ctx={taskpool:{Task,execute:async(task)=>task.fn(...task.args),cancel(){}},fs,util:{TextDecoder:{create:encoding=>({decodeToString:bytes=>new TextDecoder(encoding).decode(bytes)})}},
    decodeNcxText,extractEpubText,extractEpubRich,imageDimensions,epubInternalHref,paragraphSlices,searchParagraphs,EpubRichChapter,BookAnchor};
  vm.createContext(Object.assign(ctx,formatHelpers));
  vm.runInContext(stripTypeScriptTypes(parserCode+'\n'+taskCode)+';globalThis.Tasks=BookTasks;',ctx);
  return {tasks:ctx.Tasks,old:ctx,calls,reads,files};
}
function book(format,count=2000){
  const isEpub=format==='epub';
  const chapters=Array.from({length:count},(_,i)=>({
    path:isEpub?(i===count-1||i===2?bPath:aPath):'',
    start:isEpub?0:i===count-1?Buffer.byteLength(prefix):0,
    end:isEpub?0:i===count-1?txtBytes.length:Buffer.byteLength(prefix),
    title:'Synthetic chapter with a substantial title '+i
  }));
  return {id,title:'Synthetic work',titleSource:'metadata',author:'Synthetic Author',authorVersion:1,format,
    uri:isEpub?epubUri:uri,sourceRoot:'file://authorized',fingerprint:(isEpub?srcEpub.length:txtBytes.length)+':101',parserVersion:6,
    encoding:'utf-8',cache:isEpub?cache:'',chapters,toc:chapters.map((_,i)=>({title:'Synthetic TOC entry '+i,chapter:i,paragraph:0,character:0,depth:0})),
    folderPreview:[{id:'other',title:'Unrelated shelf preview'}],chapter:0,paragraph:0,lastRead:123};
}
function assertSource(payload,source){
  for(const key of ['id','uri','sourceRoot','fingerprint','parserVersion','format','encoding','cache'])assert.equal(payload[key],source[key]);
}
test('single-chapter task sends one source range independent of book size and returns original paragraph coordinates',async()=>{
  const h=harness(),source=book('txt'),index=source.chapters.length-1,before=JSON.stringify(source);
  const expected=h.old.loadChapter(clean(source),index);
  const result=await h.tasks.chapter(source,index);
  assert.deepEqual(clean(result),clean(expected));
  const [metadata,workerIndex]=h.calls.at(-1).args,payload=JSON.parse(metadata);
  assertSource(payload,source);
  assert.equal(payload.chapters.length,1);
  assert.deepEqual(payload.chapters[workerIndex],{path:'',start:Buffer.byteLength(prefix),end:txtBytes.length});
  assert.ok(metadata.length<1024);
  assert.ok(metadata.length<before.length/100);
  assert.equal(JSON.stringify(source),before);
});
test('rich EPUB task preserves exact plain/rich output and image/CSS coordinates without the full spine',async()=>{
  const h=harness(),source=book('epub'),index=source.chapters.length-2;
  const expected=h.old.loadChapterRich(clean(source),index);
  const result=await h.tasks.chapterRich(source,index);
  assert.deepEqual(clean(result),clean(expected));assert.equal(result.valid,true);
  assert.ok(result.extras.some(extra=>extra.kind==='image'&&extra.imageWidth===40&&extra.imageHeight===60));
  assert.deepEqual(Array.from(result.cacheDependencies),[cache+'/OEBPS/style.css',cache+'/OEBPS/fixture.png']);
  const [metadata,workerIndex]=h.calls.at(-1).args,payload=JSON.parse(metadata);
  assertSource(payload,source);assert.equal(payload.chapters.length,1);
  assert.equal(payload.chapters[workerIndex].path,aPath);
  assert.ok(metadata.length<1024);
  assert.deepEqual(clean(await h.tasks.chapter(source,index)),clean(h.old.loadChapter(clean(source),index)));
});
test('EPUB links retain absolute first-spine occurrence for duplicate and arbitrary targets and reject unsafe/unknown links',async()=>{
  const h=harness(),source=book('epub'),index=source.chapters.length-2;
  for(const href of ['b.xhtml#target','b.xhtml','#a','#nope','../outside.xhtml','../../escape.xhtml','https://example.invalid/file','b.xhtml#%zz','missing.xhtml']){
    const expected=h.old.resolveEpubLink(clean(source),index,href);
    const actual=await h.tasks.link(source,index,href);
    assert.deepEqual(clean(actual),clean(expected),href);
    const [metadata,workerIndex]=h.calls.at(-1).args,payload=JSON.parse(metadata);
    assertSource(payload,source);assert.equal(workerIndex,index);
    assert.deepEqual(payload.chapters,source.chapters.map(chapter=>({path:chapter.path})));
    assert.ok(metadata.length<JSON.stringify(source).length/2);
  }
  assert.equal((await h.tasks.link(source,index,'b.xhtml#target')).chapter,2);
  assert.equal((await h.tasks.link(source,index,'#a')).chapter,0);
});
test('metadata compression does not bypass actual fingerprint verification or invalid-index behavior',async()=>{
  const h=harness(),txt={...book('txt',5),fingerprint:'bad'},epub={...book('epub',5),fingerprint:'bad'};
  const capture=async(fn)=>{try{return {result:clean(await fn())};}catch(e){return {name:e.name,message:e.message};}};
  for(const i of [0,-1,5,0.5]){
    assert.deepEqual(await capture(()=>h.tasks.chapter(txt,i)),await capture(()=>h.old.loadChapter(clean(txt),i)));
    assert.deepEqual(await capture(()=>h.tasks.chapterRich(epub,i)),await capture(()=>h.old.loadChapterRich(clean(epub),i)));
  }
  assert.ok(h.reads.includes(uri)&&h.reads.includes(epubUri));
  // Non-EPUB and out-of-range links still return null.
  assert.equal(await h.tasks.link(txt,0,'#a'),null);
  assert.equal(await h.tasks.link(epub,-1,'#a'),null);
});
test('search retains full Book metadata and absolute chapter index',async()=>{
  const h=harness(),source=book('txt',5),index=source.chapters.length-1;
  const actual=await h.tasks.search(source,index,'second',10);
  assert.deepEqual(clean(actual),clean(searchParagraphs(h.old.loadChapter(clean(source),index),index,'second',10)));
  const [metadata,workerIndex]=h.calls.at(-1).args;assert.equal(workerIndex,index);assert.equal(metadata,JSON.stringify(source));
});

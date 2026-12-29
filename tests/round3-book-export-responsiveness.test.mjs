import * as mobiFormats from '../entry/src/main/ets/model/BookFormats.ts';
import {MOBI_PARSER_VERSION,MOBI_TOC_VERSION} from '../entry/src/main/ets/model/MobiBookModel.ts';
const formatHelpers={...mobiFormats,MOBI_PARSER_VERSION,MOBI_TOC_VERSION};
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {randomUUID} from 'node:crypto';
import {buildExportContent,uniqueExportNames,applyExportRules,exportTitleLine,exportAuthorLine,exportSectionLine,exportParagraphLine} from '../entry/src/main/ets/service/ShelfBatch.ts';
import {paragraphSlices} from '../entry/src/main/ets/service/TxtStructure.ts';
const root=new URL('../entry/src/main/ets/',import.meta.url);
const read=p=>fs.readFileSync(new URL(p,root),'utf8');
const plain=p=>read(p).replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
const bookParsing=read('service/BookParsing.ets');
const rule=(from,to)=>({from,to});
const rules=[rule('甲','乙'),rule('乙','丙'),rule('丙','$&'),rule('删掉',''),rule('😀','🌟')];
function fixture(chapters,options={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yueting-export-fixture-'));
 const source=path.join(dir,'source.txt'),target=path.join(dir,'selected.txt');
 const blocks=chapters.map(ch=>Buffer.from(ch.join('\n')+'\n','utf8'));fs.writeFileSync(source,Buffer.concat(blocks));fs.writeFileSync(target,'');
 let position=0;const catalog=blocks.map((b,i)=>{const c={start:position,end:position+b.length,title:'chapter '+i};position+=b.length;return c});
 const st=fs.statSync(source),book={id:'fixture',uri:source,title:' 合成书 ',author:' 作者 ',format:'txt',encoding:'utf-8',fingerprint:st.size+':'+st.mtimeMs,chapters:catalog};
 const fds=new Map(),opened=[],stats={writes:0,maxBytes:0,copy:0,sourceOpens:0,truncate:0,closed:0};
 const native={
  OpenMode:{CREATE:fs.constants.O_CREAT,READ_ONLY:fs.constants.O_RDONLY,WRITE_ONLY:fs.constants.O_WRONLY,READ_WRITE:fs.constants.O_RDWR,TRUNC:fs.constants.O_TRUNC},
  async open(p,mode){const fd=fs.openSync(p,mode);fds.set(fd,p);opened.push([p,mode]);if(p===source)stats.sourceOpens++;return{fd,path:p}},
  async stat(fd){const s=fs.fstatSync(fd);return{size:s.size,mtime:s.mtimeMs,ino:BigInt(s.ino)}},
  readSync(fd,buffer,{offset,length}){return fs.readSync(fd,Buffer.from(buffer),0,length,offset)},
  async write(fd,buffer){const bytes=Buffer.from(buffer);stats.writes++;if(options.writeFail && stats.writes===2){throw Error('stage write failure')}stats.maxBytes=Math.max(stats.maxBytes,bytes.length);return fs.writeSync(fd,bytes,0,options.partial?Math.min(bytes.length,173):bytes.length)},
  async fsync(fd){fs.fsyncSync(fd)},
  async close(f){fs.closeSync(f.fd);fds.delete(f.fd);stats.closed++},
  async copyFile(src,dst){stats.copy++;if(options.copyFail){fs.writeSync(dst,Buffer.from('partial'));throw Error('copy failure')}fs.copyFileSync(fds.get(src),fds.get(dst))},
  async truncate(fd,n){stats.truncate++;fs.ftruncateSync(fd,n)},
  async unlink(p){fs.unlinkSync(p)}
 };
 const c={fs:native,util:{generateRandomUUID:()=>randomUUID(),TextEncoder:class{encodeInto(s){return new TextEncoder().encode(s)}},TextDecoder:{create(enc){const d=new TextDecoder(enc);return{decodeToString(bytes){return d.decode(bytes)}}}}},
  paragraphSlices,loadChapter(_book,i){return chapters[i]},console};
 vm.createContext(Object.assign(c,formatHelpers));
 const helpers=bookParsing.slice(bookParsing.indexOf('function readBytes('),bookParsing.indexOf('export function readText('))+
  bookParsing.slice(bookParsing.indexOf('export function loadTxtExportChapter(')).replace(/^export /,'');
 const src=plain('service/ShelfBatch.ts')+'\n'+helpers+'\n'+plain('service/BookExport.ets');
 vm.runInContext(stripTypeScriptTypes(src)+';globalThis.exportBook=exportSelectedBook;globalThis.ExportWriter=ExportWriter;',c);
 if(options.mutate){const orig=c.loadTxtExportChapter;c.loadTxtExportChapter=(...args)=>{const out=orig(...args);if(!options.changed){options.changed=true;fs.appendFileSync(source,'changed')}return out}}
 return{dir,source,target,book,stats,opened,context:c,run:(r=rules,uri=target,guard=()=>true)=>c.exportBook(book,r,uri,dir,guard),
  temp:()=>fs.readdirSync(dir).filter(n=>n.startsWith('yueting-export-')),close:()=>fs.rmSync(dir,{recursive:true,force:true})};
}
test('streamed line helpers match legacy full content byte for byte, including title/author, blanks and cascade',()=>{
 const book={title:' 合成 ',author:'作者'},chapters=[{title:' 第一章 ',paragraphs:['   甲😀  ','删掉',' ','第二段']},{title:'',paragraphs:['甲丙']},{title:'空章',paragraphs:[' ']}];
 const text=exportTitleLine(book)+exportAuthorLine(book)+chapters.map(ch=>exportSectionLine(ch.title)+ch.paragraphs.map(p=>exportParagraphLine(p,rules)).join('')).join('');
 assert.equal(text,buildExportContent(book,chapters,rules));assert.equal(applyExportRules('甲😀删掉',rules),'$&🌟');
 assert.equal(applyExportRules('aa aaa',[rule('aa','b'),rule('b','$1')]),'$1 $1a');
});
test('actual worker file routine uses one TXT traversal descriptor, bounded UTF-8 writes and exact full output',async(t)=>{
 const chapters=Array.from({length:120},(_,i)=>Array.from({length:80},(_,j)=>'甲😀 '+i+' '+j+' '+('synthetic text '.repeat(3))));
 const expected=buildExportContent({title:' 合成书 ',author:' 作者 '},chapters.map(p=>({title:'',paragraphs:p})),rules);
 const h=fixture(chapters,{partial:true});
 try{
  const start=performance.now();const bytes=await h.run();const elapsed=performance.now()-start;
  assert.equal(fs.readFileSync(h.target,'utf8'),expected);assert.equal(bytes,Buffer.byteLength(expected));assert.equal(h.stats.sourceOpens,2);
  assert.equal(h.stats.copy,1);assert.ok(h.stats.maxBytes<=65536*4);assert.equal(h.temp().length,0);
  assert.ok(h.opened.filter(([p])=>p===h.source).every(([,m])=>m===0));
  t.diagnostic('synthetic '+chapters.length+' chapters, '+bytes+' bytes, '+elapsed.toFixed(1)+' ms, '+h.stats.sourceOpens+' source opens; not device timing');
 }finally{h.close()}
});
test('source mutation, destination alias, existing file and failed copy cannot overwrite an original or leave private partial stage',async()=>{
 for(const scenario of ['mutate','alias','existing','copyFail','cancel']){
  const h=fixture([['甲','😀']],{mutate:scenario==='mutate',copyFail:scenario==='copyFail'});
  try{
   const original=fs.readFileSync(h.source);if(scenario==='existing')fs.writeFileSync(h.target,'keep');
   let calls=0;
   await assert.rejects(h.run(rules,scenario==='alias'?h.source:h.target,scenario==='cancel'?()=>++calls<7:()=>true));
   assert.equal(h.temp().length,0);
   if(scenario!=='mutate')assert.deepEqual(fs.readFileSync(h.source),original);
   assert.equal(fs.readFileSync(h.target,'utf8'),scenario==='existing'?'keep':'');
   if(scenario==='existing'||scenario==='alias')assert.equal(h.stats.truncate,0);
   if(scenario==='copyFail')assert.equal(h.stats.truncate,1);
  }finally{h.close()}
 }
});
test('picker completes before any export worker, data export encode runs in TaskPool, no synchronous UI book I/O',()=>{
 const index=read('pages/Index.ets'),method=index.slice(index.indexOf('  private async exportSelected('),index.indexOf('  private async shareSelected('));
 assert.ok(method.indexOf('.save(options)')<method.indexOf('await BookExportTasks.write'));
 assert.doesNotMatch(method,/loadChapter\(|buildExportContent|fs\.openSync|fs\.writeSync|const contents/);
 assert.match(method,/ReplacementStore\.snapshot/);assert.match(method,/uniqueExportNames/);
 assert.match(read('service/BookExportTasks.ets'),/@Concurrent[\s\S]*taskpool\.execute\(new taskpool\.Task\(exportBookWorker/);
 assert.match(read('service/LocalReadingDataFileV4.ets'),/@Concurrent\s+async function writeLocalBackupWorker[\s\S]*encodeLocalReadingDataV4[\s\S]*taskpool\.execute\(new taskpool\.Task\(writeLocalBackupWorker/);
});

test('long paragraph crossing UTF-16 boundary exports exact UTF-8 without splitting emoji',async()=>{
 const p='x'.repeat(65534)+'😀'+'y'.repeat(65538)+'甲';
 const h=fixture([[p]]);h.book.format='epub';
 try{await h.run(rules);assert.equal(fs.readFileSync(h.target,'utf8'),buildExportContent({title:' 合成书 ',author:' 作者 '},[{title:'chapter 0',paragraphs:[p]}],rules));assert.ok(h.stats.maxBytes<=65536*4)}
 finally{h.close()}
});
test('literal rule optimization preserves old split/join, skips hundreds of nonmatches and rejects runaway paragraph expansion',t=>{
 const text='甲abc😀 '.repeat(27000),many=Array.from({length:500},(_,i)=>rule('absent-'+i,'unused'));
 const legacy=(s,r)=>{for(const q of r)if(q.from)s=s.split(q.from).join(q.to??'');return s};
 let start=performance.now();const old=legacy(text,many.concat(rules));const oldMs=performance.now()-start;
 start=performance.now();const current=applyExportRules(text,many.concat(rules));const newMs=performance.now()-start;
 assert.equal(current,old);assert.throws(()=>applyExportRules('a'.repeat(1000000),[rule('a','b'.repeat(200))]),/expansion/i);
 t.diagnostic('desktop literal rule pass old '+oldMs.toFixed(1)+' ms, new '+newMs.toFixed(1)+' ms; not device timing');
});
test('actual shelf handler opens picker before work and cancellation never starts a book export',async()=>{
 const index=read('pages/Index.ets'),method=index.slice(index.indexOf('  private async exportSelected('),index.indexOf('  private async shareSelected('));
 async function run(choose){
  const calls=[],book={id:'fixture',title:'合成',author:'作者',format:'txt',chapters:[{}]};
  const context={deviceInfo:{sdkApiVersion:26},canIUse:()=>true,Library:{async prepare(id){calls.push('prepare');return book}},ReplacementStore:{async snapshot(){calls.push('rules');return{rules}}},
  BatchBook:class{},BatchRule:class{},uniqueExportNames:()=>['合成.txt'],exportResultMessage:(a,b)=>a+':'+b,exportLocationLabel:()=>'',fs:{},
  picker:{DocumentSaveOptions:class{},DocumentPickerMode:{DEFAULT:0},DocumentViewPicker:class{async save(o){assert.equal(o.pickerMode,0);assert.equal(o.autoCreateEmptyFile,false);assert.equal(o.defaultFilePathUri,undefined);calls.push('picker');return choose?['fixture://chosen']:[]}}},
  BookExportTasks:{async write(actual,selectedRules,uri,cache){assert.equal(actual,book);assert.equal(selectedRules[0].from,rules[0].from);assert.equal(uri,'fixture://chosen');assert.equal(cache,'fixture-cache');calls.push('worker');return 12}}};
  vm.createContext(Object.assign(context,formatHelpers));vm.runInContext(stripTypeScriptTypes('class Page{'+method+'};globalThis.Page=Page;'),context);
  const page=new context.Page;Object.assign(page,{exportBusy:false,exportPickerOpen:false,busy:false,selected:['fixture'],exportApplyRules:true,
  selectedBookRows:()=>[book],context:()=>({cacheDir:'fixture-cache'}),restoreWindowStyle:()=>{},toast:()=>{},filter:()=>{}});
  await page.exportSelected();assert.equal(page.busy,false);assert.equal(page.exportBusy,false);return calls;
 }
 assert.deepEqual(await run(false),['picker']);
 assert.deepEqual(await run(true),['picker','prepare','rules','worker']);
});

test('different selected name aliasing an existing source cannot overwrite it',async()=>{
 const h=fixture([['甲😀']]);const alias=path.join(h.dir,'alias.txt');
 try{
  fs.linkSync(h.source,alias);const original=fs.readFileSync(h.source);
  await assert.rejects(h.run(rules,alias),/empty export file/);
  assert.deepEqual(fs.readFileSync(h.source),original);assert.deepEqual(fs.readFileSync(alias),original);
  assert.equal(h.stats.truncate,0);assert.equal(h.temp().length,0);
 }finally{h.close()}
});

test('one DEFAULT save call keeps ordered batch filenames and returned URI scope; older SDK safely uses default precreation',async()=>{
 const index=read('pages/Index.ets'),method=index.slice(index.indexOf('  private async exportSelected('),index.indexOf('  private async shareSelected('));
 assert.doesNotMatch(index,/exportPathLabel|exportChooseDir|exportDirUri|chooseExportFolder/);
 const books=[{id:'a',title:'合成',author:'',format:'txt'},{id:'b',title:'合成',author:'',format:'txt'}];
 const calls=[];let note='';
 const c={deviceInfo:{sdkApiVersion:20},canIUse:()=>{assert.fail('API20 must not probe new selector capability')},
 BatchBook:class{},uniqueExportNames,exportLocationLabel:()=>'',exportResultMessage:(a,b)=>a+':'+b,
 picker:{DocumentSaveOptions:class{},DocumentPickerMode:{DEFAULT:0},DocumentViewPicker:class{async save(opts){
   calls.push('picker');assert.deepEqual(Array.from(opts.newFileNames),['合成.txt','合成 (2).txt']);
   assert.equal(opts.pickerMode,0);assert.equal(opts.defaultFilePathUri,undefined);assert.equal(opts.autoCreateEmptyFile,undefined);
   return ['fixture://renamed-by-user']; // Provider returns only one; never invent a second path.
 }}},
 Library:{async prepare(id){calls.push('prepare:'+id);return books.find(b=>b.id===id)}},
 ReplacementStore:{snapshot(){assert.fail('unchecked rules must not be read')}},
 BookExportTasks:{async write(book,rules,uri){assert.equal(book.id,'a');assert.equal(rules.length,0);assert.equal(uri,'fixture://renamed-by-user');calls.push('worker');return 10}}};
 vm.createContext(Object.assign(c,formatHelpers));vm.runInContext(stripTypeScriptTypes('class Page{'+method+'};globalThis.Page=Page;'),c);
 const page=new c.Page;Object.assign(page,{exportBusy:false,exportPickerOpen:false,busy:false,selected:['a','b'],exportApplyRules:false,
 selectedBookRows:()=>books,context:()=>({cacheDir:'fixture-cache'}),restoreWindowStyle:()=>calls.push('style'),toast:n=>note=n,filter:()=>{}});
 await page.exportSelected();assert.deepEqual(calls,['picker','style','prepare:a','worker']);assert.equal(note,'1:1');
});

test('modern picker URI need not be pre-created; one worker creates the exact absent destination and preserves the source',async()=>{
 const h=fixture([['甲😀']]);
 try{
   fs.unlinkSync(h.target);const before=fs.readFileSync(h.source);
   await h.run(rules);
   assert.equal(fs.readFileSync(h.target,'utf8'),buildExportContent({title:' 合成书 ',author:' 作者 '},[{title:'',paragraphs:['甲😀']}],rules));
   assert.deepEqual(fs.readFileSync(h.source),before);assert.equal(h.temp().length,0);
 }finally{h.close()}
});

test('ordinary short paragraphs accumulate synchronously and only actual bounded flush yields',async()=>{
 const h=fixture([["seed"]]);let fd;
 try{const output=path.join(h.dir,'direct.txt');fd=await h.context.fs.open(output,h.context.fs.OpenMode.CREATE|h.context.fs.OpenMode.WRITE_ONLY);const guard=()=>true;const writer=new h.context.ExportWriter(fd.fd,guard);
  const parts=Array.from({length:100000},(_,i)=>'line '+i+' sample \u{1f600}\n');let awaits=0;for(const part of parts){const work=writer.append(part);if(work){awaits++;await work;}}
  assert.equal(writer.append(''),undefined);assert.equal(await writer.finish(),Buffer.byteLength(parts.join('')));
  assert.ok(awaits>1&&awaits<100);assert.equal(h.stats.writes,awaits+1);assert.deepEqual(fs.readFileSync(output),Buffer.from(parts.join('')));assert.ok(h.stats.maxBytes<=65536*4);
 }finally{if(fd)await h.context.fs.close(fd);h.close()}
});
test('failed stage write or cancellation across flushed batches retains original and leaves destination unchanged',async()=>{
 for(const fail of [true,false]){const h=fixture(Array.from({length:12},()=>Array.from({length:100},()=> 'synthetic '+ 'x'.repeat(4000))),{writeFail:fail});try{const original=fs.readFileSync(h.source);await assert.rejects(h.run([],h.target,()=>fail||h.stats.writes<2),fail?/stage write failure/:/canceled/);assert.ok(h.stats.writes>=2);assert.equal(h.stats.copy,0);assert.equal(h.stats.truncate,0);assert.deepEqual(fs.readFileSync(h.source),original);assert.equal(fs.readFileSync(h.target,'utf8'),'');assert.equal(h.temp().length,0);}finally{h.close()}}
});

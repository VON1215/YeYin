import {ReadingSessionGate} from '../entry/src/main/ets/service/ReadingSessionGate.ts';
import * as formats from '../entry/src/main/ets/model/BookFormats.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {TXT_AUTHOR_VERSION} from '../entry/src/main/ets/service/TxtMetadata.ts';
const src=fs.readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
const start=src.indexOf('  static async prepare(id: string)');
const end=src.indexOf('\n  static async books(',start);
assert.ok(start>=0&&end>start);
function harness({root='',uri='file://docs/original.txt',fallback='',fingerprint='7:1',actual='7:1'}={}){
 const calls=[];
 const book={id:'original',title:'Original fixture',format:'txt',uri,sourceRoot:root,fingerprint,parserVersion:4,authorVersion:TXT_AUTHOR_VERSION,chapters:[{start:0,end:20}],toc:[]};
 const row=(kind)=>({goToFirstRow:()=>kind==='book'||!!fallback,getString:n=>kind==='book'?JSON.stringify(book):fallback,getLong:n=>n===1?2:n===2?3:n===3?5:9,getDouble:()=>4,close:()=>calls.push('close:'+kind)});
 const context={readingSessionGate:new ReadingSessionGate(),...formats,
  PARSER_VERSION:4,EPUB_TOC_VERSION:6,txtAuthorNeedsScan:()=>false,
  BookTasks:{source:async(uri,root)=>{calls.push('resolve:'+root);return root&&uri.startsWith('/')?root+'/original.txt':uri;},info:async()=>{calls.push('fingerprint');return actual;},index:async(u)=>{calls.push('index');return {...book,uri:u};}},
  console:{info(){}},
 };
 vm.runInNewContext(stripTypeScriptTypes('class Library{'+src.slice(start,end)+'\n};globalThis.Library=Library;'),context);
 Object.assign(context.Library,{loadAccountReadingPosition:async()=>{},resumeAccountReadingScope:async()=>{},progressQueue:Promise.resolve(),db:()=>({querySql:async(sql)=>{const kind=sql.includes('folder_books')?'root':'book';calls.push('query:'+kind);return row(kind);}}),activate:async(uri)=>calls.push('activate:'+uri),fileName:()=> 'original.txt',context:{filesDir:'fixture'},refreshAuthor:async()=>{},rememberPortableReset:async()=>{},attachPortablePending:async()=>{},writeRebuilt:async()=>calls.push('rebuild')});
 return {calls,prepare:()=>context.Library.prepare('original')};
}
test('R3-1 stored authorized root bypasses root lookup and no-op source worker while fingerprint is still checked',async()=>{
 const h=harness({root:'file://docs/folder'});const result=await h.prepare();
 assert.equal(result.id,'original');assert.equal(result.paragraph,3);
 assert.equal(h.calls.includes('query:root'),false);assert.equal(h.calls.some(c=>c.startsWith('resolve:')),false);assert.ok(h.calls.includes('fingerprint'));assert.ok(h.calls.includes('activate:file://docs/folder'));
});
test('R3-1 old absolute path with a legacy root still resolves through the authorized source and rebuilds safely',async()=>{
 const h=harness({uri:'/old/path/original.txt',fallback:'file://docs/folder'}); await h.prepare();
 assert.ok(h.calls.includes('query:root'));assert.ok(h.calls.includes('resolve:file://docs/folder'));assert.ok(h.calls.includes('fingerprint'));assert.ok(h.calls.includes('rebuild'));
});
test('R3-1 fingerprint mismatch always rebuilds rather than trusts cached metadata',async()=>{
 const h=harness({root:'file://docs/folder',actual:'8:2'});await h.prepare();assert.ok(h.calls.includes('fingerprint'));assert.ok(h.calls.includes('index'));assert.ok(h.calls.includes('rebuild'));
});

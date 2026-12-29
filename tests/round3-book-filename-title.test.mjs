import {isComicFormat} from '../entry/src/main/ets/model/BookFormats.ts';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {BOOK_TITLE_MANUAL,BOOK_TITLE_PRESERVED} from '../entry/src/main/ets/model/BookFilenameTitle.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {bookTitleFromName,filenameFromUriFallback,cleanWorkTitle,selectWorkTitle,explicitTxtWorkTitle,legacyTitleChoice} from '../entry/src/main/ets/model/BookFilenameTitle.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
test('prefer actual OPF book title over filename containing author, remove only proven title packaging',()=>{
 assert.deepEqual({...selectWorkTitle('《春山》經典文學書籍','其他名字 作者：墨雨.epub')},{title:'春山',source:'metadata'});
 assert.equal(selectWorkTitle('原作题名：副标题','文件名 作者：墨雨.epub').title,'原作题名：副标题');
 assert.equal(cleanWorkTitle('《山色》：第二部'),'《山色》：第二部');
 assert.equal(cleanWorkTitle('《山色》《海色》'),'《山色》《海色》');
 assert.equal(cleanWorkTitle('山色 - 海色'),'山色 - 海色');
 assert.equal(cleanWorkTitle('《山色》作者：墨雨'),'山色');
 assert.equal(cleanWorkTitle('山色（作者：墨雨）'),'山色');
 assert.equal(cleanWorkTitle('山色【精校版】'),'山色');
 assert.equal(cleanWorkTitle('山色（未知）'),'山色（未知）');
});
test('fallback file name decoding removes only final supported extension and known wrappers; TXT explicit header only',()=>{
 assert.equal(bookTitleFromName('A%20.B.EPUB'),'A%20.B');
 assert.equal(filenameFromUriFallback('file://docs/%E6%98%A5%E5%B1%B1.epub?foo=1'),'春山.epub');
 assert.equal(filenameFromUriFallback('C:\\Books\\A%20B.txt'),'A%20B.txt');
 assert.equal(selectWorkTitle('','春山 作者：墨雨.TXT').title,'春山');
 assert.equal(explicitTxtWorkTitle('作品名稱： 《春山》\n作者：墨雨\n第一章'),'春山');
 assert.equal(explicitTxtWorkTitle('第一章\n书名：这不是前置信息'),'');
 assert.equal(explicitTxtWorkTitle('春山\n作者：墨雨'),'');
});
test('legacy title migration only cleans proven generated OPF/filename, never manual or unknown titles',()=>{
 assert.deepEqual({...legacyTitleChoice('《春山》經典文學書籍','','春山-墨雨.epub','epub','《春山》經典文學書籍')},{title:'春山',source:'metadata'});
 assert.equal(legacyTitleChoice('《春山》經典文學書籍','','春山.epub','epub',undefined).title,'《春山》經典文學書籍');
 assert.equal(legacyTitleChoice('《春山》經典文學書籍','manual','春山.epub','epub','《春山》經典文學書籍').title,'《春山》經典文學書籍');
 assert.equal(legacyTitleChoice('《另一个》完整版','','春山.epub','epub','《春山》經典文學書籍').title,'《另一个》完整版');
 assert.equal(legacyTitleChoice('春山 作者：墨雨','','春山 作者：墨雨.txt','txt').title,'春山');
});
test('index uses actual safe title selection and independently retains author extraction; existing refresh is metadata-only CAS',()=>{
 const parsing=read('service/BookParsing.ets'),library=read('service/Library.ets');
 const scan=parsing.slice(parsing.indexOf('async function scanEpub('),parsing.indexOf('export async function bookIdentity('));
 assert.match(scan,/selectWorkTitle\(htmlText\(title\[1\]\),''\)/);
 assert.match(scan,/book.author = extractEpubAuthor\(opf, htmlText\)/);
 assert.match(parsing,/initialTitle = selectWorkTitle\('',name\)/);assert.match(parsing,/explicitTxtWorkTitle\(preview\)/);
 const refresh=library.slice(library.indexOf('private static async refreshWorkTitle('),library.indexOf('private static async reuseImportedBook('));
 assert.match(refresh,/BookTasks.epubTitle\(/);assert.match(refresh,/UPDATE books SET metadata=\? WHERE id=\? AND metadata=\?/);
 assert.doesNotMatch(refresh,/BookTasks\.(index|identity|remap)|UPDATE marks|UPDATE notes|fs\.unlink/);
});

test('real existing-book metadata cleanup changes only generated title, preserves current anchor and concurrent/manual title',async()=>{
 const source=read('service/Library.ets');
 const code=source.slice(source.indexOf('private static async refreshWorkTitle('),source.indexOf('private static async reuseImportedBook('));
 function harness({manual=false,concurrent=false,missing=false}={}){
  const original='《春山》經典文學書籍',book={id:'a'.repeat(64),format:'epub',uri:'file://docs/book.epub',title:original,titleSource:manual?'manual':'',author:'墨雨',fingerprint:'12:1',cache:'cache',chapter:3,paragraph:4,character:5,chapters:[{path:'original.xhtml'}]};
  let metadata=JSON.stringify(book),writes=0,scans=0;
  const db={beginTransaction(){},commit(){},rollBack(){},async querySql(){return{goToFirstRow:()=>true,getString:()=>metadata,getLong:i=>i===1?8:1,close(){}}},async executeSql(sql,args){assert.match(sql,/^UPDATE books SET metadata=\? WHERE id=\? AND metadata=\?$/);writes++;if(concurrent){metadata=JSON.stringify({...JSON.parse(metadata),title:'并发手动名称',titleSource:'manual'});return}if(metadata===args[2])metadata=args[0]}};
  const ctx={isComicFormat,cleanWorkTitle,legacyTitleChoice,BOOK_TITLE_MANUAL,BOOK_TITLE_PRESERVED,readingDataBookIdValid:()=>false,
    BookTasks:{async epubTitle(){scans++;if(missing)throw Error('cache absent');return original}}};
  vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Library{'+code+'};globalThis.L=Library;'),ctx);
  Object.assign(ctx.L,{db:()=>db,fileName:()=> 'book.epub',context:{filesDir:'fixture'}});
  return {book,async run(){await ctx.L.refreshWorkTitle(book)},raw:()=>JSON.parse(metadata),writes:()=>writes,scans:()=>scans};
 }
 const h=harness();await h.run();assert.equal(h.book.title,'春山');assert.equal(h.raw().title,'春山');assert.equal(h.raw().author,'墨雨');assert.equal(h.raw().chapter,3);assert.equal(h.raw().paragraph,4);assert.equal(h.raw().character,5);assert.equal(h.raw().chapters[0].path,'original.xhtml');assert.equal(h.writes(),1);
 await h.run();assert.equal(h.scans(),1);
 const manual=harness({manual:true});await manual.run();assert.equal(manual.scans(),0);assert.equal(manual.writes(),0);
 const stale=harness({concurrent:true});await stale.run();assert.equal(stale.raw().title,'并发手动名称');assert.notEqual(stale.book.title,'春山');
 const missing=harness({missing:true});await missing.run();assert.equal(missing.writes(),0);
});
test('TXT explicitly labelled title icon and author field on same header identify title independently',()=>{
 for(const [header,expected] of [
  ['📖 书名：合成春山\n👤 作者：林舟','合成春山'],
  ['📚 書名：合成春山','合成春山'],
  ['📖 作品名称：《合成春山》','合成春山'],
  ['书名：合成春山；作者：林舟','合成春山'],
  ['书名：合成春山 | Author: Alice North','合成春山'],
  ['书名：合成春山 - 著：林舟','合成春山'],
  ['书名：合成春山；副标题','合成春山；副标题'],
  ['书名：作者：一个故事','作者：一个故事'],
  ['普通文字 📖 书名：合成春山',''],
  ['📖 合成春山',''],
  ['第一章 故事\n📖 书名：合成春山',''],
 ]) assert.equal(explicitTxtWorkTitle(header),expected,header);
 assert.deepEqual({...selectWorkTitle(explicitTxtWorkTitle('📖 书名：合成春山；作者：林舟'),'unrelated.txt')},{title:'合成春山',source:'metadata'});
});
import {extractTxtAuthor} from '../entry/src/main/ets/service/TxtMetadata.ts';
test('one explicit composite TXT metadata header identifies both title and author, not adjacent prose',()=>{
 const header='📖 书名：合成春山；作者：林舟';
 assert.equal(explicitTxtWorkTitle(header),'合成春山');
 assert.equal(extractTxtAuthor(header),'林舟');
 assert.equal(extractTxtAuthor('📖 普通正文；作者：林舟'),'');
});

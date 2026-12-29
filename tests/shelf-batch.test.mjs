import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {EXPORT_BASE_MAX,applyExportRules,batchDeleteCopy,buildExportContent,deleteResultMessage,exportBaseName,exportFileName,exportFolderLabel,exportLocationLabel,exportResultMessage,uniqueExportNames} from '../entry/src/main/ets/service/ShelfBatch.ts';

const book=(title,author='')=>({id:'b-'+title,title,author,format:'txt',folderUri:''});
const chapter=(title,paragraphs)=>({title,paragraphs});

test('exportBaseName strips unsafe characters, normalizes whitespace and never produces an empty name',()=>{
  assert.equal(exportBaseName('  我的/书:*?"<>|名\u0000字  '),'我的 书 名 字');
  assert.equal(exportBaseName('a\tb\nc'),'a b c');
  assert.equal(exportBaseName('...'),'未命名');
  assert.equal(exportBaseName('   '),'未命名');
  assert.equal(exportBaseName('', '  '),'未命名');
  assert.equal(exportBaseName('', '备用/名'),'备用 名');
  assert.equal(exportBaseName('书名.'),'书名');
  assert.equal(exportBaseName('正常 书 名'),'正常 书 名');
  assert.equal(exportBaseName('a/b'),'a b');
  assert.equal(exportBaseName('x'.repeat(80)).length,EXPORT_BASE_MAX);
  assert.equal(Array.from(exportBaseName('😀'.repeat(49))).length,EXPORT_BASE_MAX);
  assert.equal(Array.from(exportBaseName('😀'.repeat(48))).length,48);
  assert.equal(exportFileName(book('三体')),'三体.txt');
});

test('uniqueExportNames avoids duplicates and existing names case-insensitively without overwriting',()=>{
  const books=[book('同名'),book('同名'),book('Book'),book('book'),book(''),book('')];
  assert.deepEqual(uniqueExportNames(books,['book.TXT']),['同名.txt','同名 (2).txt','Book (2).txt','book (3).txt','未命名.txt','未命名 (2).txt']);
  assert.deepEqual(uniqueExportNames([]),[]);
  assert.deepEqual(uniqueExportNames([book('A')],['a.txt','A (2).txt','a (3).txt']),['A (4).txt']);
  assert.deepEqual(uniqueExportNames([book('同名'),book('同名')]),['同名.txt','同名 (2).txt']);
});

test('applyExportRules is literal, ordered, tolerant of empty from and supports deletion',()=>{
  assert.equal(applyExportRules('一得一失', [{from:'一得',to:'A'},{from:'一失',to:'B'}]),'AB');
  assert.equal(applyExportRules('aa', [{from:'a',to:'aa'}]),'aaaa');
  assert.equal(applyExportRules('abc', [{from:'',to:'x'}]),'abc');
  assert.equal(applyExportRules('abc', [{from:'b',to:''}]),'ac');
  assert.equal(applyExportRules('ab', [{from:'a',to:'x'},{from:'x',to:'y'}]),'yb');
  assert.equal(applyExportRules('a.b axb', [{from:'a.b',to:'Z'}]),'Z axb');
  assert.equal(applyExportRules('😀与😀', [{from:'😀',to:'星'}]),'星与星');
  assert.equal(applyExportRules('原文', []),'原文');
});

test('buildExportContent writes title, optional author and chapter/paragraph structure with rules applied to body',()=>{
  const text=buildExportContent(book('测试书','张三'),[chapter('第一章 开端',['  第一段 ', '', '第二段 A']),chapter('',['第三章无题 A']),chapter('第二卷',['   '])],[{from:'A',to:'B'}]);
  assert.equal(text,'《测试书》\n作者：张三\n\n第一章 开端\n\n第一段\n\n第二段 B\n\n第三章无题 B\n\n第二卷\n');
  const noAuthor=buildExportContent(book('  '),[],[]);
  assert.equal(noAuthor,'《未命名》\n');
  const noAuthorWithAuthorBlank=buildExportContent(book('书','   '),[chapter('',['正文'])]);
  assert.equal(noAuthorWithAuthorBlank,'《书》\n\n正文\n');
  const cleaned=buildExportContent(book('书'),[chapter('',['a','b','c'])],[{from:'b',to:''}]);
  assert.equal(cleaned,'《书》\n\na\n\nc\n');
  const removed=buildExportContent(book('书'),[chapter('',['删掉','留下'])],[{from:'删掉',to:''}]);
  assert.equal(removed,'《书》\n\n留下\n');
  assert.ok(!removed.includes('作者：'));
  assert.equal(removed.endsWith('\n'),true);
  assert.ok(!removed.endsWith('\n\n'));
});

test('batchDeleteCopy defaults to shelf-only removal and makes local deletion opt-in',()=>{
  const def=batchDeleteCopy(3,0,false);
  assert.equal(def.title,'删除选中的 3 项？');
  assert.equal(def.localOption,true);
  assert.equal(def.confirm,'移出书架');
  assert.match(def.message,/仅从书架移除/);
  assert.match(def.message,/原文件仍保留在设备上/);
  assert.ok(!/不可恢复|本地文件会/.test(def.message));
  assert.equal(def.checkbox,'同时删除本地文件（不可恢复）');
  assert.ok(!/删除本地文件/.test(def.confirm));
  const on=batchDeleteCopy(3,0,true);
  assert.equal(on.localOption,true);
  assert.match(on.message,/本地文件会同时删除且不可恢复/);
  assert.equal(on.confirm,'删除本地文件并移出');
  assert.match(on.note,/书签和笔记仍保留/);
  const mixed=batchDeleteCopy(2,1,true);
  assert.equal(mixed.title,'删除选中的 3 项？');
  assert.match(mixed.note,/文件夹仅断开连接，不会删除其中的文件/);
  const foldersOnly=batchDeleteCopy(0,2,true);
  assert.equal(foldersOnly.localOption,false);
  assert.equal(foldersOnly.checkbox,'');
  assert.equal(foldersOnly.confirm,'移出书架');
  assert.ok(!/本地文件会/.test(foldersOnly.message));
  assert.match(foldersOnly.note,/文件夹仅断开连接/);
  const clamped=batchDeleteCopy(-2,1,true);
  assert.equal(clamped.title,'删除选中的 1 项？');
  assert.equal(clamped.localOption,false);
});

test('exportFolderLabel and exportLocationLabel decode file URIs and summarize multiple directories',()=>{
  assert.equal(exportFolderLabel('file://docs/storage/Users/currentUser/Download'),'/docs/storage/Users/currentUser/Download');
  assert.equal(exportFolderLabel('file://docs/storage/Users/currentUser/Download/'),'/docs/storage/Users/currentUser/Download');
  assert.equal(exportFolderLabel('file:///storage/emulated/0/Download/%E4%B9%A6%E7%B1%8D'),'/storage/emulated/0/Download/书籍');
  assert.equal(exportFolderLabel('file:///storage/emulated/0/Download/x.txt?token=1#frag'),'/storage/emulated/0/Download/x.txt');
  assert.equal(exportFolderLabel(''),'');
  assert.equal(exportLocationLabel(['file://docs/storage/Users/currentUser/Download/甲.txt','file://docs/storage/Users/currentUser/Download/乙.txt']),'/docs/storage/Users/currentUser/Download');
  assert.equal(exportLocationLabel(['file://docs/storage/Users/currentUser/Download/甲.txt','file://docs/storage/Users/currentUser/Documents/乙.txt']),'/docs/storage/Users/currentUser/Download 等');
  assert.equal(exportLocationLabel(['file:///storage/emulated/0/Download/%E4%B9%A6.txt']),'/storage/emulated/0/Download');
  assert.equal(exportLocationLabel([]),'');
});

test('export and delete result messages report success, partial and empty outcomes',()=>{
  assert.equal(exportResultMessage(3,0,'/storage/emulated/0/Download'),'已导出 3 本至 /storage/emulated/0/Download');
  assert.equal(exportResultMessage(2,1,'/storage/emulated/0/Download'),'已导出 2 本至 /storage/emulated/0/Download；1 本失败');
  assert.equal(exportResultMessage(0,2,''),'未导出任何书籍，2 本失败');
  assert.equal(exportResultMessage(0,0,''),'未导出任何书籍');
  assert.equal(deleteResultMessage(3,0,0),'已移出 3 项');
  assert.equal(deleteResultMessage(2,1,0),'已移出 2 项；1 个本地文件未能删除，相关书籍已保留');
  assert.equal(deleteResultMessage(1,1,2),'已移出 1 项；1 个本地文件未能删除，相关书籍已保留；2 项移除失败');
  assert.equal(deleteResultMessage(0,0,0),'未移除任何项目');
});

test('pure shelf batch module stays free of ArkUI and CoreFileKit imports',()=>{
  const source=readFileSync(new URL('../entry/src/main/ets/service/ShelfBatch.ts',import.meta.url),'utf8');
  assert.ok(!/@kit\.|from ['"]\.\.?\//.test(source),'ShelfBatch.ts must be self-contained so Node can import it');
});

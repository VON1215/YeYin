import * as mobiFormats from '../entry/src/main/ets/model/BookFormats.ts';
import {MOBI_PARSER_VERSION,MOBI_TOC_VERSION} from '../entry/src/main/ets/model/MobiBookModel.ts';
const formatHelpers={...mobiFormats,MOBI_PARSER_VERSION,MOBI_TOC_VERSION};
import {txtFindLf,txtLastLf,txtLfWidth,txtBomLength} from '../entry/src/main/ets/service/TxtStructure.ts';
import { explicitTxtWorkTitle, BOOK_TITLE_METADATA } from '../entry/src/main/ets/model/BookFilenameTitle.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterHeadings, txtChapterRanges, paragraphSlices, isTxtVolumeHeading, TXT_TOC_VERSION } from '../entry/src/main/ets/service/TxtStructure.ts';
import { extractTxtAuthor, TXT_AUTHOR_PREVIEW_BYTES, TXT_AUTHOR_VERSION } from '../entry/src/main/ets/service/TxtMetadata.ts';
import { epubTocTitle, flattenEpubTocCandidate, parseNcxNodes, groupedTxtTocEntries } from '../entry/src/main/ets/model/EpubToc.ts';
import { extractEpubRich, epubReaderIndentEm, epubInternalHref, remapEpubRichRuns, buildEpubRichSpans, EpubRichPageBlock } from '../entry/src/main/ets/model/EpubRichText.ts';

test('R3-28: real TXT chapters survive across 64KB I/O blocks without generated contents sections', () => {
  const body='这里是专用原创回归文字。\n'.repeat(12000);
  const text='第一章 清晨\n'+body+'第二章 午后\n'+body+'第三章 晚风\n结尾。';
  const sections=txtChapterRanges(chapterHeadings(text),0,text.length,false);
  assert.equal(sections.length,3);
  assert.deepEqual(sections.map(s=>s.title),['第一章 清晨','第二章 午后','第三章 晚风']);
  assert.ok(sections[0].end-sections[0].start>65536);
  assert.equal(sections.map(s=>text.slice(s.start,s.end)).join(''),text);
  const paragraphs=paragraphSlices(text.slice(sections[0].start,sections[0].end));
  assert.ok(paragraphs.length>12000); assert.ok(paragraphs.every(p=>p.text.length<=1000));
});
test('R3-28: only a real preface gets one contents entry; heading-free text stays one real section', () => {
  const text='原创序文。\n第一章 开始\n正文。';
  const sections=txtChapterRanges(chapterHeadings(text),0,text.length,true);
  assert.deepEqual(sections.map(s=>s.title),['正文','第一章 开始']);
  assert.equal(txtChapterRanges([],0,2000000,true).length,1);
  assert.equal(txtChapterRanges([],0,2000000,true)[0].end,2000000);
  assert.throws(()=>txtChapterRanges([{offset:10,title:'a'},{offset:5,title:'b'}],0,20,false));
});
test('R3-28: a chunk starting inside a long prose line cannot manufacture a chapter heading', () => {
  assert.deepEqual(chapterHeadings('第一章的字样出现在行中。\n第二章 夜色\n',false).map(h=>h.title),['第二章 夜色']);
  assert.deepEqual(chapterHeadings('\n第二章 夜色\n',false).map(h=>h.title),['第二章 夜色']);
});
test('R3-8: converter-generated EPUB labels yield to meaningful XHTML headings, authored labels remain', () => {
  const ncx='<ncx><navMap><navPoint><navLabel><text>正文 · 1</text></navLabel><content src="a.xhtml"/></navPoint><navPoint><navLabel><text>作者命名章节</text></navLabel><content src="b.xhtml"/></navPoint></navMap></ncx>';
  const toc=flattenEpubTocCandidate(parseNcxNodes(ncx),href=>href,['a.xhtml','b.xhtml'],['第一章 清晨','第二章 午后']);
  assert.deepEqual(toc.map(t=>t.title),['第一章 清晨','作者命名章节']);
  assert.equal(epubTocTitle('正文 · 22','雨后的街道',21),'雨后的街道');
  assert.equal(epubTocTitle('正文故事','第一章',0),'正文故事');
  assert.equal(epubTocTitle('第 1 节','开卷',0),'开卷');
});
test('R3-21: body indentation uses reader policy without erasing original CSS or heading/TOC semantics', () => {
  const rich=extractEpubRich('<html><body><h2>原创章名</h2><p>正文第一段。</p><p><a href="two.xhtml">前往第二章</a></p><p style="text-align:center">题记</p></body></html>',['body { text-indent:0em; }']);
  assert.equal(rich.valid,true);assert.equal(rich.items[1].indentEm,0);
  assert.equal(epubReaderIndentEm(rich.items[0]),0);assert.equal(epubReaderIndentEm(rich.items[1]),2);
  assert.equal(epubReaderIndentEm(rich.items[2]),0);assert.equal(epubReaderIndentEm(rich.items[3]),0);
});
test('R3-21: internal EPUB links survive extraction, transformed anchors and paint-span merging', () => {
  const rich=extractEpubRich('<p><a href="one.xhtml#scene">甲章</a><a href="two.xhtml">乙章</a>正文</p>');
  const runs=rich.items[0].runs;
  assert.equal(runs[0].href,'one.xhtml#scene');assert.equal(runs[1].href,'two.xhtml');
  const remapped=remapEpubRichRuns(runs,[0,1,2,3,4,5],6);
  const block=new EpubRichPageBlock();block.text=rich.paragraphs[0];block.start=0;block.end=block.text.length;
  const spans=buildEpubRichSpans(block,remapped,22,'#000000',-1,-1,'','');
  assert.deepEqual(spans.map(s=>s.href),['one.xhtml#scene','two.xhtml','']);
  assert.equal(spans.map(s=>s.text).join(''),block.text);
  for(const href of ['javascript:alert(1)','https://example.com','file:///secret','/absolute.xhtml','%2fabsolute.xhtml','bad\\path','#bad\nanchor'])assert.equal(epubInternalHref(href),'');
  assert.equal(epubInternalHref('../Text/one%20chapter.xhtml#part'),'../Text/one%20chapter.xhtml#part');
});

import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
const parsingSource=fs.readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets',import.meta.url),'utf8');
const scannerSource=parsingSource.slice(parsingSource.indexOf('class TxtHeadInfo'),parsingSource.indexOf('function epubPackagePath(')).replace('export function scanTxtAuthor','function scanTxtAuthor');
test('R3-28 actual scanner preserves byte offsets after a UTF-8 character split at the 64KiB block',()=>{
  const text='a'.repeat(65535)+'\u4e2d\n\u7b2c\u4e8c\u7ae0 \u591c\u8272\nbody';
  const bytes=new TextEncoder().encode(text);
  const book={encoding:'utf-8',author:'',chapters:[]};
  class Chapter {}
  class HeadingMatch {}
  const context={book,Chapter,HeadingMatch,txtFindLf,txtLastLf,txtLfWidth,txtBomLength,chapterHeadings,txtChapterRanges,isTxtVolumeHeading,TXT_TOC_VERSION,groupedTxtTocEntries,
    util:{TextEncoder:{create:()=>({encodeInto:s=>new TextEncoder().encode(s)})}},
    decode:(bytes,encoding)=>new TextDecoder(encoding).decode(bytes),
    readBytes:(fd,start,length)=>bytes.subarray(start,start+length),
    extractTxtAuthor,TXT_AUTHOR_PREVIEW_BYTES,TXT_AUTHOR_VERSION,explicitTxtWorkTitle,BOOK_TITLE_METADATA};
  vm.createContext(Object.assign(context,formatHelpers));
  vm.runInContext(stripTypeScriptTypes(scannerSource)+'\nscanTxt(book,0,'+bytes.length+');',context);
  const expected=new TextEncoder().encode(text.slice(0,text.indexOf('\u7b2c\u4e8c\u7ae0'))).length;
  assert.equal(book.chapters.length,2);
  assert.equal(book.chapters[1].start,expected);
  assert.equal(book.chapters[0].end,expected);
  assert.equal(new TextDecoder().decode(bytes.subarray(expected,book.chapters[1].end)),'\u7b2c\u4e8c\u7ae0 \u591c\u8272\nbody');
});

test('R3-28 actual scanner keeps GB18030 chapter positions after a split two-byte character and CRLF',()=>{
  const encoder=new TextEncoder();
  const heading=new Uint8Array([0xb5,0xda,0xb6,0xfe,0xd5,0xc2]);
  const bytes=Buffer.concat([Buffer.from([0xd6,0xd0]),Buffer.from('a'.repeat(65533)),Buffer.from([0xd6,0xd0,13,10]),Buffer.from(heading),Buffer.from('\r\nbody')]);
  const book={encoding:'',author:'',chapters:[]};
  class Chapter {}
  class HeadingMatch {}
  const context={book,Chapter,HeadingMatch,txtFindLf,txtLastLf,txtLfWidth,txtBomLength,chapterHeadings,txtChapterRanges,isTxtVolumeHeading,TXT_TOC_VERSION,groupedTxtTocEntries,
    decode:(bytes,encoding)=>new TextDecoder(encoding).decode(bytes),
    readBytes:(fd,start,length)=>bytes.subarray(start,start+length),
    extractTxtAuthor,TXT_AUTHOR_PREVIEW_BYTES,TXT_AUTHOR_VERSION,explicitTxtWorkTitle,BOOK_TITLE_METADATA};
  vm.createContext(Object.assign(context,formatHelpers));
  vm.runInContext(stripTypeScriptTypes(scannerSource)+'\nscanTxt(book,0,'+bytes.length+');',context);
  assert.equal(book.encoding,'gb18030');
  assert.equal(book.chapters.length,2);
  assert.equal(book.chapters[1].start,65539);
  assert.equal(book.chapters[1].title,'\u7b2c\u4e8c\u7ae0');
});

import { extractEpubText } from '../entry/src/main/ets/service/EpubText.ts';
test('R3-21 encoded control characters and malformed percent escapes in fragments are rejected before resolving',()=>{
  for(const href of ['two.xhtml#bad%0aanchor','#bad%00anchor','#bad%FF','two.xhtml#bad%7Fanchor'])assert.equal(epubInternalHref(href),'');
  assert.equal(epubInternalHref('two.xhtml#%E4%B8%AD'),'two.xhtml#%E4%B8%AD');
});
test('R3-21 actual resolver restricts navigation to the indexed spine and resolves encoded fragment positions',()=>{
  const resolveSource=parsingSource.slice(parsingSource.indexOf('function resolve('),parsingSource.indexOf('// Validate the central directory'));
  const dirSource=parsingSource.slice(parsingSource.indexOf('function chapterDir('),parsingSource.indexOf('function richStyles('));
  const linkSource=parsingSource.slice(parsingSource.indexOf('export function resolveEpubLink('),parsingSource.indexOf('/** Preserve actual source positions')).replace('export function','function');
  class BookAnchor{chapter=0;paragraph=0;character=0;}
  const root='/fictional-cache';
  const book={format:'epub',cache:root,chapters:[{path:root+'/Text/one.xhtml'},{path:root+'/Text/two chapter.xhtml'}]};
  const readPaths=[];
  const context={BookAnchor,book,epubInternalHref,extractEpubText,readText:path=>{
    readPaths.push(path);
    assert.ok(book.chapters.some(c=>c.path===path));
    return '<p>Original opening.</p><p id="\u4e2d">An original target.</p>';
  }};
  vm.createContext(Object.assign(context,formatHelpers));
  const code=stripTypeScriptTypes(resolveSource+dirSource+linkSource);
  const get=href=>vm.runInContext(code+';resolveEpubLink(book,0,'+JSON.stringify(href)+')',vm.createContext({...formatHelpers,...context}));
  const anchor=get('two%20chapter.xhtml#%E4%B8%AD');
  assert.equal(anchor.chapter,1); assert.equal(anchor.paragraph,1); assert.equal(anchor.character,0);
  assert.equal(get('#%E4%B8%AD').chapter,0);
  assert.equal(get('two%20chapter.xhtml').chapter,1);
  assert.equal(get('two%20chapter.xhtml#missing'),null);
  assert.equal(get('../../outside.xhtml#target'),null);
  assert.equal(get('https%3A%2F%2Fevil.example#target'),null);
  assert.equal(get('unindexed.xhtml#target'),null);
  assert.equal(get('two%20chapter.xhtml#bad%00anchor'),null);
  assert.equal(readPaths.length,3);
});

test('R3-28 remap of a reading anchor exactly at the document end must stay in the final real chapter',()=>{
  const source='First chapter\nOpening.\nFinal chapter\nClosing.';
  const bytes=new TextEncoder().encode(source);
  const finalStart=source.indexOf('Final chapter');
  const chapters=[{start:0,end:finalStart},{start:finalStart,end:bytes.length}];
  const old={format:'txt',chapters};
  const rebuilt={format:'txt',chapters,uri:'fixture',encoding:'utf-8'};
  class BookAnchor {chapter=0; paragraph=0; character=0;}
  const remapSource=parsingSource.slice(parsingSource.indexOf('export function remapBookAnchors('),parsingSource.indexOf('export function scanFolder(')).replace('export function','function');
  const context={old,rebuilt,BookAnchor,paragraphSlices,fs:{OpenMode:{READ_ONLY:0},openSync:()=>({fd:0}),closeSync:()=>{}},
    util:{TextEncoder:{create:()=>({encodeInto:s=>new TextEncoder().encode(s)})}},
    readBytes:(fd,start,length)=>bytes.subarray(start,start+length),decode:bytes=>new TextDecoder().decode(bytes)};
  vm.createContext(Object.assign(context,formatHelpers));
  const result=vm.runInContext(stripTypeScriptTypes(remapSource)+'\nremapBookAnchors(old,rebuilt,[{chapter:1,paragraph:1,character:8}]);',context);
  assert.equal(result[0].chapter,1);
  assert.equal(result[0].paragraph,1);
  assert.equal(result[0].character,8);
});

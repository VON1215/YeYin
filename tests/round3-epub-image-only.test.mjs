import * as mobiFormats from '../entry/src/main/ets/model/BookFormats.ts';
import {MOBI_PARSER_VERSION,MOBI_TOC_VERSION} from '../entry/src/main/ets/model/MobiBookModel.ts';
const formatHelpers={...mobiFormats,MOBI_PARSER_VERSION,MOBI_TOC_VERSION};
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {extractEpubRich,paginateEpubRich} from '../entry/src/main/ets/model/EpubRichText.ts';
import {extractEpubText} from '../entry/src/main/ets/service/EpubText.ts';
const source=fs.readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets',import.meta.url),'utf8');
test('SVG image references become true image extras, no text or artificial anchors',async()=>{
  const html='<html><body><svg viewBox="0 0 120 180"><image xlink:href="../Images/cover.webp" width="120" height="180"/></svg></body></html>';
  const rich=extractEpubRich(html);assert.deepEqual(rich.paragraphs,extractEpubText(html).paragraphs);assert.equal(rich.paragraphs.length,0);
  assert.equal(rich.extras.length,1);assert.equal(rich.extras[0].src,'../Images/cover.webp');assert.equal(rich.extras[0].paragraph,0);
  const extra=rich.extras[0];extra.imageWidth=120;extra.imageHeight=180;extra.path='fixture/cover.webp';
  const pages=await paginateEpubRich(rich,200,300,8,()=>{throw Error('no text measure');});
  assert.equal(pages.length,1);assert.equal(pages[0].blocks[0].kind,'image');
});
test('mixed HTML image, SVG image and ordinary text retain exact original paragraph anchors',()=>{
  const html='<p>Original start.</p><svg:svg><svg:image href="relative%20photo.webp"/></svg:svg><p>Original end.</p><img src="tail.webp"/>';
  const rich=extractEpubRich(html);assert.deepEqual(rich.paragraphs,extractEpubText(html).paragraphs);
  assert.deepEqual(rich.extras.map(e=>[e.src,e.paragraph]),[['relative%20photo.webp',1],['tail.webp',2]]);
});
test('index only keeps image-only documents with actual supported local image, and rich loader accepts verified extras-only',()=>{
  assert.match(source,/if \(!extracted\.paragraphs\.length && !enrichRichExtras\(book, chapter, extractEpubRich\(html\)\.extras\)\.some/);
  assert.match(source,/rich\.extras = enrichRichExtras\(book, chapter, rich\.extras, cacheDependencies\);\s*rich\.cacheDependencies=cacheDependencies;\s*if \(!rich\.paragraphs\.length && !rich\.extras\.some/);
  assert.doesNotMatch(source,/!rich\.valid \|\| !rich\.paragraphs\.length/);
});
test('image asset references leave percent decoding to the confined resolve helper exactly once',()=>{
 const fn=source.slice(source.indexOf('function enrichRichExtras('),source.indexOf('export function loadChapterRich('));
 assert.doesNotMatch(fn,/decodeURIComponent/);
 assert.match(fn,/resolve\(book\.cache, base, src\)/);
});
test('EPUB v4 -> v5 remap preserves repeated spine occurrence, paragraph and character and rejects missing paths',async()=>{
 const vm=await import('node:vm');const {stripTypeScriptTypes}=await import('node:module');
 const fn=source.slice(source.indexOf('export function remapBookAnchors('),source.indexOf('export function scanFolder(')).replace('export function','function');
 class BookAnchor{chapter=0;paragraph=0;character=0;}
 const context={BookAnchor,old:{format:'epub',parserVersion:4,chapters:[{path:'/cache/a.xhtml'},{path:'/cache/a.xhtml'},{path:'/cache/b.xhtml'}]},rebuilt:{format:'epub',parserVersion:5,chapters:[{path:'/cache/cover.xhtml'},{path:'/cache/a.xhtml'},{path:'/cache/section.xhtml'},{path:'/cache/a.xhtml'},{path:'/cache/b.xhtml'}]}};
 vm.createContext(Object.assign(context,formatHelpers));vm.runInContext(stripTypeScriptTypes(fn),context);
 const points=vm.runInContext('remapBookAnchors(old,rebuilt,[{chapter:0,paragraph:3,character:4},{chapter:1,paragraph:9,character:7},{chapter:2,paragraph:1,character:1}])',context);
 assert.deepEqual(Array.from(points,p=>[p.chapter,p.paragraph,p.character]),[[1,3,4],[3,9,7],[4,1,1]]);
 context.rebuilt.chapters.pop();assert.throws(()=>vm.runInContext('remapBookAnchors(old,rebuilt,[{chapter:2,paragraph:1,character:1}])',context));
});
test('format-specific parser versions protect TXT and incompatible deferred reading data',()=>{
 const books=fs.readFileSync(new URL('../entry/src/main/ets/model/Books.ets',import.meta.url),'utf8');
 const lib=fs.readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
 const pending=fs.readFileSync(new URL('../entry/src/main/ets/service/PendingReadingBackup.ets',import.meta.url),'utf8');
 assert.match(books,/PARSER_VERSION: number = 6;/);assert.match(books,/EPUB_PARSER_VERSION: number = 5;/);
 assert.match(source,/book\.parserVersion = EPUB_PARSER_VERSION/);
 assert.match(lib,/book\.parserVersion !== \(book\.format === 'epub' \? EPUB_PARSER_VERSION : PARSER_VERSION\)/);
 assert.match(pending,/WHERE book_id=\? AND parser_version=\?', \[book\.id,book\.parserVersion\]/);
});

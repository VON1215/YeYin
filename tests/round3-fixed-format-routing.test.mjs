import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as formats from '../entry/src/main/ets/model/BookFormats.ts';
import {bookTitleFromName} from '../entry/src/main/ets/model/BookFilenameTitle.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
test('extension registry preserves actual format, aliases are limited to comic and Kindle family, >2GiB only supported large archive',()=>{
 for(const ext of ['TXT','ePub','Pdf','CBZ','ZiP','MOBI','AZW3']){assert.equal(formats.bookFormatFromName('sample.'+ext),ext.toLowerCase());assert.equal(bookTitleFromName('sample.'+ext),'sample');}
 for(const ext of ['rar','cba','exe'])assert.equal(formats.bookFormatFromName('sample.'+ext),'');
 assert(formats.equivalentBookFormat('cbz','zip'));assert(!formats.equivalentBookFormat('txt','zip'));
 assert.doesNotThrow(()=>formats.validateBookSize('zip',2*1024**3+75));
 assert.throws(()=>formats.validateBookSize('txt',2*1024**3+75));assert.throws(()=>formats.validateBookSize('zip',16*1024**3+1));
 assert.equal(formats.fixedPageProgress(0,1000),10);assert.equal(formats.fixedPageProgress(999,1000),10000);
 assert(!formats.fixedPagePositionValid(4,4,0,0));assert(!formats.fixedPagePositionValid(2,4,1,0));
});
test('viewport decode stays within bounded pixels and dimensions, panoramic images retain aspect',()=>{
 for(const [w,h] of [[4000,2000],[2000,4000],[32768,1250],[100,100]]){
   const [x,y]=formats.comicDecodeSize(w,h,1080,2400);assert(x<=1080&&y<=2400&&x*y<=8e6&&x<=w&&y<=h);assert(Math.abs(x/y-w/h)/Math.max(x/y,w/h)<0.04);
 }
 assert.throws(()=>formats.comicDecodeSize(32768,32768,1080,2400));
});
test('fixed metadata and portable anchors preserve format, no copied source/entry metadata in archive',()=>{
 const code=read('model/ReadingDataArchive.ts').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 const ctx={};vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(code)+';globalThis.api={ReadingDataArchive,ReadingDataBook,ReadingDataProgress,readingDataMetadataProjection,canonicalReadingDataArchive};',ctx);
 for(const [format,version] of [['pdf',formats.FIXED_PDF_PARSER_VERSION],['zip',formats.COMIC_PARSER_VERSION],['cbz',formats.COMIC_PARSER_VERSION],['mobi',103],['azw3',103]]){
  const a=new ctx.api.ReadingDataArchive(),b=new ctx.api.ReadingDataBook();b.id='a'.repeat(64);b.parserVersion=version;
  b.metadata=ctx.api.readingDataMetadataProjection('Comic title','',format,1,true);
  b.progress=new ctx.api.ReadingDataProgress();b.progress.chapter=4;b.progress.lastRead=1;a.books=[b];
  const parsed=JSON.parse(ctx.api.canonicalReadingDataArchive(a));assert.equal(parsed.books[0].metadata.format,format);assert.equal(parsed.books[0].progress.chapter,4);
  assert(!JSON.stringify(parsed).includes('comicEntry'));assert(!JSON.stringify(parsed).includes('sourceRoot'));
 }
});
test('fixed reader routes separately and indexes original source only; worker transports one entry and bounds active decoding',()=>{
 const parsing=read('service/BookParsing.ets'),comic=read('service/ComicBook.ets'),tasks=read('service/ComicPageTasks.ets'),view=read('components/ComicFixedPageView.ets'),reader=read('pages/FixedReader.ets'),backup=read('service/ReadingAnchorTasks.ets');
 assert.match(parsing,/else if \(isComicFormat\(book.format\)\) \{ await scanComicBook/);
 assert.match(comic,/index.entries.forEach/);assert.match(comic,/desiredSize/);assert.match(comic,/entry,COVER_WIDTH,COVER_HEIGHT,sourceFd/);assert.doesNotMatch(comic,/unzipFile|copyFile|extractAll/);
 assert.match(tasks,/JSON.stringify\(entry\)/);assert.doesNotMatch(tasks,/JSON.stringify\(book\)/);
 assert.match(view,/ComicVisibleDecodeQueue.running/);assert.match(view,/if\(!request.active\(\)\)\{await pixels.release\(\)/);
 assert.match(reader,/Library.consumeReaderOpen/);assert.match(reader,/Library.progress\(book,fixedPageProgress/);
 assert.match(backup,/fixedPagePositionValid\(group.chapter,book.chapters.length,position.paragraph,position.character\)/);
 assert.match(read('service/BookTasks.ets'),/new taskpool.LongTask/);assert.match(read('service/BookTasks.ets'),/taskpool.terminateTask/);
});
test('width-led comic reading retains true tall-page resolution under the memory budget',()=>{
  assert.deepEqual(formats.comicReaderDecodeSize(720,5000,1316),[720,5000]);
  assert.deepEqual(formats.comicReaderDecodeSize(720,5000,2048),[720,5000]);
  for(const [w,h] of [[1080,10000],[720,30000],[2800,22000],[32768,200]]){for(const view of [1316,1440,2048]){const [x,y]=formats.comicReaderDecodeSize(w,h,view);assert(x<=Math.min(view,w)&&y<=Math.min(16384,h)&&x*y<=(view>1440?8e6:4e6));assert(Math.abs(x-y*w/h)<=Math.max(1,w/h));}}
  assert.throws(()=>formats.comicReaderDecodeSize(32768,32768,1440));
  assert.deepEqual(formats.comicReaderDecodeSize(1800,2400,2048),[1800,2400]);
});

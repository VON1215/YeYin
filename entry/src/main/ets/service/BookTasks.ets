import { BookmarkPreviewRequest, BookmarkPreviewResult, bookmarkDisplayPreview } from '../model/BookmarkPreview';
import { taskpool } from '@kit.ArkTS';
import { ShelfImportControl,importMetadataFits,ShelfReimportCandidate,REIMPORT_BATCH_SIZE } from './ShelfImport';
import { Book, BookAnchor, Chapter } from '../model/Books';
import { bookFormatFromName, isComicFormat, isMobiFormat, bookSizeLimit, FIXED_PDF_PARSER_VERSION } from '../model/BookFormats';
import { fileIo as fs } from '@kit.CoreFileKit';
import { PdfBookService } from './PdfBookService';
import { PDF_OUTLINE_VERSION,PdfOutlineEntry } from '../model/PdfBookModel';
import { MobiReadSession } from './MobiBookService';
import { mobiChapterIndex } from '../model/MobiReadingRoute';
import { selectWorkTitle } from '../model/BookFilenameTitle';
import { indexBook, bookIdentity, scanTxtAuthor, scanCachedEpubAuthor, scanCachedEpubTitle, loadChapter, loadChapterRich, loadMobiRichBatch, scanFolder, sourceInfo, authorizedSource, remapBookAnchors, resolveEpubLink } from './BookParsing';
import { EpubRichChapter } from '../model/EpubRichText';
import { SearchHit, searchParagraphs } from './BookSearch';
@Concurrent
async function workerIndex(uri: string, name: string, cache: string, identity: string,report:boolean): Promise<Book> { return await indexBook(uri, name, cache, identity,():boolean=>!taskpool.Task.isCanceled(),(phase:string):void=>{if(report&&!taskpool.Task.isCanceled()){taskpool.Task.sendData(phase);}}); }
@Concurrent
async function workerIdentity(uri: string, format:string, report:boolean): Promise<string> {
  return await bookIdentity(uri,format,true,
    ():boolean=>!taskpool.Task.isCanceled(),(done:number,total:number):void=>{
      if(report&&!taskpool.Task.isCanceled()){taskpool.Task.sendData(done,total);}
    });
}
/** PDFService is synchronous native work; keep the sole native document on
 * this worker and never transfer a PDF document, page handle or pixels to UI. */
@Concurrent
async function workerPdfIndex(uri:string,name:string,cache:string,id:string,fingerprint:string,pdfCache:string):Promise<Book>{
  const active=():boolean=>!taskpool.Task.isCanceled();
  const book=new Book();book.id=id;book.uri=uri;book.format='pdf';book.fingerprint=fingerprint;book.parserVersion=FIXED_PDF_PARSER_VERSION;
  let coverRoot='';book.cache=cache.substring(0,cache.lastIndexOf('/'))+'/pdf/'+id;
  try{fs.mkdirSync(book.cache,true);coverRoot=book.cache;}catch(_){}
  const inspected=await PdfBookService.inspect(uri,id,fingerprint,pdfCache,active,coverRoot);
  const title=selectWorkTitle(inspected.title,name);book.title=title.title;book.titleSource=title.source;book.author=inspected.author;
  book.pdfOutline=inspected.outline;book.pdfOutlineVersion=PDF_OUTLINE_VERSION;book.pdfTextExtractionAvailable=inspected.textExtractionAvailable;book.cover=inspected.cover;
  for(let page=0;page<inspected.pageCount;page++){
    if(page%128===0&&!active()){throw new Error('导入已停止');}
    const chapter=new Chapter();chapter.title='第 '+(page+1)+' 页';chapter.path='pdf:'+page;chapter.start=page;chapter.end=page+1;book.chapters.push(chapter);
  }
  if(!importMetadataFits(JSON.stringify(book))){throw new Error('PDF 页目录过大，暂无法安全保存；其他书籍可继续导入');}
  if(!active()){throw new Error('导入已停止');}return book;
}
@Concurrent
async function workerPdfOutline(uri:string,id:string,fingerprint:string,count:number):Promise<PdfOutlineEntry[]>{
  return await PdfBookService.readOutline(uri,id,fingerprint,count,():boolean=>!taskpool.Task.isCanceled());
}
@Concurrent
function workerTxtAuthor(uri: string): string { return scanTxtAuthor(uri); }
@Concurrent
function workerEpubAuthor(id: string, cache: string, cacheRoot: string): string { return scanCachedEpubAuthor(id, cache, cacheRoot); }
@Concurrent
function workerEpubTitle(id: string, cache: string, cacheRoot: string): string { return scanCachedEpubTitle(id,cache,cacheRoot); }
@Concurrent
function workerChapter(metadata: string, index: number): string[] { return loadChapter(JSON.parse(metadata) as Book, index); }
@Concurrent
function workerBookmarkPreview(metadata: string, requests: string): BookmarkPreviewResult[] {
  const paragraphs = loadChapter(JSON.parse(metadata) as Book, 0);
  const rows = JSON.parse(requests) as BookmarkPreviewRequest[];
  const result: BookmarkPreviewResult[] = [];
  for (const row of rows) {
    if (taskpool.Task.isCanceled()) { break; }
    const item = new BookmarkPreviewResult(); item.id = row.id; item.quote = bookmarkDisplayPreview(paragraphs,row);
    result.push(item);
  }
  return result;
}
@Concurrent
function workerRichChapter(metadata: string, index: number): EpubRichChapter { return loadChapterRich(JSON.parse(metadata) as Book, index); }
@Concurrent
function workerMobiRichBatch(metadata: string): EpubRichChapter[] { return loadMobiRichBatch(JSON.parse(metadata) as Book, ():boolean=>!taskpool.Task.isCanceled()); }
@Concurrent
function workerEpubLink(metadata: string, index: number, href: string): BookAnchor | null { return resolveEpubLink(JSON.parse(metadata) as Book, index, href); }
@Concurrent
function workerFolder(uri: string): string[] { return scanFolder(uri,():boolean=>!taskpool.Task.isCanceled()); }
@Concurrent
function workerInfo(uri: string): string { return sourceInfo(uri); }
/** Same original-file proof as a fresh chapter, plus the immutable EPUB
 * extraction generation and exact local paths used by the sealed page. */
@Concurrent
function workerRichOpenProof(uri:string,fingerprint:string,cache:string,chapterPath:string,images:string[]):string {
  try {
    if (!fingerprint || sourceInfo(uri)!==fingerprint || images.length>32) { return ''; }
    const stamps:string[]=[fingerprint];
    const paths:string[]=chapterPath ? [cache+'/.ready',chapterPath].concat(images) : images.slice();
    for (const path of paths) {
      if (!cache || !path.startsWith(cache+'/') || path.split('/').includes('..')) { return ''; }
      const info=fs.lstatSync(path);
      if (!info.isFile() || info.isSymbolicLink()) { return ''; }
      stamps.push(path+'\u0000'+info.size+':'+info.mtime+':'+info.ino);
    }
    return JSON.stringify(stamps);
  } catch (_) { return ''; }
}
@Concurrent
function workerReimportCheck(candidates: ShelfReimportCandidate[]): string[] {
  const matched:string[]=[];
  if(candidates.length>REIMPORT_BATCH_SIZE){return matched;}
  for(const candidate of candidates){
    if(taskpool.Task.isCanceled()){break;}
    try{
      const file=fs.openSync(candidate.uri,fs.OpenMode.READ_ONLY);let sourceMatches=false;
      try{const stat=fs.statSync(file.fd);sourceMatches=stat.isFile()&&stat.size+':'+stat.mtime===candidate.fingerprint;}finally{fs.closeSync(file);}
      if(!sourceMatches){continue;}
      let cacheOk=true;
      for(const path of candidate.cacheFiles){if(taskpool.Task.isCanceled()||!fs.accessSync(path)||!fs.statSync(path).isFile()){cacheOk=false;break;}}
      if(cacheOk&&!taskpool.Task.isCanceled()){matched.push(candidate.uri);}
    }catch(_){/* inaccessible, invalid or changed: ordinary import must handle it */}
  }
  return matched;
}
@Concurrent
function workerSource(uri: string, root: string): string { return authorizedSource(uri, root); }
@Concurrent
function workerSearch(metadata: string, index: number, query: string, limit: number): SearchHit[] { return searchParagraphs(loadChapter(JSON.parse(metadata) as Book, index), index, query, limit); }
// Each worker owns only a small chapter range, allowing cancellation and yielding
// to other tasks between batches. No plaintext search index or network is involved.
@Concurrent
function workerSearchBatch(metadata: string, first: number, end: number, query: string, limit: number): SearchHit[] {
  const book = JSON.parse(metadata) as Book;
  const hits: SearchHit[] = [];
  const mobi=isMobiFormat(book.format)?new MobiReadSession(book.uri,book.id,book.fingerprint,():boolean=>!taskpool.Task.isCanceled()):undefined;
  try {
  for (let chapter = first; chapter < end && hits.length < limit; chapter++) {
    if (taskpool.Task.isCanceled()) { break; }
    const paragraphs = mobi?mobi.chapter(mobiChapterIndex(book.chapters[chapter].path)).paragraphs:loadChapter(book, chapter);
    if (taskpool.Task.isCanceled()) { break; }
    const found = searchParagraphs(paragraphs, chapter, query, limit - hits.length,
      (): boolean => taskpool.Task.isCanceled());
    found.forEach((hit: SearchHit) => hits.push(hit));
  }
  return hits;
  } finally { if(mobi){mobi.close();} }
}
export class BookSearchRequest {
  private task: taskpool.Task;
  constructor(metadata: string, first: number, end: number, query: string, limit: number) {
    this.task = new taskpool.Task(workerSearchBatch, metadata, first, end, query, limit);
  }
  async execute(): Promise<SearchHit[]> { return await taskpool.execute(this.task) as SearchHit[]; }
  cancel(): void { try { taskpool.cancel(this.task); } catch (_) {} }
}
@Concurrent
function workerRemap(previous: string, current: string, anchors: string): BookAnchor[] { return remapBookAnchors(JSON.parse(previous) as Book, JSON.parse(current) as Book, JSON.parse(anchors) as BookAnchor[]); }
// Only chapter source coordinates cross the taskpool boundary. A Book can
// contain thousands of chapter titles, TOC entries and shelf previews; none is
// read by the chapter parsers. Keep source identity/permission metadata intact.
interface TaskChapterSource {
  path: string;
  start?: number;
  end?: number;
}
interface BookTaskMetadata {
  id: string;
  uri: string;
  sourceRoot: string;
  fingerprint: string;
  parserVersion: number;
  format: string;
  encoding: string;
  cache: string;
  chapters: TaskChapterSource[];
}
function bookTaskMetadata(book: Book, chapters: TaskChapterSource[]): string {
  const metadata: BookTaskMetadata = {
    id: book.id, uri: book.uri, sourceRoot: book.sourceRoot, fingerprint: book.fingerprint,
    parserVersion: book.parserVersion, format: book.format, encoding: book.encoding,
    cache: book.cache, chapters: chapters
  };
  return JSON.stringify(metadata);
}
function indexedChapter(book: Book, index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < book.chapters.length &&
    !!book.chapters[index];
}
function singleChapterMetadata(book: Book, index: number): string {
  const chapter = book.chapters[index];
  return bookTaskMetadata(book, [{ path: chapter.path, start: chapter.start, end: chapter.end }]);
}
function linkMetadata(book: Book): string {
  // Internal links may target ANY indexed spine document. Preserve ordering
  // and duplicate paths: resolveEpubLink returns the first matching index.
  const chapters: TaskChapterSource[] = [];
  for (const chapter of book.chapters) {
    if (!chapter) { return JSON.stringify(book); }
    chapters.push({ path: chapter.path });
  }
  return bookTaskMetadata(book, chapters);
}
export class BookTasks {
  static async pdfOutline(uri:string,id:string,fingerprint:string,count:number,onTask:(cancel:()=>void)=>void=(_cancel:()=>void):void=>{}):Promise<PdfOutlineEntry[]>{
    const task=new taskpool.LongTask(workerPdfOutline,uri,id,fingerprint,count);
    onTask(()=>{try{taskpool.cancel(task);}catch(_){}});
    try{return await taskpool.execute(task) as PdfOutlineEntry[];}
    finally{try{taskpool.terminateTask(task);}catch(_){}}
  }
  static async epubTitle(book: Book, cacheRoot: string): Promise<string> { return await taskpool.execute(new taskpool.Task(workerEpubTitle,book.id,book.cache,cacheRoot)) as string; }
  static async epubAuthor(book: Book, cacheRoot: string): Promise<string> { return await taskpool.execute(new taskpool.Task(workerEpubAuthor, book.id, book.cache, cacheRoot)) as string; }
  static async txtAuthor(uri: string): Promise<string> { return await taskpool.execute(new taskpool.Task(workerTxtAuthor, uri)) as string; }
  static async remap(previous: Book, current: Book, anchors: BookAnchor[]): Promise<BookAnchor[]> { return await taskpool.execute(new taskpool.Task(workerRemap, JSON.stringify(previous), JSON.stringify(current), JSON.stringify(anchors))) as BookAnchor[]; }
  static async reimportCheck(candidates:ShelfReimportCandidate[],control:ShelfImportControl):Promise<string[]> {
    control.check();const task=new taskpool.Task(workerReimportCheck,candidates);
    control.bind(()=>{try{taskpool.cancel(task);}catch(_){}});
    try{const result=await taskpool.execute(task) as string[];control.check();return result;}finally{control.unbind();}
  }
  static async source(uri: string, root: string): Promise<string> { return await taskpool.execute(new taskpool.Task(workerSource, uri, root)) as string; }
  static async richOpenProof(uri:string,fingerprint:string,cache:string,chapterPath:string,images:string[]):Promise<string> {
    return await taskpool.execute(new taskpool.Task(workerRichOpenProof,uri,fingerprint,cache,chapterPath,images)) as string;
  }
  static async info(uri: string): Promise<string> { return await taskpool.execute(new taskpool.Task(workerInfo, uri)) as string; }
  static async identity(uri: string, format: string = '',control?:ShelfImportControl): Promise<string> {
    control?.check();control?.phase('identity');
    const large=bookSizeLimit(format)>64*1024*1024;
    const task:taskpool.Task=large?new taskpool.LongTask(workerIdentity,uri,format,!!control):new taskpool.Task(workerIdentity,uri,format,false);
    if(large&&control){task.onReceiveData((done:number,total:number):void=>control.report(done,total));}
    control?.bind(():void=>{try{taskpool.cancel(task);}catch(_){}});
    try{
      const result=await taskpool.execute(task) as string;control?.check();if(!large){control?.report(1,1);}return result;
    }finally{
      control?.unbind();
      if(large){try{taskpool.terminateTask(task as taskpool.LongTask);}catch(_){}}
    }
  }
  static async index(uri: string, name: string, cache: string, identity: string = '', pdfCache: string = '',control?:ShelfImportControl): Promise<Book> {
    control?.check();control?.phase('index');const format=bookFormatFromName(name);
    if(format==='pdf'){
      const before=await BookTasks.info(uri),id=identity||await BookTasks.identity(uri,format,control);control?.check();
      const task=new taskpool.LongTask(workerPdfIndex,uri,name,cache,id,before,pdfCache);
      control?.bind(()=>{try{taskpool.cancel(task);}catch(_){}});
      try{const result=await taskpool.execute(task) as Book;control?.check();return result;}
      finally{control?.unbind();try{taskpool.terminateTask(task);}catch(_){}}
    }
    if((isComicFormat(format)||isMobiFormat(format))&&!identity){identity=await BookTasks.identity(uri,format,control);}
    const task=new taskpool.Task(workerIndex,uri,name,cache,identity,!!control);
    if(control){task.onReceiveData((phase:string):void=>control.phase(phase));control.bind(():void=>{try{taskpool.cancel(task);}catch(_){}});}
    try{const result=await taskpool.execute(task) as Book;control?.check();return result;}finally{control?.unbind();}
  }
  static async chapter(book: Book, index: number): Promise<string[]> {
    // These return chapter-local paragraphs, with no absolute chapter number.
    // Invalid indices retain the legacy parser's error/empty-return behavior.
    const valid = indexedChapter(book, index);
    return await taskpool.execute(new taskpool.Task(workerChapter,
      valid ? singleChapterMetadata(book, index) : JSON.stringify(book), valid ? 0 : index)) as string[];
  }
  static async bookmarkPreviews(book: Book, index: number, requests: BookmarkPreviewRequest[], onTask: (cancel:()=>void)=>void): Promise<BookmarkPreviewResult[]> {
    if (!book.fingerprint || !indexedChapter(book,index) || !requests.length) { return []; }
    const task=new taskpool.Task(workerBookmarkPreview,singleChapterMetadata(book,index),JSON.stringify(requests));
    onTask(()=>{try{taskpool.cancel(task);}catch(_){}});
    return await taskpool.execute(task) as BookmarkPreviewResult[];
  }
  static async chapterRich(book: Book, index: number): Promise<EpubRichChapter> {
    const valid = indexedChapter(book, index);
    return await taskpool.execute(new taskpool.Task(workerRichChapter,
      valid ? singleChapterMetadata(book, index) : JSON.stringify(book), valid ? 0 : index)) as EpubRichChapter;
  }
  static async mobiRichBatch(book: Book, first: number, end: number): Promise<EpubRichChapter[]> {
    if (!isMobiFormat(book.format) || !indexedChapter(book, first) || !indexedChapter(book, end-1) || end-first<2 || end-first>4) { return []; }
    const chapters:TaskChapterSource[]=[];let bytes=0;
    for(let index=first;index<end;index++) {
      const chapter=book.chapters[index];const size=chapter.end-chapter.start;
      if(!Number.isSafeInteger(size)||size<=0){return [];}
      bytes+=size;chapters.push({path:chapter.path,start:chapter.start,end:chapter.end});
    }
    if(bytes>2*1024*1024){return [];}
    return await taskpool.execute(new taskpool.Task(workerMobiRichBatch,bookTaskMetadata(book,chapters))) as EpubRichChapter[];
  }
  static async link(book: Book, index: number, href: string): Promise<BookAnchor | null> {
    const metadata = book.format === 'epub' && indexedChapter(book, index) ? linkMetadata(book) : JSON.stringify(book);
    return await taskpool.execute(new taskpool.Task(workerEpubLink, metadata, index, href)) as BookAnchor | null;
  }
  static async search(book: Book, index: number, query: string, limit: number): Promise<SearchHit[]> { return await taskpool.execute(new taskpool.Task(workerSearch, JSON.stringify(book), index, query, limit)) as SearchHit[]; }
  static async folder(uri: string,control?:ShelfImportControl): Promise<string[]> {
    control?.check();const task=new taskpool.Task(workerFolder,uri);control?.bind(():void=>{try{taskpool.cancel(task);}catch(_){}});
    try{const result=await taskpool.execute(task) as string[];control?.check();return result;}finally{control?.unbind();}
  }
}

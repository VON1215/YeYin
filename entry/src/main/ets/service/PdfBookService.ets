import { fileIo as fs } from '@kit.CoreFileKit';
import { image } from '@kit.ImageKit';
import { util } from '@kit.ArkTS';
import { deviceInfo } from '@kit.BasicServicesKit';
import { pdfService } from '@kit.PDFKit';
import { COVER_CURRENT, COVER_FILE_BYTES, coverRegion } from '../model/CoverQuality';
import { PdfBookIndex, PdfOutlineEntry, PDF_MAX_OUTLINE_DEPTH, PDF_MAX_OUTLINE_ENTRIES, pdfSourceIdValid,
  pdfSourceFingerprint, pdfHeaderValid, pdfPageCountValid, pdfTextAvailable, pdfTextWithinLimit,
  pdfMetadataLabel, pdfOutlineTitle } from '../model/PdfBookModel';

const PDF_CAPABILITY: string = 'SystemCapability.OfficeService.PDFService.Core';
function pdfAlive(active: () => boolean): void { if (!active()) { throw new Error('PDF 操作已取消'); } }

export function nativePdfAvailable(): boolean { return canIUse(PDF_CAPABILITY); }
export function pdfParseError(result: pdfService.ParseResult): Error {
  if (result === pdfService.ParseResult.PARSE_ERROR_PASSWORD) { return new Error('PDF 需要有效密码，暂不支持读取加密文档'); }
  if (result === pdfService.ParseResult.PARSE_ERROR_FORMAT) { return new Error('PDF 文档格式无效或损坏'); }
  if (result === pdfService.ParseResult.PARSE_ERROR_FILE) { return new Error('PDF 原文件无法直接打开，请重新授权原文件位置'); }
  return new Error('无法打开 PDF 文档');
}

/** Holds the original granted source read-only for the lifetime of native PDFKit. Never copies the original. */
export class PdfSourceLease {
  path: string = '';
  private file?: fs.File;
  private fingerprint: string = '';
  static open(uri: string, sourceId: string, fingerprint: string): PdfSourceLease {
    if (!nativePdfAvailable()) { throw new Error('当前设备不支持 PDF 阅读'); }
    if (!uri || !pdfSourceIdValid(sourceId) || !fingerprint) { throw new Error('PDF 原文件未通过身份校验'); }
    const lease = new PdfSourceLease(); lease.fingerprint = fingerprint;
    try {
      const file = fs.openSync(uri, fs.OpenMode.READ_ONLY); lease.file = file;
      const stat = fs.statSync(file.fd);
      if (!stat.isFile() || pdfSourceFingerprint(stat.size, stat.mtime) !== fingerprint) { throw new Error('PDF 文件已变化或超出大小限制'); }
      const buffer = new ArrayBuffer(Math.min(1024, stat.size));
      const count = fs.readSync(file.fd, buffer, { offset: 0, length: buffer.byteLength });
      if (count !== buffer.byteLength || !pdfHeaderValid(new Uint8Array(buffer))) { throw new Error('不是有效的 PDF 文件'); }
      lease.checkSource();
      lease.path = file.path;
      return lease;
    } catch (e) { lease.release(); throw e as Error; }
  }
  /** View startup may wait for a document-provider file grant: no sync I/O on UI. */
  static async openAsync(uri:string,sourceId:string,fingerprint:string):Promise<PdfSourceLease>{
    if(!nativePdfAvailable()||!uri||!pdfSourceIdValid(sourceId)||!fingerprint){throw new Error('PDF 原文件未通过身份校验');}
    const lease=new PdfSourceLease();lease.fingerprint=fingerprint;
    try{
      const file=await fs.open(uri,fs.OpenMode.READ_ONLY);lease.file=file;
      const stat=await fs.stat(file.fd);
      if(!stat.isFile()||pdfSourceFingerprint(stat.size,stat.mtime)!==fingerprint){throw new Error('PDF 文件已变化或超出大小限制');}
      const buffer=new ArrayBuffer(Math.min(1024,stat.size));
      const count=await fs.read(file.fd,buffer,{offset:0,length:buffer.byteLength});
      if(count!==buffer.byteLength||!pdfHeaderValid(new Uint8Array(buffer))){throw new Error('不是有效的 PDF 文件');}
      await lease.checkSourceAsync();lease.path=file.path;return lease;
    }catch(e){lease.release();throw e as Error;}
  }
  async checkSourceAsync():Promise<void>{
    const file=this.file;if(!file){throw new Error('PDF 文件已关闭');}
    const stat=await fs.stat(file.fd);
    if(this.file!==file||pdfSourceFingerprint(stat.size,stat.mtime)!==this.fingerprint){throw new Error('PDF 原文件已变化，请重新导入');}
  }
  checkSource(): void {
    const file = this.file;
    if (!file) { throw new Error('PDF 文件已关闭'); }
    const stat = fs.statSync(file.fd);
    if (pdfSourceFingerprint(stat.size, stat.mtime) !== this.fingerprint) { throw new Error('PDF 原文件已变化，请重新导入'); }
  }
  release(): void {
    const file = this.file; this.file = undefined; this.path = '';
    if (file) { try { fs.closeSync(file); } catch (_) {} }

  }
}

class PdfDocumentLease {
  source: PdfSourceLease;
  document: pdfService.PdfDocument;
  constructor(source: PdfSourceLease, document: pdfService.PdfDocument) { this.source = source; this.document = document; }
  static async open(uri: string, sourceId: string, fingerprint: string, cacheRoot: string,
    active: () => boolean): Promise<PdfDocumentLease> {
    pdfAlive(active);
    const source = PdfSourceLease.open(uri, sourceId, fingerprint);
    let document: pdfService.PdfDocument | undefined;
    try {
      if (!source.path.startsWith('/')) { throw pdfParseError(pdfService.ParseResult.PARSE_ERROR_FILE); }
      document = new pdfService.PdfDocument();
      const result = document.loadDocument(source.path);
      if (result !== pdfService.ParseResult.PARSE_SUCCESS) { throw pdfParseError(result); }
      pdfAlive(active); source.checkSource();
      return new PdfDocumentLease(source, document);
    } catch (e) { if (document) { try { document.releaseDocument(); } catch (_) {} } source.release(); throw e as Error; }
  }
  release(): void { try { this.document.releaseDocument(); } finally { this.source.release(); } }
}
function appendPdfOutline(bookmark: pdfService.Bookmark, out: PdfOutlineEntry[], count: number, depth: number,
  visited: number[], active: () => boolean): void {
  if (depth > PDF_MAX_OUTLINE_DEPTH || visited[0] >= PDF_MAX_OUTLINE_ENTRIES) { return; }
  pdfAlive(active); visited[0]++;
  try {
    const destination = bookmark.getDestInfo(); const info = bookmark.getBookmarkInfo();
    const page = destination.pageIndex; const title = pdfOutlineTitle(info.title, page);
    if (title && page < count) { const entry = new PdfOutlineEntry(); entry.title = title; entry.pageIndex = page; entry.depth = depth; out.push(entry); }
  } catch (_) { /* invalid/external outline destinations do not open anything */ }
  if (depth === PDF_MAX_OUTLINE_DEPTH || visited[0] >= PDF_MAX_OUTLINE_ENTRIES) { return; }
  let children: pdfService.Bookmark[] = [];
  try { children = bookmark.getChildren(); } catch (_) { return; }
  for (let i = 0; i < children.length && visited[0] < PDF_MAX_OUTLINE_ENTRIES; i++) { appendPdfOutline(children[i], out, count, depth + 1, visited, active); }
}
/** One document for a sequential text export, one page handle at a time. */
export class PdfTextReadSession {
  private lease:PdfDocumentLease;
  private closed:boolean=false;
  private count:number=0;
  private constructor(lease:PdfDocumentLease,count:number){this.lease=lease;this.count=count;}
  static async open(uri:string,id:string,fingerprint:string,cacheRoot:string,active:()=>boolean):Promise<PdfTextReadSession>{
    if(!pdfTextAvailable(deviceInfo.sdkApiVersion)){throw new Error('当前系统版本不支持 PDF 文本提取');}
    const lease=await PdfDocumentLease.open(uri,id,fingerprint,cacheRoot,active);
    try{const count=lease.document.getPageCount();if(!pdfPageCountValid(count)){throw new Error('PDF 页数超出支持范围');}return new PdfTextReadSession(lease,count);}catch(e){lease.release();throw e as Error;}
  }
  pageText(index:number,active:()=>boolean):string{
    pdfAlive(active);if(this.closed){throw new Error('PDF 文件已关闭');}
    this.lease.source.checkSource();
    if(!Number.isSafeInteger(index)||index<0||index>=this.count){throw new Error('PDF 页码无效');}
    const page=this.lease.document.getPage(index);
    try{const text=page.getTextContent();
      if(!pdfTextWithinLimit(text)){throw new Error('PDF 单页文本过长');}
      pdfAlive(active);this.lease.source.checkSource();return text;
    }finally{page.release();}
  }
  close():void{if(!this.closed){this.closed=true;this.lease.release();}}
}
export class PdfBookService {
  /** Derive one bounded display thumbnail; never persist the original document. */
  static async cover(uri: string, sourceId: string, fingerprint: string, cacheRoot: string,
    active: () => boolean,opened?:PdfDocumentLease): Promise<string> {
    if (!pdfSourceIdValid(sourceId) || !cacheRoot.startsWith('/') || !cacheRoot.endsWith('/pdf/' + sourceId) ||
      cacheRoot.split('/').includes('..') || cacheRoot.split('/').includes('.') || /[\\\x00-\x1f\x7f]/.test(cacheRoot)) { return ''; }
    const target = cacheRoot + COVER_CURRENT;
    let lease: PdfDocumentLease | undefined; let page: pdfService.PdfPage | undefined;
    let packer: image.ImagePacker | undefined; let pixels: image.PixelMap | undefined; let out: fs.File | undefined;
    let temporary: string = '';
    try {
      pdfAlive(active); const directory = fs.lstatSync(cacheRoot);
      if (!directory.isDirectory() || directory.isSymbolicLink()) { return ''; }
      if (fs.accessSync(target)) { const prior = fs.lstatSync(target); return prior.isFile() && !prior.isSymbolicLink() && prior.size <= COVER_FILE_BYTES ? target : ''; }
      lease = opened || await PdfDocumentLease.open(uri, sourceId, fingerprint, '', active);
      if (!pdfPageCountValid(lease.document.getPageCount())) { return ''; }
      page = lease.document.getPage(0); const w = page.getWidth(); const h = page.getHeight();
      if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) { return ''; }
      const region=coverRegion(w,h,true);const width=region.outputWidth,height=region.outputHeight;
      const matrix = new pdfService.PdfMatrix(); matrix.x = region.x; matrix.y = region.y; matrix.width = region.x>0||region.y>0?region.width:width; matrix.height = region.x>0||region.y>0?region.height:height; matrix.rotate = 0;
      pixels = page.getAreaPixelMap(matrix, width, height, false, false);
      pdfAlive(active); lease.source.checkSource();
      const nonce = util.generateRandomUUID(); if (!/^[a-f0-9-]{36}$/i.test(nonce)) { return ''; }
      const candidate = target + '.' + nonce + '.tmp'; if (fs.accessSync(candidate)) { return ''; }
      out = fs.openSync(candidate, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY); temporary = candidate;
      packer = image.createImagePacker(); await packer.packToFile(pixels, out.fd, {format:'image/png', quality:100});
      const size = fs.statSync(out.fd).size; fs.closeSync(out); out = undefined;
      if (size <= 0 || size > COVER_FILE_BYTES) { return ''; }
      pdfAlive(active); lease.source.checkSource();
      if (fs.accessSync(target)) { return ''; }
      fs.renameSync(temporary, target); temporary = ''; return target;
    } catch (_) { return ''; }
    finally {
      if (out) { try { fs.closeSync(out); } catch (_) {} }
      if (temporary) { try { fs.unlinkSync(temporary); } catch (_) {} }
      if (pixels) { try { await pixels.release(); } catch (_) {} }
      if (packer) { try { await packer.release(); } catch (_) {} }
      if (page) { try { page.release(); } catch (_) {} }
      if (lease&&!opened) { try { lease.release(); } catch (_) {} }
    }
  }
  private static outline(document:pdfService.PdfDocument,count:number,active:()=>boolean):PdfOutlineEntry[]{
    let roots:pdfService.Bookmark[]=[];
    try{roots=document.getRootBookmarks();}catch(_){return [];}
    const result:PdfOutlineEntry[]=[],visited:number[]=[0];
    for(let i=0;i<roots.length&&visited[0]<PDF_MAX_OUTLINE_ENTRIES;i++){appendPdfOutline(roots[i],result,count,0,visited,active);}
    return result;
  }
  /** Outline-only refresh for documents indexed before the root traversal fix. */
  static async readOutline(uri:string,id:string,fingerprint:string,count:number,active:()=>boolean):Promise<PdfOutlineEntry[]>{
    const lease=await PdfDocumentLease.open(uri,id,fingerprint,'',active);
    try{
      if(!pdfPageCountValid(count)||lease.document.getPageCount()!==count){throw new Error('PDF page count changed');}
      const result=PdfBookService.outline(lease.document,count,active);pdfAlive(active);lease.source.checkSource();return result;
    }finally{lease.release();}
  }
  /** Fixed-page metadata: no document text or source path in the index. */
  static async inspect(uri: string, sourceId: string, fingerprint: string, cacheRoot: string,
    active: () => boolean, coverRoot:string=''): Promise<PdfBookIndex> {
    const lease = await PdfDocumentLease.open(uri, sourceId, fingerprint, cacheRoot, active);
    try {
      const result = new PdfBookIndex(); result.sourceId = sourceId; result.fingerprint = fingerprint;
      const count = lease.document.getPageCount();
      if (!pdfPageCountValid(count)) { throw new Error('PDF 页数超出支持范围'); }
      result.pageCount = count; result.textExtractionAvailable = pdfTextAvailable(deviceInfo.sdkApiVersion);
      try { const metadata = lease.document.getMetadata(); result.title = pdfMetadataLabel(metadata.title || '',512); result.author = pdfMetadataLabel(metadata.author || '',256); } catch (_) {}
      result.outline=PdfBookService.outline(lease.document,count,active);
      if(coverRoot){result.cover=await PdfBookService.cover(uri,sourceId,fingerprint,coverRoot,active,lease);}
      pdfAlive(active); lease.source.checkSource(); return result;
    } finally { lease.release(); }
  }
  /** PDFKit raw text is a real API23+ capability; no OCR or text guessed from images. */
  static async readPageText(uri: string, sourceId: string, fingerprint: string, cacheRoot: string,
    pageIndex: number, active: () => boolean): Promise<string> {
    const session=await PdfTextReadSession.open(uri,sourceId,fingerprint,cacheRoot,active);
    try{return session.pageText(pageIndex,active);}finally{session.close();}
  }
}

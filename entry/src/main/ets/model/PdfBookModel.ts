/** Portable fixed-page metadata. A PDF page is not an EPUB/TXT chapter. */
export const PDF_PARSER_VERSION: number = 1;
export const PDF_OUTLINE_VERSION:number=2;
export const PDF_MAX_SOURCE_BYTES: number = 512 * 1024 * 1024;
export const PDF_MAX_PAGES: number = 50000;
export const PDF_MAX_OUTLINE_ENTRIES: number = 4096;
export const PDF_MAX_OUTLINE_DEPTH: number = 24;
export const PDF_MAX_TEXT_CHARS: number = 1048576;
export class PdfOutlineEntry {
  title: string = ''; pageIndex: number = 0; depth: number = 0;
}
export class PdfBookIndex {
  sourceId: string = ''; fingerprint: string = ''; parserVersion: number = PDF_PARSER_VERSION;
  title: string = ''; author: string = ''; pageCount: number = 0; cover:string='';
  outline: PdfOutlineEntry[] = []; textExtractionAvailable: boolean = false;
}
export function pdfSourceIdValid(value: string): boolean { return /^[a-f0-9]{64}$/.test(value); }
export function pdfSourceFingerprint(size: number, mtime: number): string {
  return Number.isSafeInteger(size) && size > 0 && size <= PDF_MAX_SOURCE_BYTES && Number.isFinite(mtime) ? size + ':' + mtime : '';
}
/** The PDF header may be preceded by a bounded legacy transport prefix. */
export function pdfHeaderValid(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, 1024);
  for (let i = 0; i + 8 < limit; i++) {
    if (bytes[i] !== 37 || bytes[i + 1] !== 80 || bytes[i + 2] !== 68 || bytes[i + 3] !== 70 || bytes[i + 4] !== 45) { continue; }
    if ((i > 0 && bytes[i - 1] !== 10 && bytes[i - 1] !== 13) ||
      bytes[i + 5] < 49 || bytes[i + 5] > 57 || bytes[i + 6] !== 46 || bytes[i + 7] < 48 || bytes[i + 7] > 57) { continue; }
    if (bytes[i + 8] === 10 || bytes[i + 8] === 13 || bytes[i + 8] === 32 || bytes[i + 8] === 9) { return true; }
  }
  return false;
}
export function pdfPageCountValid(count: number): boolean { return Number.isSafeInteger(count) && count > 0 && count <= PDF_MAX_PAGES; }
export function pdfPageIndex(index: number, count: number): number {
  return pdfPageCountValid(count) && Number.isSafeInteger(index) ? Math.min(count - 1, Math.max(0, index)) : 0;
}
export function pdfTextAvailable(api: number): boolean { return Number.isFinite(api) && api >= 23; }
export function pdfTextWithinLimit(text: string): boolean { return text.length <= PDF_MAX_TEXT_CHARS; }
export function pdfMetadataLabel(value: string, max: number): string {
  let result = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().substring(0, Math.max(0, max));
  if (result.length && /[\ud800-\udbff]/.test(result.charAt(result.length - 1))) { result = result.slice(0, -1); }
  return result;
}
export function pdfOutlineTitle(value: string, page: number): string {
  return Number.isSafeInteger(page) && page >= 0 && page < PDF_MAX_PAGES ? pdfMetadataLabel(value, 512) : '';
}
export function pdfSearchQuery(value: string): string {
  const query = value.trim(); return query.length && query.length <= 256 && !/[\u0000-\u001f\u007f]/.test(query) ? query : '';
}

/** Latest navigation target is not persisted until native PDFKit confirms it. */
export class PdfPageNavigation {
  private pending:number=-1;
  private published:number=-1;
  private restoring:boolean=false;
  restore(page:number):void{this.pending=page;this.published=-1;this.restoring=true;}
  request(page:number,current:number):boolean{if(page===this.pending||(this.pending<0&&page===current)){return false;}this.pending=page;this.restoring=false;return true;}
  manual():void{this.pending=-1;this.restoring=false;}
  settleRestore(page:number):void{if(this.restoring&&page===this.pending){this.pending=-1;this.restoring=false;}}
  accept(page:number,count:number):boolean{
    if(!pdfPageCountValid(count)||!Number.isSafeInteger(page)||page<0||page>=count||(this.pending>=0&&page!==this.pending)){return false;}
    if(!this.restoring){this.pending=-1;}if(page===this.published){return false;}this.published=page;return true;
  }
  pendingPage():number{return this.pending;}
}

/** Independent row identity keeps duplicate-page outline titles selectable.
 * Plain PDFs generate only visible page rows; no 50k string/object array. */
export class PdfDirectoryRow {
  key:string='';title:string='';page:number=-1;depth:number=0;ordinal:number=-1;
}
export class PdfDirectoryRows {
  private pageCount:number=0;
  private outline:PdfOutlineEntry[]=[];
  configure(count:number,entries:PdfOutlineEntry[]):void{
    this.pageCount=pdfPageCountValid(count)?count:0;
    this.outline=[];
    if(!this.pageCount){return;}
    for(let i=0;i<entries.length&&i<PDF_MAX_OUTLINE_ENTRIES;i++){
      const item=entries[i];
      if(!item||typeof item.title!=='string'||!Number.isSafeInteger(item.pageIndex)||item.pageIndex<0||item.pageIndex>=this.pageCount||
        !Number.isSafeInteger(item.depth)||item.depth<0||item.depth>PDF_MAX_OUTLINE_DEPTH){continue;}
      const title=pdfOutlineTitle(item.title,item.pageIndex);
      if(title){const row=new PdfOutlineEntry();row.title=title;row.pageIndex=item.pageIndex;row.depth=item.depth;this.outline.push(row);}
    }
  }
  count():number{return this.outline.length||this.pageCount;}
  row(index:number):PdfDirectoryRow{
    const row=new PdfDirectoryRow();
    if(!Number.isSafeInteger(index)||index<0||index>=this.count()){return row;}
    row.ordinal=index;
    if(this.outline.length){
      const item=this.outline[index];row.key='o'+index;row.title=item.title;row.page=item.pageIndex;row.depth=Math.min(5,item.depth);
    }else{row.key='p'+index;row.title='第 '+(index+1)+' 页';row.page=index;}
    return row;
  }
  currentRow(page:number):number{
    if(!Number.isSafeInteger(page)||page<0||page>=this.pageCount){return -1;}
    if(!this.outline.length){return page;}
    let best=-1,bestPage=-1;
    // Bookmarks need not be ordered by destination page. Preserve authored
    // hierarchy and choose the nearest preceding destination, first on ties.
    for(let i=0;i<this.outline.length;i++){
      const at=this.outline[i].pageIndex;if(at<=page&&at>bestPage){best=i;bestPage=at;}
    }
    return best;
  }
  target(row:PdfDirectoryRow):number{
    const expected=this.row(row.ordinal);
    return expected.page>=0&&expected.key===row.key&&expected.page===row.page?expected.page:-1;
  }
}
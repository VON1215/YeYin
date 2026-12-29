import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Book } from '../model/Books';
import { bookSizeLimit, textBookFormat, isMobiFormat } from '../model/BookFormats';
import { PdfTextReadSession } from './PdfBookService';
import { MobiReadSession } from './MobiBookService';
import { mobiChapterIndex } from '../model/MobiReadingRoute';
import { loadChapter, loadTxtExportChapter } from './BookParsing';
import { BatchBook, BatchRule, exportTitleLine, exportAuthorLine, exportSectionLine, exportParagraphLine } from './ShelfBatch';

const EXPORT_CHUNK_CHARS: number = 65536;

function active(guard:()=>boolean):void {
  if(!guard()){throw new Error('Book export canceled');}
}
function sameSource(a:fs.Stat,b:fs.Stat):boolean {
  return a.size===b.size&&a.mtime===b.mtime&&String(a.ino)===String(b.ino);
}
function expectedSource(book:Book,stat:fs.Stat):void {
  if(stat.size<=0||stat.size>bookSizeLimit(book.format)||!book.fingerprint||stat.size+':'+stat.mtime!==book.fingerprint){
    throw new Error('Original book changed; import it again');
  }
}
class ExportWriter {
  private pending:string='';
  private bytes:number=0;
  private encoder:util.TextEncoder=new util.TextEncoder();
  private fd:number;
  private guard:()=>boolean;
  constructor(fd:number,guard:()=>boolean){this.fd=fd;this.guard=guard;}
  private async writeText(text:string):Promise<void>{
    const encoded=this.encoder.encodeInto(text);
    try{
      let offset=0;
      while(offset<encoded.byteLength){
        active(this.guard);
        const chunk=encoded.slice(offset);
        try{
          const written=await fs.write(this.fd,chunk.buffer as ArrayBuffer);
          if(!Number.isInteger(written)||written<=0||written>chunk.byteLength){throw new Error('Incomplete book export write');}
          offset+=written;this.bytes+=written;
        }finally{chunk.fill(0);}
      }
    }finally{encoded.fill(0);}
  }
  private async flush():Promise<void>{
    if(this.pending){const value=this.pending;this.pending='';await this.writeText(value);}
  }
  // Fast path stays synchronous: an ordinary paragraph only appends to the
  // bounded buffer. The caller awaits only when actual output must be written.
  append(text:string):Promise<void>|undefined{
    if(!text){return undefined;}
    active(this.guard);
    if(this.pending.length+text.length<=EXPORT_CHUNK_CHARS){this.pending+=text;return undefined;}
    return this.appendOverflow(text);
  }
  private async appendOverflow(text:string):Promise<void>{
    await this.flush();
    let start=0;
    while(text.length-start>EXPORT_CHUNK_CHARS){
      let end=start+EXPORT_CHUNK_CHARS;
      // Never split a UTF-16 surrogate pair across independent UTF-8 encodes.
      const last=text.charCodeAt(end-1);
      if(last>=0xd800&&last<=0xdbff){end--;}
      await this.writeText(text.substring(start,end));start=end;
    }
    this.pending=text.substring(start);
  }
  async finish():Promise<number>{await this.flush();await fs.fsync(this.fd);return this.bytes;}
}
/** Source is always read-only. Generate one private temporary file, validate
 * source again, then publish through the user's exact document URI. */
export async function exportSelectedBook(book:Book,rules:BatchRule[],uri:string,cacheDir:string,guard:()=>boolean):Promise<number>{
  active(guard);
  if(!textBookFormat(book.format)&&!(book.format==='pdf'&&book.pdfTextExtractionAvailable)){throw new Error('此书没有可导出的文字');}
  if(!uri||!book.uri||uri===book.uri||!cacheDir||!book.chapters.length){throw new Error('Invalid export destination or book');}
  let source:fs.File|undefined;
  let stage:fs.File|undefined;
  let destination:fs.File|undefined;
  let destinationEmpty=false;
  let published=false;
  let mobi:MobiReadSession|undefined;
  let pdf:PdfTextReadSession|undefined;
  const stagePath=cacheDir+'/yueting-export-'+util.generateRandomUUID(true)+'.tmp';
  let phase='source';
  console.info('JYEXPORT worker begin');
  try{
    source=await fs.open(book.uri,fs.OpenMode.READ_ONLY);
    const before=await fs.stat(source.fd);expectedSource(book,before);
    if(isMobiFormat(book.format)){mobi=new MobiReadSession(book.uri,book.id,book.fingerprint,guard);}
    if(book.format==='pdf'){pdf=await PdfTextReadSession.open(book.uri,book.id,book.fingerprint,cacheDir,guard);}
    phase='stage';
    stage=await fs.open(stagePath,fs.OpenMode.CREATE|fs.OpenMode.READ_WRITE|fs.OpenMode.TRUNC);
    const writer=new ExportWriter(stage.fd,guard);
    const target=new BatchBook();target.title=book.title;target.author=book.author;
    let pendingWrite=writer.append(exportTitleLine(target));if(pendingWrite){await pendingWrite;}
    pendingWrite=writer.append(exportAuthorLine(target));if(pendingWrite){await pendingWrite;}
    for(let index=0;index<book.chapters.length;index++){
      active(guard);
      const chapter=book.chapters[index];
      if(book.format==='txt'&&chapter.end>before.size){throw new Error('Invalid source range');}
      if(book.format!=='txt'){pendingWrite=writer.append(exportSectionLine(chapter.title));if(pendingWrite){await pendingWrite;}}
      const paragraphs=pdf?[pdf.pageText(index,guard)]:book.format==='txt'?loadTxtExportChapter(book,index,source.fd):mobi?mobi.chapter(mobiChapterIndex(chapter.path)).paragraphs:loadChapter(book,index);
      for(const paragraph of paragraphs){
        active(guard);pendingWrite=writer.append(exportParagraphLine(paragraph,rules));if(pendingWrite){await pendingWrite;}
      }
    }
    if(pdf){pdf.close();pdf=undefined;}
    const bytes=await writer.finish();
    console.info('JYEXPORT stage ready bytes='+bytes);
    phase='source-recheck';
    await fs.close(stage);stage=undefined;
    stage=await fs.open(stagePath,fs.OpenMode.READ_ONLY);
    const after=await fs.stat(source.fd);
    if(!sameSource(before,after)){throw new Error('Original book changed during export');}
    // Verify the chosen source path still resolves to this source, not an
    // external replacement with the same displayed name.
    const current=await fs.open(book.uri,fs.OpenMode.READ_ONLY);
    try{if(!sameSource(before,await fs.stat(current.fd))||current.path!==source.path){throw new Error('Original book changed during export');}}
    finally{await fs.close(current);}
    active(guard);
    // Never truncate an existing user file, even if a picker grants it.
    // Empty placeholders are safe; any nonempty name collision is a failure.
    phase='destination';
    destination=await fs.open(uri,fs.OpenMode.CREATE|fs.OpenMode.WRITE_ONLY);
    const destStat=await fs.stat(destination.fd);
    if(destination.path===source.path||(String(destStat.ino)!=='0'&&String(destStat.ino)===String(before.ino))||destStat.size!==0){
      throw new Error('Choose a new empty export file');
    }
    destinationEmpty=true;
    active(guard);
    phase='copy';
    await fs.copyFile(stage.fd,destination.fd);
    active(guard);
    if((await fs.stat(destination.fd)).size!==bytes){throw new Error('Incomplete exported file');}
    await fs.fsync(destination.fd);active(guard);published=true;console.info('JYEXPORT complete bytes='+bytes);return bytes;
  }catch(error){
    console.warn('JYEXPORT failed phase='+phase);
    throw new Error((error as Error).message);
  }finally{
    if(mobi){try{mobi.close();}catch(_){}}
    if(pdf){try{pdf.close();}catch(_){}}
    if(destination){
      // A failed copy owns only an initially empty selected file. Preserve
      // other user files and clear only our own incomplete publication.
      if(destinationEmpty&&!published){try{await fs.truncate(destination.fd,0);await fs.fsync(destination.fd);}catch(_){}}
      try{await fs.close(destination);}catch(_){}
    }
    if(stage){try{await fs.close(stage);}catch(_){}}
    try{await fs.unlink(stagePath);}catch(_){}
    if(source){try{await fs.close(source);}catch(_){}}
  }
}

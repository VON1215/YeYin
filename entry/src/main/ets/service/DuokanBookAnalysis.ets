import { txtBomLength } from './TxtStructure';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { Book } from '../model/Books';
import { ReadingDataAnnotation, ReadingDataProgress } from '../model/ReadingDataArchive';
import { DuokanSourceRow, DuokanReadingRow, DuokanChapter, DuokanMatch, DuokanAnchor, duokanNormalized, duokanRange, duokanResolveTxt, duokanResolveEpub, duokanEpubGlobalMatches, duokanShortEpubComment, duokanQuote, duokanTrim, duokanTxtProgressConsistent, duokanReadingPosition, duokanTxtReadingPosition, duokanEpubReadingPosition } from '../model/DuokanMigration';
import { bookIdentity, loadChapter, duokanEpubSpine } from './BookParsing';
import { extractEpubText } from './EpubText';
const SOURCE_MAX_BYTES:number=64*1024*1024;
const EPUB_MAX_TEXT:number=8000000;
class DuokanNoteBody { note_text:string=''; }
export class DuokanResolvedRecord { reason:string=''; record?:ReadingDataAnnotation; }
export class DuokanBookResult { records:DuokanResolvedRecord[]=[]; progress?:ReadingDataProgress; progressFailed:boolean=false; }
class DuokanAnalysis {
  book:Book=new Book(); bytes:Uint8Array=new Uint8Array(0);
  fullText:string='';normalized:string='';bom:number=0;
  chapters:DuokanChapter[]=[];
}
function alive(active:()=>boolean):void { if(!active())throw new Error('Migration cancelled'); }
function fail():Error { return new Error('Unsupported or incomplete Duokan database'); }
async function hash(text:string):Promise<string>{
  const md=cryptoFramework.createMd('SHA256'),bytes=new util.TextEncoder().encodeInto(text);
  try {await md.update({data:bytes});return Array.from((await md.digest()).data).map((v:number):string=>v.toString(16).padStart(2,'0')).join('');}
  finally {bytes.fill(0);}
}
function decode(bytes:Uint8Array,encoding:string):string{
  const text=util.TextDecoder.create(encoding,{fatal:true}).decodeToString(bytes);
  if(text.includes('\ufffd'))throw new Error('Invalid source encoding');return text;
}
async function analyze(cacheRoot:string,book:Book,size:number,active:()=>boolean,withAnnotations:boolean=true):Promise<DuokanAnalysis>{
  alive(active);
  // choose() verified the original source identity and fingerprint. TXT
  // verifies the actual subsequently read bytes below, so repeating a full
  // source hash here would not add any evidence. EPUB uses cached chapters
  // and retains its independent before/after source hashes.
  if(book.format!=='txt'&&await bookIdentity(book.uri)!==book.id)throw new Error('Book identity mismatch');
  const out=new DuokanAnalysis();out.book=book;
  if(book.format==='txt'){
    const file=await fs.open(book.uri,fs.OpenMode.READ_ONLY);
    try{
      const before=await fs.stat(file.fd);if(before.size!==size||size>SOURCE_MAX_BYTES||size<=0)throw fail();
      out.bytes=new Uint8Array(size);let pos=0;
      while(pos<size){
        alive(active);const chunk=new ArrayBuffer(Math.min(262144,size-pos)),count=await fs.read(file.fd,chunk);
        if(count!==chunk.byteLength)throw fail();out.bytes.set(new Uint8Array(chunk),pos);pos+=count;
      }
      const after=await fs.stat(file.fd);if(before.size!==after.size||before.mtime!==after.mtime)throw fail();
    }finally{await fs.close(file);}
    const md=cryptoFramework.createMd('SHA256');await md.update({data:out.bytes});
    const actual=Array.from((await md.digest()).data).map((v:number):string=>v.toString(16).padStart(2,'0')).join('');
    if(actual!==book.id)throw fail();
    out.bom=txtBomLength(out.bytes,book.encoding);
    if(withAnnotations){
      out.fullText=decode(out.bytes.subarray(out.bom),book.encoding);out.normalized=duokanNormalized(out.fullText);
    }
    // Build exact paragraph arrays on demand as the source rows are processed.
  }else if(book.format==='epub'){
    const ids=duokanEpubSpine(book,cacheRoot);let total=0;
    for(let i=0;i<book.chapters.length;i++){
      alive(active);const row=new DuokanChapter();row.manifestId=ids[i].manifestId;row.path=ids[i].path;row.rawSpineIndex=ids[i].rawSpineIndex;
      row.paras=loadChapter(book,i);total+=row.paras.reduce((n:number,p:string):number=>n+p.length,0);if(total>EPUB_MAX_TEXT)throw fail();
      out.chapters.push(row);
      if(i%8===0)await new Promise<void>((resolve:()=>void)=>setTimeout(resolve,0));
    }
    if(await bookIdentity(book.uri)!==book.id)throw fail();
  }else throw fail();
  return out;
}
function readEpubRaw(book:Book,index:number):Uint8Array {
  const f=fs.openSync(book.chapters[index].path,fs.OpenMode.READ_ONLY);
  try{const size=fs.statSync(f.fd).size;if(size<=0||size>4194304)throw fail();const buffer=new ArrayBuffer(size);if(fs.readSync(f.fd,buffer)!==size)throw fail();return new Uint8Array(buffer);}
  finally{fs.closeSync(f);}
}
function txtChapter(state:DuokanAnalysis,index:number):DuokanChapter {
  if(state.chapters[index])return state.chapters[index];
  state.chapters=[];
  const book=state.book,c=book.chapters[index],chapter=new DuokanChapter();chapter.start=c.start;chapter.end=c.end;
  chapter.text=decode(state.bytes.subarray(c.start,c.end),book.encoding);chapter.paras=loadChapter(book,index);
  state.chapters[index]=chapter;return chapter;
}
function readingProgress(state:DuokanAnalysis,r:DuokanReadingRow,pathProof:boolean=false):ReadingDataProgress|undefined {
  if(!r.lastRead)return undefined;
  const point=duokanReadingPosition(r.position);
  if(!point||typeof point.percent!=='number'||!Number.isFinite(point.percent)||point.percent<0||point.percent>100)return undefined;
  const book=state.book,offset=point.byte_offset??-1;
  let match=new DuokanMatch();
  if(book.format==='txt'){
    if(pathProof&&!duokanTxtProgressConsistent(offset,r.size,point.percent))return undefined;
    const first=book.chapters[0];
    if(pathProof&&offset===0&&first&&first.start>=state.bom&&first.start>0&&point.percent<=1&&
      /^\s*$/.test(decode(state.bytes.subarray(state.bom,first.start),book.encoding))){
      const c=txtChapter(state,0);if(!c.paras.length||!c.paras[0].length)return undefined;
      match.anchor=new DuokanAnchor();
    }else{
      const index=book.chapters.findIndex(c=>offset>=c.start&&offset<c.end);if(index<0)return undefined;
      match=duokanTxtReadingPosition(state.bytes,txtChapter(state,index),index,offset,state.bom,(x:Uint8Array):string=>decode(x,book.encoding));
    }
  }else if(book.format==='epub'){
    match=duokanEpubReadingPosition(state.chapters,point,(index:number):Uint8Array=>readEpubRaw(book,index),
      (x:Uint8Array):string=>decode(x,'utf-8'),(s:string):Uint8Array=>new util.TextEncoder().encodeInto(s),(html:string):string[]=>extractEpubText(html).paragraphs);
  }
  if(!match.anchor)return undefined;
  const progress=new ReadingDataProgress();progress.chapter=match.anchor.chapter;progress.paragraph=match.anchor.paragraph;progress.character=match.anchor.character;
  progress.lastRead=r.lastRead;progress.progressBp=Math.round(point.percent*100);progress.readMs=r.readMillis;
  return progress;
}
function resolve(state:DuokanAnalysis,r:DuokanSourceRow,globalMatches?:Map<string,number[]>):DuokanMatch{
  const range=duokanRange(r.range),book=state.book;
  if(book.format==='epub'){
    const match=duokanResolveEpub(state.chapters,range,r.sample,globalMatches);
    if(!match.anchor&&match.reason==='missing-or-short-sample'&&r.type==='COMMENT'){
      return duokanShortEpubComment(state.chapters,range,r.sample,(index:number):Uint8Array=>{
        const f=fs.openSync(book.chapters[index].path,fs.OpenMode.READ_ONLY);
        try{const size=fs.statSync(f.fd).size;if(size<=0||size>4194304)throw fail();const buffer=new ArrayBuffer(size);if(fs.readSync(f.fd,buffer)!==size)throw fail();return new Uint8Array(buffer);}
        finally{fs.closeSync(f);}
      },(b:Uint8Array):string=>decode(b,'utf-8'),(s:string):Uint8Array=>new util.TextEncoder().encodeInto(s),(html:string):string[]=>extractEpubText(html).paragraphs);
    }
    return match;
  }
  const start=range[0]?.byte_offset??-1;const index=book.chapters.findIndex(c=>start>=c.start&&start<c.end);
  if(index<0){const bad=new DuokanMatch();bad.reason='invalid-range';return bad;}
  const chapter=txtChapter(state,index);
  return duokanResolveTxt(state.bytes,state.fullText,chapter,index,range,r.sample,r.type,(x:Uint8Array):string=>decode(x,book.encoding),state.bom,state.normalized);
}
/** Worker-only source analysis. Pass one verified Book and its source rows;
 * never send full text, raw bytes or chapter paragraphs back to the UI thread. */
export async function analyzeDuokanBook(cacheRoot:string,book:Book,size:number,rows:DuokanSourceRow[],reading:DuokanReadingRow|undefined,withAnnotations:boolean,active:()=>boolean):Promise<DuokanBookResult>{
  let state:DuokanAnalysis|undefined;
  try{
    state=await analyze(cacheRoot,book,size,active,withAnnotations);
    const result=new DuokanBookResult();let witnessed=false;
    const globalMatches=book.format==='epub'?duokanEpubGlobalMatches(state.chapters,rows,active):undefined;
    for(const r of rows){
      alive(active);
      const out=new DuokanResolvedRecord();let match=new DuokanMatch();
      try{match=resolve(state,r,globalMatches);}catch(_){}
      if(!match.anchor){out.reason=match.reason;result.records.push(out);continue;}
      const a=match.anchor,record=new ReadingDataAnnotation();record.chapter=a.chapter;record.paragraph=a.paragraph;record.character=a.character;
      const para=state.chapters[a.chapter]?.paras[a.paragraph];
      try{
        if(!para)throw fail();
        if(r.type==='COMMENT'){
          const body=JSON.parse(r.body??'') as DuokanNoteBody;
          if(!body||typeof body.note_text!=='string'||body.note_text.length>4000)throw fail();
          record.text=duokanTrim(body.note_text,4000);record.quote=duokanTrim(r.sample,200);
          record.id=book.id+':duokan-'+await hash(JSON.stringify([r.sourceBookId,r.sourceId,r.uuid]));
        }else{
          record.id=book.id+':'+a.chapter+':'+a.paragraph+':'+a.character;
          record.quote=duokanQuote(para,a.character,r.sample);
        }
        out.record=record;witnessed=true;
      }catch(_){out.reason='invalid-annotation-content';}
      result.records.push(out);
    }
    if(reading&&(witnessed||!withAnnotations)){
      try{result.progress=readingProgress(state,reading,!withAnnotations);}catch(_){result.progressFailed=true;}
    }
    alive(active);
    return result;
  }finally{
    if(state){state.bytes.fill(0);state.bytes=new Uint8Array(0);state.fullText='';state.normalized='';state.chapters=[];}
  }
}

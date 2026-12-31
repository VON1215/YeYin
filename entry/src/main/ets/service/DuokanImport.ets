import { common } from '@kit.AbilityKit';
import { relationalStore } from '@kit.ArkData';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { Book } from '../model/Books';
import { ReadingDataAnnotation, ReadingDataArchive, ReadingDataBook, ReadingDataProgress, mergeReadingDataProgress } from '../model/ReadingDataArchive';
import { ReadingDataCompositeV3 } from '../model/ReadingDataCompositeV3';
import { UnresolvedAnnotationArchive, UnresolvedAnnotationRecord, UnresolvedAnnotationBook, parseUnresolvedAnnotationRecord } from '../model/UnresolvedAnnotations';
import { DuokanSourceRow, DuokanReadingRow, DuokanProgressSummary, duokanReadingTime, duokanPathWitness, duokanCompareName, duokanSourceName } from '../model/DuokanMigration';
import { DuokanBookResult } from './DuokanBookAnalysis';
import { DuokanTasks } from './DuokanTasks';
import { BookSourceAccess } from './BookSourceAccess';
const DB_MAX_BYTES:number=128*1024*1024;
const RECORD_MAX:number=10000;
const POSITION_MAX_CHARS:number=8*1024*1024;
class DuokanStats { readMillis:number=0; }
class DuokanInput { rows:DuokanSourceRow[]=[]; reading:DuokanReadingRow[]=[]; }
export class DuokanImportBaseline {
  reading:ReadingDataArchive=new ReadingDataArchive(); unresolved:UnresolvedAnnotationArchive=new UnresolvedAnnotationArchive(); progressOnly:boolean=false;
}
function alive(active:()=>boolean):void { if(!active())throw new Error('Migration cancelled'); }
function fail():Error { return new Error('Unsupported or incomplete Duokan database'); }
async function hash(text:string):Promise<string>{
  const md=cryptoFramework.createMd('SHA256'),bytes=new util.TextEncoder().encodeInto(text);
  try {await md.update({data:bytes});return Array.from((await md.digest()).data).map((v:number):string=>v.toString(16).padStart(2,'0')).join('');}
  finally {bytes.fill(0);}
}
async function copyDatabase(uri:string,dest:string,active:()=>boolean):Promise<void>{
  const src=await fs.open(uri,fs.OpenMode.READ_ONLY);let out:fs.File|undefined;
  try{
    const before=await fs.stat(src.fd);
    if(!Number.isSafeInteger(before.size)||before.size<100||before.size>DB_MAX_BYTES)throw fail();
    out=await fs.open(dest,fs.OpenMode.CREATE|fs.OpenMode.WRITE_ONLY|fs.OpenMode.TRUNC);
    let offset=0;
    while(offset<before.size){
      alive(active);const n=Math.min(262144,before.size-offset),chunk=new ArrayBuffer(n);
      const count=await fs.read(src.fd,chunk);
      if(count!==n)throw fail();
      const view=new Uint8Array(chunk);
      try {
        if(offset===0){
          const header=util.TextDecoder.create('utf-8',{fatal:true}).decodeToString(view.subarray(0,15));
          if(header!=='SQLite format 3'||view[15]!==0)throw fail();
        }
        if(await fs.write(out.fd,chunk)!==count)throw fail();
        offset+=count;
      }finally{view.fill(0);}
    }
    await fs.fsync(out.fd);
    const after=await fs.stat(src.fd);if(before.size!==after.size||before.mtime!==after.mtime)throw fail();
  }finally{if(out)await fs.close(out);await fs.close(src);}
}
function field(rows:relationalStore.ResultSet,i:number,limit:number,nullable:boolean=false):string {
  if(rows.isColumnNull(i)){if(nullable)return '';throw fail();}
  const value=rows.getString(i);
  if(value.length>limit||value.includes('\u0000'))throw fail();
  return value;
}
function int(rows:relationalStore.ResultSet,i:number):number{
  if(rows.isColumnNull(i))throw fail();
  const v=rows.getLong(i);if(!Number.isSafeInteger(v)||v<0)throw fail();return v;
}
async function readDatabase(context:common.UIAbilityContext,uri:string,active:()=>boolean):Promise<DuokanInput>{
  const root=context.cacheDir+'/duokan-'+util.generateRandomUUID(true),name='Bookshelf.db';
  fs.mkdirSync(root,true);
  let store:relationalStore.RdbStore|undefined;
  try{
    await copyDatabase(uri,root+'/'+name,active);
    // SDK API18+: rootDir mode opens an existing database read-only.
    store=await relationalStore.getRdbStore(context,{name:name,rootDir:root,securityLevel:relationalStore.SecurityLevel.S1,encrypt:false,allowRebuild:false,autoCleanDirtyData:false});
    const schema=await store.querySql("SELECT name, type, sql FROM sqlite_master WHERE name IN ('annotations','books')");
    let verified=0;
    try{while(schema.goToNextRow()){
      if(schema.getString(1)!=='table'||!/^CREATE\s+TABLE\b/i.test(schema.getString(2)))throw fail();
      verified++;
    }}finally{schema.close();}
    if(verified!==2)throw fail();
    const integrity=await store.querySql('PRAGMA quick_check(1)');
    try{if(!integrity.goToFirstRow()||integrity.getString(0)!=='ok')throw fail();}finally{integrity.close();}
    // Fixed query only. Reject oversized fields before materializing their
    // strings; never inspect unrelated tables or open an Android book_uri.
    const query="SELECT a._id,a.book_id,a.annotation_uuid,a.annotation_type,a.added_date,a.modified_date,a.annotation_range,a.annotation_sample,a.annotation_body,b._id,b.book_name,b.author,b.book_format,b.file_size,b.book_uri FROM annotations a LEFT JOIN books b ON b._id=a.book_id WHERE a.annotation_type IN ('BOOKMARK','COMMENT') ORDER BY a.book_id,a._id LIMIT 10001";
    const count=await store.querySql("SELECT COUNT(*) FROM annotations WHERE annotation_type IN ('BOOKMARK','COMMENT')");
    let expected=0;
    try{if(!count.goToFirstRow())throw fail();expected=count.getLong(0);}finally{count.close();}
    if(!Number.isSafeInteger(expected)||expected<0||expected>RECORD_MAX)throw fail();
    const oversize=await store.querySql("SELECT COUNT(*) FROM annotations WHERE annotation_type IN ('BOOKMARK','COMMENT') AND (length(CAST(annotation_range AS BLOB))>65536 OR length(CAST(annotation_sample AS BLOB))>65536 OR length(CAST(annotation_body AS BLOB))>131072 OR length(CAST(annotation_uuid AS BLOB))>256)");
    try{if(!oversize.goToFirstRow()||oversize.getLong(0)!==0)throw fail();}finally{oversize.close();}
    const result:DuokanSourceRow[]=[];let payloadSize=0;const cursor=await store.querySql(query);
    try{while(cursor.goToNextRow()){
      alive(active);if(result.length>=RECORD_MAX)throw fail();
      const r=new DuokanSourceRow();r.sourceId=int(cursor,0);r.sourceBookId=int(cursor,1);
      r.uuid=field(cursor,2,256,true);r.type=field(cursor,3,16);
      r.addedDate=cursor.isColumnNull(4)?0:int(cursor,4);
      r.modifiedDate=cursor.isColumnNull(5)?r.addedDate:int(cursor,5);
      r.range=field(cursor,6,65536,true);r.sample=field(cursor,7,65536,true);
      r.body=cursor.isColumnNull(8)?null:field(cursor,8,131072);
      r.hasBook=!cursor.isColumnNull(9);
      if(r.hasBook){
        r.bookName=field(cursor,10,4096,true);r.author=field(cursor,11,2048,true);r.format=field(cursor,12,16).toUpperCase();
        r.size=int(cursor,13);r.sourceName=duokanSourceName(field(cursor,14,8192,true));
      }
      payloadSize+=r.range.length+r.sample.length+(r.body??'').length+r.bookName.length+r.author.length; if(payloadSize>16000000)throw fail();
      result.push(r);
      if(result.length%128===0)await new Promise<void>((resume:()=>void)=>setTimeout(resume,0));
    }}finally{cursor.close();}
    if(result.length!==expected)throw fail();
    const input=new DuokanInput();input.rows=result;input.reading=await readDuokanPositions(store,active);return input;
  }finally{
    try{if(store)await store.close();}finally{
      // The only directory removed is the generated, app-private temporary copy.
      if(fs.accessSync(root))fs.rmdirSync(root);
    }
  }
}
/** Optional source metadata: older backups without the column still import
 * annotations. The private source DB remains the authoritative raw record. */
async function readDuokanPositions(store:relationalStore.RdbStore,active:()=>boolean):Promise<DuokanReadingRow[]> {
  const columns=await store.querySql('PRAGMA table_info(books)'),names:string[]=[];
  try{while(columns.goToNextRow())names.push(columns.getString(1));}finally{columns.close();}
  if(!names.includes('last_reading_position')||!names.includes('last_reading_date'))return [];
  const statistics=names.includes('reading_statistics')?
    "CASE WHEN length(CAST(reading_statistics AS BLOB))<=65536 THEN reading_statistics ELSE NULL END":"NULL";
  // Count all rows, including an unsupported or malformed position, without
  // ever loading unrelated display preferences/trace metadata.
  const sql="SELECT _id,book_name,author,book_format,file_size,book_uri,last_reading_date,CASE WHEN length(CAST(last_reading_position AS BLOB))<=65536 THEN last_reading_position ELSE NULL END,"+statistics+" FROM books WHERE last_reading_date>0 ORDER BY _id LIMIT 10001";
  const cursor=await store.querySql(sql),rows:DuokanReadingRow[]=[];
  let positionChars=0;
  try{while(cursor.goToNextRow()){
    alive(active);if(rows.length>=RECORD_MAX)throw fail();
    const r=new DuokanReadingRow();r.sourceBookId=int(cursor,0);r.hasBook=true;
    r.bookName=field(cursor,1,4096,true);r.author=field(cursor,2,2048,true);r.format=field(cursor,3,16).toUpperCase();
    r.size=int(cursor,4);const originalUri=field(cursor,5,8192,true);r.sourceName=duokanSourceName(originalUri);r.sourcePathWitness=duokanPathWitness(originalUri);
    r.lastRead=duokanReadingTime(int(cursor,6),Date.now());r.position=field(cursor,7,65536,true);
    positionChars+=r.position.length+r.sourceName.length+r.sourcePathWitness.length+r.bookName.length+r.author.length;
    if(positionChars>POSITION_MAX_CHARS)throw new Error('Duokan reading position data exceeds conversion capacity');
    if(!cursor.isColumnNull(8)){
      try{const raw=JSON.parse(field(cursor,8,65536,true)) as DuokanStats;
        if(raw&&Number.isSafeInteger(raw.readMillis)&&raw.readMillis>0&&raw.readMillis<=3155760000000)r.readMillis=raw.readMillis;
      }catch(_){}
    }
    rows.push(r);
    if(rows.length%128===0)await new Promise<void>((resume:()=>void)=>setTimeout(resume,0));
  }}finally{cursor.close();}
  return rows;
}
class DuokanBookChoice {
  book:Book=new Book();size:number=0;sameSize:boolean=false;
}
async function choose(r:DuokanSourceRow,books:Book[],active:()=>boolean):Promise<DuokanBookChoice|undefined> {
  const candidates:DuokanBookChoice[]=[],revisions:DuokanBookChoice[]=[];
  for(const b of books){
    alive(active);
    if(!/^[a-f0-9]{64}$/.test(b.id)||b.format.toUpperCase()!==r.format||!b.uri)continue;
    const sameTitle=duokanCompareName(b.title)===duokanCompareName(r.bookName);
    const sameFilename=!!r.sourceName&&duokanSourceName(b.uri)===r.sourceName;
    if(!sameTitle&&!sameFilename)continue;
    // Resolve existing folder-relative sources through the production grant,
    // fingerprint and content-hash verifier, never Android source paths.
    const verified=await BookSourceAccess.validationSource(b,b.sourceRoot||'',active);
    if(!verified)continue;
    try{
      const f=fs.openSync(verified.uri,fs.OpenMode.READ_ONLY);
      try{
        const size=fs.statSync(f.fd).size;
        if(size===r.size||r.format==='TXT'&&sameTitle&&sameFilename&&size>0&&size<=64*1024*1024){
          const item=new DuokanBookChoice();item.book=verified;item.size=size;item.sameSize=size===r.size;
          const list=item.sameSize?candidates:revisions;
          if(!list.some((x:DuokanBookChoice):boolean=>x.book.id===verified.id))list.push(item);
        }
      }finally{fs.closeSync(f);}
    }catch(_){}
  }
  // When the edition size changed, require a unique exact title and filename;
  // the worker separately corroborates it with independent long source samples.
  if(candidates.length===1)return candidates[0];
  if(candidates.length>0)return undefined;
  return revisions.length===1?revisions[0]:undefined;
}
/** Witnessless progress requires exact path suffix and unique verified source. */
async function chooseProgressSource(r:DuokanReadingRow,books:Book[],active:()=>boolean,witnessedBooks:Set<string>):Promise<Book|undefined>{
  if(!r.sourcePathWitness||!r.size)return undefined;
  const possible=books.filter((b:Book):boolean=>{
    if(!b.uri||b.format.toUpperCase()!==r.format)return false;
    let pair=duokanPathWitness(b.uri);
    if(!pair&&b.sourceRoot&&b.uri.startsWith('/')&&b.uri.indexOf('/',1)<0)pair=duokanPathWitness(b.sourceRoot+'/'+b.uri.substring(1));
    return pair===r.sourcePathWitness;
  });
  if(possible.length!==1)return undefined;
  const b=possible[0];if(witnessedBooks.has(b.id))return undefined;
  const verified=await BookSourceAccess.validationSource(b,b.sourceRoot||'',active);
  if(!verified)return undefined;
  try{const f=fs.openSync(verified.uri,fs.OpenMode.READ_ONLY);try{return fs.statSync(f.fd).size===r.size?verified:undefined;}finally{fs.closeSync(f);}}
  catch(_){return undefined;}
}
async function unresolved(r:DuokanSourceRow,reason:string):Promise<UnresolvedAnnotationRecord>{
  const row=new UnresolvedAnnotationRecord();
  row.sourceRecordId=r.sourceId;row.sourceBookId=r.sourceBookId;row.sourceAnnotationUuid=r.uuid;
  row.legacyIdentity=await hash(JSON.stringify([row.source,r.sourceBookId,r.sourceId,r.uuid]));
  row.type=r.type;row.addedDate=r.addedDate;row.modifiedDate=r.modifiedDate;
  row.originalRange=r.range;row.originalSample=r.sample;row.originalBody=r.body;row.reason=reason;
  if(r.hasBook&&['TXT','EPUB'].includes(r.format)){
    const metadata=new UnresolvedAnnotationBook();metadata.name=r.bookName;metadata.author=r.author;metadata.format=r.format;metadata.size=r.size;row.book=metadata;
  }
  return parseUnresolvedAnnotationRecord(JSON.stringify(row));
}
function alreadyKnown(record:ReadingDataAnnotation,type:string,book:ReadingDataBook|undefined):boolean {
  if(!book)return false;
  const existing=type==='COMMENT'?book.notes:book.marks;
  return existing.some((x:ReadingDataAnnotation):boolean=>x.id===record.id||
    (x.chapter===record.chapter&&x.paragraph===record.paragraph&&x.character===record.character&&
      (type==='BOOKMARK'||(!x.deleted&&x.text===record.text&&x.quote===record.quote))));
}
async function appendUnresolved(pending:UnresolvedAnnotationArchive,r:DuokanSourceRow,reason:string,baseline:DuokanImportBaseline|undefined,
  knownNoteSuffixes:Set<string>,knownUnresolved:Set<string>,summary:DuokanProgressSummary):Promise<void>{
  if(baseline?.progressOnly)return;
  if(r.type==='COMMENT'&&r.uuid&&knownNoteSuffixes.has('duokan-'+await hash(JSON.stringify([r.sourceBookId,r.sourceId,r.uuid])))){
    summary.preservedExistingAnnotations++;return;
  }
  const row=await unresolved(r,reason);
  // Existing unresolved history is immutable. An alternative failure reason
  // on a rerun must not conflict with or duplicate the very same legacy ID.
  if(knownUnresolved.has(row.legacyIdentity)){
    summary.preservedExistingAnnotations++;return;
  }
  pending.records.push(row);
}
function addVerifiedProgress(book:Book|undefined,witnessed:boolean,r:DuokanReadingRow|undefined,targets:Map<string,ReadingDataBook>,summary:DuokanProgressSummary,known:Map<string,ReadingDataBook>,pathProof:boolean=false,prevalidated?:ReadingDataProgress,progressFailed:boolean=false):void{
  if(!book||(!witnessed&&!pathProof)||!r)return;
  // A trusted sample/byte or spine annotation independently corroborates the
  // same source DB book. Title, size or a reading percentage alone are not proof.
  if(!r.lastRead)return;
  const previous=known.get(book.id+':'+book.parserVersion);
  const latest=Math.max(book.lastRead||0,previous?.progress?.lastRead||0,previous?.progressReset?.time||0);
  const preservePosition=r.lastRead<=latest;
  if(preservePosition)summary.preservedNewerPositions++;
  try{
    // A known positive duration can still merge independently of an older
    // source position. Equal timestamps never choose a different anchor:
    // keep the exact newer/equal local snapshot coordinates and use max time.
    if(preservePosition&&(!previous?.progress||r.readMillis<=previous.progress.readMs))return;
    if(progressFailed)return;
    let p=prevalidated;
    const target=targets.get(book.id);
    if(!target)return;
    if(!p){
      // The corroborating annotation proves the book even if the reading
      // position is unsupported. Retain its duration without making an anchor.
      if(witnessed&&r.readMillis>(previous?.progress?.readMs??0)&&r.readMillis>(target.progress?.readMs??0)){
        const duration=target.progress??new ReadingDataProgress();
        duration.readMs=r.readMillis;target.progress=duration;summary.importedDurations++;
      }
      return;
    }
    if(preservePosition){
      if(!previous?.progress)return;
      const kept=new ReadingDataProgress();
      kept.chapter=previous.progress.chapter;kept.paragraph=previous.progress.paragraph;kept.character=previous.progress.character;
      kept.lastRead=previous.progress.lastRead;kept.progressBp=previous.progress.progressBp;kept.readMs=p.readMs;
      p=kept;
    }
    target.progress=target.progress?mergeReadingDataProgress(target.progress,p):p;
    if(!preservePosition)summary.importedPositions++;
    if(p.readMs>0&&p.readMs>(previous?.progress?.readMs??0))summary.importedDurations++;
  }catch(_){}
}
/** Returns only a validated local V3/V4 payload; caller shows merge preview.
 * Source database and all original books are read-only. No sync or writes. */
export async function convertDuokanDatabase(context:common.UIAbilityContext,uri:string,books:Book[],active:()=>boolean,onProgress?:(summary:DuokanProgressSummary)=>void,baseline?:DuokanImportBaseline):Promise<string>{
  const input=await readDatabase(context,uri,active),rows=input.rows;
  const progressSummary=new DuokanProgressSummary(),progressRows=new Map<number,DuokanReadingRow>();
  for(const r of input.reading){if(progressRows.has(r.sourceBookId))throw fail();progressRows.set(r.sourceBookId,r);}
  progressSummary.positionRecords=input.reading.length;
  const known=new Map<string,ReadingDataBook>(),knownNoteSuffixes=new Set<string>();
  const knownUnresolved=new Set<string>((baseline?.unresolved.records??[]).map((x:UnresolvedAnnotationRecord):string=>x.legacyIdentity));
  if(baseline)for(const b of baseline.reading.books){
    known.set(b.id+':'+b.parserVersion,b);
    for(const n of b.notes)if(n.id.startsWith(b.id+':duokan-'))knownNoteSuffixes.add(n.id.substring(b.id.length+1));
  }
  const archive=new ReadingDataCompositeV3(),pending=new UnresolvedAnnotationArchive();const targets=new Map<string,ReadingDataBook>();
  let processed=0;
  const witnessedRows=new Set<number>(),witnessedBooks=new Set<string>(),sourcePairs=new Map<string,number>();
  for(const r of input.reading)if(r.sourcePathWitness)sourcePairs.set(r.sourcePathWitness,(sourcePairs.get(r.sourcePathWitness)??0)+1);
  // One worker at a time: peak memory is bounded to the current original.
  // URI/source verification and all merge/retention decisions stay on the host.
  for(let first=0;first<rows.length;){
    alive(active);
    const current=rows[first].sourceBookId;let end=first+1;
    while(end<rows.length&&rows[end].sourceBookId===current)end++;
    const group=rows.slice(first,end),choice=await choose(group[0],books,active),book=choice?.book;let witnessed=false;
    let result:DuokanBookResult|undefined;
    if(book&&choice){
      try{result=await DuokanTasks.resolve(context.filesDir+'/epub',book,choice.size,group,choice.sameSize?progressRows.get(current):undefined,true,active);}
      catch(_){alive(active);result=undefined;}
      if(result&&result.records.length!==group.length)result=undefined;
    }
    for(let index=0;index<group.length;index++){
      alive(active);
      if(++processed%32===0)await new Promise<void>((resume:()=>void)=>setTimeout(resume,0));
      const r=group[index],resolved=result?.records[index];
      if(!book||!resolved){await appendUnresolved(pending,r,r.hasBook?'source-file-unavailable':'unmatched-source-book',baseline,knownNoteSuffixes,knownUnresolved,progressSummary);continue;}
      const record=resolved.record;
      if(!record){await appendUnresolved(pending,r,resolved.reason,baseline,knownNoteSuffixes,knownUnresolved,progressSummary);continue;}
      witnessed=true;witnessedRows.add(current);witnessedBooks.add(book.id);
      let target=targets.get(book.id);if(!target){target=new ReadingDataBook();target.id=book.id;target.parserVersion=book.parserVersion;targets.set(book.id,target);}
      if(baseline?.progressOnly)continue;
      if(alreadyKnown(record,r.type,known.get(book.id+':'+book.parserVersion))||(r.type==='COMMENT'&&r.uuid&&knownNoteSuffixes.has(record.id.substring(book.id.length+1)))){
        progressSummary.preservedExistingAnnotations++;continue;
      }
      const list=r.type==='COMMENT'?target.notes:target.marks;
      if(!list.some((x:ReadingDataAnnotation):boolean=>x.id===record.id||(x.chapter===record.chapter&&x.paragraph===record.paragraph&&x.character===record.character&&x.text===record.text&&x.quote===record.quote)))list.push(record);
    }
    if(choice?.sameSize)addVerifiedProgress(book,witnessed,progressRows.get(current),targets,progressSummary,known,false,result?.progress,result?.progressFailed??false);
    result=undefined;first=end;
  }
  rows.length=0;
  // Annotation-free rows may independently resolve through exact path suffix,
  // size, current verified source SHA and exact anchor.
  for(const r of input.reading){
    alive(active);
    if(witnessedRows.has(r.sourceBookId)||!r.sourcePathWitness||sourcePairs.get(r.sourcePathWitness)!==1)continue;
    const b=await chooseProgressSource(r,books,active,witnessedBooks);
    if(!b||witnessedBooks.has(b.id))continue;
    try{
      const result=await DuokanTasks.resolve(context.filesDir+'/epub',b,r.size,[],r,false,active);
      const p=result.progress;if(!p||result.progressFailed)continue;
      if(!targets.has(b.id)){const t=new ReadingDataBook();t.id=b.id;t.parserVersion=b.parserVersion;targets.set(b.id,t);}
      addVerifiedProgress(b,false,r,targets,progressSummary,known,true,p);witnessedBooks.add(b.id);
    }catch(_){alive(active);}
  }
  archive.reading.books=Array.from(targets.values()).filter((b:ReadingDataBook):boolean=>!!b.progress||b.marks.length+b.notes.length>0);
  alive(active);
  progressSummary.skippedPositions=progressSummary.positionRecords-progressSummary.importedPositions-progressSummary.preservedNewerPositions;
  input.reading.length=0;
  progressRows.clear();known.clear();knownNoteSuffixes.clear();knownUnresolved.clear();
  const encoded=await DuokanTasks.encode(archive,pending,active);
  if(onProgress)onProgress(progressSummary);
  return encoded;
}







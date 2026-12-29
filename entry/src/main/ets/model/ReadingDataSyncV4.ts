import { ReadingDataCompositeV3, READING_DATA_COMPOSITE_MAX_BYTES, parseReadingDataCompositeV3, mergeReadingDataCompositeV3 } from './ReadingDataCompositeV3';
import { readingDataUtf8Bytes } from './ReadingDataArchive';
import { LocalReadingDataV4, LOCAL_READING_DATA_V4_FORMAT } from './LocalReadingDataV4';
import { UnresolvedAnnotationArchive, parseUnresolvedAnnotationArchive, mergeUnresolvedAnnotationArchives } from './UnresolvedAnnotations';

class SyncHeader { format: string=''; version: number=0; }
class SyncRangePoint {
  byte_offset?: number; chapter_index?: number; para_index?: number; atom_index?: number;
  chapter_id?: string; kernel_version?: string; book_revision?: string;
}
class SyncNoteBody { note_text?:string; }
function unsafe():Error{return new Error('Unresolved annotation contains unverified fields; retained on this device');}
function plain(value:string):boolean {
  return !/(?:file|content):\/\/|(?:^|[\s"'=])(?:[a-z]:[\\/]|\/(?:storage|data|sdcard|mnt|Users)\/)|\bBearer\s+[A-Za-z0-9._~-]+|\b(?:api[_-]?key|password|authorization|access[_-]?token)\s*[:=]/i.test(value);
}
function identifier(value:string,chapter:boolean):boolean {
  if(typeof value!=='string'||value.length>512||!plain(value)||!(/^[A-Za-z0-9_.\/-]*$/.test(value))||value.startsWith('/')||value.split('/').includes('..'))return false;
  return chapter||!value.includes('/');
}
// Preserve raw data only if its serialized form cannot hide duplicate keys
// or alternate escaped values that JSON.parse would discard.
function compactJson(raw:string):string{
  let compact='',quoted=false,escaped=false;
  for(let i=0;i<raw.length;i++){
    const c=raw.charAt(i);
    if(quoted){compact+=c;if(escaped){escaped=false;}else if(c==='\\'){escaped=true;}else if(c==='"'){quoted=false;}}
    else if(c==='"'){quoted=true;compact+=c;}else if(!/\s/.test(c)){compact+=c;}
  }
  return compact;
}
function rangeSafe(raw:string):void{
  if(!raw)return;
  let points:SyncRangePoint[];
  try{points=JSON.parse(raw) as SyncRangePoint[];}catch(_){throw unsafe();}
  if(!Array.isArray(points)||points.length<1||points.length>2||compactJson(raw)!==JSON.stringify(points))throw unsafe();
  for(const p of points){
    if(!p||typeof p!=='object'||Array.isArray(p)||!Object.keys(p).every((k:string):boolean=>['byte_offset','chapter_index','para_index','atom_index','chapter_id','kernel_version','book_revision'].includes(k)))throw unsafe();
    const numbers=[p.byte_offset,p.chapter_index,p.para_index,p.atom_index];
    if(numbers.some((n:number|undefined):boolean=>n!==undefined&&(!Number.isSafeInteger(n)||n< -1)))throw unsafe();
    if((p.chapter_id!==undefined&&!identifier(p.chapter_id,true))||(p.kernel_version!==undefined&&!identifier(p.kernel_version,false))||(p.book_revision!==undefined&&!identifier(p.book_revision,false)))throw unsafe();
  }
}
function bodySafe(raw:string|null):void{
  if(raw===null||raw==='')return;
  let body:SyncNoteBody;
  try{body=JSON.parse(raw) as SyncNoteBody;}catch(_){throw unsafe();}
  if(!body||typeof body!=='object'||Array.isArray(body)||compactJson(raw)!==JSON.stringify(body)||!Object.keys(body).every((k:string):boolean=>k==='note_text')||
    (body.note_text!==undefined&&(typeof body.note_text!=='string'||!plain(body.note_text))))throw unsafe();
}
export function networkUnresolved(value:UnresolvedAnnotationArchive):UnresolvedAnnotationArchive{
  const clean=parseUnresolvedAnnotationArchive(JSON.stringify(value));
  for(const r of clean.records){
    rangeSafe(r.originalRange);bodySafe(r.originalBody);
    if(!plain(r.originalSample)||(r.book&&(!plain(r.book.name)||!plain(r.book.author))))throw unsafe();
  }
  return clean;
}
export function validatedSyncV4(archive:ReadingDataCompositeV3,unresolved:UnresolvedAnnotationArchive):LocalReadingDataV4{
  const out=new LocalReadingDataV4();
  out.portable=parseReadingDataCompositeV3(JSON.stringify(archive));out.unresolved=networkUnresolved(unresolved);
  readingDataUtf8Bytes(JSON.stringify(out),READING_DATA_COMPOSITE_MAX_BYTES);
  return out;
}
export class SyncDecodedV4 {
  value:LocalReadingDataV4=new LocalReadingDataV4();
  legacyV3:boolean=false;
}
export function parseSyncV4(raw:string):SyncDecodedV4{
  if(!raw||readingDataUtf8Bytes(raw,READING_DATA_COMPOSITE_MAX_BYTES)===0)throw new Error('Invalid synchronization data');
  let h:SyncHeader;
  try{h=JSON.parse(raw) as SyncHeader;}catch(_){throw new Error('Invalid synchronization data');}
  if(!h||typeof h!=='object'||Array.isArray(h))throw new Error('Invalid synchronization data');
  const out=new SyncDecodedV4();
  if(h.format===LOCAL_READING_DATA_V4_FORMAT&&h.version===4){
    const row=h as LocalReadingDataV4;
    const keys=Object.keys(row);
    if(keys.length!==4||!keys.includes('format')||!keys.includes('version')||!keys.includes('portable')||!keys.includes('unresolved'))throw new Error('Invalid synchronization data');
    out.value=validatedSyncV4(row.portable,row.unresolved);
  }else{
    // Only the exact existing composite V3 format is a network compatibility input.
    out.value=validatedSyncV4(parseReadingDataCompositeV3(raw),new UnresolvedAnnotationArchive());out.legacyV3=true;
  }
  return out;
}
export function canonicalSyncV4(value:LocalReadingDataV4):string{
  return JSON.stringify(validatedSyncV4(value.portable,value.unresolved));
}
export function mergeSyncV4(local:LocalReadingDataV4,remote:LocalReadingDataV4):LocalReadingDataV4{
  const a=validatedSyncV4(local.portable,local.unresolved),b=validatedSyncV4(remote.portable,remote.unresolved);
  return validatedSyncV4(mergeReadingDataCompositeV3(a.portable,b.portable),mergeUnresolvedAnnotationArchives(a.unresolved,b.unresolved));
}
export async function verifySyncV4Identities(value:LocalReadingDataV4,hash:(text:string)=>Promise<string>,guard:()=>boolean):Promise<void>{
  for(const r of value.unresolved.records){
    if(!guard())throw new Error('Synchronization canceled');
    const expected=await hash(JSON.stringify([r.source,r.sourceBookId,r.sourceRecordId,r.sourceAnnotationUuid]));
    if(expected!==r.legacyIdentity)throw unsafe();
  }
  if(!guard())throw new Error('Synchronization canceled');
}

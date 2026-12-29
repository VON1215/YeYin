import { READING_DATA_MAX_BYTES, readingDataUtf8Bytes } from './ReadingDataArchive';
import { ReadingDataCompositeV3, parseReadingDataCompositeV3, canonicalReadingDataCompositeV3, mergeReadingDataCompositeV3 } from './ReadingDataCompositeV3';

export const HUAWEI_READING_DATA_V3_RECORD_TYPE: string = 'readingArchiveV3';
export const HUAWEI_V3_MAX_ROWS: number = 16384;
export const HUAWEI_V3_MAX_TOTAL_BYTES: number = 96 * 1024 * 1024;
export const HUAWEI_V3_MAX_ROW_BYTES: number = 256 * 1024;
const HUAWEI_V3_MIN_ROW_BYTES: number = 1024;
const HUAWEI_V3_FORMAT: string = 'yueting-huawei-reading-data-v3';
export type HuaweiV3Hash = (value: string) => Promise<string>;
export class HuaweiReadingDataV3Row { recordKey: string = ''; payload: string = ''; }
class HuaweiV3Envelope {
  format: string = HUAWEI_V3_FORMAT; version: number = 3; writer: string = '';
  kind: string = ''; generation: string = ''; index: number = 0; count: number = 0; data: string = '';
}
class HuaweiV3Decoded {
  merged: ReadingDataCompositeV3 = new ReadingDataCompositeV3();
  writers: Map<string, ReadingDataCompositeV3> = new Map();
  rows: Map<string, HuaweiReadingDataV3Row> = new Map();
}
export class HuaweiReadingDataV3Plan {
  chunks: HuaweiReadingDataV3Row[] = []; manifests: HuaweiReadingDataV3Row[] = [];
  merged: ReadingDataCompositeV3 = new ReadingDataCompositeV3();
}
function invalidHuaweiV3(): Error { return new Error('Invalid or over-capacity Huawei V3 reading data'); }
function writerV3Valid(value:string):boolean { return /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value); }
function hashV3Valid(value:string):boolean { return /^[a-f0-9]{64}$/.test(value); }
function checkedV3Limit(limit:number):void { if (!Number.isSafeInteger(limit)||limit<HUAWEI_V3_MIN_ROW_BYTES||limit>HUAWEI_V3_MAX_ROW_BYTES) {throw invalidHuaweiV3();} }
async function rowKeyV3(env:HuaweiV3Envelope,hash:HuaweiV3Hash):Promise<string> {
  const key=await hash('yueting-huawei-v3-row:'+env.writer+':'+(env.kind==='manifest'?'manifest':env.generation+':'+env.index));
  if(!hashV3Valid(key)){throw invalidHuaweiV3();}return key;
}
async function generationV3(canonical:string,hash:HuaweiV3Hash):Promise<string> {
  const digest=await hash('yueting-huawei-v3-content:'+canonical);
  if(!hashV3Valid(digest)){throw invalidHuaweiV3();}return digest;
}
async function encodeV3Row(env:HuaweiV3Envelope,hash:HuaweiV3Hash,limit:number):Promise<HuaweiReadingDataV3Row> {
  const row=new HuaweiReadingDataV3Row();row.recordKey=await rowKeyV3(env,hash);row.payload=JSON.stringify(env);
  readingDataUtf8Bytes(row.payload,limit);return row;
}
export async function decodeHuaweiReadingDataV3Rows(rows:HuaweiReadingDataV3Row[],hash:HuaweiV3Hash,limit:number):Promise<HuaweiV3Decoded> {
  checkedV3Limit(limit);if(!Array.isArray(rows)||rows.length>HUAWEI_V3_MAX_ROWS){throw invalidHuaweiV3();}
  const out=new HuaweiV3Decoded();const manifests=new Map<string,HuaweiV3Envelope>();const chunks=new Map<string,HuaweiV3Envelope>();let bytes=0;
  for(const row of rows){
    if(!row||Object.keys(row).length!==2||!hashV3Valid(row.recordKey)||out.rows.has(row.recordKey)){throw invalidHuaweiV3();}
    bytes+=readingDataUtf8Bytes(row.payload,limit);if(bytes>HUAWEI_V3_MAX_TOTAL_BYTES){throw invalidHuaweiV3();}
    const env=JSON.parse(row.payload) as HuaweiV3Envelope;
    if(!env||Object.keys(env).length!==8||env.format!==HUAWEI_V3_FORMAT||env.version!==3||
      !writerV3Valid(env.writer)||!hashV3Valid(env.generation)||typeof env.data!=='string'||
      !Number.isSafeInteger(env.count)||env.count<1||env.count>=HUAWEI_V3_MAX_ROWS||
      !Number.isSafeInteger(env.index)||env.index<0||env.index>=env.count||
      (env.kind!=='manifest'&&env.kind!=='chunk')||
      (env.kind==='manifest'&&(env.index!==0||env.data!==''))||
      (env.kind==='chunk'&&env.data.length===0)||await rowKeyV3(env,hash)!==row.recordKey){throw invalidHuaweiV3();}
    out.rows.set(row.recordKey,row);
    if(env.kind==='manifest'){if(manifests.has(env.writer)){throw invalidHuaweiV3();}manifests.set(env.writer,env);}
    else{chunks.set(env.writer+':'+env.generation+':'+env.index,env);}
  }
  for(const writer of Array.from(manifests.keys()).sort()){
    const manifest=manifests.get(writer);if(!manifest){throw invalidHuaweiV3();}
    const parts:string[]=[];let size=0;
    for(let index=0;index<manifest.count;index++){
      const chunk=chunks.get(writer+':'+manifest.generation+':'+index);
      if(!chunk||chunk.count!==manifest.count){throw invalidHuaweiV3();}
      size+=readingDataUtf8Bytes(chunk.data,READING_DATA_MAX_BYTES);
      if(size>READING_DATA_MAX_BYTES){throw invalidHuaweiV3();}parts.push(chunk.data);
    }
    const raw=parts.join('');
    if(await generationV3(raw,hash)!==manifest.generation){throw invalidHuaweiV3();}
    const parsed=parseReadingDataCompositeV3(raw);
    if(canonicalReadingDataCompositeV3(parsed)!==raw){throw invalidHuaweiV3();}
    out.writers.set(writer,parsed);out.merged=mergeReadingDataCompositeV3(out.merged,parsed);
  }
  return out;
}
/** Independently committed per-device contribution. Unreferenced immutable
 * chunks are never applied; retain them until separately authorized cleanup. */
export async function planHuaweiReadingDataV3(local:ReadingDataCompositeV3,remote:HuaweiReadingDataV3Row[],writer:string,
  hash:HuaweiV3Hash,limit:number):Promise<HuaweiReadingDataV3Plan> {
  checkedV3Limit(limit);if(!writerV3Valid(writer)){throw invalidHuaweiV3();}
  const clean=parseReadingDataCompositeV3(JSON.stringify(local));const decoded=await decodeHuaweiReadingDataV3Rows(remote,hash,limit);
  const out=new HuaweiReadingDataV3Plan();out.merged=mergeReadingDataCompositeV3(decoded.merged,clean);
  if(canonicalReadingDataCompositeV3(out.merged)===canonicalReadingDataCompositeV3(decoded.merged)){return out;}
  const previous=decoded.writers.get(writer);
  const contribution=previous?mergeReadingDataCompositeV3(previous,clean):clean;
  const raw=canonicalReadingDataCompositeV3(contribution);const generation=await generationV3(raw,hash);
  // JSON escaping needs at most six bytes per UTF-16 code unit. Do not split
  // surrogate pairs; use deterministic conservative chunk size.
  const stride=Math.floor((limit-512)/6);const parts:string[]=[];
  for(let start=0;start<raw.length;){
    let end=Math.min(raw.length,start+stride);
    if(end<raw.length&&raw.charCodeAt(end-1)>=0xd800&&raw.charCodeAt(end-1)<=0xdbff){end--;}
    parts.push(raw.slice(start,end));start=end;
    if(parts.length>=HUAWEI_V3_MAX_ROWS){throw invalidHuaweiV3();}
  }
  let bytes=0;for(const row of remote){bytes+=readingDataUtf8Bytes(row.payload,limit);}
  let count=remote.length;
  for(let index=0;index<parts.length;index++){
    const env=new HuaweiV3Envelope();env.writer=writer;env.kind='chunk';env.generation=generation;env.index=index;env.count=parts.length;env.data=parts[index];
    const row=await encodeV3Row(env,hash,limit);const old=decoded.rows.get(row.recordKey);
    if(old){if(old.payload!==row.payload){throw invalidHuaweiV3();}continue;}
    out.chunks.push(row);bytes+=readingDataUtf8Bytes(row.payload,limit);count++;
  }
  if(count>HUAWEI_V3_MAX_ROWS||bytes>HUAWEI_V3_MAX_TOTAL_BYTES){throw invalidHuaweiV3();}
  const manifest=new HuaweiV3Envelope();manifest.writer=writer;manifest.kind='manifest';manifest.generation=generation;manifest.count=parts.length;
  const row=await encodeV3Row(manifest,hash,limit);const old=decoded.rows.get(row.recordKey);
  if(old){bytes-=readingDataUtf8Bytes(old.payload,limit);}else{count++;}
  bytes+=readingDataUtf8Bytes(row.payload,limit);
  if(count>HUAWEI_V3_MAX_ROWS||bytes>HUAWEI_V3_MAX_TOTAL_BYTES){throw invalidHuaweiV3();}
  if(!old||old.payload!==row.payload){out.manifests.push(row);}
  return out;
}

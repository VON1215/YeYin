import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { parseReadingBackup } from '../entry/src/main/ets/model/ReadingBackup.ts';
import { parseProgressSync } from '../entry/src/main/ets/model/ProgressSync.ts';
import { analyzeTxt, resolveTxtAnchor } from './duokan-txt-anchor.mjs';
import { analyzeTxtV4, resolveTxtV4Anchor } from './duokan-txt-v4.mjs';
import { analyzeEpub, resolveEpubAnchor, analyzeEpubV4, resolveEpubV4Anchor } from './duokan-epub-anchor.mjs';

const revision=()=>({writer:'',counter:0,time:0});
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const trimUnicode=(value,n)=>{
  if (typeof value!=='string'||value.includes('\0')) throw new Error('invalid-portable-text');
  for(let i=0;i<value.length;i++){const c=value.charCodeAt(i);if(c>=0xd800&&c<=0xdbff){if(++i>=value.length||value.charCodeAt(i)<0xdc00||value.charCodeAt(i)>0xdfff)throw new Error('invalid-portable-text');}else if(c>=0xdc00&&c<=0xdfff)throw new Error('invalid-portable-text');}
  const result=value.slice(0,n);
  return /[\ud800-\udbff]$/.test(result)?result.slice(0,-1):result;
};
const norm=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const key=a=>[a.chapter,a.paragraph,a.character].join(':');
const noteKey=a=>JSON.stringify([a.chapter,a.paragraph,a.character,a.quote,a.text]);
export function makeEmptyV3(){
  return {format:'yueting-reading-data',version:3,reading:{format:'yueting-reading-data',version:2,books:[],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[]}};
}
// Adapt the exact production composite validation/merge, not a hand-written
// imitation, using the same VM loading approach as round3-reading-data-composite-v3 tests.
export function getActualV3Api(){
  const ctx={parseReadingBackup,parseProgressSync};vm.createContext(ctx);
  const file=name=>fs.readFileSync(new URL('../entry/src/main/ets/model/'+name,import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
  const load=(name,exports)=>Object.assign(ctx,vm.runInContext(stripTypeScriptTypes('(function(){'+file(name)+'\nreturn {'+exports+'};})()'),ctx));
  load('ReadingDataArchive.ts','ReadingDataArchive,READING_DATA_MAX_BYTES,READING_DATA_MAX_BOOKS,readingDataUtf8Bytes,readingDataBookIdValid,ReadingDataRevision,validateReadingDataRevision,compareReadingDataRevision,parseReadingDataArchive,canonicalReadingDataArchive,mergeReadingDataArchives,migrateReadingBackupV1,migrateProgressSyncV1');
  load('ListeningDataV3.ts','ListeningDataV3Archive,parseListeningDataV3,mergeListeningDataV3');
  load('SystemVoiceDataV3.ts','SystemVoiceDataV3Archive,parseSystemVoiceDataV3,mergeSystemVoiceDataV3');
  load('ReadingDataTocV3.ts','TocDataV3Archive,parseTocDataV3,mergeTocDataV3');
  load('ReadingDataShelfSortV3.ts','ShelfSortDataV3Archive,parseShelfSortDataV3,mergeShelfSortDataV3');
  load('ReadingDataCompositeV3.ts','ReadingDataCompositeV3,parseReadingDataCompositeV3,mergeReadingDataCompositeV3');
  return ctx;
}
function sourceRecord(r){
 return {sourceId:r.source_id,sourceBookId:r.source_book_id,uuid:r.annotation_uuid,type:r.annotation_type,
   addedDate:r.added_date,modifiedDate:r.modified_date,range:r.annotation_range,sample:r.annotation_sample,body:r.annotation_body,
   book:r.book_row_id==null?null:{name:r.book_name,author:r.author,format:r.book_format,size:r.file_size,uri:r.book_uri}};
}
export function readDuokanDb(file){
 const db=new DatabaseSync(file,{readOnly:true});
 try{
   if(db.prepare('pragma quick_check').get().quick_check!=='ok')throw new Error('Source database integrity check failed');
   return db.prepare("select a._id source_id,a.book_id source_book_id,a.annotation_uuid,a.annotation_type,a.added_date,a.modified_date,a.annotation_range,a.annotation_sample,a.annotation_body,b._id book_row_id,b.book_name,b.author,b.book_format,b.file_size,b.book_uri from annotations a left join books b on b._id=a.book_id where a.annotation_type in ('BOOKMARK','COMMENT') order by a.book_id,a._id").all();
 }finally{db.close();}
}
function noteText(r){
  let body;try{body=JSON.parse(r.annotation_body);}catch{throw new Error('invalid-note-body');}
  if(!body||typeof body.note_text!=='string'||body.note_text.length>4000||body.note_text.includes('\0'))throw new Error('invalid-note-body');
  return trimUnicode(body.note_text,4000);
}
function analyzeSource(bytes,format){
  if(format==='TXT')return analyzeTxt(bytes);
  if(format==='EPUB')return analyzeEpub(bytes);
  throw new Error('unsupported-source-format');
}
function currentCandidates(archive,record){
  return archive.reading.books.filter(b=>b.metadata&&norm(b.metadata.title)===norm(record.book_name)&&norm(b.metadata.format)===norm(record.book_format)).map(b=>({id:b.id,parserVersion:b.parserVersion}));
}
function safeOffset(a,analysis){
  const par=analysis.chapters[a.chapter]?.paras[a.paragraph];
  return typeof par==='string'&&Number.isSafeInteger(a.character)&&a.character>=0&&a.character<par.length&&!(a.character>0&&/[\udc00-\udfff]/.test(par[a.character]));
}
// Preview the exact same source sentence from its beginning, but keep the
// independently verified bookmark anchor unchanged. The original Duokan
// sample is retained in the private audit ledger; notes keep their selection.
export function bookmarkDisplayQuote(analysis,anchor,sample){
  if(!safeOffset(anchor,analysis))return trimUnicode(sample,100);
  const paragraph=analysis.chapters[anchor.chapter].paras[anchor.paragraph];
  let start=0;
  const terminal=(i)=>/[。！？!?]/u.test(paragraph[i]) || (paragraph[i]==='.'&&/\s/u.test(paragraph[i+1]??''));
  for(let i=0;i<anchor.character;i++)if(terminal(i)){
    // A closing quote after punctuation belongs to the preceding sentence.
    // Preserve opening quote marks, and never cross the verified anchor.
    let next=i+1;
    while(next<anchor.character&&/[\s。！？!?\u201d\u2019」』）】》]/u.test(paragraph[next]))next++;
    if(next<=anchor.character)start=next;
  }
  while(start<anchor.character&&/\s/u.test(paragraph[start]))start++;
  if(start===anchor.character)return trimUnicode(String(sample).trimStart(),100);
  return trimUnicode(paragraph.slice(start),100);
}
function applicationBudget(chapterLengths,existing,book){
  const all=[...book.marks,...book.notes,...(existing?.marks??[]),...(existing?.notes??[])].filter(a=>!a.deleted);
  const distinct=new Set(all.map(a=>a.chapter));
  if(existing?.progress)distinct.add(existing.progress.chapter);
  if(distinct.size>24)return 'pending-chapter-budget';
  let chars=0;for(const i of distinct){const n=chapterLengths[i];if(n===undefined)return 'pending-existing-anchor';chars+=n;if(chars>2000000)return 'pending-character-budget';}
  return '';
}
export function convertAnnotations(rows,sourceMap,current,{api=getActualV3Api()}={}){
  const baseline=JSON.parse(JSON.stringify(api.parseReadingDataCompositeV3(JSON.stringify(current))));
  const v3=makeEmptyV3(),ledger=[],byTarget=new Map(),targetAnalysis=new Map(),targetStatuses=new Map(); let priorSource='',priorState;
  const existingById=new Map();for(const b of baseline.reading.books){const list=existingById.get(b.id)??[];list.push(b);existingById.set(b.id,list);}
  function record(row,status,extra={}){const item={...sourceRecord(row),status,...extra};ledger.push(item);return item;}
  for(const row of [...rows].sort((a,b)=>a.source_book_id-b.source_book_id||a.source_id-b.source_id)){
    if(!['BOOKMARK','COMMENT'].includes(row.annotation_type))continue;
    if(row.book_row_id==null){record(row,'unmatched-source-book');continue;}
    const src=String(row.source_book_id), filename=sourceMap[src];
    if(typeof filename!=='string'||!filename){record(row,'source-file-unavailable',{metadataCandidates:currentCandidates(baseline,row)});continue;}
    if(priorSource!==src){priorState=undefined;priorSource=src;}
    let state=priorState;
    if(!state){
      try{
        const stat=fs.statSync(filename);
        if(!stat.isFile()||stat.size!==Number(row.file_size)||stat.size<=0||stat.size>67108864)throw new Error('source-size-mismatch');
        const bytes=fs.readFileSync(filename),id=digest(bytes);let analysis=analyzeSource(bytes,row.book_format);
        const candidates=existingById.get(id)??[];
        let existing=candidates.find(b=>b.parserVersion===analysis.parserVersion);
        // Prefer the current on-device index only when all six historical TXT
        // v4 scanner snapshots and current runtime paragraph slicing agree.
        // Otherwise retain independently validated v6 locations as pending.
        if(!existing&&row.book_format==='TXT'&&candidates.some(b=>b.parserVersion===4)){
          const historical=analyzeTxtV4(bytes);
          if(!historical.reason){analysis=historical;existing=candidates.find(b=>b.parserVersion===4);}
        }
        if(!existing&&row.book_format==='EPUB'&&candidates.some(b=>b.parserVersion===4)){
          const historical=analyzeEpubV4(bytes);
          if(!historical.reason){analysis=historical;existing=candidates.find(b=>b.parserVersion===4);}
        }
        // Exact original byte hash, verified sample and parser, no title-only matches.
        state={id,analysis,existing,existingVersions:candidates.map(b=>b.parserVersion)};
      }catch(e){state={reason:e.message==='source-size-mismatch'?'source-size-mismatch':'source-unreadable-or-parser-rejected'};}
      priorState=state;
    }
    if(state.reason){record(row,state.reason);continue;}
    let range;try{range=JSON.parse(row.annotation_range);}catch{record(row,'invalid-range');continue;}
    const a=state.analysis;
    const found=row.book_format==='TXT'?(a.parserVersion===4?resolveTxtV4Anchor(a,range,row.annotation_sample,row.annotation_type,{allowExactRepeatedSpan:!!state.existing}):resolveTxtAnchor(a,range,row.annotation_sample,row.annotation_type,{allowExactRepeatedSpan:!!state.existing})):(a.parserVersion===4?resolveEpubV4Anchor(a,range,row.annotation_sample,row.annotation_type):resolveEpubAnchor(a,range,row.annotation_sample,row.annotation_type));
    if(!found.anchor||!safeOffset(found.anchor,a)){record(row,found.reason??'invalid-destination-anchor',{contentId:state.id,parserVersion:a.parserVersion});continue;}
    let quote,text;
    try{quote=row.annotation_type==='BOOKMARK'?bookmarkDisplayQuote(a,found.anchor,row.annotation_sample):trimUnicode(row.annotation_sample,200);text=row.annotation_type==='COMMENT'?noteText(row):'';}
    catch{record(row,'invalid-annotation-content');continue;}
    const targetKey=state.id+':'+a.parserVersion, existing=state.existing;
    let target=byTarget.get(targetKey);
    if(!target){target={id:state.id,parserVersion:a.parserVersion,marks:[],notes:[]};byTarget.set(targetKey,target);targetAnalysis.set(targetKey,{existing:state.existing,existingVersions:state.existingVersions,chapterLengths:a.chapters.map(c=>c.paras.reduce((n,p)=>n+p.length,0))});}
    const anchor={...found.anchor},isNote=row.annotation_type==='COMMENT';
    const id=isNote?state.id+':duokan-'+digest(JSON.stringify([row.source_book_id,row.source_id,row.annotation_uuid??''])):state.id+':'+key(anchor);
    const proposed={id,...anchor,quote,text,revision:revision(),deleted:false};
    const list=isNote?target.notes:target.marks, old=isNote?(existing?.notes??[]):(existing?.marks??[]);
    const semanticKey=isNote?noteKey:key;
    if(old.some(m=>m.id===id&&m.deleted)){record(row,'existing-tombstone',{contentId:state.id,parserVersion:a.parserVersion,anchor});continue;}
    if(old.some(m=>!m.deleted&&(m.id===id||semanticKey(m)===semanticKey(proposed)))){record(row,'already-exists',{contentId:state.id,parserVersion:a.parserVersion,anchor});continue;}
    if(list.some(m=>m.id===id||semanticKey(m)===semanticKey(proposed))){record(row,'duplicate-source-anchor',{contentId:state.id,parserVersion:a.parserVersion,anchor});continue;}
    list.push(proposed);
    const item=record(row,'verified',{contentId:state.id,parserVersion:a.parserVersion,anchor,convertedId:id});
    const associated=targetStatuses.get(targetKey)??[];associated.push(item);targetStatuses.set(targetKey,associated);
  }
  for(const [targetKey,book] of byTarget){
    if(!book.marks.length&&!book.notes.length)continue;
    const state=targetAnalysis.get(targetKey);
    let disposition;
    if(!state.existingVersions.length)disposition='pending-missing-current-book';
    else if(!state.existing)disposition='pending-current-parser-version';
    else disposition=applicationBudget(state.chapterLengths,state.existing,book)||'eligible-import';
    for(const item of targetStatuses.get(targetKey)??[])item.status=disposition;
    v3.reading.books.push(book);
  }
  const result=JSON.parse(JSON.stringify(api.parseReadingDataCompositeV3(JSON.stringify(v3))));
  // Ensure compatibility with live portable baseline, without importing or
  // modifying it; original settings/progress/shelf domains never in new payload.
  api.mergeReadingDataCompositeV3(baseline,result);
  const counts={};
  for(const item of ledger){const kind=item.type==='COMMENT'?'notes':'bookmarks';const o=counts[item.status]??={bookmarks:0,notes:0};o[kind]++;}
  const summary={total:rows.filter(x=>['BOOKMARK','COMMENT'].includes(x.annotation_type)).length,counts,
    outputBooks:result.reading.books.length,outputBookmarks:result.reading.books.reduce((n,b)=>n+b.marks.length,0),outputNotes:result.reading.books.reduce((n,b)=>n+b.notes.length,0)};
  if(ledger.length!==summary.total)throw new Error('Ledger accountability mismatch');
  return {archive:result,ledger,summary};
}
function cli(args){
  if(args.length!==4)throw new Error('Usage: node scripts/duokan-migrate-v3.mjs <source.db> <current-v3.json> <source-map.json> <new-output-dir>');
  const [db,current,map,out]=args.map(x=>path.resolve(x));
  if(fs.existsSync(out))throw new Error('Output directory already exists; refuse overwrite');
  const currentRaw=JSON.parse(fs.readFileSync(current,'utf8')), sourceMap=JSON.parse(fs.readFileSync(map,'utf8'));
  const {archive,ledger,summary}=convertAnnotations(readDuokanDb(db),sourceMap,currentRaw);
  fs.mkdirSync(out,{recursive:false});
  fs.writeFileSync(path.join(out,'yueting-import-v3.json'),JSON.stringify(archive),{flag:'wx'});
  fs.writeFileSync(path.join(out,'private-migration-ledger.json'),JSON.stringify(ledger),{flag:'wx'});
  fs.writeFileSync(path.join(out,'preview-counts.json'),JSON.stringify(summary,null,2),{flag:'wx'});
  // Only nonsensitive aggregate counts printed.
  console.log(JSON.stringify(summary,null,2));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))cli(process.argv.slice(2));

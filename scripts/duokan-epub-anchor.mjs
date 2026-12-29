import fs from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { inflateRawSync, crc32 } from 'node:zlib';
import { extractEpubText, htmlText } from '../entry/src/main/ets/service/EpubText.ts';
import { extractEpubRich, imageDimensions } from '../entry/src/main/ets/model/EpubRichText.ts';
import { decodeNcxText } from '../entry/src/main/ets/model/EpubToc.ts';
import { selectWorkTitle, BOOK_TITLE_METADATA } from '../entry/src/main/ets/model/BookFilenameTitle.ts';
import { extractEpubAuthor, EPUB_AUTHOR_VERSION } from '../entry/src/main/ets/service/TxtMetadata.ts';
const ROOT='/_migration_epub_',MiB=1024*1024;
const UTF8=new TextDecoder('utf-8',{fatal:true});
const BOOKS=fs.readFileSync(new URL('../entry/src/main/ets/model/Books.ets',import.meta.url),'utf8');
const APP=fs.readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets',import.meta.url),'utf8');
export const EPUB_MIGRATION_PARSER_VERSION=Number(/export const EPUB_PARSER_VERSION: number = (\d+);/.exec(BOOKS)?.[1]);
if(EPUB_MIGRATION_PARSER_VERSION!==5)throw new Error('Review migration EPUB adapter for new parser');
function excerpt(a,b,start=0){const x=APP.indexOf(a,start),y=APP.indexOf(b,x+a.length);if(x<0||y<x)throw new Error('App parser source boundary changed');return APP.slice(x,y);}
function patch(s,a,b){if(s.split(a).length!==2)throw new Error('App parser source marker changed');return s.replace(a,b);}
const helpers=excerpt('function attr(','\n// Validate the central directory')+excerpt('function epubPackagePath(','\nfunction readEpubPackage(');
let scan=excerpt('  const opfPath = epubPackagePath(book.cache);','  const resolveTocAnchor = ',APP.indexOf('async function scanEpub('));
// Retain actual parser spine/skip decisions; only record source identity and paragraphs.
scan=patch(scan,'  for (const ref of refs) {','  let rawSpineIndex=-1;\n  for (const ref of refs) {\n    rawSpineIndex++;');
scan=patch(scan,'    book.chapters.push(chapter);','    chapter.manifestId=id; chapter.rawSpineIndex=rawSpineIndex; chapter.paras=extracted.paragraphs;\n    book.chapters.push(chapter);');
const SPINE=new vm.Script(stripTypeScriptTypes(helpers+'\n'+scan));
class Chapter{ title=''; path=''; }
function fail(){throw new Error('Unsupported or unsafe EPUB archive');}
function utf8Name(b){let s;try{s=UTF8.decode(b);}catch{fail();}const parts=s.replace(/\/$/,'').split('/');if(!s||s.length>4096||/[\\\x00-\x1f\x7f]/.test(s)||s.startsWith('/')||parts[0].includes(':')||parts.some(p=>!p||p==='.'||p==='..'||/^[a-z]:/i.test(p)))fail();return s;}
// In-memory lazy ZIP reads. Central + local bounds/metadata, directory collisions,
// flags, checksums and compressed/expanded limits are independently verified.
function zipEntries(input){
 const b=Buffer.from(input);if(b.length<22||b.length>64*MiB)fail();let end=-1;
 for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(b.readUInt32LE(i)===0x06054b50&&i+22+b.readUInt16LE(i+20)===b.length){end=i;break;}
 if(end<0||b.readUInt16LE(end+4)||b.readUInt16LE(end+6))fail();
 const count=b.readUInt16LE(end+10),length=b.readUInt32LE(end+12),start=b.readUInt32LE(end+16);
 if(count!==b.readUInt16LE(end+8)||!count||count>4096||length>2*MiB||start+length!==end)fail();
 const records=new Map(),ranges=[];let p=start,expanded=0;
 for(let i=0;i<count;i++){
  if(p+46>end||b.readUInt32LE(p)!==0x02014b50)fail();
  const flags=b.readUInt16LE(p+8),method=b.readUInt16LE(p+10),crc=b.readUInt32LE(p+16),compressed=b.readUInt32LE(p+20),size=b.readUInt32LE(p+24),nameLength=b.readUInt16LE(p+28),extra=b.readUInt16LE(p+30),comment=b.readUInt16LE(p+32),disk=b.readUInt16LE(p+34),mode=b.readUInt32LE(p+38)>>>16,local=b.readUInt32LE(p+42),next=p+46+nameLength+extra+comment;
  if(!nameLength||next>end||disk||((flags&~0x080e)!==0&&flags!==0x0816)||![0,8].includes(method)||(mode&0xf000)===0xa000||size>32*MiB||(method===0&&compressed!==size))fail();
  expanded+=size;if(expanded>256*MiB)fail();const nameBytes=b.subarray(p+46,p+46+nameLength),name=utf8Name(nameBytes);
  if(records.has(name)||local+30>start||b.readUInt32LE(local)!==0x04034b50)fail();
  const localFlags=b.readUInt16LE(local+6),localMethod=b.readUInt16LE(local+8),localName=b.readUInt16LE(local+26),localExtra=b.readUInt16LE(local+28),data=local+30+localName+localExtra,dataEnd=data+compressed;
  if(localFlags!==flags||localMethod!==method||localName!==nameLength||data>start||dataEnd>start||!b.subarray(local+30,local+30+localName).equals(nameBytes))fail();
  let localEnd=dataEnd;
  if(flags&8){const desc=dataEnd+(dataEnd+4<=start&&b.readUInt32LE(dataEnd)===0x08074b50?4:0);localEnd=desc+12;if(localEnd>start||b.readUInt32LE(desc)!==crc||b.readUInt32LE(desc+4)!==compressed||b.readUInt32LE(desc+8)!==size)fail();}
  else if(b.readUInt32LE(local+14)!==crc||b.readUInt32LE(local+18)!==compressed||b.readUInt32LE(local+22)!==size)fail();
  if(name.endsWith('/')&&(size||compressed>2))fail();ranges.push([local,localEnd]);records.set(name,{method,crc,size,data,dataEnd,directory:name.endsWith('/'),legacyCompatibility:flags===0x0816||name.includes(':')});p=next;
 }
 if(p!==end)fail();ranges.sort((a,b)=>a[0]-b[0]);for(let i=1;i<ranges.length;i++)if(ranges[i][0]<ranges[i-1][1])fail();
 const files=new Map([...records].filter(([,r])=>!r.directory));for(const name of files.keys()){const parts=name.split('/');for(let i=1;i<parts.length;i++)if(files.has(parts.slice(0,i).join('/')))fail();}
 function readRecord(r){const packed=b.subarray(r.data,r.dataEnd);let out=packed;if(r.method===8){const result=inflateRawSync(packed,{maxOutputLength:Math.max(1,r.size),info:true});if(result.engine.bytesWritten!==packed.length)fail();out=result.buffer;}if(out.length!==r.size||crc32(out)!==r.crc)fail();return out;}
 // Some legacy exporters set 0x0816 (including the reserved bit 4) even for
 // ordinary stored/deflated entries. Accept exactly this non-encrypted
 // pattern only after every such stream passes ordinary decoding, exact
 // consumption, bounded length, and CRC. Internal relative colon names
 // remain opaque keys in an in-memory archive, never filesystem paths.
 // Reject colons in the first segment or drive prefixes in any segment.
 for(const r of records.values())if(r.legacyCompatibility)readRecord(r);
 return {record(path){return typeof path==='string'&&path.startsWith(ROOT+'/')?files.get(path.slice(ROOT.length+1)):undefined;},read(path,max=4*MiB){const r=this.record(path);if(!r||r.size>max)fail();return readRecord(r);}};
}
// Private source accessor is retained only for the lifetime of the analysis.
const RAW_EPUB=new WeakMap();
export function analyzeEpub(bytes){
 const zip=zipEntries(bytes),book={id:'0'.repeat(64),cache:ROOT,title:'',cover:'',chapters:[]};
 const readText=(path,max=4*MiB)=>new TextDecoder().decode(zip.read(path,max));
 const context=vm.createContext({book,Chapter,readText,active:()=>true,decodeNcxText,htmlText,extractEpubText,extractEpubRich,selectWorkTitle,BOOK_TITLE_METADATA,extractEpubAuthor,EPUB_AUTHOR_VERSION});
 // Exactly the current image-only inclusion policy, without materializing archive files.
 context.enrichRichExtras=(b,c,extras)=>extras.filter(extra=>{if(extra.kind!=='image')return true;try{
  const src=extra.src.split('?')[0].split('#')[0];if(!src)return false;const rel=c.path.slice(b.cache.length+1),slash=rel.lastIndexOf('/'),base=slash>=0?rel.slice(0,slash):'';
  const path=context.resolve(b.cache,base,src),r=zip.record(path);if(!r||r.size<=0||r.size>16*MiB)return false;
  const size=imageDimensions(zip.read(path,16*MiB).subarray(0,262144));return size.width>0&&size.height>0;
 }catch{return false;}});
 SPINE.runInContext(context);
 const analysis={parserVersion:EPUB_MIGRATION_PARSER_VERSION,chapters:Array.from(book.chapters,c=>({manifestId:c.manifestId,path:c.path.slice(ROOT.length+1),rawSpineIndex:c.rawSpineIndex,paras:Array.from(c.paras),title:c.title}))};
 RAW_EPUB.set(analysis,zip);return analysis;
}
function idValue(id){if(typeof id!=='string'||!id||id.length>4096||/[\\\x00-\x1f\x7f]/.test(id))return '';try{const s=decodeURIComponent(id).split('#')[0];return s.startsWith('./')?s.slice(2):s;}catch{return '';}}
function candidates(a,s){const id=idValue(s.chapter_id),i=s.chapter_index;if(!id||!Number.isSafeInteger(i)||i<0)return [];return a.chapters.map((c,index)=>({c,index})).filter(({c,index})=>(c.manifestId===id||c.path===id)&&(c.rawSpineIndex===i||index===i));}
// Collapses whitespace without discarding character-to-source maps; alternative
// contiguous projection allows split paragraphs only for whitespace-free samples.
function normalizedIndex(paras,collapse){
 const starts=[];let total=0;for(const par of paras){starts.push(total);total+=par.length;}
 // Compact offsets, not one JavaScript object per character. A chapter can be
 // several MiB; the numeric map stays bounded by actual projected UTF-16 length.
 const positions=new Int32Array(total+paras.length+1);let text='',n=0,pendingSpace=false;
 for(let p=0;p<paras.length;p++){const par=paras[p];if(p&&collapse)pendingSpace=true;for(let c=0;c<par.length;c++){
  const ch=par[c];if(collapse&&/\s/u.test(ch)){pendingSpace=true;continue;}
  if(pendingSpace&&text){text+=' ';positions[n++]=-1;}pendingSpace=false;text+=ch;positions[n++]=starts[p]+c;
 }}return {text,positions,starts};
}
function hits(index,needle,chapter){
 const out=[];let at=-1;while((at=index.text.indexOf(needle,at+1))>=0){const position=index.positions[at];if(position>=0){
  let left=0,right=index.starts.length-1;while(left<right){const mid=(left+right+1)>>1;if(index.starts[mid]<=position)left=mid;else right=mid-1;}
  out.push({chapter,paragraph:left,character:position-index.starts[left]});
 }if(out.length>1)break;}return out;
}
function quoteAt(par,character){let end=Math.min(par.length,character+100);const last=par.charCodeAt(end-1);if(last>=0xd800&&last<=0xdbff)end--;return par.slice(character,end);}
function shortCommentAnchor(analysis,range,sample){
 const unresolved={reason:'missing-or-short-sample'};
 // Short bookmark samples still remain pending. A COMMENT has a selected
 // raw XHTML start/end interval; prove its exact UTF-8 interval and project
 // it through the actual current paragraph extractor. The opaque Duokan
 // ordinal offsets are never directly interpreted as app offsets.
 if(range.length!==2||typeof sample!=='string'||sample.trim()!==sample||[...sample.replace(/\s/gu,'')].length<4)return unresolved;
 const [start,end]=range;if(!start||!end||typeof end!=='object'||typeof start.chapter_id!=='string'||!start.chapter_id)return unresolved;
 for(const k of ['chapter_id','chapter_index','para_index','kernel_version','book_revision'])if(start[k]!==end[k])return unresolved;
 for(const k of ['chapter_index','para_index','byte_offset','atom_index'])if(!Number.isSafeInteger(start[k])||!Number.isSafeInteger(end[k])||start[k]<0||end[k]<0)return unresolved;
 if(end.atom_index-start.atom_index!==[...sample].length||end.byte_offset<=start.byte_offset)return unresolved;
 const possible=candidates(analysis,start);if(possible.length!==1)return unresolved;
 const {c,index}=possible[0];let raw,original,projected;
 const marker='YUETING_MIGRATION_ANCHOR_VALIDATION_abc987xyz';
 try{
  const zip=RAW_EPUB.get(analysis);if(!zip)return unresolved;
  raw=zip.read(ROOT+'/'+c.path);original=UTF8.decode(raw);
  const exact=Buffer.from(sample,'utf8');if(UTF8.decode(exact)!==sample||end.byte_offset>raw.length||end.byte_offset-start.byte_offset!==exact.length||!raw.subarray(start.byte_offset,end.byte_offset).equals(exact))return unresolved;
  if(original.includes(marker)||c.paras.some(p=>p.includes(marker)))return unresolved;
  if(JSON.stringify(extractEpubText(original).paragraphs)!==JSON.stringify(c.paras))return unresolved;
  const marked=Buffer.concat([raw.subarray(0,start.byte_offset),Buffer.from(marker),raw.subarray(end.byte_offset)]);
  projected=extractEpubText(UTF8.decode(marked)).paragraphs;
 }catch{return unresolved;}
 const markedOffsets=[];for(let i=0;i<projected.length;i++){let at=-1;while((at=projected[i].indexOf(marker,at+1))>=0)markedOffsets.push({chapter:index,paragraph:i,character:at});}
 if(markedOffsets.length!==1)return unresolved;
 const restored=projected.map(p=>p.replace(marker,sample));
 if(JSON.stringify(restored)!==JSON.stringify(c.paras))return unresolved;
 const anchor=markedOffsets[0],samplePositions=[];
 for(let i=0;i<c.paras.length;i++){let at=-1;while((at=c.paras[i].indexOf(sample,at+1))>=0){samplePositions.push({paragraph:i,character:at});if(samplePositions.length>1)return unresolved;}}
 if(samplePositions.length!==1||samplePositions[0].paragraph!==anchor.paragraph||samplePositions[0].character!==anchor.character)return unresolved;
 return {anchor,quote:quoteAt(c.paras[anchor.paragraph],anchor.character),evidence:'short-comment+chapter-index+exact-utf8-byte-span+parser-marker-proof'};
}
export function resolveEpubAnchor(analysis,sourceRangeArray,sample,type='BOOKMARK'){
 if(!analysis||analysis.parserVersion!==EPUB_MIGRATION_PARSER_VERSION||!Array.isArray(sourceRangeArray)||!sourceRangeArray.length||!sourceRangeArray[0]||typeof sourceRangeArray[0]!=='object')return {reason:'invalid-epub-range'};
 if(typeof sample!=='string'||sample.includes('\ufffd'))return {reason:'missing-or-short-sample'};
 if(sample.replace(/\s/gu,'').length<8)return type==='COMMENT'?shortCommentAnchor(analysis,sourceRangeArray,sample):{reason:'missing-or-short-sample'};
 const source=sourceRangeArray[0],needle=sample.replace(/\s+/gu,' ').trim();
 let possible=candidates(analysis,source),evidence='manifest-or-full-path+index+unique-sample';
 // Genuine Duokan records may explicitly leave chapter_id empty. A unique
 // whole-book sample AND a chapter corroborated by either the raw spine
 // or filtered app index can prove identity without it. The unique sample
 // must eliminate every other possible chapter, not merely another index.
 // Do not fall back for a nonempty mismatching chapter_id.
 if(!possible.length&&source.chapter_id===''&&Number.isSafeInteger(source.chapter_index)&&source.chapter_index>=0){
  const indexed=analysis.chapters.map((c,index)=>({c,index})).filter(({c,index})=>c.rawSpineIndex===source.chapter_index||index===source.chapter_index);
  if(!indexed.length)return {reason:'ambiguous-or-unverified-chapter-index'};
  const global=[];
  for(let i=0;i<analysis.chapters.length;i++){
   const p=analysis.chapters[i].paras,joined=p.join(' ').replace(/\s+/gu,' ').trim();
   if(joined.includes(needle)||(!/\s/u.test(needle)&&p.join('').includes(needle)))global.push(i);
   if(global.length>1)break;
  }
  if(global.length!==1||!indexed.some(({index})=>index===global[0]))return {reason:global.length>1?'ambiguous-epub-global-sample':'unverified-epub-global-sample'};
  possible=indexed.filter(({index})=>index===global[0]);evidence='empty-chapter-id+index-candidate+unique-whole-book-sample';
 }
 if(possible.length!==1)return {reason:possible.length?'ambiguous-chapter':'unverified-chapter-identity'};
 const {c,index}=possible[0],found=hits(normalizedIndex(c.paras,true),needle,index);
 if(!/\s/u.test(needle))found.push(...hits(normalizedIndex(c.paras,false),needle,index));
 const unique=new Map(found.map(a=>[`${a.chapter}:${a.paragraph}:${a.character}`,a]));if(unique.size!==1)return {reason:unique.size?'ambiguous-epub-sample':'epub-sample-not-found'};
 const anchor=[...unique.values()][0];return {anchor,quote:quoteAt(c.paras[anchor.paragraph],anchor.character),evidence};
}


// Historical EPUB v4 had three distinct parser source blobs. All must agree;
// v5 changed only inclusion of image-only chapters for anchor-bearing text.
const HISTORY_EPUB_V4=[
 ['e8a9bd29cb9b1b36a47f498346d53ff67f114004','febf1659e85b8bc0f4cfe79f034eaf16aae952b5'],
 ['dc0432ee739b087b8148432934f1909e6452bd5e','3f982fe6b1849fd0a4c37a94e34cfd005d73bb35'],
 ['6554bdcaa58ac03417733ef41d3558c656b23c71','600d8151170391a2741c564d087d23d447395fb2']
];
const EPUB_TEXT_V4_HASH='f50915cf57fa803e9c0e4abbc3f53e5c240e0881';
const REPO_ROOT=fileURLToPath(new URL('../',import.meta.url));
function blobHash(bytes){
 return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
}
function historicalFile(commit,path,hash){
 const bytes=fs.readFileSync(new URL('./history-parser-v4/'+commit+'/'+path, import.meta.url));
 if(hash&&blobHash(bytes)!==hash)throw new Error('Historical EPUB source changed');
 return UTF8.decode(bytes);
}
function historicalPureExports(source,expression){
 if(/^import\s/m.test(source))throw new Error('Historical parser dependencies changed');
 const context=vm.createContext({});
 vm.runInContext(stripTypeScriptTypes(source.replace(/^export\s+/gm,''))+'\nglobalThis.result='+expression+';',context);
 return context.result;
}
let epubV4Spines;
function loadEpubV4Spines(){
 if(epubV4Spines)return epubV4Spines;
 const runtimeText=fs.readFileSync(new URL('../entry/src/main/ets/service/EpubText.ts',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 if(blobHash(Buffer.from(runtimeText))!==EPUB_TEXT_V4_HASH)throw new Error('Current EPUB text extractor changed');
 const promised=[];
 for(const [commit,expected] of HISTORY_EPUB_V4){
  const books=historicalFile(commit,'entry/src/main/ets/model/Books.ets');
  if(!/export const PARSER_VERSION: number = 4;/.test(books)||/EPUB_PARSER_VERSION/.test(books))throw new Error('Unexpected historical EPUB parser identity');
  historicalFile(commit,'entry/src/main/ets/service/EpubText.ts',EPUB_TEXT_V4_HASH);
  const source=historicalFile(commit,'entry/src/main/ets/service/BookParsing.ets',expected);
  const oldToc=historicalPureExports(historicalFile(commit,'entry/src/main/ets/model/EpubToc.ts'),'{decodeNcxText}');
  const oldMetadata=source.includes('extractEpubAuthor')?historicalPureExports(historicalFile(commit,'entry/src/main/ets/service/TxtMetadata.ts'),'{extractEpubAuthor,EPUB_AUTHOR_VERSION}'):{};
  const slice=(start,stop,from=0)=>{const i=source.indexOf(start,from),j=source.indexOf(stop,i+start.length);if(i<0||j<i)throw new Error('Historical EPUB scanner boundary changed');return source.slice(i,j);};
  let helper=slice('function attr(','\n// Validate the central directory');
  if(source.includes('function epubPackagePath('))helper+=slice('function epubPackagePath(','\nfunction readEpubPackage(');
  const start=source.includes('  const opfPath = epubPackagePath(book.cache);')?'  const opfPath = epubPackagePath(book.cache);':"  const container = readText(book.cache + '/META-INF/container.xml'";
  let scan=slice(start,'  const resolveTocAnchor = ',source.indexOf('async function scanEpub('));
  if(!scan.includes('if (!extracted.paragraphs.length) { continue; }')||!source.includes('const extracted = extractEpubText(readText(chapter.path));'))throw new Error('Historical EPUB loadChapter changed');
  scan=patch(scan,'  for (const ref of refs) {','  let rawSpineIndex=-1;\n  for (const ref of refs) {\n    rawSpineIndex++;');
  scan=patch(scan,'    book.chapters.push(chapter);','    chapter.manifestId=id; chapter.rawSpineIndex=rawSpineIndex; chapter.paras=extracted.paragraphs;\n    book.chapters.push(chapter);');
  promised.push({script:new vm.Script(stripTypeScriptTypes(helper+'\n'+scan)),oldToc,oldMetadata});
 }
 epubV4Spines=promised;return promised;
}
function runHistoricalEpubV4(zip,historical){
 const book={id:'0'.repeat(64),cache:ROOT,title:'',cover:'',chapters:[]};
 const readText=(path,max=4*MiB)=>new TextDecoder().decode(zip.read(path,max));
 historical.script.runInContext(vm.createContext({book,Chapter,readText,htmlText,extractEpubText,...historical.oldToc,...historical.oldMetadata}));
 return Array.from(book.chapters,c=>({manifestId:c.manifestId,path:c.path.slice(ROOT.length+1),rawSpineIndex:c.rawSpineIndex,paras:Array.from(c.paras)}));
}
function equalChapterIdentity(a,b){
 return a.manifestId===b.manifestId&&a.path===b.path&&a.rawSpineIndex===b.rawSpineIndex&&a.paras.length===b.paras.length&&a.paras.every((p,i)=>p===b.paras[i]);
}
const EPUB_V4_PROOFS=new WeakMap();
export function analyzeEpubV4(bytes){
 try{
  const history=loadEpubV4Spines(),current=analyzeEpub(bytes),zip=RAW_EPUB.get(current);
  const old=runHistoricalEpubV4(zip,history[0]);
  for(const snapshot of history.slice(1)){
   const chapters=runHistoricalEpubV4(zip,snapshot);
   if(chapters.length!==old.length||!chapters.every((c,i)=>equalChapterIdentity(c,old[i])))return {reason:'historical-epub-v4-disagreement'};
  }
  const indexes=current.chapters.map((c,index)=>({c,index})).filter(({c})=>c.paras.length>0);
  if(!old.length||indexes.length!==old.length||!indexes.every(({c},i)=>equalChapterIdentity(c,old[i])))return {reason:'historical-epub-v4-current-spine-disagreement'};
  // Freeze exposed chapter proof, keeping both actual analyses private.
  for(const c of old){Object.freeze(c.paras);Object.freeze(c);}Object.freeze(old);
  const compat={parserVersion:EPUB_MIGRATION_PARSER_VERSION,chapters:old};
  RAW_EPUB.set(compat,zip);
  const result=Object.freeze({parserVersion:4,chapters:old});EPUB_V4_PROOFS.set(result,{compat,current,indexes:indexes.map(x=>x.index)});
  return result;
 }catch{return {reason:'historical-epub-v4-source-unavailable-or-parser-rejected'};}
}
export function resolveEpubV4Anchor(analysis,range,sample,type='BOOKMARK'){
 const proof=analysis&&EPUB_V4_PROOFS.get(analysis);
 if(!proof||analysis.parserVersion!==4)return {reason:'historical-epub-v4-analysis-unverified'};
 const old=resolveEpubAnchor(proof.compat,range,sample,type);if(!old.anchor)return old;
 const current=resolveEpubAnchor(proof.current,range,sample,type);if(!current.anchor)return {reason:'historical-epub-v4-current-anchor-unverified'};
 if(proof.indexes[old.anchor.chapter]!==current.anchor.chapter||old.anchor.paragraph!==current.anchor.paragraph||old.anchor.character!==current.anchor.character)return {reason:'historical-epub-v4-current-anchor-disagreement'};
 return {anchor:old.anchor,quote:old.quote,evidence:'historical-epub-v4-consensus+exact-current-spine-and-paragraph-proof'};
}

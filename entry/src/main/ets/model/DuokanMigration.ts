/** Pure helpers for conservative, local-only Duokan annotation migration. */
import { paragraphSlices } from '../service/TxtStructure';

export class DuokanRangePoint {
  byte_offset?: number; chapter_id?: string; chapter_index?: number;
  para_index?: number; atom_index?: number; kernel_version?: string; book_revision?: string;
}
export class DuokanAnchor { chapter: number = 0; paragraph: number = 0; character: number = 0; }
export class DuokanMatch { anchor?: DuokanAnchor; reason: string = 'invalid-destination-anchor'; }
export class DuokanSourceRow {
  sourceId: number = 0; sourceBookId: number = 0; uuid: string = '';
  type: string = ''; addedDate: number = 0; modifiedDate: number = 0;
  range: string = ''; sample: string = ''; body: string | null = null;
  hasBook: boolean = false; bookName: string = ''; author: string = ''; format: string = ''; size: number = 0; sourceName: string = '';
}
export class DuokanChapter {
  start: number = 0; end: number = 0; text: string = '';
  manifestId: string = ''; path: string = ''; rawSpineIndex: number = -1;
  paras: string[] = [];
}
export function duokanNormalized(text: string): string { return text.replace(/\s+/g,' ').trim(); }
export function duokanCompareName(text: string): string { return duokanNormalized(text.normalize('NFKC')).toLowerCase(); }
export function duokanSourceName(uri: string): string {
  let name=uri;
  try { name=decodeURIComponent(uri); } catch (_) {}
  const split=name.split(/[\\/]/); return duokanCompareName(split[split.length-1] || '');
}
/** Exact decoded immediate parent and basename; metadata-only. */
export function duokanPathWitness(uri:string):string {
  if(!uri||uri.length>8192||/[?#\\\x00-\x1f\x7f]/.test(uri))return '';
  let path=uri;
  if(path.startsWith('file://')){
    path=path.substring(7);const slash=path.indexOf('/');if(slash<0)return '';path=path.substring(slash);
  }
  if(!path.startsWith('/'))return '';
  const parts=path.substring(1).split('/');if(parts.length<2)return '';
  const clean:string[]=[];
  try{for(const raw of parts){const part=decodeURIComponent(raw);if(!part||part==='.'||part==='..'||/[\\/\x00-\x1f\x7f]/.test(part))return '';clean.push(part);}}catch(_){return '';}
  return JSON.stringify(clean.slice(-2));
}
export function duokanTxtProgressConsistent(offset:number,size:number,percent:number):boolean {
  return Number.isSafeInteger(offset)&&Number.isSafeInteger(size)&&size>0&&offset>=0&&offset<size&&
    Number.isFinite(percent)&&percent>=0&&percent<=100&&Math.abs(offset*100/size-percent)<=1;
}
export function duokanRange(raw: string): DuokanRangePoint[] {
  try {
    const parts=JSON.parse(raw) as DuokanRangePoint[];
    if (!Array.isArray(parts) || !parts.length || parts.length>2 || parts.some((p: DuokanRangePoint):boolean=>p===null||typeof p!=='object'||Array.isArray(p))) { return []; }
    return parts;
  } catch (_) { return []; }
}
function bad(reason: string): DuokanMatch { const out=new DuokanMatch();out.reason=reason;return out; }
function success(chapter: number, paragraph: number, character: number): DuokanMatch {
  const out=new DuokanMatch(),anchor=new DuokanAnchor();anchor.chapter=chapter;anchor.paragraph=paragraph;anchor.character=character;out.anchor=anchor;out.reason='';return out;
}
function safeOffset(text: string,offset:number): boolean {
  return Number.isSafeInteger(offset)&&offset>=0&&offset<text.length&&!(/[\udc00-\udfff]/.test(text[offset]));
}
/** A complete long quote can corroborate a bookmark even when its position drifted.
 * Short/repetitive snippets remain strict and comments retain their span witnesses. */
function duokanLongBookmarkSample(sample:string):boolean {
  return !sample.includes('\ufffd')&&!sample.includes('\u0000')&&Array.from(duokanNormalized(sample).replace(/\s/g,'')).length>=32;
}
/** Map the globally unique normalized sample back to its source UTF-16 index
 * without allocating a per-character projection for an entire TXT book. */
function duokanTxtProjectionPosition(fullText:string,at:number,target:string):number {
  const runs=/\S+/g;let match:RegExpExecArray|null;let projected=0;
  while((match=runs.exec(fullText))!==null){
    if(projected&&at===projected)return -1;
    if(projected)projected++;
    const run=match[0];
    if(at>=projected&&at<projected+run.length){
      const offset=match.index+at-projected;
      return safeOffset(fullText,offset)&&duokanNormalized(fullText.substring(offset,offset+4096+target.length*4)).startsWith(target)?offset:-1;
    }
    projected+=run.length;
  }
  return -1;
}
export function duokanUniqueTxtBookmarkPosition(fullText:string,normalized:string,sample:string):number {
  if(!duokanLongBookmarkSample(sample))return -1;
  const target=duokanNormalized(sample),at=normalized.indexOf(target);
  if(at<0||normalized.indexOf(target,at+1)>=0)return -1;
  return duokanTxtProjectionPosition(fullText,at,target);
}
export class DuokanTxtOrderWitness { source:number=0; position:number=0; }
/** Repeated text is recoverable only if independent exact/unique witnesses
 * establish a monotonic correspondence and exactly one occurrence lies in
 * the source-order interval. Never select the nearest matching paragraph. */
export function duokanOrderedTxtBookmarkPosition(fullText:string,normalized:string,sample:string,source:number,witnesses:DuokanTxtOrderWitness[]):number {
  if(!duokanLongBookmarkSample(sample)||witnesses.length<2||!Number.isSafeInteger(source)||source<0)return -1;
  const sorted=witnesses.slice().sort((a:DuokanTxtOrderWitness,b:DuokanTxtOrderWitness):number=>a.source-b.source);
  let lower=-1,upper=fullText.length,previousSource=-1,previousPosition=-1,distinct=0;
  for(const w of sorted){
    if(!Number.isSafeInteger(w.source)||w.source<0||!safeOffset(fullText,w.position))return -1;
    if(w.source===previousSource){if(w.position!==previousPosition)return -1;continue;}
    if(w.position<=previousPosition||w.source===source)return -1;
    previousSource=w.source;previousPosition=w.position;distinct++;
    if(w.source<source)lower=w.position;
    else if(upper===fullText.length)upper=w.position;
  }
  if(distinct<2||lower>=upper)return -1;
  const target=duokanNormalized(sample);
  let answer=-1,seen=0;
  for(let at=normalized.indexOf(target);at>=0;at=normalized.indexOf(target,at+1)){
    if(++seen>128)return -1;
    const position=duokanTxtProjectionPosition(fullText,at,target);
    if(position<0)return -1;
    if(position<=lower||position>=upper)continue;
    if(answer>=0)return -1;
    answer=position;
  }
  return seen>1?answer:-1;
}
export function duokanTxtTextAnchor(chapter:DuokanChapter,chapterIndex:number,chapterOffset:number):DuokanMatch {
  const points=paragraphSlices(chapter.text);
  for(let i=0;i<points.length;i++){
    const p=points[i],character=chapterOffset-p.offset;
    if(safeOffset(p.text,character)&&p.text===chapter.paras[i])return success(chapterIndex,i,character);
  }
  return bad('invalid-destination-anchor');
}
/** Exact raw source byte boundaries; never reinterpret Duokan page/paragraph indices. */
export function duokanResolveTxt(bytes: Uint8Array, fullText: string, chapter: DuokanChapter, chapterIndex: number,
  range: DuokanRangePoint[], sample: string, type: string, decode: (data: Uint8Array)=>string, bom: number, normalized: string): DuokanMatch {
  if (range.length!==2) { return bad('invalid-range'); }
  const offset=range[0].byte_offset ?? -1,finish=range[1].byte_offset ?? -1;
  if (!Number.isSafeInteger(offset)||!Number.isSafeInteger(finish)||offset<bom||offset>=bytes.length||finish<offset||finish>bytes.length) { return bad('invalid-range'); }
  if(offset<chapter.start||offset>=chapter.end) { return bad('invalid-destination-anchor'); }
  const target=duokanNormalized(sample); if(!target||sample.includes('\ufffd')) { return bad('missing-or-short-sample'); }
  const at=normalized.indexOf(target);
  if(at<0) { return bad('sample-mismatch-at-offset'); }
  try {
    if(normalized.indexOf(target,at+1)>=0 && (finish===offset||decode(bytes.subarray(offset,finish))!==sample) &&
      !(type==='BOOKMARK'&&duokanLongBookmarkSample(sample)&&
        (finish===offset||duokanNormalized(decode(bytes.subarray(offset,finish))).startsWith(target)))) { return bad('sample-ambiguous'); }
    const globalStart=decode(bytes.subarray(bom,offset)).length, globalEnd=finish===offset?globalStart:decode(bytes.subarray(bom,finish)).length;
    const probe=fullText.substring(globalStart,globalStart+4096+target.length*4);
    if(!duokanNormalized(probe).startsWith(target)) { return bad('sample-mismatch-at-offset'); }
    if(type==='COMMENT'&&(finish===offset||duokanNormalized(fullText.slice(globalStart,globalEnd))!==target)) { return bad('sample-mismatch-at-offset'); }
    const leading=/^\s*/.exec(probe);
    const skipped=leading?leading[0].length:0;
    const chapterOffset=decode(bytes.subarray(chapter.start,offset)).length+skipped;
    if(chapter.text[chapterOffset]!==fullText[globalStart+skipped]) { return bad('invalid-destination-anchor'); }
    const points=paragraphSlices(chapter.text);
    for(let i=0;i<points.length;i++){
      const p=points[i],character=chapterOffset-p.offset;
      if(safeOffset(p.text,character)&&p.text===chapter.paras[i]) { return success(chapterIndex,i,character); }
    }
    return bad('invalid-destination-anchor');
  } catch (_) { return bad('offset-not-character-boundary'); }
}
export function duokanEpubId(raw: string): string {
  if(!raw||raw.length>4096||/[\\\x00-\x1f\x7f]/.test(raw))return '';
  try{const clear=decodeURIComponent(raw).split('#')[0];return clear.startsWith('./')?clear.substring(2):clear;}catch(_){return '';}
}
// Bound transient source-coordinate storage: no boxed JS object or number
// allocation per character, and only short string chunks before join.
class TextProjection {
  text:string='';offsets:Int32Array;paragraphs:Int32Array;
  constructor(capacity:number){this.offsets=new Int32Array(capacity);this.paragraphs=new Int32Array(capacity);}
}
function project(paras:string[],collapse:boolean):TextProjection {
  const capacity=paras.reduce((n:number,p:string):number=>n+p.length,paras.length);
  const out=new TextProjection(capacity);let space=false,count=0,chunk='';const segments:string[]=[];
  for(let p=0;p<paras.length;p++){
    if(p&&collapse)space=true;
    for(let i=0;i<paras[p].length;i++){
      const ch=paras[p][i];if(collapse&&/\s/.test(ch)){space=true;continue;}
      if(space&&count){chunk+=' ';out.offsets[count]=-1;out.paragraphs[count++]=-1;}
      space=false;chunk+=ch;out.offsets[count]=i;out.paragraphs[count++]=p;
      if(chunk.length>=4096){segments.push(chunk);chunk='';}
    }
  }
  if(chunk)segments.push(chunk);out.text=segments.join('');return out;
}
function epubHits(paras:string[],sample:string,index:number):DuokanAnchor[]{
  const matches:DuokanAnchor[]=[];
  for(let mode=0;mode<2;mode++){
    if(mode===1&&/\s/.test(sample))break;
    const projection=project(paras,mode===0);let at=-1;
    while((at=projection.text.indexOf(sample,at+1))>=0){
      const p=projection.paragraphs[at],c=projection.offsets[at];if(p<0||!safeOffset(paras[p],c))continue;
      if(!matches.some((a:DuokanAnchor):boolean=>a.paragraph===p&&a.character===c)){
        const a=new DuokanAnchor();a.chapter=index;a.paragraph=p;a.character=c;matches.push(a);
      }
      if(matches.length>1)return matches;
    }
  }
  return matches;
}
/** Blank chapter IDs need a globally unique sample. Normalize each chapter
 * once for a single book batch rather than rebuilding it for every mark.
 * Keep only up to two matching chapter indices per needle, never full text. */
export function duokanEpubGlobalMatches(chapters:DuokanChapter[],rows:DuokanSourceRow[],active:()=>boolean):Map<string,number[]> {
  const matches=new Map<string,number[]>();const needles:string[]=[];let tightNeeded=false;
  for(const row of rows){
    const point=duokanRange(row.range)[0];if(!point||point.chapter_id!==''||!Number.isSafeInteger(point.chapter_index)||Number(point.chapter_index)<0)continue;
    const needle=duokanNormalized(row.sample);if(needle.replace(/\s/g,'').length<8||needle.includes('\ufffd')||matches.has(needle))continue;
    needles.push(needle);matches.set(needle,[]);if(!/\s/.test(needle))tightNeeded=true;
  }
  for(let i=0;i<chapters.length&&needles.length;i++){
    if(!active())throw new Error('Migration cancelled');
    const ps=chapters[i].paras,spaced=duokanNormalized(ps.join(' ')),tight=tightNeeded?ps.join(''):'';
    for(let n=needles.length-1;n>=0;n--){
      if(n%64===0&&!active())throw new Error('Migration cancelled');
      const needle=needles[n];const found=matches.get(needle);
      if(found&&(spaced.includes(needle)||(!/\s/.test(needle)&&tight.includes(needle)))){
        found.push(i);if(found.length>=2)needles.splice(n,1);
      }
    }
  }
  return matches;
}
function epubIndexCohort(point:DuokanRangePoint):string {
  return JSON.stringify([point.kernel_version??'',point.book_revision??'']);
}
class DuokanEpubIndexEvidence {
  raw:Set<number>=new Set(); current:Set<number>=new Set(); conflict:boolean=false;
}
/** A source chapter ordinal may refer to the raw EPUB spine or the current
 * app chapter list. Learn the convention only from at least three independent
 * globally unique long bookmarks in the same source revision/kernel cohort. */
export function duokanEpubIndexModes(chapters:DuokanChapter[],rows:DuokanSourceRow[],globalMatches:Map<string,number[]>):Map<string,string>{
  const evidence=new Map<string,DuokanEpubIndexEvidence>();
  for(const r of rows){
    const point=duokanRange(r.range)[0];
    if(r.type!=='BOOKMARK'||!point||point.chapter_id!==''||!Number.isSafeInteger(point.chapter_index)||
      Number(point.chapter_index)<0||!duokanLongBookmarkSample(r.sample))continue;
    const needle=duokanNormalized(r.sample),found=globalMatches.get(needle);
    if(!found||found.length!==1)continue;
    const i=found[0];
    if(!chapters[i]||epubHits(chapters[i].paras,needle,i).length!==1)continue;
    const cohort=epubIndexCohort(point);let e=evidence.get(cohort);
    if(!e){e=new DuokanEpubIndexEvidence();evidence.set(cohort,e);}
    const raw=chapters[i].rawSpineIndex===point.chapter_index,current=i===point.chapter_index;
    if(raw&&!current)e.raw.add(i);
    else if(current&&!raw)e.current.add(i);
    else if(!raw&&!current)e.conflict=true;
  }
  const modes=new Map<string,string>();
  evidence.forEach((e:DuokanEpubIndexEvidence,key:string):void=>{
    if(!e.conflict&&e.raw.size>=3&&e.current.size===0)modes.set(key,'raw');
    else if(!e.conflict&&e.current.size>=3&&e.raw.size===0)modes.set(key,'current');
  });
  return modes;
}
/** EPUB: require corroborated manifest/full path and raw or app spine index.
 * Empty chapter IDs only use the globally unique sample with an index witness. */
export function duokanResolveEpub(chapters:DuokanChapter[],range:DuokanRangePoint[],sample:string,globalMatches?:Map<string,number[]>,type:string='',indexModes?:Map<string,string>):DuokanMatch{
  if(!range.length)return bad('invalid-epub-range');
  const point=range[0],index=point.chapter_index??-1;
  if(!Number.isSafeInteger(index)||index<0||typeof point.chapter_id!=='string')return bad('invalid-epub-range');
  const needle=duokanNormalized(sample);
  if(needle.replace(/\s/g,'').length<8||needle.includes('\ufffd'))return bad('missing-or-short-sample');
  const possible:number[]=[];const id=duokanEpubId(point.chapter_id);
  for(let i=0;i<chapters.length;i++){
    const c=chapters[i];
    if((c.rawSpineIndex===index||i===index)&&((id&&(c.manifestId===id||c.path===id))||point.chapter_id===''))possible.push(i);
  }
  if(!possible.length)return bad('unverified-chapter-identity');
  if(point.chapter_id===''){
    const cached=globalMatches?.get(needle);const found:number[]=cached??[];
    if(cached===undefined){
      for(let i=0;i<chapters.length;i++){
        const ps=chapters[i].paras;
        if(duokanNormalized(ps.join(' ')).includes(needle)||(!/\s/.test(needle)&&ps.join('').includes(needle)))found.push(i);
        if(found.length>1)break;
      }
    }
    if(found.length>1){
      // Only for long bookmarks: the same original and app spine index
      // must identify one chapter, whose text must contain one occurrence.
      if(type!=='BOOKMARK'||!duokanLongBookmarkSample(sample))return bad('ambiguous-epub-global-sample');
      const mode=indexModes?.get(epubIndexCohort(point))??'';
      const verified=possible.filter((i:number):boolean=>mode==='raw'?chapters[i].rawSpineIndex===index:
        mode==='current'?i===index:i===index&&chapters[i].rawSpineIndex===index);
      if(verified.length!==1||!mode&&possible.length!==1)return bad('ambiguous-epub-global-sample');
      const chapter=verified[0],hits=epubHits(chapters[chapter].paras,needle,chapter);
      return hits.length===1?success(hits[0].chapter,hits[0].paragraph,hits[0].character):bad('ambiguous-epub-global-sample');
    }
    if(found.length!==1||!possible.includes(found[0]))return bad('unverified-epub-global-sample');
    possible.splice(0,possible.length,found[0]);
  }
  if(possible.length!==1)return bad('ambiguous-chapter');
  const c=possible[0],hits=epubHits(chapters[c].paras,needle,c);
  if(hits.length!==1)return bad(hits.length?'ambiguous-epub-sample':'epub-sample-not-found');
  return success(hits[0].chapter,hits[0].paragraph,hits[0].character);
}
export function duokanQuote(paragraph:string,character:number,sample:string):string {
  let start=0;
  for(let i=0;i<character;i++)if(/[。！？!?]/.test(paragraph[i])||(paragraph[i]==='.'&&/\s/.test(paragraph[i+1]??''))){
    let next=i+1;
    while(next<character&&/[\s。！？!?\u201d\u2019」』）】》]/.test(paragraph[next]))next++;
    start=next;
  }
  while(start<character&&/\s/.test(paragraph[start]))start++;
  return duokanTrim(start===character?sample.trimStart():paragraph.substring(start),100);
}
export function duokanTrim(text:string,limit:number):string{
  if(text.includes('\u0000'))throw new Error('Invalid annotation text');
  const clipped=text.substring(0,limit);
  return /[\ud800-\udbff]$/.test(clipped)?clipped.substring(0,clipped.length-1):clipped;
}

/** Exact short COMMENT span: select only with byte coordinates, matching raw
 * chapter identity and unique round-trip through the production extractor. */
export function duokanShortEpubComment(chapters:DuokanChapter[],range:DuokanRangePoint[],sample:string,
  readRaw:(index:number)=>Uint8Array,decode:(data:Uint8Array)=>string,encode:(value:string)=>Uint8Array,
  extract:(html:string)=>string[]):DuokanMatch {
  const unavailable=bad('missing-or-short-sample');
  if(range.length!==2||sample.trim()!==sample||Array.from(sample.replace(/\s/g,'')).length<4)return unavailable;
  const first=range[0],last=range[1],id=duokanEpubId(first.chapter_id??'');
  if(!id||first.chapter_id!==last.chapter_id||first.chapter_index!==last.chapter_index||
    first.para_index!==last.para_index||first.kernel_version!==last.kernel_version||first.book_revision!==last.book_revision)return unavailable;
  const index=first.chapter_index??-1,p1=first.para_index??-1,p2=last.para_index??-1;
  const start=first.byte_offset??-1,end=last.byte_offset??-1,a1=first.atom_index??-1,a2=last.atom_index??-1;
  if(![index,p1,p2,start,end,a1,a2].every((v:number):boolean=>Number.isSafeInteger(v)&&v>=0)||
    end<=start||a2-a1!==Array.from(sample).length)return unavailable;
  const possible:number[]=[];
  for(let i=0;i<chapters.length;i++){
    const c=chapters[i];
    if((c.manifestId===id||c.path===id)&&(c.rawSpineIndex===index||i===index))possible.push(i);
  }
  if(possible.length!==1)return unavailable;
  const ci=possible[0],paras=chapters[ci].paras,marker='YUETING_MIGRATION_ANCHOR_VALIDATION_abc987xyz';
  try{
    const raw=readRaw(ci),expected=encode(sample),source=decode(raw);
    if(expected.byteLength!==end-start||end>raw.byteLength||source.includes(marker)||paras.some((p:string):boolean=>p.includes(marker)))return unavailable;
    for(let i=start;i<end;i++)if(raw[i]!==expected[i-start])return unavailable;
    if(JSON.stringify(extract(source))!==JSON.stringify(paras))return unavailable;
    const replacement=encode(marker),marked=new Uint8Array(raw.length-expected.length+replacement.length);
    marked.set(raw.subarray(0,start));marked.set(replacement,start);marked.set(raw.subarray(end),start+replacement.length);
    const projected=extract(decode(marked));
    if(JSON.stringify(projected.map((p:string):string=>p.replace(marker,sample)))!==JSON.stringify(paras))return unavailable;
    let pi=-1,character=-1,n=0,sourcePi=-1,sourceCharacter=-1,sourceCount=0;
    for(let p=0;p<projected.length;p++){
      let pos=-1;while((pos=projected[p].indexOf(marker,pos+1))>=0){n++;pi=p;character=pos;if(n>1)return unavailable;}
    }
    for(let p=0;p<paras.length;p++){
      let pos=-1;while((pos=paras[p].indexOf(sample,pos+1))>=0){sourceCount++;sourcePi=p;sourceCharacter=pos;if(sourceCount>1)return unavailable;}
    }
    if(n!==1||sourceCount!==1||pi!==sourcePi||character!==sourceCharacter||!safeOffset(paras[pi],character))return unavailable;
    return success(ci,pi,character);
  }catch(_){return unavailable;}
}
/** Progress records are not annotations. Their positions are accepted only
 * after independent annotation evidence has corroborated the same book. */
export class DuokanReadingRow extends DuokanSourceRow {
  sourcePathWitness:string='';
  position:string=''; lastRead:number=0; readMillis:number=0;
}
export class DuokanProgressSummary {
  positionRecords:number=0; importedPositions:number=0; skippedPositions:number=0;
  preservedNewerPositions:number=0; importedDurations:number=0; preservedExistingAnnotations:number=0;
}
export class DuokanReadingPosition extends DuokanRangePoint {
  percent?: number;
}
export function duokanReadingPosition(raw:string):DuokanReadingPosition|undefined {
  try{
    const p=JSON.parse(raw) as DuokanReadingPosition;
    if(p===null||typeof p!=='object'||Array.isArray(p)||!Number.isSafeInteger(p.byte_offset)||Number(p.byte_offset)<0)return undefined;
    return p;
  }catch(_){return undefined;}
}
/** Duokan last_reading_date is an epoch millisecond field. Reject zero,
 * future clocks, negative and unsafe integers. */
export function duokanReadingTime(value:number,now:number):number{
  if(!Number.isSafeInteger(value)||value<=0)return 0;
  const epochMin=946684800000,maximum=now+7*86400000;
  if(value>=epochMin&&value<=maximum)return value;

  return 0;
}
/** No use of Duokan percentages to create a chapter/paragraph/character. */
export function duokanTxtReadingPosition(bytes:Uint8Array,chapter:DuokanChapter,chapterIndex:number,offset:number,bom:number,
  decode:(data:Uint8Array)=>string):DuokanMatch{
  if(!Number.isSafeInteger(offset)||offset<bom||offset>=bytes.length||offset<chapter.start||offset>=chapter.end)return bad('invalid-range');
  try{
    // Both whole-book and chapter prefixes must end at an encoded character boundary.
    decode(bytes.subarray(bom,offset));
    const local=decode(bytes.subarray(chapter.start,offset)).length;
    const points=paragraphSlices(chapter.text);
    for(let i=0;i<points.length;i++){
      const point=points[i],c=local-point.offset;
      if(safeOffset(point.text,c)&&point.text===chapter.paras[i])return success(chapterIndex,i,c);
    }
    // A viewport at leading whitespace may map to the next paragraph's first
    // character, but never skip actual non-whitespace text or cross chapters.
    const index=points.findIndex(p=>p.offset>=local&&/^\s*$/.test(chapter.text.substring(local,p.offset)));
    if(index>=0&&points[index].text===chapter.paras[index]&&points[index].text.length)return success(chapterIndex,index,0);
    return bad('invalid-destination-anchor');
  }catch(_){return bad('offset-not-character-boundary');}
}
/** The marker may split a whitespace run, causing the HTML parser to retain
 * different whitespace. Keep every other paragraph exactly equal; require one
 * UTF16 boundary with both normalized sides equal. Search candidate boundaries
 * by non-space character count, so long paragraphs are never quadratic. */
function exactWhitespaceBoundary(original:string,left:string,right:string):number {
  const want=left.replace(/\s/g,'').length;
  const normalizedLeft=duokanNormalized(left),normalizedRight=duokanNormalized(right);
  let nonSpace=0,first=-1,last=-1;
  for(let i=0;i<original.length;i++){
    if(nonSpace===want&&safeOffset(original,i)){
      if(first<0)first=i;
      last=i;
    }
    if(!/\s/.test(original[i]))nonSpace++;
    if(nonSpace>want)break;
  }
  if(first<0||duokanNormalized(original.substring(0,first))!==normalizedLeft||
    duokanNormalized(original.substring(first))!==normalizedRight)return -1;
  // All positions between first and last cross only whitespace, hence their
  // normalized sides are identical. Never choose one of multiple boundaries.
  return first===last?first:-1;
}
/** EPUB reading offset must be an exact raw UTF-8 boundary and be uniquely
 * projected into actual paragraph text, with only two strict structural
 * whitespace fallbacks. Never accept other altered extraction or markup. */
export function duokanEpubReadingPosition(chapters:DuokanChapter[],p:DuokanReadingPosition,
  readRaw:(index:number)=>Uint8Array,decode:(data:Uint8Array)=>string,encode:(value:string)=>Uint8Array,
  extract:(html:string)=>string[]):DuokanMatch {
  const id=duokanEpubId(p.chapter_id??''),index=p.chapter_index??-1,offset=p.byte_offset??-1;
  const matches:number[]=[];
  if(!id||!Number.isSafeInteger(index)||index<0||!Number.isSafeInteger(offset)||offset<0)return bad('invalid-epub-range');
  for(let i=0;i<chapters.length;i++){
    const c=chapters[i];
    if((c.manifestId===id||c.path===id)&&(c.rawSpineIndex===index||i===index))matches.push(i);
  }
  if(matches.length!==1)return bad('unverified-chapter-identity');
  const ci=matches[0],paras=chapters[ci].paras,marker='YUETING_MIGRATION_READING_POSITION_abc987xyz';
  try{
    const raw=readRaw(ci),source=decode(raw);
    if(offset>=raw.length||source.includes(marker)||paras.some((q:string):boolean=>q.includes(marker)))return bad('invalid-destination-anchor');
    decode(raw.subarray(0,offset));
    if(JSON.stringify(extract(source))!==JSON.stringify(paras))return bad('invalid-destination-anchor');
    const token=encode(marker),marked=new Uint8Array(raw.length+token.length);marked.set(raw.subarray(0,offset));marked.set(token,offset);marked.set(raw.subarray(offset),offset+token.length);
    const projected=extract(decode(marked));
    let pi=-1,c=-1,count=0;
    for(let i=0;i<projected.length;i++){
      let at=-1;while((at=projected[i].indexOf(marker,at+1))>=0){count++;pi=i;c=at;if(count>1)return bad('invalid-destination-anchor');}
    }
    if(count!==1)return bad('invalid-destination-anchor');
    const unmarked=projected.map((q:string):string=>q.replace(marker,''));
    if(JSON.stringify(unmarked)===JSON.stringify(paras)&&safeOffset(paras[pi],c))return success(ci,pi,c);
    // Marker made an otherwise-empty paragraph. Removing exactly that one
    // paragraph must reproduce the entire existing extraction in order.
    if(!unmarked[pi].trim()&&unmarked.length===paras.length+1&&
      JSON.stringify(unmarked.filter((_q:string,i:number):boolean=>i!==pi))===JSON.stringify(paras)){
      if(pi<paras.length&&paras[pi].length>0)return success(ci,pi,0);
      if(pi===paras.length&&pi>0&&paras[pi-1].length>0)return success(ci,pi-1,paras[pi-1].length);
    }
    // Exactly one projected paragraph changed and only whitespace may differ;
    // both normalized sides must identify one exact legal UTF16 coordinate.
    if(unmarked.length===paras.length&&unmarked.every((q:string,i:number):boolean=>i===pi||q===paras[i])){
      const boundary=exactWhitespaceBoundary(paras[pi],projected[pi].substring(0,c),projected[pi].substring(c+marker.length));
      if(boundary>=0)return success(ci,pi,boundary);
    }
    return bad('invalid-destination-anchor');
  }catch(_){return bad('offset-not-character-boundary');}
}



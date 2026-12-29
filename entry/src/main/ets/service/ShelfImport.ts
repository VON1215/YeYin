export class ShelfImportSource {
  uri: string = '';
  directory: boolean = false;
}
export class ShelfImportBook {
  uri: string = '';
  sourceRoot: string = '';
  folderName: string = '';
}
function pathSegments(uri: string): string[] {
  const path = uri.replace(/^[a-z][a-z\d+.-]*:\/\/[^/]*/i, '').split(/[?#]/)[0];
  return path.split('/').filter((part: string) => !!part).map((part: string): string => { try { return decodeURIComponent(part); } catch (_) { return part; } });
}
export function importFolderName(uri: string, directory: boolean = false): string {
  const parts = pathSegments(uri); if (!directory) { parts.pop(); }
  return (parts.pop() || '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();
}
export function importBookPlan(uri: string, sourceRoot: string = ''): ShelfImportBook {
  const book = new ShelfImportBook(); book.uri = uri; book.sourceRoot = sourceRoot;
  // Nested folders keep their immediate directory name, not a guessed title or
  // a book's filename. File-only grants never imply access to their siblings.
  book.folderName = importFolderName(uri); return book;
}
export function uniqueImportPlan(books: ShelfImportBook[]): ShelfImportBook[] {
  const known: Set<string> = new Set<string>();
  return books.filter((book: ShelfImportBook): boolean => { if (known.has(book.uri)) { return false; } known.add(book.uri); return true; });
}
export function importMayReuseIndex(parserVersion: number, currentParser: number, format: string, tocVersion: number, currentToc: number, hasToc: boolean, authorCurrent: boolean): boolean {
  return parserVersion === currentParser && (format !== 'epub' || (tocVersion === currentToc && hasToc)) && authorCurrent;
}

/** One explicit batch owns at most one identity/index operation and one commit.
 * Cancel a running native worker cooperatively; never cancel a committed book. */
export class ShelfImportControl {
  outcome:string='';
  private stopped:boolean=false;
  private cancelTask?:()=>void;
  private progress:(percent:number,phase:string)=>void;
  constructor(progress:(percent:number,phase:string)=>void=(_percent:number,_phase:string):void=>{}) {this.progress=progress;}
  canceled():boolean{return this.stopped;}
  check():void{if(this.stopped){throw new Error('导入已停止');}}
  cancel():void{if(this.stopped){return;}this.stopped=true;this.cancelTask?.();}
  bind(cancel:()=>void):void{this.cancelTask=cancel;if(this.stopped){cancel();}}
  unbind():void{this.cancelTask=undefined;}
  phase(value:string):void{if(!this.stopped){this.progress(0,value);}}
  report(done:number,total:number):void{
    if(!this.stopped&&this.cancelTask!==undefined&&Number.isFinite(done)&&Number.isFinite(total)&&total>0){
      this.progress(Math.max(0,Math.min(100,Math.floor(done/total*100))),'identity');
    }
  }
}
/** RDB shared-memory rows must remain strictly smaller than 2MiB.
 * UTF-8 length without allocating another potentially multi-megabyte buffer. */
export const IMPORT_METADATA_MAX_BYTES=2*1024*1024-64*1024;
export function importMetadataFits(raw:string):boolean{
  let size=0;
  for(let i=0;i<raw.length;i++){
    const c=raw.charCodeAt(i);
    if(c<128){size++;}else if(c<2048){size+=2;}else if(c>=0xd800&&c<=0xdbff&&i+1<raw.length&&raw.charCodeAt(i+1)>=0xdc00&&raw.charCodeAt(i+1)<=0xdfff){size+=4;i++;}else{size+=3;}
    if(size>IMPORT_METADATA_MAX_BYTES){return false;}
  }
  return true;
}
export const LARGE_IDENTITY_BLOCK=4*1024*1024;
export function largeIdentityChunk(size:number,offset:number):number{return Math.min(LARGE_IDENTITY_BLOCK,size-offset);}
/** One next-source hash only. The consumer must drain it before starting an
 * unprepared hash and schedule the next only after current identity is known.
 * No full metadata or archive bytes cross this lookahead boundary. */
export class ShelfImportHashHint { uri:string='';root:string='';format:string='';fingerprint:string='';id:string=''; }
export function importHashHintMatches(hint:ShelfImportHashHint|undefined,uri:string,root:string,format:string,fingerprint:string):boolean {
  return !!hint&&hint.uri===uri&&hint.root===root&&hint.format===format&&hint.fingerprint===fingerprint&&/^[a-f0-9]{64}$/.test(hint.id);
}
export class ShelfImportLookahead {
  private position:number=-1;private ctrl?:ShelfImportControl;private pending?:Promise<ShelfImportHashHint|undefined>;private stopped:boolean=false;
  schedule(index:number,produce:(control:ShelfImportControl)=>Promise<ShelfImportHashHint|undefined>,progress:(percent:number,phase:string)=>void):void{
    if(this.stopped||this.pending){return;}
    const control=new ShelfImportControl(progress);this.position=index;this.ctrl=control;
    try{this.pending=produce(control).catch(():undefined=>undefined);}catch(_){this.ctrl=undefined;this.position=-1;}
  }
  async take(index:number):Promise<ShelfImportHashHint|undefined>{
    if(!this.pending){return undefined;}
    const task=this.pending,matched=this.position===index;const hint=await task;
    if(this.pending===task){this.pending=undefined;this.ctrl=undefined;this.position=-1;}
    return !this.stopped&&matched?hint:undefined;
  }
  cancel():void{if(this.stopped){return;}this.stopped=true;this.ctrl?.cancel();}
  async drain():Promise<void>{if(this.pending){await this.take(-1);}}
}
/** Compact local-only candidate. No book content or remote/export identity. */
export class ShelfReimportCandidate { uri:string='';fingerprint:string='';cacheFiles:string[]=[]; }
export class ShelfReimportMetadata { candidate:ShelfReimportCandidate=new ShelfReimportCandidate();id:string='';parserVersion:number=0; }
export const REIMPORT_BATCH_SIZE:number=64;
export const REIMPORT_PROOF_MS:number=2000;

/** Picker-selected file/dir classification: independent native async open,
 * stat and close operations, at most four live handles, no unbounded tasks. */
export const IMPORT_SELECTION_LANES:number=4;
export const IMPORT_PERMISSION_BATCH:number=64;
export class ShelfImportSelection {
  sources:ShelfImportSource[]=[];failed:number=0;
}
export async function inspectImportSelections(uris:string[],probe:(uri:string)=>Promise<ShelfImportSource|undefined>,
  active:()=>boolean):Promise<ShelfImportSelection>{
  const result=new ShelfImportSelection();
  const verified:ShelfImportSource[]=new Array<ShelfImportSource>(uris.length);
  let cursor=0,failed=0;
  const lane=async():Promise<void>=>{
    while(active()&&cursor<uris.length){
      const index=cursor++;
      try{const source=await probe(uris[index]);if(!active())return;if(source){verified[index]=source;}else{failed++;}}
      catch(_){if(!active())return;failed++;}
    }
  };
  const jobs:Promise<void>[]=[];
  for(let i=0;i<Math.min(IMPORT_SELECTION_LANES,uris.length);i++){jobs.push(lane());}
  await Promise.all(jobs);
  if(!active())return result;
  for(let i=0;i<verified.length;i++){if(verified[i])result.sources.push(verified[i]);}
  result.failed=failed;return result;
}
/** Persist only explicitly confirmed URIs. Native batch error can represent
 * partial success; fall back to individual idempotent requests rather than
 * guessing which URI's persistent permission is effective. */
export async function persistImportSelections(uris:string[],batch:(uris:string[])=>Promise<void>,
  single:(uri:string)=>Promise<boolean>,active:()=>boolean):Promise<boolean[]>{
  if(!uris.length||uris.length>IMPORT_PERMISSION_BATCH||!active())return [];
  try{
    await batch(uris);if(!active())return [];
    return uris.map((_uri:string):boolean=>true);
  }catch(_){
    const results:boolean[]=[];
    for(const uri of uris){if(!active())return results;let ok=false;try{ok=await single(uri);}catch(_){}if(!active())return results;results.push(ok);}
    return results;
  }
}
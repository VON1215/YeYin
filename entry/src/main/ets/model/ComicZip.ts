/** Bounded, non-extracting ZIP/ZIP64 index for image-only comic archives. */
export const COMIC_ZIP_MAX_SIZE = 16 * 1024 * 1024 * 1024;
export const COMIC_ZIP_MAX_ENTRIES = 20000;
export const COMIC_ZIP_INLINE_PAGE = 16 * 1024 * 1024;
export const COMIC_ZIP_MAX_PAGE = 64 * 1024 * 1024;
const MAX_DIRECTORY = 32 * 1024 * 1024;
const HEADER_BLOCK = 65536;
const U32_MAX = 0xffffffff;
export type ComicZipRead = (offset: number, length: number) => Uint8Array;
export type ComicZipDecode = (bytes: Uint8Array, utf8: boolean) => string;
export class ComicZipEntry {
  name: string = '';
  rawName: string = '';
  method: number = 0;
  flags: number = 0;
  crc: number = 0;
  compressedSize: number = 0;
  size: number = 0;
  headerOffset: number = 0;
  endLimit: number = 0;
}
export class ComicZipIndex {
  entries: ComicZipEntry[] = [];
  directoryStart: number = 0;
  fingerprint: string = '';
}
class ZipRange {
  count: number = 0;
  start: number = 0;
  length: number = 0;
}
function invalid(reason:string='zip_directory',detail:string=''): Error { return new Error('ZIP 漫画目录损坏或格式不受支持 [R3I:'+reason+']'+detail); }
function exact(read: ComicZipRead, offset: number, length: number, limit: number): Uint8Array {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || offset > limit || length > limit-offset) { throw invalid(); }
  if(length===0){return new Uint8Array(0);}
  const bytes=read(offset,length);
  if (bytes.length!==length) { throw invalid(); }
  return bytes;
}
function view(bytes: Uint8Array): DataView { return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength); }
function u64(v: DataView, offset: number): number {
  const n=v.getUint32(offset,true)+v.getUint32(offset+4,true)*4294967296;
  if (!Number.isSafeInteger(n) || n>COMIC_ZIP_MAX_SIZE) { throw invalid('zip64_structure'); }
  return n;
}
function zipDirectory(size: number, read: ComicZipRead): ZipRange {
  const tailStart=Math.max(0,size-65557),tail=exact(read,tailStart,size-tailStart,size),v=view(tail);
  let end=-1;
  for(let i=tail.length-22;i>=0;i--){if(v.getUint32(i,true)===0x06054b50 && i+22+v.getUint16(i+20,true)===tail.length){end=i;break;}}
  if(end<0){throw invalid('zip_eocd');}if(v.getUint16(end+4,true)!==0 || v.getUint16(end+6,true)!==0 || v.getUint16(end+8,true)!==v.getUint16(end+10,true)){throw invalid('zip_multidisk');}
  const r=new ZipRange();
  r.count=v.getUint16(end+10,true); r.length=v.getUint32(end+12,true); r.start=v.getUint32(end+16,true);
  let limit=tailStart+end;
  if(r.count===65535||r.length===U32_MAX||r.start===U32_MAX||r.start+r.length!==limit){
    const locator=view(exact(read,limit-20,20,size));
    if(locator.getUint32(0,true)!==0x07064b50||locator.getUint32(4,true)!==0||locator.getUint32(16,true)!==1){throw invalid('zip64_structure');}
    const zAt=u64(locator,8),z=view(exact(read,zAt,56,size));
    if(z.getUint32(0,true)!==0x06064b50||u64(z,4)<44||zAt+12+u64(z,4)!==limit-20||z.getUint32(16,true)!==0||z.getUint32(20,true)!==0){throw invalid('zip64_structure');}
    const count=u64(z,32),length=u64(z,40),start=u64(z,48);
    if(u64(z,24)!==count||(r.count!==65535&&r.count!==count)||(r.length!==U32_MAX&&r.length!==length)||(r.start!==U32_MAX&&r.start!==start)){throw invalid('zip64_structure');}
    r.count=count;r.length=length;r.start=start;limit=zAt;
  }
  if(r.count>COMIC_ZIP_MAX_ENTRIES){throw invalid('zip_entry_count_limit',' [R3N:'+r.count+','+r.length+',0,0]');}if(r.length>MAX_DIRECTORY){throw invalid('zip_directory_bytes_limit',' [R3N:'+r.count+','+r.length+',0,0]');}if(r.count<1||r.length<46*r.count||r.start+r.length!==limit){throw invalid();}
  return r;
}
class DirectoryReader {
  private bytes: Uint8Array = new Uint8Array(0);
  private at: number = 0;
  private read: ComicZipRead;
  private end: number;
  constructor(read: ComicZipRead,end: number){this.read=read;this.end=end;}
  get(at:number,length:number):Uint8Array{
    if(at<this.at || at+length>this.at+this.bytes.length){
      this.at=at;this.bytes=exact(this.read,at,Math.min(this.end-at,Math.max(HEADER_BLOCK,length)),this.end);
    }
    if(length<0||at+length>this.at+this.bytes.length){throw invalid();}
    return this.bytes.subarray(at-this.at,at-this.at+length);
  }
}
function rawName(bytes:Uint8Array):string {
  let result='';for(let i=0;i<bytes.length;i++){result+=String.fromCharCode(bytes[i]);}return result;
}
function safeName(name:string):boolean {
  if(!name||name.length>2048||/^[\/]|^[a-z]:|[\\\x00-\x1f\x7f]/i.test(name)){return false;}
  const parts=name.split('/');
  for(let i=0;i<parts.length;i++){if(parts[i]==='.'||parts[i]==='..'||(!parts[i]&&i!==parts.length-1)){return false;}}
  return true;
}
function isPage(name:string):boolean{
  const parts=name.split('/');
  if(parts.some((p:string):boolean=>p.startsWith('.')||p==='__MACOSX')){return false;}
  return /\.(jpe?g|png|webp)$/i.test(name);
}
/** Stable natural ordering, independent of host locale/number overflow. */
export function compareComicNames(a:string,b:string):number{
  const aa=a.toLowerCase().match(/[0-9]+|[^0-9]+/g)||[],bb=b.toLowerCase().match(/[0-9]+|[^0-9]+/g)||[];
  for(let i=0;i<Math.min(aa.length,bb.length);i++){
    let x=aa[i],y=bb[i];
    if(/^[0-9]+$/.test(x)&&/^[0-9]+$/.test(y)){
      x=x.replace(/^0+(?=\d)/,'');y=y.replace(/^0+(?=\d)/,'');
      if(x.length!==y.length){return x.length-y.length;}
    }
    if(x!==y){return x<y?-1:1;}
  }
  if(aa.length!==bb.length){return aa.length-bb.length;}
  return a===b?0:a<b?-1:1;
}
function applyZip64(entry:ComicZipEntry,extra:Uint8Array):void{
  const needSize=entry.size===U32_MAX,needCompressed=entry.compressedSize===U32_MAX,needOffset=entry.headerOffset===U32_MAX;
  let found=false,at=0;
  const v=view(extra);
  while(at<extra.length){
    if(at+4>extra.length){throw invalid('zip_extra');}
    const type=v.getUint16(at,true),length=v.getUint16(at+2,true),next=at+4+length;
    if(next>extra.length){throw invalid('zip_extra');}
    if(type===1){
      if(found){throw invalid('zip64_structure');}found=true;let p=at+4;
      if(needSize){if(p+8>next){throw invalid('zip64_structure');}entry.size=u64(v,p);p+=8;}
      if(needCompressed){if(p+8>next){throw invalid('zip64_structure');}entry.compressedSize=u64(v,p);p+=8;}
      if(needOffset){if(p+8>next){throw invalid('zip64_structure');}entry.headerOffset=u64(v,p);}
    }
    at=next;
  }
  if((needSize||needCompressed||needOffset)&&!found){throw invalid('zip64_structure');}
}
export function indexComicZip(size:number,read:ComicZipRead,decode:ComicZipDecode,active:()=>boolean=():boolean=>true):ComicZipIndex {
  if(!Number.isSafeInteger(size)||size<22||size>COMIC_ZIP_MAX_SIZE){throw invalid();}
  if(!active()){throw new Error('Comic index canceled');}
  const r=zipDirectory(size,read),end=r.start+r.length,buffer=new DirectoryReader(read,end);
  const result=new ComicZipIndex();result.directoryStart=r.start;
  const all:ComicZipEntry[]=[],names=new Set<string>();
  let at=r.start;
  for(let i=0;i<r.count;i++){
    if(!active()){throw new Error('Comic index canceled');}
    const h=view(buffer.get(at,46));
    if(h.getUint32(0,true)!==0x02014b50||h.getUint16(34,true)!==0){throw invalid();}
    const entry=new ComicZipEntry();
    entry.flags=h.getUint16(8,true);entry.method=h.getUint16(10,true);entry.crc=h.getUint32(16,true);
    entry.compressedSize=h.getUint32(20,true);entry.size=h.getUint32(24,true);entry.headerOffset=h.getUint32(42,true);
    const n=h.getUint16(28,true),x=h.getUint16(30,true),c=h.getUint16(32,true),mode=h.getUint32(38,true)>>>16;
    if(n<1||n>2048||at+46+n+x+c>end){throw invalid();}if((mode&0xf000)===0xa000){throw invalid('zip_path');}
    const name=buffer.get(at+46,n);
    entry.rawName=rawName(name);entry.name=decode(name,(entry.flags&0x800)!==0);
    if(!safeName(entry.name)){throw invalid('zip_path');}if(names.has(entry.name)){throw invalid('zip_duplicate');}names.add(entry.name);
    applyZip64(entry,buffer.get(at+46+n,x));
    if(entry.headerOffset+30+entry.compressedSize>r.start){throw invalid();}
    all.push(entry);
    if(isPage(entry.name)){
      if((mode&0xf000)!==0&&(mode&0xf000)!==0x8000){throw invalid();}
      if((entry.flags&0x2041)!==0){throw invalid('zip_encrypted');}
      if((entry.flags&~0x080e)!==0){throw invalid('zip_flags');}
      if(entry.method!==0&&entry.method!==8){throw invalid('zip_method');}
      if(entry.size>Math.max(1024*1024,entry.compressedSize*256)){throw invalid('zip_ratio_limit',' [R3N:0,0,'+entry.compressedSize+','+entry.size+']');}
      if(entry.compressedSize>COMIC_ZIP_MAX_PAGE){throw invalid('zip_page_compressed_limit',' [R3N:0,0,'+entry.compressedSize+','+entry.size+']');}
      if(entry.size>COMIC_ZIP_MAX_PAGE){throw invalid('zip_page_bytes_limit',' [R3N:0,0,'+entry.compressedSize+','+entry.size+']');}
      if(entry.size<1||entry.compressedSize<1||(entry.method===0&&entry.size!==entry.compressedSize)){throw invalid('zip_page_size');}
      result.entries.push(entry);
    }
    at+=46+n+x+c;
  }
  if(at!==end){throw invalid();}if(!result.entries.length){throw invalid('zip_no_pages');}
  all.sort((a:ComicZipEntry,b:ComicZipEntry):number=>a.headerOffset-b.headerOffset);
  for(let i=0;i<all.length;i++){
    if(!active()){throw new Error('Comic index canceled');}
    const e=all[i];e.endLimit=i+1<all.length?all[i+1].headerOffset:r.start;
    if(e.headerOffset+30+e.compressedSize>e.endLimit){throw invalid();}
  }
  result.entries.sort((a:ComicZipEntry,b:ComicZipEntry):number=>compareComicNames(a.name,b.name));
  if(!active()){throw new Error('Comic index canceled');}
  return result;
}
/** Validate the local header against the central record before reading payload. */
export function comicPageDataOffset(read:ComicZipRead,entry:ComicZipEntry,directoryStart:number):number {
  if(entry.endLimit>directoryStart||entry.headerOffset<0||entry.size<1||entry.size>COMIC_ZIP_MAX_PAGE||
    entry.compressedSize<1||entry.compressedSize>COMIC_ZIP_MAX_PAGE){throw invalid('zip_local_header');}
  const h=view(exact(read,entry.headerOffset,30,entry.endLimit));
  if(h.getUint32(0,true)!==0x04034b50||h.getUint16(6,true)!==entry.flags||h.getUint16(8,true)!==entry.method){throw invalid('zip_local_header');}
  const n=h.getUint16(26,true),x=h.getUint16(28,true),at=entry.headerOffset+30+n+x;
  if(n!==entry.rawName.length||at+entry.compressedSize>entry.endLimit||
    rawName(exact(read,entry.headerOffset+30,n,entry.endLimit))!==entry.rawName){throw invalid('zip_local_header');}
  if(!(entry.flags&8)){
    if(h.getUint32(14,true)!==entry.crc){throw invalid('zip_local_header');}
    const local=new ComicZipEntry();local.size=h.getUint32(22,true);local.compressedSize=h.getUint32(18,true);
    applyZip64(local,exact(read,entry.headerOffset+30+n,x,entry.endLimit));
    if(local.size!==entry.size||local.compressedSize!==entry.compressedSize){throw invalid('zip_local_header');}
  }
  return at;
}
const crcTable:number[]=[];
for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++){c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);}crcTable.push(c>>>0);}
export function comicCrcUpdate(state:number,bytes:Uint8Array):number {
  let c=state;for(let i=0;i<bytes.length;i++){c=crcTable[(c^bytes[i])&255]^(c>>>8);}return c>>>0;
}
export function comicCrc32(bytes:Uint8Array):number {return (comicCrcUpdate(0xffffffff,bytes)^0xffffffff)>>>0;}

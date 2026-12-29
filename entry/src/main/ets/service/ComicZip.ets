import { ComicRawInflater, ComicRawInflateStep } from '@devzeng/quickjs';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { zlib, BusinessError } from '@kit.BasicServicesKit';
import { comicLargeStage, comicLargeTotalFailure, comicLargeInflateStatus, comicIoFailure } from '../model/ComicNativeDiagnostics';
import { image } from '@kit.ImageKit';
import { ComicZipIndex, ComicZipEntry, ComicZipRead, indexComicZip, comicPageDataOffset, comicCrc32, comicCrcUpdate, COMIC_ZIP_INLINE_PAGE, COMIC_ZIP_MAX_PAGE } from '../model/ComicZip';
import { imageDimensions } from '../model/EpubRichText';

const CP437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
function decodeName(bytes:Uint8Array,utf8:boolean):string {
  // Unicode when valid (including widely used ZIPs without the UTF-8 flag).
  // Otherwise use ZIP's specified legacy IBM code page, never replacement chars.
  try{return util.TextDecoder.create('utf-8',{fatal:true}).decodeToString(bytes);}
  catch(e){if(utf8){throw new Error('ZIP 漫画文件名编码错误 [R3I:zip_name_encoding]');}}
  let result='';for(let i=0;i<bytes.length;i++){result+=bytes[i]<128?String.fromCharCode(bytes[i]):CP437.charAt(bytes[i]-128);}return result;
}
function readFd(fd:number,offset:number,length:number):Uint8Array{
  const buffer=new ArrayBuffer(length);const n=fs.readSync(fd,buffer,{offset:offset,length:length});
  return new Uint8Array(buffer,0,n);
}
function checkComicActive(active:()=>boolean):void {if(!active()){throw new Error('导入已停止');}}
/** Index the already-authorized descriptor; do not reopen large archives. */
export function scanComicZipFd(fd:number,active:()=>boolean=():boolean=>true):ComicZipIndex {
  checkComicActive(active);const before=fs.statSync(fd);
  const reader:ComicZipRead=(offset:number,length:number):Uint8Array=>{checkComicActive(active);return readFd(fd,offset,length);};
  const result=indexComicZip(before.size,reader,decodeName,active);const after=fs.statSync(fd);
  if(after.size!==before.size||after.mtime!==before.mtime){throw new Error('漫画文件已更改，请重新导入');}
  checkComicActive(active);result.fingerprint=before.size+':'+before.mtime;return result;
}
export function scanComicZip(uri:string,active:()=>boolean=():boolean=>true):ComicZipIndex {
  const file=fs.openSync(uri,fs.OpenMode.READ_ONLY);
  try{return scanComicZipFd(file.fd,active);}finally{fs.closeSync(file);}
}
async function inflatePage(input:ArrayBuffer,size:number):Promise<ArrayBuffer>{
  const zip=await zlib.createZip();const output=new ArrayBuffer(size+1);
  const stream:zlib.ZStream={nextIn:input,availableIn:input.byteLength,nextOut:output,availableOut:output.byteLength};
  let initialized=false;
  try {
    if((await zip.inflateInit2(stream,-15)).valueOf()!==zlib.ReturnStatus.OK.valueOf()){throw new Error('ZIP 漫画无法解压 [R3I:zip_inflate]');}
    initialized=true;
    if(await zip.inflate(stream,zlib.CompressFlushMode.FINISH)!==zlib.ReturnStatus.STREAM_END){throw new Error('ZIP 漫画无法解压 [R3I:zip_inflate]');}
    const final=await zip.getZStream();
    if(final.totalIn!==input.byteLength||final.totalOut!==size){throw new Error('ZIP 漫画图片尺寸不符 [R3I:zip_page_size]');}
    const bytes=final.nextOut||output;
    if(bytes.byteLength<size){throw new Error('ZIP 漫画图片尺寸不符 [R3I:zip_page_size]');}
    return bytes.slice(0,size);
  } finally {if(initialized){await zip.inflateEnd(stream);}}
}
function validateImageHeader(bytes:ArrayBuffer):void{
  const dims=imageDimensions(new Uint8Array(bytes));
  if(dims.width<1||dims.height<1||dims.width>32768||dims.height>32768||dims.width*dims.height>80000000){
    throw new Error('漫画图片格式错误或尺寸过大 [R3I:zip_image_header]');
  }
}
/** Read one bounded source record. Header and CRC validation happen here;
 * the consumer validates the same native ImageSource before pixel decode. */
export async function readComicZipPageBytes(uri:string,index:ComicZipIndex,entry:ComicZipEntry,sourceFd:number=-1,
  active:()=>boolean=():boolean=>true):Promise<ArrayBuffer>{
  checkComicActive(active);if(entry.size>COMIC_ZIP_INLINE_PAGE||entry.compressedSize>COMIC_ZIP_INLINE_PAGE){throw new Error('Large page needs staged decoding');}let opened:fs.File|undefined;let fd=sourceFd;let payload:ArrayBuffer;let phase='source_open';
  try {
    if(fd<0){opened=fs.openSync(uri,fs.OpenMode.READ_ONLY);fd=opened.fd;}
    phase='source_stat';const before=fs.statSync(fd);
    if(!index.fingerprint||index.fingerprint!==before.size+':'+before.mtime){throw new Error('漫画原文件已更改，请重新导入');}
    const reader:ComicZipRead=(offset:number,length:number):Uint8Array=>{checkComicActive(active);return readFd(fd,offset,length);};
    phase='local_header';const at=comicPageDataOffset(reader,entry,index.directoryStart);
    phase='source_payload';payload=new ArrayBuffer(entry.compressedSize);const count=fs.readSync(fd,payload,{offset:at,length:entry.compressedSize});
    if(count!==entry.compressedSize){throw new Error('ZIP 图片读取不完整 [R3I:zip_page_read]');}
    phase='source_restat';const after=fs.statSync(fd);
    if(index.fingerprint!==after.size+':'+after.mtime){throw new Error('漫画文件已更改，请重新导入');}
  }catch(e){const code=(e as BusinessError)?.code;if(typeof code==='number'&&code>0){console.warn(comicIoFailure(phase,code));}throw e as Error;}
  finally{if(opened){try{fs.closeSync(opened);}catch(e){const code=(e as BusinessError)?.code;console.warn(comicIoFailure('source_close',typeof code==='number'?code:0));throw e as Error;}}}
  checkComicActive(active);const page=entry.method===0?payload:await inflatePage(payload,entry.size);
  checkComicActive(active);
  if(page.byteLength!==entry.size||comicCrc32(new Uint8Array(page))!==entry.crc){throw new Error('ZIP 图片校验不符 [R3I:zip_crc]');}
  validateImageHeader(page);checkComicActive(active);return page;
}
/** Preserve the original strict standalone API for callers not decoding pixels. */
export async function readComicZipPage(uri:string,index:ComicZipIndex,entry:ComicZipEntry):Promise<ArrayBuffer>{
  const page=await readComicZipPageBytes(uri,index,entry);const source=image.createImageSource(page);
  try{const info=await source.getImageInfo();if(info.size.width<1||info.size.height<1||info.size.width>32768||info.size.height>32768||info.size.width*info.size.height>80000000||await source.getFrameCount()!==1){throw new Error('漫画图片尺寸或动画不支持');}}
  finally{await source.release();}return page;
}
const COMIC_STREAM_CHUNK:number=512*1024;
const COMIC_HEADER_PROBE:number=256*1024;
/** One private derived page, never the complete archive. Its unique directory
 * has no archive-derived path components and is removed after ImageSource release. */
export class ComicStagedPage {
  file:fs.File;private folder:string;private path:string;private closed:boolean=false;
  constructor(file:fs.File,folder:string,path:string){this.file=file;this.folder=folder;this.path=path;}
  /** Move ownership to a verified path across TaskPool; no live FD escapes. */
  transferPath():string{if(this.closed){throw new Error('Comic stage closed');}fs.closeSync(this.file);this.closed=true;return this.path;}
  close():void{
    if(this.closed){return;}this.closed=true;
    let ok=true;try{fs.closeSync(this.file);}catch(_){ok=false;}try{fs.unlinkSync(this.path);}catch(_){ok=false;}try{fs.rmdirSync(this.folder);}catch(_){ok=false;}if(!ok){console.warn('R3COMIC_TEMP cleanup=failed');}else{console.info('R3COMIC_LARGE cleanup=ok');}
  }
}
function streamError(reason:string):Error{return new Error('Comic page stream invalid [R3I:'+reason+']');}
/** Exact compressed/uncompressed byte deltas, bounded output and explicit
 * STREAM_END are required; trailing compressed bytes or unfinished output fail. */
async function inflateComicToSink(read:(offset:number,length:number)=>ArrayBuffer,compressed:number,expected:number,
  write:(buffer:ArrayBuffer,length:number)=>void,active:()=>boolean):Promise<void>{
  let decoder:ComicRawInflater|undefined;let phase='inflate_create';
  let input=new ArrayBuffer(0),offset=0,written=0;const output=new ArrayBuffer(COMIC_STREAM_CHUNK);
  try{
    decoder=new ComicRawInflater();
    while(true){
      checkComicActive(active);
      if(input.byteLength===0&&offset<compressed){
        phase='read';const length=Math.min(COMIC_STREAM_CHUNK,compressed-offset);input=read(offset,length);
        if(input.byteLength!==length){throw streamError('zip_page_read');}
      }
      const available=input.byteLength;
      phase='inflate_call';const step:ComicRawInflateStep=decoder.step(input,output,offset===compressed);
      const consumed=step.consumed,produced=step.produced,status=step.status;phase='inflate_totals';
      if(!Number.isSafeInteger(consumed)||!Number.isSafeInteger(produced)||consumed<0||consumed>available||produced<0||
        produced>COMIC_STREAM_CHUNK||written+produced>expected||output.byteLength!==COMIC_STREAM_CHUNK){
        console.warn(comicLargeTotalFailure(offset+consumed,written+produced,available-consumed,COMIC_STREAM_CHUNK-produced,compressed,expected));throw streamError('zip_page_size');
      }
      if(status!==0&&status!==1&&status!==-5){console.warn(comicLargeInflateStatus(status,consumed,produced,offset,written,available));throw streamError('zip_inflate');}
      checkComicActive(active);
      phase='write';if(produced>0){write(output,produced);}offset+=consumed;written+=produced;
      if(status===1){phase='inflate_end_check';
        if(offset!==compressed||written!==expected){console.warn(comicLargeTotalFailure(offset,written,available-consumed,COMIC_STREAM_CHUNK-produced,compressed,expected));throw streamError('zip_page_size');}return;
      }
      phase='inflate_advance';if(consumed>0){input=input.slice(consumed);}
      if(consumed===0&&produced===0){console.warn(comicLargeInflateStatus(status,consumed,produced,offset,written,input.byteLength));phase='inflate_no_progress';throw streamError('zip_native_inflate_stalled');}
    }
  }catch(e){const code=(e as BusinessError)?.code;console.warn(comicLargeStage(phase,typeof code==='number'?code:0));throw e as Error;}
  finally{if(decoder){decoder.close();}}
}
export async function stageComicZipPage(uri:string,index:ComicZipIndex,entry:ComicZipEntry,root:string,sourceFd:number=-1,
  active:()=>boolean=():boolean=>true):Promise<ComicStagedPage>{
  checkComicActive(active);
  if(!/^\/[^\x00-\x1f\x7f\\]+\/comic\/[a-f0-9]{64}$/.test(root)||root.split('/').includes('..')||root.split('/').includes('.')){console.warn(comicLargeStage('root_validation'));throw streamError('cover_write');}
  if(!Number.isSafeInteger(entry.size)||!Number.isSafeInteger(entry.compressedSize)||entry.size<1||entry.compressedSize<1||
    entry.size>COMIC_ZIP_MAX_PAGE||entry.compressedSize>COMIC_ZIP_MAX_PAGE||entry.size>Math.max(1024*1024,entry.compressedSize*256)||
    (entry.flags&~0x080e)!==0||(entry.method!==0&&entry.method!==8)||(entry.method===0&&entry.size!==entry.compressedSize)){console.warn(comicLargeStage('entry_validation'));throw streamError('zip_page_size');}
  let opened:fs.File|undefined;let fd=sourceFd;let temporary:ComicStagedPage|undefined;
  let createdFolder='';let path='';let pendingFile:fs.File|undefined;let success=false;let phase='source_open';
  try{
    if(fd<0){opened=fs.openSync(uri,fs.OpenMode.READ_ONLY);fd=opened.fd;}
    phase='source_stat';const before=fs.statSync(fd);if(before.size+':'+before.mtime!==index.fingerprint){throw streamError('source_changed');}
    phase='local_header';const at=comicPageDataOffset((offset:number,length:number):Uint8Array=>{checkComicActive(active);return readFd(fd,offset,length);},entry,index.directoryStart);
    phase='cache_root';if(!fs.accessSync(root)){fs.mkdirSync(root,true);}const directory=fs.lstatSync(root);
    if(!directory.isDirectory()||directory.isSymbolicLink()){throw streamError('cover_write');}
    phase='temp_directory';const nonce=util.generateRandomUUID(true);if(!/^[a-f0-9-]{36}$/i.test(nonce)){throw streamError('cover_write');}
    const folder=root+'/.page-temp-'+nonce;fs.mkdirSync(folder);createdFolder=folder;path=folder+'/page';
    phase='temp_open';pendingFile=fs.openSync(path,fs.OpenMode.CREATE|fs.OpenMode.READ_WRITE);
    const dest=pendingFile.fd;
    let written=0,crc=0xffffffff;
    const read=(offset:number,length:number):ArrayBuffer=>{
      phase='read';checkComicActive(active);if(length<1||length>COMIC_STREAM_CHUNK||offset<0||offset+length>entry.compressedSize){throw streamError('zip_page_read');}
      const data=new ArrayBuffer(length),count=fs.readSync(fd,data,{offset:at+offset,length:length});if(count!==length){throw streamError('zip_page_read');}return data;
    };
    const write=(buffer:ArrayBuffer,length:number):void=>{
      phase='write_validate';checkComicActive(active);if(length<1||length>COMIC_STREAM_CHUNK||length>buffer.byteLength||written+length>entry.size){throw streamError('zip_page_size');}
      phase='write_crc';crc=comicCrcUpdate(crc,new Uint8Array(buffer,0,length));
      phase='write_file';const count=fs.writeSync(dest,buffer,{offset:written,length:length});if(count!==length){throw streamError('cover_write');}written+=length;
    };
    if(entry.method===0){while(written<entry.size){const length=Math.min(COMIC_STREAM_CHUNK,entry.size-written);write(read(written,length),length);}}
    else{phase='inflate_call';await inflateComicToSink(read,entry.compressedSize,entry.size,write,active);}
    checkComicActive(active);
    phase='verify_crc';if(written!==entry.size||fs.statSync(dest).size!==entry.size||((crc^0xffffffff)>>>0)!==entry.crc){throw streamError('zip_crc');}
    phase='source_restat';const after=fs.statSync(fd);if(after.size+':'+after.mtime!==index.fingerprint){throw streamError('source_changed');}
    phase='temp_close_write';fs.closeSync(pendingFile);pendingFile=undefined;phase='temp_open_read';pendingFile=fs.openSync(path,fs.OpenMode.READ_ONLY);phase='header_read';const head=readFd(pendingFile.fd,0,Math.min(COMIC_HEADER_PROBE,entry.size));
    phase='header_dimensions';const dims=imageDimensions(head);if(dims.width<1||dims.height<1||dims.width>32768||dims.height>32768||dims.width*dims.height>80000000){throw streamError('zip_image_header');}
    phase='temp_close_write';fs.closeSync(pendingFile);pendingFile=undefined;phase='temp_open_read';pendingFile=fs.openSync(path,fs.OpenMode.READ_ONLY);
    checkComicActive(active);phase='source_close';if(opened){const original=opened;opened=undefined;fs.closeSync(original);}temporary=new ComicStagedPage(pendingFile,folder,path);pendingFile=undefined;success=true;console.info('R3COMIC_LARGE staged=ok method='+entry.method);return temporary;
  }catch(e){const code=(e as BusinessError)?.code;console.warn(comicLargeStage(phase,typeof code==='number'?code:0));throw e as Error;}
  finally{
    if(opened){try{fs.closeSync(opened);}catch(_){console.warn("R3COMIC_TEMP sourceClose=failed");}}
    if(!success){
      if(temporary){try{temporary.close();}catch(_){}}
      else if(createdFolder){if(pendingFile){try{fs.closeSync(pendingFile);}catch(_){}}if(path){try{fs.unlinkSync(path);}catch(_){}}try{fs.rmdirSync(createdFolder);}catch(_){}}
    }
  }
}

/** Only remove the exact app-owned single-page staging directory that a
 * worker transferred to its save caller. Never interpret an archive name as
 * a filesystem path; do not recursively remove files. */
export function releaseComicSaveStage(root:string,path:string):void{
  if(!/^\/[^\x00-\x1f\x7f\\]+\/comic\/[a-f0-9]{64}$/.test(root)||root.split('/').includes('..')||root.split('/').includes('.')||!path.startsWith(root+'/.page-temp-')){return;}
  const tail=path.substring(root.length);if(!/^\/\.page-temp-[a-f0-9-]{36}\/page$/i.test(tail)){return;}
  const folder=path.substring(0,path.lastIndexOf('/'));
  try{const base=fs.lstatSync(root),parent=fs.lstatSync(folder),file=fs.lstatSync(path);if(!base.isDirectory()||base.isSymbolicLink()||!parent.isDirectory()||parent.isSymbolicLink()||!file.isFile()||file.isSymbolicLink()){return;}fs.unlinkSync(path);fs.rmdirSync(folder);}catch(_){console.warn('R3COMIC_SAVE cleanup=failed');}
}

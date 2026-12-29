import { fileIo as fs } from '@kit.CoreFileKit';
import { image } from '@kit.ImageKit';
import { util } from '@kit.ArkTS';
import { Book, Chapter } from '../model/Books';
import { ComicZipEntry, ComicZipIndex, COMIC_ZIP_INLINE_PAGE } from '../model/ComicZip';
import { scanComicZip, scanComicZipFd, readComicZipPageBytes, stageComicZipPage, ComicStagedPage } from './ComicZip';
import { COMIC_PARSER_VERSION, comicDecodeSize, comicReaderDecodeSize } from '../model/BookFormats';
import { importMetadataFits } from './ShelfImport';
import { BusinessError } from '@kit.BasicServicesKit';
import { importFailure } from '../model/ImportFailure';
import { comicLargeStage, comicIoFailure } from '../model/ComicNativeDiagnostics';
import { COVER_CURRENT, COVER_PREVIOUS, COVER_WIDTH, COVER_HEIGHT, COVER_FILE_BYTES, coverRegion } from '../model/CoverQuality';

function comicActive(active:()=>boolean):void{if(!active()){throw new Error('导入已停止');}}
export async function decodeComicPage(uri:string,fingerprint:string,directoryStart:number,entry:ComicZipEntry,width:number,height:number,
  sourceFd:number=-1,active:()=>boolean=():boolean=>true,cacheRoot:string='',coverOnly:boolean=false,readerViewport:boolean=false):Promise<image.PixelMap>{
  const index=new ComicZipIndex();index.fingerprint=fingerprint;index.directoryStart=directoryStart;
  const large=entry.size>COMIC_ZIP_INLINE_PAGE||entry.compressedSize>COMIC_ZIP_INLINE_PAGE;
  let staged:ComicStagedPage|undefined;let source:image.ImageSource|undefined;let pixels:image.PixelMap|undefined;
  let result:image.PixelMap|undefined;let phase='stage';
  try{
    if(large){
      staged=await stageComicZipPage(uri,index,entry,cacheRoot,sourceFd,active);comicActive(active);
      phase='image_source';source=image.createImageSource(staged.file.fd);
    }else{const page=await readComicZipPageBytes(uri,index,entry,sourceFd,active);comicActive(active);source=image.createImageSource(page);}
    phase='image_info';const info=await source.getImageInfo();
    phase='image_bounds';const size=readerViewport?comicReaderDecodeSize(info.size.width,info.size.height,width):comicDecodeSize(info.size.width,info.size.height,width,height);
    phase='image_frames';if(await source.getFrameCount()!==1){throw new Error('漫画图片动画不支持 [R3I:zip_image_animation]');}
    comicActive(active);phase='image_decode';
    if(coverOnly){const region=coverRegion(info.size.width,info.size.height);if(region.x>0||region.y>0){try{pixels=await source.createPixelMap({desiredSize:{width:region.outputWidth,height:region.outputHeight},desiredRegion:{x:region.x,y:region.y,size:{width:region.width,height:region.height}},cropAndScaleStrategy:image.CropAndScaleStrategy.CROP_FIRST});}catch(_){comicActive(active);throw new Error('cover_region_unavailable');}}else{pixels=await source.createPixelMap({desiredSize:{width:region.outputWidth,height:region.outputHeight}});}}
    else{pixels=await source.createPixelMap({desiredSize:{width:size[0],height:size[1]}});}
    comicActive(active);result=pixels;pixels=undefined;if(large){console.info('R3COMIC_LARGE image=ok');}return result;
  }catch(e){if(large){const code=(e as BusinessError)?.code;console.warn(comicLargeStage(phase,typeof code==='number'?code:0));}throw e as Error;}
  finally{
    try{if(pixels){try{await pixels.release();}catch(e){if(large){const code=(e as BusinessError)?.code;console.warn(comicLargeStage('pixel_release',typeof code==='number'?code:0));}throw e as Error;}}}
    finally{
      try{if(source){await source.release();}}
      catch(e){if(large){const code=(e as BusinessError)?.code;console.warn(comicLargeStage('image_release',typeof code==='number'?code:0));}if(result){try{await result.release();}catch(_){}}throw e as Error;}
      finally{if(staged){staged.close();}}
    }
  }
}
async function cachedComicCover(book:Book,active:()=>boolean,version:string=COVER_CURRENT):Promise<string>{
  const target=book.cache+version;let source:image.ImageSource|undefined;
  try{comicActive(active);if(!fs.accessSync(target)){return '';}
    const stat=fs.lstatSync(target);if(!stat.isFile()||stat.isSymbolicLink()||stat.size<=0||stat.size>COVER_FILE_BYTES){return '';}
    source=image.createImageSource(target);const info=await source.getImageInfo();
    if(info.size.width>0&&info.size.width<=COVER_WIDTH&&info.size.height>0&&info.size.height<=COVER_HEIGHT&&await source.getFrameCount()===1){comicActive(active);return target;}
    return '';
  }catch(_){return '';}finally{if(source){try{await source.release();}catch(_){}}}
}
async function makeCover(book:Book,entry:ComicZipEntry,sourceFd:number,active:()=>boolean):Promise<string>{
  let pixels:image.PixelMap|undefined;let targetFile:fs.File|undefined;let packer:image.ImagePacker|undefined;let phase='cover_decode';
  let version=COVER_CURRENT,target=book.cache+version,tmp=target+'.'+util.generateRandomUUID(true)+'.tmp';
  try{
    try{pixels=await decodeComicPage(book.uri,book.fingerprint,book.comicDirectoryStart,entry,COVER_WIDTH,COVER_HEIGHT,sourceFd,active,book.cache,true);}
    catch(e){if((e as Error)?.message!=='cover_region_unavailable'){throw e as Error;}comicActive(active);version=COVER_PREVIOUS;const prior=await cachedComicCover(book,active,version);if(prior){return prior;}target=book.cache+version;tmp=target+'.'+util.generateRandomUUID(true)+'.tmp';pixels=await decodeComicPage(book.uri,book.fingerprint,book.comicDirectoryStart,entry,COVER_WIDTH,COVER_HEIGHT,sourceFd,active,book.cache);}
    comicActive(active);phase='cover_packer';packer=image.createImagePacker();
    phase='cache_root';if(!fs.accessSync(book.cache)){fs.mkdirSync(book.cache,true);}
    phase='cover_temp_open';targetFile=fs.openSync(tmp,fs.OpenMode.CREATE|fs.OpenMode.WRITE_ONLY);
    phase='cover_temp_write';await packer.packToFile(pixels,targetFile.fd,{format:'image/png',quality:100});
    phase='cover_temp_stat';const stat=fs.statSync(targetFile.fd);fs.closeSync(targetFile);targetFile=undefined;comicActive(active);if(stat.size<=0||stat.size>COVER_FILE_BYTES){throw new Error('漫画封面超限 [R3I:zip_cover_limit]');}if(fs.accessSync(target)){const prior=await cachedComicCover(book,active,version);if(prior){return prior;}}phase='cover_temp_rename';fs.renameSync(tmp,target);
    return target;
  }catch(e){const code=(e as BusinessError)?.code;if(typeof code==='number'&&code>0){console.warn(comicIoFailure(phase,code));}throw e as Error;}
  finally{
    if(targetFile){try{fs.closeSync(targetFile);}catch(_){}}
    try{if(fs.accessSync(tmp)){fs.unlinkSync(tmp);}}catch(_){}
    try{if(pixels){await pixels.release();}}finally{if(packer){await packer.release();}}
  }
}
/** Central directory only. All source offsets and entry names are inert metadata, never paths. */
export async function scanComicBook(book:Book,root:string,fingerprint:string,sourceFd:number=-1,active:()=>boolean=():boolean=>true,phase:(value:string)=>void=(_value:string):void=>{}):Promise<void>{
  if(!/^[a-f0-9]{64}$/.test(book.id)){throw new Error('漫画文件身份无效');}
  comicActive(active);phase('directory');const index=sourceFd>=0?scanComicZipFd(sourceFd,active):scanComicZip(book.uri,active);
  if(index.fingerprint!==fingerprint){throw new Error('漫画原文件已更改');}
  book.fingerprint=fingerprint;book.parserVersion=COMIC_PARSER_VERSION;book.comicDirectoryStart=index.directoryStart;
  book.cache=root+'/'+book.id;
  index.entries.forEach((entry:ComicZipEntry,page:number):void=>{
    comicActive(active);const chapter=new Chapter();chapter.title='第 '+(page+1)+' 页';chapter.path=entry.name;chapter.start=page;chapter.end=page+1;chapter.comicEntry=entry;
    book.chapters.push(chapter);
  });
  // Reject an over-limit RDB record on the worker before image decode or cloning its page index back to UI.
  if(!importMetadataFits(JSON.stringify(book))){throw new Error('漫画页目录过大，暂无法安全保存；其他书籍可继续导入 [R3I:metadata_limit]');}
  comicActive(active);phase('cover');book.cover=await cachedComicCover(book,active);comicActive(active);if(book.cover){return;}
  // Choose first *decodable* page in natural order, never trust name or header alone.
  let category='';let mixed=false;let platformCode=0;let mixedCode=false;
  for(let i=0;i<Math.min(64,index.entries.length);i++){
    comicActive(active);try{book.cover=await makeCover(book,index.entries[i],sourceFd,active);break;}catch(e){comicActive(active);const message=(e as Error)?.message;const code=(e as BusinessError)?.code;const reason=importFailure(typeof message==='string'?message:'',typeof code==='number'?code:0,'cover');if(!category){category=reason.category;platformCode=reason.platformCode;}else{if(category!==reason.category){mixed=true;}if(platformCode!==reason.platformCode){mixedCode=true;}}}
  }
  if(!book.cover){throw new Error('漫画前 64 页内没有可读取的静态图片 [R3I:'+(!mixed&&category&&category!=='cover'?category:'zip_cover_unreadable')+']'+(!mixed&&!mixedCode&&platformCode>0?' [R3C:'+platformCode+']':''));}
}
/** Upgrade only a legacy generated cover. Re-read the checked central directory and first
 * decodable image from the granted original, never materialize a whole comic. */
export async function upgradeComicCover(book:Book,active:()=>boolean):Promise<string>{
  if(!/^[a-f0-9]{64}$/.test(book.id)||!book.cache.endsWith('/'+book.id)||!book.uri||!book.fingerprint){return '';}
  const cached=await cachedComicCover(book,active);if(cached){return cached;}
  let file:fs.File|undefined;
  try{
    file=fs.openSync(book.uri,fs.OpenMode.READ_ONLY);
    const index=scanComicZipFd(file.fd,active);
    if(index.fingerprint!==book.fingerprint){return '';}
    book.comicDirectoryStart=index.directoryStart;
    for(let i=0;i<Math.min(64,index.entries.length);i++){
      comicActive(active);try{return await makeCover(book,index.entries[i],file.fd,active);}catch(_){comicActive(active);}
    }
    return '';
  }catch(_){return '';}finally{if(file){try{fs.closeSync(file);}catch(_){}}}
}

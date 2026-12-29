import { taskpool, util } from '@kit.ArkTS';
import { image } from '@kit.ImageKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { Book } from '../model/Books';
import { isComicFormat } from '../model/BookFormats';
import { COVER_CURRENT,COVER_PREVIOUS,COVER_FILE_BYTES,coverRegion,coverRegionNeeded,generatedCoverPath,coverDerivativePath,currentCoverPath } from '../model/CoverQuality';
import { upgradeComicCover } from './ComicBook';
import { PdfBookService } from './PdfBookService';

@Concurrent
async function makeThumbnail(cover:string,cache:string,format:string,uri:string,id:string,fingerprint:string,cacheOnly:boolean=false):Promise<string>{
  const active=():boolean=>!taskpool.Task.isCanceled();
  const validCoverFile=(path:string):boolean=>{
    try{if(!fs.accessSync(path)){return false;}const stat=fs.lstatSync(path);return stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0&&stat.size<=COVER_FILE_BYTES;}catch(_){return false;}
  };
  // Existing usable v2 portraits already retain their visible pixels. Reuse
  // generated and extracted-art derivatives alike without opening the source.
  const prior=cover===cache+COVER_PREVIOUS?cover:coverDerivativePath(cache,cover).replace('/.cover-thumbnail-v3-','/.cover-thumbnail-v2-');
  if(cover.startsWith(cache+'/')&&validCoverFile(prior)){
    let probe:image.ImageSource|undefined;
    try{probe=image.createImageSource(prior);const info=await probe.getImageInfo();if(info.size.width>0&&info.size.height>0&&!coverRegionNeeded(info.size.width,info.size.height)&&await probe.getFrameCount()===1){return prior;}}catch(_){}finally{if(probe){try{await probe.release();}catch(_){}}}
  }
  // The cold path may verify an already cached v2 artifact, never create
  // a derivative or reopen a book/archive to generate one.
  if(cacheOnly){return '';}
  if(generatedCoverPath(cache,cover)){
    if(isComicFormat(format)){const book=new Book();book.id=id;book.cache=cache;book.cover=cover;book.format=format;book.uri=uri;book.fingerprint=fingerprint;return await upgradeComicCover(book,active);}
    if(format==='pdf'){return await PdfBookService.cover(uri,id,fingerprint,cache,active);}
    return '';
  }
  if(!cover.startsWith(cache+'/')||currentCoverPath(cover)||!active()){return '';}
  const target=coverDerivativePath(cache,cover);if(validCoverFile(target)){return target;}
  let source:image.ImageSource|undefined;let packer:image.ImagePacker|undefined;let pixels:image.PixelMap|undefined;let file:fs.File|undefined;
  const temporary=target+'.'+util.generateRandomUUID(true)+'.tmp';
  try{
    const stat=fs.lstatSync(cover);if(!stat.isFile()||stat.isSymbolicLink()||stat.size<=0||stat.size>64*1024*1024){return '';}
    source=image.createImageSource(cover);const info=await source.getImageInfo();
    if(info.size.width>32768||info.size.height>32768||info.size.width*info.size.height>80000000){return '';}
    const region=coverRegion(info.size.width,info.size.height);
    if(!active()){return '';}
    if(region.x>0||region.y>0){pixels=await source.createPixelMap({desiredSize:{width:region.outputWidth,height:region.outputHeight},desiredRegion:{x:region.x,y:region.y,size:{width:region.width,height:region.height}},cropAndScaleStrategy:image.CropAndScaleStrategy.CROP_FIRST});}else{pixels=await source.createPixelMap({desiredSize:{width:region.outputWidth,height:region.outputHeight}});}
    if(!active()){return '';}
    file=fs.openSync(temporary,fs.OpenMode.CREATE|fs.OpenMode.WRITE_ONLY);packer=image.createImagePacker();
    await packer.packToFile(pixels,file.fd,{format:'image/png',quality:100});
    const bytes=fs.statSync(file.fd).size;fs.closeSync(file);file=undefined;
    if(!active()||bytes<=0||bytes>COVER_FILE_BYTES){return '';}
    if(!validCoverFile(target)){fs.renameSync(temporary,target);}return target;
  }catch(_){return '';}finally{
    if(file){try{fs.closeSync(file);}catch(_){}}
    try{if(fs.accessSync(temporary)){fs.unlinkSync(temporary);}}catch(_){}
    try{if(pixels){await pixels.release();}}finally{try{if(source){await source.release();}}finally{if(packer){await packer.release();}}}
  }
}
/** Two bounded native decodes, lazy source-based upgrades; keep the fallback path on any failure. */
export class CoverThumbnails {
  private static jobs: Map<string, Promise<string>> = new Map();
  private static checked:Map<string,string>=new Map();
  private static displayPaths: Map<string, string> = new Map();
  private static observers:Map<string,Set<(path:string)=>void>>=new Map();
  private static active: number = 0;
  private static waiting: (() => void)[] = [];
  private static failed:Map<string,number>=new Map();
  private static key(book: Book): string {
    return book.cache + '\u0000' + book.cover + '\u0000' + book.fingerprint;
  }
  static displayPath(book: Book): string {
    return CoverThumbnails.displayPaths.get(CoverThumbnails.key(book)) || book.cover;
  }
  static observe(book:Book,listener:(path:string)=>void):()=>void{
    const key=CoverThumbnails.key(book);
    let listeners=CoverThumbnails.observers.get(key);
    if(!listeners){listeners=new Set<(path:string)=>void>();CoverThumbnails.observers.set(key,listeners);}
    listeners.add(listener);listener(CoverThumbnails.displayPath(book));
    return ():void=>{const active=CoverThumbnails.observers.get(key);if(active){active.delete(listener);if(!active.size){CoverThumbnails.observers.delete(key);}}};
  }
  private static async decode(book: Book,current:()=>boolean,cacheOnly:boolean=false): Promise<string> {
    if (CoverThumbnails.active >= 2) {
      if(CoverThumbnails.waiting.length>=48){return '';}
      await new Promise<void>((resolve: () => void) => { CoverThumbnails.waiting.push(resolve); });
    } else { CoverThumbnails.active++; }
    try { if(!current()){return '';}return await taskpool.execute(new taskpool.Task(makeThumbnail,book.cover,book.cache,book.format,book.uri,book.id,book.fingerprint,cacheOnly)) as string; }
    finally {
      const next = CoverThumbnails.waiting.shift();
      if (next) { next(); } else { CoverThumbnails.active--; }
    }
  }
  static async resolve(book:Book,cacheOnly:boolean=false,current:()=>boolean=():boolean=>true):Promise<string>{
    if(!book.cover||!book.cache||currentCoverPath(book.cover)||!book.cover.startsWith(book.cache+'/')){return book.cover;}
    const key=CoverThumbnails.key(book),known=CoverThumbnails.displayPath(book);
    if(CoverThumbnails.checked.has(key)){return CoverThumbnails.checked.get(key)||known;}
    if(currentCoverPath(known)){return known;}
    const cached=generatedCoverPath(book.cache,book.cover)?book.cache+COVER_CURRENT:coverDerivativePath(book.cache,book.cover);
    try{if(await fs.access(cached)){return cached;}}catch(_){}
    if(cacheOnly){
      // Cold startup must choose the same already-valid v2 derivative as
      // background warming, otherwise every new process decodes the original.
      const prior=book.cover===book.cache+COVER_PREVIOUS?book.cover:coverDerivativePath(book.cache,book.cover).replace('/.cover-thumbnail-v3-','/.cover-thumbnail-v2-');
      if(prior!==book.cover&&current()){try{if(await fs.access(prior)&&current()){const verified=await CoverThumbnails.decode(book,current,true);if(verified&&current()){return verified;}}}catch(_){}}
      return known;
    }
    if(!current()||(CoverThumbnails.failed.get(key)||0)>Date.now()){return known;}
    let job=CoverThumbnails.jobs.get(key);
    if(!job){job=CoverThumbnails.decode(book,current);CoverThumbnails.jobs.set(key,job);}
    try{const path=await job;if(path){if(current()&&!currentCoverPath(path)){CoverThumbnails.checked.set(key,path);if(CoverThumbnails.checked.size>512){const oldest=CoverThumbnails.checked.keys().next();if(!oldest.done){CoverThumbnails.checked.delete(oldest.value);}}}return path;}if(current()){
      CoverThumbnails.failed.set(key,Date.now()+30000);
      if(CoverThumbnails.failed.size>512){const oldest=CoverThumbnails.failed.keys().next();if(!oldest.done){CoverThumbnails.failed.delete(oldest.value);}}
    }return known;}catch(_){return known;}finally{if(CoverThumbnails.jobs.get(key)===job){CoverThumbnails.jobs.delete(key);}}
  }
  // At most two independent thumbnail decodes are active per preparation.
  // A first-paint maximum counts distinct work, not repeated recent/folder
  // references. Cancel stale background batches before launching more work.
  static async prepare(books: Book[], maximum: number = 0, current: () => boolean = (): boolean => true, cacheOnly: boolean = false, yieldBetweenBatches: boolean = true): Promise<void> {
    const distinct: Map<string, Book> = new Map<string, Book>();
    for (const book of books) {
      const entries: Book[] = [book].concat(book.folderPreview || []);
      for (const entry of entries) {
        if (!entry.cover || !entry.cache || currentCoverPath(entry.cover)||!entry.cover.startsWith(entry.cache+'/')) { continue; }
        const key = CoverThumbnails.key(entry);
        if (distinct.has(key) || CoverThumbnails.checked.has(key) || currentCoverPath(CoverThumbnails.displayPath(entry))) { continue; }
        if (maximum <= 0 || distinct.size < maximum) { distinct.set(key, entry); }
      }
    }
    const work: Book[] = Array.from(distinct.values());
    for (let offset = 0; offset < work.length; offset += 2) {
      if (!current()) { return; }
      const batch: Book[] = work.slice(offset, offset + 2);
      const resolved: string[] = await Promise.all(batch.map((book: Book): Promise<string> => CoverThumbnails.resolve(book, cacheOnly,current)));
      if (!current()) { return; }
      for (let i = 0; i < batch.length; i++) {
        const book = batch[i];
        if (resolved[i] !== book.cover) {
          const key = CoverThumbnails.key(book);
          const paths = CoverThumbnails.displayPaths;
          paths.delete(key);
          paths.set(key, resolved[i]);
          CoverThumbnails.observers.get(key)?.forEach((notify:(path:string)=>void):void=>{try{notify(resolved[i]);}catch(_){}});
          if (paths.size > 512) {
            const oldest = paths.keys().next();
            if (!oldest.done) { paths.delete(oldest.value); }
          }
        }
      }
      // Let the UI/event queue run between batches, except the tiny speculative
      // cache-only probe (max 4 distinct paths, still two async tasks at once).
      if (offset + 2 < work.length && (yieldBetweenBatches || !cacheOnly || maximum <= 0 || maximum > 4 || work.length > 4)) { await new Promise<void>((resolve: () => void) => { setTimeout(resolve, 0); }); }
    }
  }
}

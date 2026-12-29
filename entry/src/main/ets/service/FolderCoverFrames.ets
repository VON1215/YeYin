import { taskpool } from '@kit.ArkTS';
import { BusinessError } from '@kit.BasicServicesKit';
import { image } from '@kit.ImageKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { Book } from '../model/Books';
import { CoverThumbnails } from './CoverThumbnails';

const FRAME_BYTES:number=16*1024*1024;
const FRAME_MAX:number=48;
@Concurrent
async function decodeFolderCoverFrame(path:string,cache:string,w:number,h:number,fill:boolean):Promise<image.PixelMap|undefined>{
  if(!path.startsWith(cache+'/')||!cache||taskpool.Task.isCanceled()){console.info('R3COVER_FRAME reject=scope');return undefined;}
  let source:image.ImageSource|undefined;let pixel:image.PixelMap|undefined;
  let stage:string='stat';let bytes:number=0,sw:number=0,sh:number=0;
  try{
    const stat=fs.lstatSync(path);bytes=stat.size;if(!stat.isFile()||stat.isSymbolicLink()||bytes<=0||bytes>4*1024*1024){console.info('R3COVER_FRAME reject=stat bytes='+bytes);return undefined;}
    stage='source';source=image.createImageSource(path);const info=await source.getImageInfo();
    sw=info.size.width;sh=info.size.height;
    // Older locally extracted covers may predate the current thumbnail
    // envelope. Permit only a modest source bound (8 MB RGBA maximum per
    // worker), while retaining the 4 MiB compressed file, 2-worker and exact
    // output/lease budgets. Never reopen or modify the original book or art.
    if(!Number.isSafeInteger(sw)||!Number.isSafeInteger(sh)||sw<1||sh<1||sw>2048||sh>2048||sw*sh>2000000){console.info('R3COVER_FRAME reject=size width='+sw+' height='+sh+' bytes='+bytes);return undefined;}
    let cropW=sw,cropH=sh,cropX=0,cropY=0;
    const wholeScale=Math.min(1,fill?Math.max(w/sw,h/sh):Math.min(w/sw,h/sh),512/sw,768/sh,Math.sqrt(w*h/(sw*sh)));
    // A square/panorama/long-strip can exceed the pixel budget even though
    // only its center is visible. Crop that exact center first, preserving
    // aspect and the original image, rather than reject or stretch the frame.
    if(fill&&wholeScale<0.85*Math.min(1,Math.max(w/sw,h/sh))){
      if(sw/sh>w/h){cropW=Math.max(1,Math.floor(sh*w/h));cropX=Math.floor((sw-cropW)/2);}
      else{cropH=Math.max(1,Math.floor(sw*h/w));cropY=Math.floor((sh-cropH)/2);}
      console.info('R3COVER_FRAME crop width='+sw+' height='+sh+' targetW='+w+' targetH='+h);
    }
    const scale=Math.min(1,fill?Math.max(w/cropW,h/cropH):Math.min(w/cropW,h/cropH),512/cropW,768/cropH,Math.sqrt(w*h/(cropW*cropH)));
    const width=Math.max(1,Math.floor(cropW*scale)),height=Math.max(1,Math.floor(cropH*scale));
    if(taskpool.Task.isCanceled()){return undefined;}
    stage='map';
    if(cropW!==sw||cropH!==sh){pixel=await source.createPixelMap({desiredSize:{width:width,height:height},desiredRegion:{x:cropX,y:cropY,size:{width:cropW,height:cropH}},cropAndScaleStrategy:image.CropAndScaleStrategy.CROP_FIRST,desiredPixelFormat:image.PixelMapFormat.RGBA_8888});}
    else{pixel=await source.createPixelMap({desiredSize:{width:width,height:height},desiredPixelFormat:image.PixelMapFormat.RGBA_8888});}
    if(taskpool.Task.isCanceled()){return undefined;}
    stage='transfer';pixel.setTransferDetached(true);const result=pixel;pixel=undefined;return result;
  }catch(e){console.info('R3COVER_FRAME reject='+stage+' code='+((e as BusinessError).code||0)+' width='+sw+' height='+sh+' bytes='+bytes);return undefined;}
  finally{if(pixel){try{await pixel.release();}catch(_){}}if(source){try{await source.release();}catch(_){}}}
}
class FolderFrameRow{
  path:string='';cache:string='';bookId:string='';role:string='';w:number=0;h:number=0;fill:boolean=false;cost:number=0;
  desired:boolean=true;wanted:boolean=true;lastUsed:number=0;running:boolean=false;painted:boolean=false;pixel?:image.PixelMap;
  key:string='';users:Set<(pixel:image.PixelMap|undefined)=>void>=new Set<(pixel:image.PixelMap|undefined)=>void>();
}
class FolderCoverReadiness{total:number=0;ready:number=0;mounted:number=0;mountedDecoded:number=0;mountedUndecoded:number=0;pending:number=0;other:number=0;}
/** Scoped cache for actual decoded pixels, not just thumbnail filenames.
 * Mounted cells borrow a map until they detach; off-window maps are retired. */
export class FolderCoverFrames{
  private rows:Map<string,FolderFrameRow>=new Map<string,FolderFrameRow>();
  private queue:FolderFrameRow[]=[];
  private waiting:FolderFrameRow[]=[];
  private sequence:number=0;
  private paused:boolean=false;
  private bytes:number=0;
  private running:number=0;
  private watchers:Map<string,Set<(pixel:image.PixelMap|undefined)=>void>>=new Map<string,Set<(pixel:image.PixelMap|undefined)=>void>>();
  private paintedWatchers:Map<string,Set<(pixel:image.PixelMap|undefined)=>void>>=new Map<string,Set<(pixel:image.PixelMap|undefined)=>void>>();
  private limit:number;
  constructor(limit:number=FRAME_BYTES){this.limit=limit;}
  private current:()=>boolean=():boolean=>false;
  private key(path:string,fingerprint:string='',role:string=''):string{return path+'\u0000'+fingerprint+'\u0000'+role;}
  observe(path:string,change:(pixel:image.PixelMap|undefined)=>void,fingerprint:string='',role:string=''):()=>void{
    const key=this.key(path,fingerprint,role);let listeners=this.watchers.get(key);
    if(!listeners){listeners=new Set<(pixel:image.PixelMap|undefined)=>void>();this.watchers.set(key,listeners);}
    listeners.add(change);const row=this.rows.get(key);
    // A lease exists only if a ready map was actually handed to this mount.
    // File-mounted images never switch source when speculation completes.
    if(row?.pixel){row.lastUsed=++this.sequence;row.users.add(change);change(row.pixel);console.info('R3FOLDER_PIXELS hit=1');}
    else{change(undefined);if(row){this.retire(row);}}
    return ():void=>{const active=this.watchers.get(key);active?.delete(change);if(active&&!active.size){this.watchers.delete(key);}
      const painted=this.paintedWatchers.get(key);painted?.delete(change);if(painted&&!painted.size){this.paintedWatchers.delete(key);}
      const entry=this.rows.get(key);if(entry){entry.users.delete(change);this.releaseIfIdle(entry);this.admit();}};
  }

  recordPaint(path:string,elapsed:number,hit:boolean,fingerprint:string='',observer?:((pixel:image.PixelMap|undefined)=>void),role:string=''):void{
    const key=this.key(path,fingerprint,role);
    if(observer&&!this.watchers.get(key)?.has(observer)){return;}
    if(observer){
      let painted=this.paintedWatchers.get(key);
      if(!painted){painted=new Set<(pixel:image.PixelMap|undefined)=>void>();this.paintedWatchers.set(key,painted);}
      if(!painted.has(observer)){painted.add(observer);console.info('R3COVER mountedDecodeMs='+Math.max(0,elapsed)+' hit='+(hit?1:0));}
    }
    const row=this.rows.get(key);if(row&&row.desired&&!row.painted){row.painted=true;
      console.info('R3FOLDER_PIXELS decodeMs='+Math.max(0,elapsed)+' hit='+(hit?1:0));
      if(!hit&&!row.users.size){this.retire(row);}}
  }
  private releaseIfIdle(row:FolderFrameRow):void{
    if(row.desired||row.running||row.users.size){return;}
    if(this.rows.get(row.key)===row){this.rows.delete(row.key);}
    const cost=row.cost;row.cost=0;const pixel=row.pixel;row.pixel=undefined;
    if(pixel){setTimeout(()=>{pixel.release().catch(()=>{}).finally(()=>{this.bytes-=cost;this.admit();});},32);}else{this.bytes-=cost;}
  }
  pause():void{
    this.paused=true;
    let ready=0;this.rows.forEach((row:FolderFrameRow)=>{if(row.pixel){ready++;}});
    console.info('R3COVER pause ready='+ready);
    this.current=():boolean=>false;this.queue=[];this.waiting=[];
    // Retain our bounded ready maps during native navigation; only work that
    // has not produced a map is retired. Re-entry reuses these exact frames.
    this.rows.forEach((row:FolderFrameRow)=>{if(!row.pixel){this.retire(row);}});
  }
  clear():void{
    this.paused=false;
    this.current=():boolean=>false;this.queue=[];this.waiting=[];
    this.rows.forEach((row:FolderFrameRow)=>{this.retire(row);});
  }
  invalidateBook(id:string):void{
    this.waiting=this.waiting.filter((row:FolderFrameRow):boolean=>row.bookId!==id);
    this.queue=this.queue.filter((row:FolderFrameRow):boolean=>row.bookId!==id);
    this.rows.forEach((row:FolderFrameRow)=>{if(row.bookId===id){this.retire(row);}});
  }
  private retire(row:FolderFrameRow):void{
    row.desired=false;
    // A mounted Image may still draw its borrowed map, even when its row
    // becomes cached/offscreen. Keep that map until the cell detaches.
    if(row.pixel&&row.users.size){return;}
    row.users=new Set<(pixel:image.PixelMap|undefined)=>void>();this.releaseIfIdle(row);
  }
  prepare(books:Book[],width:number,height:number,active:()=>boolean,recentCount:number=0,recentWidth:number=width,recentHeight:number=height):void{
    if(!active()){this.clear();return;}
    const fullW=Math.max(1,Math.min(512,Math.ceil(width))),fullH=Math.max(1,Math.min(768,Math.ceil(height)));
    const recentW=Math.max(1,Math.min(512,Math.ceil(recentWidth))),recentH=Math.max(1,Math.min(768,Math.ceil(recentHeight)));
    // A 2×2 folder preview needs at most half the physical cell dimensions.
    // Distinct role keys prevent a tiny map from ever serving a full cover.
    const miniW=Math.max(1,Math.min(512,Math.ceil(width/2))),miniH=Math.max(1,Math.min(768,Math.ceil(height/2)));
    const resuming=this.paused;this.paused=false;let reused=0;
    this.current=active;this.waiting=[];this.queue=[];
    const desired:Set<string>=new Set<string>();const candidates:FolderFrameRow[]=[];const keysByPath:Map<string,string>=new Map<string,string>();
    this.rows.forEach((row:FolderFrameRow)=>{row.wanted=false;});
    for(let index=0;index<books.length;index++){
      const parent=books[index];const entries=[parent].concat(parent.folderPreview||[]);
      for(let i=0;i<entries.length;i++){
      const book=entries[i],role=i>0?'mini':index<recentCount?'recent':'';
      const w=role==='mini'?miniW:role==='recent'?recentW:fullW,h=role==='mini'?miniH:role==='recent'?recentH:fullH;
      const path=CoverThumbnails.displayPath(book);
      const key=this.key(path,book.fingerprint||'',role);
      if(!path||!book.cache||!path.startsWith(book.cache+'/')||desired.has(key)||desired.size>=FRAME_MAX){continue;}
      desired.add(key);keysByPath.set(path+'\u0000'+role,key);
      let row=this.rows.get(key);
      if(row&&(row.w!==w||row.h!==h)){if(row.pixel&&row.users.size){row.desired=true;row.wanted=true;row.lastUsed=++this.sequence;reused++;continue;}
        this.retire(row);if(this.rows.get(key)===row){this.rows.delete(key);}row=undefined;}
      if(row&&!row.pixel&&this.watchers.has(key)){this.retire(row);continue;}
      if(row){if(row.pixel){reused++;}row.desired=true;row.wanted=true;row.lastUsed=++this.sequence;if(!row.running&&!row.pixel){candidates.push(row);}continue;}
      // Mounted native Image owns this request unless we already warmed it.
      if(this.watchers.has(key)){continue;}
      row=new FolderFrameRow();row.key=key;row.path=path;row.cache=book.cache;row.bookId=book.id;row.role=role;row.w=w;row.h=h;row.fill=true;row.cost=w*h*4+64*768;
      candidates.push(row);
      }
    }
    // A ready thumbnail remains eligible for immediate reuse when leaving the
    // viewport; only superseded identity/geometry and obsolete work retire now.
    this.rows.forEach((row:FolderFrameRow)=>{
      const rolePath=row.path+'\u0000'+row.role;
      if(!desired.has(row.key)&&(!row.pixel||(keysByPath.has(rolePath)&&keysByPath.get(rolePath)!==row.key))){this.retire(row);}
    });
    this.waiting=candidates;
    if(resuming){console.info('R3COVER resume reused='+reused+' new='+candidates.length);}
    this.admit();
  }
  /** Only wait for already scheduled local thumbnail work, not original
   * archives or a full shelf. Mounted cells already own their image. */
  readiness(books:Book[],recentCount:number=0):FolderCoverReadiness{
    const result=new FolderCoverReadiness(),keys:Set<string>=new Set<string>();
    for(let index=0;index<books.length;index++){
      const book=books[index],entries=[book].concat(book.folderPreview||[]);
      for(let i=0;i<entries.length;i++){
        const entry=entries[i],role=i>0?'mini':index<recentCount?'recent':'';
        const path=CoverThumbnails.displayPath(entry);
        if(!path||!entry.cache||!path.startsWith(entry.cache+'/')){continue;}
        const key=this.key(path,entry.fingerprint||'',role);if(keys.has(key)){continue;}
        keys.add(key);result.total++;
        const mounts=this.watchers.get(key);const painted=this.paintedWatchers.get(key);
        if(mounts){mounts.forEach((observer:(pixel:image.PixelMap|undefined)=>void)=>{if(painted?.has(observer)){result.mountedDecoded++;}else{result.mountedUndecoded++;}});}
        if(this.rows.get(key)?.pixel){result.ready++;}
        else if(this.watchers.has(key)){result.mounted++;}
        else if(this.rows.has(key)||this.waiting.some((row:FolderFrameRow):boolean=>row.key===key)){result.pending++;}
        else{result.other++;}
      }
    }
    return result;
  }
  pendingFor(books:Book[]):number{return this.readiness(books).pending;}
  async waitVisible(books:Book[],active:()=>boolean,maximumMs:number):Promise<number>{
    const begin=Date.now();let pending=this.pendingFor(books);
    while(pending>0&&active()&&Date.now()-begin<maximumMs){
      await new Promise<void>((resolve:()=>void)=>{setTimeout(resolve,Math.min(6,Math.max(1,maximumMs-(Date.now()-begin))));});
      pending=this.pendingFor(books);
    }
    return pending;
  }
  /** Start completion only waits work already admitted to the bounded native
   * cache. Overflow candidates must never hold the first shelf paint. */
  async waitAdmitted(active:()=>boolean,maximumMs:number):Promise<void>{
    const begin=Date.now();
    const pending=():boolean=>this.current()&&Array.from(this.rows.values()).some((row:FolderFrameRow):boolean=>row.wanted&&row.desired&&!row.pixel);
    while(pending()&&active()&&Date.now()-begin<maximumMs){
      await new Promise<void>((resolve:()=>void)=>{setTimeout(resolve,Math.min(6,Math.max(1,maximumMs-(Date.now()-begin))));});
    }
  }
  private admit():void{
    if(!this.current()){return;}
    while(this.waiting.length){
      const row=this.waiting[0];
      if(this.watchers.has(row.key)&&!this.rows.has(row.key)){this.waiting.shift();continue;}
      if(!this.rows.has(row.key)){
        if(this.bytes+row.cost>this.limit||this.rows.size>=FRAME_MAX){
          // Release one least-recently-used idle map; actual native release
          // completes before the budget admits another candidate.
          let oldest:FolderFrameRow|undefined;
          this.rows.forEach((candidate:FolderFrameRow)=>{
            if(!candidate.wanted&&candidate.pixel&&!candidate.users.size&&(!oldest||candidate.lastUsed<oldest.lastUsed)){oldest=candidate;}
          });
          if(oldest){this.retire(oldest);}
          break;
        }
        this.rows.set(row.key,row);this.bytes+=row.cost;
      }
      this.waiting.shift();
      if(row.desired&&!row.running&&!row.pixel){row.lastUsed=++this.sequence;this.queue.push(row);}
    }
    if(this.queue.length){console.info('R3FOLDER_PIXELS queued='+this.queue.length);}
    this.pump();
  }
  private pump():void{
    if(!this.current()){return;}
    while(this.running<2&&this.queue.length){
      const row=this.queue.shift();if(!row||!row.desired||row.running||row.pixel){continue;}
      this.running++;row.running=true;const started=Date.now();
      taskpool.execute(new taskpool.Task(decodeFolderCoverFrame,row.path,row.cache,row.w,row.h,row.fill),taskpool.Priority.HIGH).then((result:Object):void=>{
        const pixel=result as image.PixelMap|undefined;
        if(pixel&&row.desired&&this.current()){
          row.pixel=pixel;row.lastUsed=++this.sequence;console.info('R3FOLDER_PIXELS readyMs='+(Date.now()-started));

        }else if(pixel){pixel.release().catch(()=>{});}
      }).catch((e:BusinessError)=>{console.info('R3COVER_FRAME reject=task code='+(e.code||0)+' targetW='+row.w+' targetH='+row.h);}).finally(()=>{
        this.running--;row.running=false;
        if(!row.pixel){row.desired=false;}
        this.releaseIfIdle(row);this.admit();
      });
    }
  }
}

import { appUiText } from '../service/AppUiText';
import { LengthMetrics } from '@kit.ArkUI';
import { image } from '@kit.ImageKit';
import { common } from '@kit.AbilityKit';
import { ComicImageSave } from '../service/ComicImageSave';
import { Book, ListSource } from '../model/Books';
import { ComicZipEntry } from '../model/ComicZip';
import { fixedPagePositionValid } from '../model/BookFormats';
import { ComicBookOrderEntry, ComicNextDrag, ComicChromeTap, comicWindowContains, comicPageHeight, comicVisibleExtras, comicFirstViewport, COMIC_PREFETCH_SLOTS, COMIC_FIRST_VIEWPORT_WAIT_MS, comicDirectoryWidth, comicDirectoryHeight, COMIC_DIRECTORY_ROW_HEIGHT } from '../model/ComicContinuous';
import { ComicPageTasks } from '../service/ComicPageTasks';
import { AppIcon } from './AppIcon';
import { menuRevealTransition } from './SettingsMotion';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';
import { READER_TOOLBAR_HEIGHT } from '../model/ReaderChromeLayout';
import { READER_OVERLAY_TOUCH, READER_OVERLAY_ACTION_VISUAL, readerTouchInset } from '../model/ReaderOverlayLayout';

/** A global single active decode, including retiring views. Queued work checks
 * its own current generation before entering the TaskPool, not just afterwards. */
class ComicDecodeRequest {
  uri:string='';fingerprint:string='';cacheRoot:string='';directoryStart:number=0;entry:ComicZipEntry=new ComicZipEntry();w:number=0;h:number=0;
  active:()=>boolean=():boolean=>false;
  priority:()=>number=():number=>0;
  resolve:(value:image.PixelMap|undefined)=>void=(_value:image.PixelMap|undefined):void=>{};
  reject:(error:Error)=>void=(_error:Error):void=>{};
}
class ComicVisibleDecodeQueue {
  private static pending:ComicDecodeRequest[]=[];
  private static running:boolean=false;
  private static scheduled:boolean=false;
  static load(uri:string,fingerprint:string,dir:number,entry:ComicZipEntry,w:number,h:number,
    active:()=>boolean,priority:()=>number=():number=>0,cacheRoot:string=''):Promise<image.PixelMap|undefined>{
    const old=ComicVisibleDecodeQueue.pending;ComicVisibleDecodeQueue.pending=[];
    for(const request of old){
      if(request.active()){ComicVisibleDecodeQueue.pending.push(request);}else{request.resolve(undefined);}
    }
    return new Promise<image.PixelMap|undefined>((resolve,reject)=>{
      const request=new ComicDecodeRequest();request.uri=uri;request.fingerprint=fingerprint;request.directoryStart=dir;
      request.entry=entry;request.cacheRoot=cacheRoot;request.w=w;request.h=h;request.active=active;request.priority=priority;request.resolve=resolve;request.reject=(e:Error)=>reject(e);
      ComicVisibleDecodeQueue.pending.push(request);ComicVisibleDecodeQueue.schedule();
    });
  }
  private static schedule():void{
    if(ComicVisibleDecodeQueue.running||ComicVisibleDecodeQueue.scheduled)return;
    ComicVisibleDecodeQueue.scheduled=true;
    // Coalesce cells mounted in the same layout turn; the resume/visible cell
    // must win over speculative neighbors, independently of creation order.
    Promise.resolve().then(()=>{
      ComicVisibleDecodeQueue.scheduled=false;return ComicVisibleDecodeQueue.pump();
    }).catch(()=>{});
  }
  private static async pump():Promise<void>{
    if(ComicVisibleDecodeQueue.running)return;ComicVisibleDecodeQueue.running=true;
    try{
      while(ComicVisibleDecodeQueue.pending.length){
        // The current viewport may change while a native decode is running.
        // Re-evaluate bounded pending priorities on every dispatch.
        const pending=ComicVisibleDecodeQueue.pending;
        let winner=0;
        for(let i=1;i<pending.length;i++){
          if(pending[i].priority()<pending[winner].priority()){winner=i;}
        }
        const request=pending.splice(winner,1)[0];if(!request)break;
        if(!request.active()){request.resolve(undefined);continue;}
        try{
          const pixels=await ComicPageTasks.load(request.uri,request.fingerprint,request.directoryStart,request.entry,request.w,request.h,request.cacheRoot,request.active);
          if(!request.active()){await pixels.release();request.resolve(undefined);}else{request.resolve(pixels);}
        }catch(e){if(!request.active()){request.resolve(undefined);}else{request.reject(e as Error);}}
      }
    }finally{ComicVisibleDecodeQueue.running=false;}
  }
}
class ComicAspectCache {
  private ratios:Map<number,number>=new Map();
  get(index:number):number{return this.ratios.get(index)||0;}
  set(index:number,ratio:number):void{if(Number.isFinite(ratio)&&ratio>0){this.ratios.set(index,ratio);}}
}

/** Two speculative maps in the bounded page window, independent of ArkUI's
 * idle-time LazyForEach mounting. Ownership transfers exactly once to a cell. */
class ComicWarmPage {
  index:number=-1; width:number=0; height:number=0;
  claimed:boolean=false; retired:boolean=false;
  consumer?:()=>boolean;
  value?:image.PixelMap;
  promise:Promise<image.PixelMap|undefined>=Promise.resolve(undefined);
  matches(index:number,w:number,h:number):boolean{return this.index===index&&this.width===w&&this.height===h;}
}
class ComicAdjacentPrefetch {
  private slots:Map<string,ComicWarmPage>=new Map<string,ComicWarmPage>();
  private pending:Map<string,number>=new Map<string,number>();
  private key(index:number,w:number,h:number):string{return index+':'+w+':'+h;}
  busy(index:number,w:number,h:number):boolean{return this.pending.has(this.key(index,w,h));}
  finish(index:number,w:number,h:number):void{const key=this.key(index,w,h),count=this.pending.get(key)||0;
    if(count<=1){this.pending.delete(key);}else{this.pending.set(key,count-1);}}
  private retire(slot:ComicWarmPage):void{
    slot.retired=true;const value=slot.value;slot.value=undefined;if(value){value.release().catch(()=>{});}
  }
  retain(indices:number[],w:number,h:number):void{
    this.slots.forEach((slot:ComicWarmPage,key:string):void=>{
      if(slot.width!==w||slot.height!==h||!indices.includes(slot.index)){this.slots.delete(key);this.retire(slot);}
    });
  }
  clear():void{this.slots.forEach((slot:ComicWarmPage):void=>this.retire(slot));this.slots.clear();}
  warm(index:number,w:number,h:number,current:()=>boolean,
    load:(active:()=>boolean)=>Promise<image.PixelMap|undefined>):void{
    const key=this.key(index,w,h);if(this.slots.has(key)||this.busy(index,w,h)||!current())return;
    if(this.slots.size>=COMIC_PREFETCH_SLOTS){const oldest=this.slots.keys().next();if(!oldest.done){
      const stale=this.slots.get(oldest.value);this.slots.delete(oldest.value);if(stale){this.retire(stale);}
    }}
    const slot=new ComicWarmPage();slot.index=index;slot.width=w;slot.height=h;this.slots.set(key,slot);
    const started=Date.now();console.info('R3COMIC_PREFETCH queued=1');
    const active=():boolean=>!slot.retired&&(slot.claimed?(slot.consumer?.()??false):current());
    slot.promise=load(active).then(async(value:image.PixelMap|undefined):Promise<image.PixelMap|undefined>=>{
      if(!value)return undefined;
      if(!active()){await value.release();return undefined;}
      if(!slot.claimed){slot.value=value;}
      console.info('R3COMIC_PREFETCH readyMs='+(Date.now()-started));return value;
    }).catch(():image.PixelMap|undefined=>undefined);
  }
  async take(index:number,w:number,h:number,active:()=>boolean,
    load:(valid:()=>boolean)=>Promise<image.PixelMap|undefined>):Promise<image.PixelMap|undefined>{
    const key=this.key(index,w,h);this.pending.set(key,(this.pending.get(key)||0)+1);
    const slot=this.slots.get(key);
    if(slot?.matches(index,w,h)){
        this.slots.delete(key);slot.claimed=true;slot.consumer=active;slot.value=undefined;
        const ready=await slot.promise;
      if(ready){console.info('R3COMIC_PREFETCH hit=1');return ready;}
    }
    if(!active())return undefined;
    return await load(active);
  }
}

// The archive index already contains the pages. A virtual identity list needs
// only its count; allocating/copying one numeric row per page delays mount.
class ComicPageIndexSource implements IDataSource {
  private count:number=0;
  private listeners:DataChangeListener[]=[];
  configure(count:number):void{
    this.count=count;
    this.listeners.forEach((listener:DataChangeListener):void=>listener.onDataReloaded());
  }
  totalCount():number{return this.count;}
  getData(index:number):number{return index;}
  registerDataChangeListener(listener:DataChangeListener):void{this.listeners.push(listener);}
  unregisterDataChangeListener(listener:DataChangeListener):void{this.listeners=this.listeners.filter((item:DataChangeListener):boolean=>item!==listener);}
}

/** A page cell owns only its visible PixelMap, never the original file or
 * decoded bytes for the whole comic. Off-window and stale results are released. */
@Component
struct ComicScrollPage {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @Prop uri:string='';
  @Prop fingerprint:string='';
  @Prop cacheRoot:string='';
  @Prop directoryStart:number=0;
  @Prop entry:ComicZipEntry=new ComicZipEntry();
  @Prop index:number=0;
  @Prop @Watch('refresh') decodeActive:boolean=false;
  @Prop @Watch('refresh') workActive:boolean=true;
  @Prop @Watch('refresh') viewportWidth:number=0;
  @Prop @Watch('refresh') viewportHeight:number=0;
  @Prop zoom:number=1;
  @Prop zoomOffset:number=0;
  @Prop pageWidth:number=0;
  @Prop pageHeight:number=0;
  aspects:ComicAspectCache=new ComicAspectCache();
  prefetch:ComicAdjacentPrefetch=new ComicAdjacentPrefetch();
  stillCurrent:()=>boolean=():boolean=>true;
  decodePriority:()=>number=():number=>0;
  onReady:(index:number)=>void=(_:number):void=>{};
  onFailed:(index:number)=>void=(_:number):void=>{};
  onRetired:(index:number)=>void=(_:number):void=>{};
  onSave:(index:number,toGallery:boolean)=>void=(_:number,_toGallery:boolean):void=>{};
  onSaveMenu:(shown:boolean)=>void=(_:boolean):void=>{};
  @Builder private imageSaveMenu(){
    Menu(){
      MenuItem({content:'保存到图库'}).id('comicSaveOriginalImage').onClick(()=>this.onSave(this.index,true))
      MenuItem({content:'保存到文件'}).id('comicSaveImageFile').onClick(()=>this.onSave(this.index,false))
    }
  }
  @State pixels:image.PixelMap|undefined=undefined;
  @State ratio:number=0;
  @State failed:boolean=false;
  private mounted:boolean=false;
  private serial:number=0;
  private pending:boolean=false;
  private retired:image.PixelMap[]=[];
  private loadedWidth:number=0;
  private loadedHeight:number=0;
  aboutToAppear():void{this.mounted=true;this.ratio=this.aspects.get(this.index);this.refresh();}
  aboutToDisappear():void{
    this.mounted=false;this.serial++;
    const old=this.pixels;this.pixels=undefined;if(old){old.release().catch(()=>{});}
    this.retired.forEach((p:image.PixelMap)=>p.release().catch(()=>{}));this.retired=[];
    this.onRetired(this.index);
  }
  private retire():void{
    const old=this.pixels;this.pixels=undefined;
    if(old){this.retired.push(old);setTimeout(()=>{const at=this.retired.indexOf(old);if(at>=0){this.retired.splice(at,1);old.release().catch(()=>{});}},32);}
    this.onRetired(this.index);
  }
  private refresh():void{
    if(!this.mounted)return;
    // A disappearing/hidden native destination retains its currently painted pixels.
    // Invalidate work immediately, but release the visible lease only on detach.
    if(!this.workActive||!this.stillCurrent()){this.serial++;return;}
    if(!this.decodeActive||this.viewportWidth<1||this.viewportHeight<1){
      this.serial++;this.retire();return;
    }
    if(this.pixels&&this.loadedWidth===this.viewportWidth&&this.loadedHeight===this.viewportHeight)return;
    this.serial++;this.failed=false;this.pump();
  }
  private async pump():Promise<void>{
    if(!this.mounted||!this.workActive||!this.stillCurrent()||!this.decodeActive||this.pending||this.viewportWidth<1||this.viewportHeight<1)return;
    const token=this.serial,w=this.viewportWidth,h=this.viewportHeight;this.pending=true;
    const active=():boolean=>this.mounted&&this.workActive&&this.stillCurrent()&&this.decodeActive&&this.serial===token;
    let loaded:image.PixelMap|undefined;
    try{
      const width=Math.min(this.zoom>1?2048:1440,Math.ceil(this.getUIContext().vp2px(w)));
      const height=Math.min(4096,Math.ceil(this.getUIContext().vp2px(h)*1.5));
      loaded=await this.prefetch.take(this.index,w,h,active,(valid:()=>boolean)=>ComicVisibleDecodeQueue.load(
        this.uri,this.fingerprint,this.directoryStart,this.entry,width,height,valid,this.decodePriority,this.cacheRoot));
      if(!loaded)return;
      const info=await loaded.getImageInfo();
      if(!active()){await loaded.release();loaded=undefined;return;}
      const ratio=info.size.height/Math.max(1,info.size.width);
      this.aspects.set(this.index,ratio);this.ratio=ratio;
      this.retire();this.pixels=loaded;loaded=undefined;
      this.loadedWidth=w;this.loadedHeight=h;this.failed=false;this.onReady(this.index);
    }catch(_){
      if(loaded){await loaded.release();}
      if(active()&&!this.pixels){this.failed=true;this.onFailed(this.index);}
    }finally{this.prefetch.finish(this.index,w,h);this.pending=false;if(this.mounted&&this.workActive&&this.stillCurrent()&&this.decodeActive&&this.serial!==token){this.pump();}}
  }
  build(){
    Stack(){
      if(this.pixels){Image(this.pixels).width('100%').height(comicPageHeight(this.pageWidth*this.zoom,this.pageHeight*this.zoom,this.ratio)/this.zoom)
        .objectFit(ImageFit.Contain).draggable(false).position({x:-this.zoomOffset,y:0})
        .scale({x:this.zoom,y:this.zoom,centerX:0,centerY:0})
        .bindContextMenu(this.imageSaveMenu(),ResponseType.LongPress,{onAppear:()=>this.onSaveMenu(true),onDisappear:()=>this.onSaveMenu(false)})}
      else if(this.failed){
        Column({space:8}){
          Text(appUiText('此页无法读取', this.appUiLanguage)).fontSize(14).fontColor('#EEEEEE')
          Button(appUiText('重试', this.appUiLanguage)).onClick(()=>this.refresh())
        }.padding(10)
      }else if(this.decodeActive){LoadingProgress().width(24).height(24).color('#EEEEEE')}
    }.width('100%').height(comicPageHeight(this.pageWidth*this.zoom,this.pageHeight*this.zoom,this.ratio)).clip(true).backgroundColor('#111111')
  }
}

@Component
export struct ComicFixedPageView {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @Prop book:Book=new Book();
  @Prop initialPage:number=0;
  @StorageProp('appUiResolvedThemeKey') appUiThemeKey:string=APP_UI_THEME_KEY;
  @Prop topInset:number=0;
  @Prop bottomInset:number=0;
  onViewportSettled:()=>void=():void=>{};
  onPointerActivity:(active:boolean)=>void=(_:boolean):void=>{};
  onChromeChanged:(shown:boolean)=>void=(_:boolean):void=>{};
  @Prop nextTitle:string='';
  @Prop @Watch('onDirectoryEntries') directoryEntries:ComicBookOrderEntry[]=[];
  @Prop directoryAvailable:boolean=false;
  @Prop @Watch('onDirectoryVisibility') directoryOpen:boolean=false;
  onDirectoryOpen:(open:boolean)=>void=(_:boolean):void=>{};
  onOpenDirectory:(target:string)=>Promise<boolean>=async(_:string):Promise<boolean>=>false;
  @Prop previousAvailable:boolean=false;
  @Prop nextAvailable:boolean=false;
  @Prop navigationBusy:boolean=false;
  @Prop @Watch('onHostState') hostActive:boolean=true;
  onPageChanged:(page:number)=>void=(_:number):void=>{};
  onExit:()=>void=():void=>{};
  onError:(message:string)=>void=(_:string):void=>{};
  onOpenAdjacent:(direction:number)=>Promise<boolean>=async(_:number):Promise<boolean>=>false;
  onOpenNext:()=>Promise<boolean>=async():Promise<boolean>=>false;
  stillCurrent:()=>boolean=():boolean=>true;
  @State page:number=0;
  @State center:number=0;
  @State firstPageSettled:boolean=false;
  @State firstViewportReady:boolean=false;
  @State startupPages:number[]=[];
  @State startupRetained:number[]=[];
  @State visibleExtras:number[]=[];
  @State chrome:boolean=false;
  @State seek:number=0;
  @State layoutWidth:number=0;
  @State layoutHeight:number=720;
  @State zoom:number=1;
  @State zoomOffset:number=0;
  private zoomPanStart:number=0;
  private zoomTimer:number=-1;
  @State reveal:number=0;
  @State dragArmed:boolean=false;
  @State switching:boolean=false;
  private source:ComicPageIndexSource=new ComicPageIndexSource();
  private directorySource:ListSource<ComicBookOrderEntry>=new ListSource<ComicBookOrderEntry>();
  private directoryScroller:Scroller=new Scroller();
  private directoryLocateTimer:number=-1;
  private scroller:Scroller=new Scroller();
  private aspects:ComicAspectCache=new ComicAspectCache();
  private prefetch:ComicAdjacentPrefetch=new ComicAdjacentPrefetch();
  private scrollDirection:number=1;
  private loaded:Set<number>=new Set<number>();
  private failedPages:Set<number>=new Set<number>();
  private startupAnchor:number=0;
  private startupTimer:number=-1;
  private drag:ComicNextDrag=new ComicNextDrag();
  private chromeTap:ComicChromeTap=new ComicChromeTap();
  private tv():AppThemeTokens{return appThemeFor(this.appUiThemeKey);}
  private visibleStart:number=-1;
  private visibleEnd:number=-1;
  private lastNativeEnd:boolean=false;
  private lastGeometryEnd:boolean=false;
  private fingerId:number=-1;
  private fingerX:number=0;
  private fingerY:number=0;
  private timer:number=-1;
  private alive:boolean=false;
  private mountedList:boolean=false;
  private seeking:boolean=false;
  aboutToAppear():void{
    this.alive=true;this.openedAt=Date.now();this.firstReadyAt=0;this.firstVisibleReady=false;this.firstPageSettled=false;this.firstViewportReady=false;this.startupRetained=[];this.failedPages.clear();
    this.center=fixedPagePositionValid(this.initialPage,this.book.chapters.length,0,0)?this.initialPage:0;
    this.page=this.center;this.seek=this.center;this.startupAnchor=this.center;this.startupPages=[this.center];
    this.directorySource.replace(this.directoryEntries);
    this.source.configure(this.book.chapters.length);
  }
  aboutToDisappear():void{this.alive=false;this.cancelZoomAnchor();this.mountedList=false;this.prefetch.clear();this.cancelStartupTimer();this.cancelDirectoryLocate();this.chromeTap.cancel();this.cancelDrag();this.onPointerActivity(false);this.loaded.clear();this.failedPages.clear();}
  private onHostState():void{if(!this.hostActive){this.imageMenuOpen=false;this.cancelZoomAnchor();this.prefetch.clear();this.cancelStartupTimer();this.cancelDirectoryLocate();this.onDirectoryOpen(false);this.chromeTap.cancel();this.cancelDrag();this.onPointerActivity(false);}else{this.refreshStartup();this.warmAdjacent();}}
  private onDirectoryEntries():void{
    this.directorySource.replace(this.directoryEntries);
  }
  private cancelDirectoryLocate():void{
    if(this.directoryLocateTimer>=0){clearTimeout(this.directoryLocateTimer);this.directoryLocateTimer=-1;}
  }
  private directoryIndex():number{
    const index=this.directoryEntries.findIndex((row:ComicBookOrderEntry):boolean=>row.id===this.book.id);
    return Math.max(0,index);
  }
  private locateDirectory():void{
    this.cancelDirectoryLocate();
    if(!this.alive||!this.directoryOpen)return;
    const index=this.directoryIndex();
    // Native popup builder lifecycle is not linked to visibility. Re-centre
    // the currently read row after the popup reports actual visible state.
    this.directoryLocateTimer=setTimeout(()=>{
      this.directoryLocateTimer=-1;
      if(!this.alive||!this.directoryOpen)return;
      try{this.directoryScroller.scrollToIndex(index,false,ScrollAlign.CENTER);}catch(_){}
    },32);
  }
  private onDirectoryVisibility():void{
    if(this.directoryOpen){this.chromeTap.cancel();this.cancelDrag();this.onPointerActivity(false);this.locateDirectory();}
    else{this.cancelDirectoryLocate();}
  }
  private selectDirectory(row:ComicBookOrderEntry):void{
    if(!this.directoryOpen||this.navigationBusy||!this.stillCurrent())return;
    this.onOpenDirectory(row.id);
  }
  @Builder directoryPopup(){
    Column(){
      List({scroller:this.directoryScroller,initialIndex:this.directoryIndex(),space:2}){
        LazyForEach(this.directorySource,(row:ComicBookOrderEntry)=>{
          ListItem(){
            Row(){
              Text(row.title).fontSize(14).fontColor(row.id===this.book.id?this.tv().accent:this.tv().text)
                .fontWeight(row.id===this.book.id?FontWeight.Medium:FontWeight.Normal)
                .layoutWeight(1).maxLines(2).textOverflow({overflow:TextOverflow.Ellipsis})
            }.id('comicDirectoryItem_'+row.id).width('100%').height(COMIC_DIRECTORY_ROW_HEIGHT)
              .padding({left:12,right:12}).borderRadius(10)
              .backgroundColor(row.id===this.book.id?this.tv().accentSoft:Color.Transparent)
              .accessibilitySelected(row.id===this.book.id).accessibilityText(row.title)
              .onClick(()=>this.selectDirectory(row))
          }
        },(row:ComicBookOrderEntry):string=>row.id)
      }.id('comicDirectoryList').width('100%')
        .height(comicDirectoryHeight(this.directoryEntries.length,this.layoutHeight,this.topInset,this.bottomInset))
        .cachedCount(2).scrollBar(BarState.Auto).edgeEffect(EdgeEffect.Spring)
        .onAppear(()=>this.locateDirectory())
    }.id('comicDirectoryPanel').width(comicDirectoryWidth(this.layoutWidth)).padding(6)
  }
  private pageWindow(index:number):boolean{
    return (!this.firstViewportReady?this.startupPages.includes(index):(comicWindowContains(index,this.center,this.book.chapters.length)||this.visibleExtras.includes(index)||this.startupRetained.includes(index)));
  }
  private refreshVisibleExtras():void{
    const rows=comicVisibleExtras(this.visibleStart,this.visibleEnd,this.center,this.book.chapters.length,
      this.layoutWidth*this.zoom,this.layoutHeight,(index:number):number=>this.aspects.get(index));
    if(rows.length!==this.visibleExtras.length||rows.some((index:number,i:number):boolean=>index!==this.visibleExtras[i])){
      this.visibleExtras=rows;
    }
  }
  private cancelStartupTimer():void{if(this.startupTimer>=0){clearTimeout(this.startupTimer);this.startupTimer=-1;}}
  private finishStartup(reason:string='ready'):void{
    this.cancelStartupTimer();if(this.firstViewportReady)return;
    const plan=comicFirstViewport(this.startupAnchor,this.book.chapters.length,this.layoutWidth,this.layoutHeight,(index:number):number=>this.aspects.get(index));
    this.startupRetained=plan.required.filter((index:number):boolean=>!comicWindowContains(index,this.center,this.book.chapters.length));
    this.firstViewportReady=true;
    const ready=plan.required.filter((index:number):boolean=>this.loaded.has(index)).length,now=Date.now();
    console.info('R3COMIC_FIRST viewportReadyMs='+(now-this.openedAt)+' required='+plan.required.length+' ready='+ready+
      ' gateMs='+(this.firstReadyAt>0?now-this.firstReadyAt:0)+' reason='+reason);
  }
  private refreshStartup():void{
    if(this.firstViewportReady||!this.alive||!this.hostActive||this.layoutWidth<=0||this.layoutHeight<=0)return;
    const plan=comicFirstViewport(this.startupAnchor,this.book.chapters.length,this.layoutWidth,this.layoutHeight,(index:number):number=>this.aspects.get(index));
    if(plan.pages.length!==this.startupPages.length||plan.pages.some((index:number,i:number):boolean=>index!==this.startupPages[i])){this.startupPages=plan.pages;}
    if(plan.required.length&&plan.required.every((index:number):boolean=>this.loaded.has(index)||this.failedPages.has(index))){this.finishStartup();return;}
    // Wait only for actual visible rows, not invisible lookahead or an
    // arbitrarily long sequence of tiny strips. The first decoded row is
    // never held longer than this bounded reveal window.
    if(this.firstPageSettled&&this.startupTimer<0){this.startupTimer=setTimeout(()=>{this.startupTimer=-1;if(this.alive&&this.hostActive){this.finishStartup('timeout');this.warmAdjacent();}},COMIC_FIRST_VIEWPORT_WAIT_MS);}
  }
  private pageDecodePriority(index:number):number{
    if(!this.firstViewportReady){return this.startupPages.indexOf(index)>=0?this.startupPages.indexOf(index):2000;}
    if(index===this.center)return 0;
    const ahead=(index-this.center)*this.scrollDirection>0;
    return Math.abs(index-this.center)*2+(ahead?0:1)+(index>=this.visibleStart&&index<=this.visibleEnd?0:1000);
  }
  private warmAdjacent():void{
    if(!this.alive||!this.hostActive||!this.stillCurrent()||this.layoutWidth<1||this.layoutHeight<1){this.prefetch.clear();return;}
    const w=this.layoutWidth,h=this.layoutHeight;
    const candidates=!this.firstViewportReady?this.startupPages.slice():
      [this.center,this.center+this.scrollDirection,this.center-this.scrollDirection,this.center+2*this.scrollDirection,this.center-2*this.scrollDirection].concat(this.visibleExtras,this.startupRetained);
    const targets:number[]=candidates.filter((index:number,position:number):boolean=>candidates.indexOf(index)===position&&this.pageWindow(index)&&index>=0&&index<this.book.chapters.length&&
      !this.loaded.has(index)&&!this.failedPages.has(index)&&!(this.zoom>1&&index===this.center)&&!this.prefetch.busy(index,w,h))
      .sort((a:number,b:number):number=>this.pageDecodePriority(a)-this.pageDecodePriority(b)).slice(0,COMIC_PREFETCH_SLOTS);
    this.prefetch.retain(targets,w,h);
    const width=Math.min(1440,Math.ceil(this.getUIContext().vp2px(w))),height=Math.min(4096,Math.ceil(this.getUIContext().vp2px(h)*1.5));
    for(const index of targets){
      const entry=this.book.chapters[index].comicEntry;if(!entry)continue;
      const active=():boolean=>this.alive&&this.hostActive&&this.stillCurrent()&&this.layoutWidth===w&&this.layoutHeight===h&&!(this.zoom>1&&index===this.center)&&this.pageWindow(index)&&!this.loaded.has(index);
      this.prefetch.warm(index,w,h,active,(valid:()=>boolean)=>ComicVisibleDecodeQueue.load(this.book.uri,
        this.book.fingerprint,this.book.comicDirectoryStart,entry,width,height,valid,()=>this.pageDecodePriority(index),this.book.cache));
    }
  }
  private openedAt:number=0;
  private firstReadyAt:number=0;
  private firstVisibleReady:boolean=false;
  private ready(index:number):void{
    if(!this.alive||!this.hostActive||!this.stillCurrent())return;this.loaded.add(index);this.failedPages.delete(index);
    if(index===this.center){
      this.firstPageSettled=true;
      if(!this.firstVisibleReady){this.firstVisibleReady=true;this.firstReadyAt=Date.now();console.info('R3COMIC_FIRST decodeVisibleMs='+(this.firstReadyAt-this.openedAt));}
      this.publish(index);
    }
    this.refreshStartup();this.refreshVisibleExtras();this.warmAdjacent();this.onViewportSettled();
  }
  private failed(index:number):void{
    if(!this.alive||!this.hostActive||!this.stillCurrent())return;
    this.loaded.delete(index);this.failedPages.add(index);
    if(index===this.center){this.firstPageSettled=true;this.finishStartup('failed');this.onError('此页图片无法读取');}
    this.refreshStartup();this.warmAdjacent();
  }
  private publish(index:number):void{
    if(!this.alive||!this.stillCurrent()||!this.hostActive||!this.loaded.has(index))return;
    this.page=index;if(!this.seeking){this.seek=index;}this.onPageChanged(index);
  }
  private onRange(start:number,end:number,center:number):void{
    if(!this.alive||!this.hostActive||!this.stillCurrent()||center<0||center>=this.book.chapters.length)return;
    this.visibleStart=start;this.visibleEnd=end;
    if(!this.firstViewportReady){this.refreshStartup();this.warmAdjacent();return;}
    if(center!==this.center){this.scrollDirection=center>this.center?1:-1;}
    this.center=center;this.refreshVisibleExtras();this.startupRetained=[];
    this.failedPages.forEach((index:number):void=>{if(!this.pageWindow(index)){this.failedPages.delete(index);}});this.warmAdjacent();
    if(this.loaded.has(center)){this.publish(center);}
  }
  private seekPage(index:number):void{
    if(!this.mountedList||!fixedPagePositionValid(index,this.book.chapters.length,0,0))return;
    this.cancelZoomAnchor();this.finishStartup('seek');this.startupRetained=[];this.cancelDrag();this.prefetch.clear();this.failedPages.clear();this.scrollDirection=index>=this.center?1:-1;this.center=index;this.seek=index;this.visibleStart=index;this.visibleEnd=index;this.refreshVisibleExtras();
    this.scroller.scrollToIndex(index,false,ScrollAlign.START);
  }
  private atEnd():boolean{
    this.lastNativeEnd=false;this.lastGeometryEnd=false;
    const last=this.book.chapters.length-1;
    if(!this.mountedList||!this.loaded.has(last))return false;
    try{
      this.lastNativeEnd=this.scroller.isAtEnd();
      if(this.lastNativeEnd)return true;
      // Lazy list rounding can miss the native boundary by a physical pixel.
      // Require an actual currently visible last item and its bottom edge,
      // not merely the displayed page ordinal or an old reach-end callback.
      if(this.visibleEnd!==last||this.layoutHeight<=0)return false;
      const rect=this.scroller.getItemRect(last);
      const bottom=rect.y+rect.height;
      this.lastGeometryEnd=Number.isFinite(bottom)&&rect.width>0&&rect.height>0&&bottom>0&&
        Math.abs(bottom-this.layoutHeight)<=2;
      return this.lastGeometryEnd;
    }catch(_){return false;}
  }
  private eligible():boolean{return this.alive&&this.stillCurrent()&&this.hostActive&&!this.switching&&!this.navigationBusy&&!this.directoryOpen&&this.zoom<=1&&!!this.nextTitle;}
  private showProgress(value:number):void{
    const before=this.dragArmed?2:this.reveal>0?1:0;
    this.reveal=value;this.dragArmed=this.drag.armed();
    const after=this.dragArmed?2:this.reveal>0?1:0;
    if(before!==after){console.info('JYCOMIC_END phase='+after+' native='+this.lastNativeEnd+' geometry='+this.lastGeometryEnd);}
  }
  /** The content List itself owns the existing official click recognizer.
   * Entire viewport is a tap target; no position-relative row/column checks. */
  private toggleListChrome(event:GestureEvent):void{
    const touch=event.source===SourceType.TouchScreen;
    if(touch&&!this.chromeTap.consume(Date.now()))return;
    if(!this.alive||!this.mountedList||!this.stillCurrent()||!this.hostActive||this.switching||
      this.navigationBusy||this.directoryOpen||this.imageMenuOpen||this.dragArmed||this.reveal!==0||this.seeking)return;
    this.getUIContext().animateTo({duration:150,curve:Curve.EaseOut},()=>{this.chrome=!this.chrome;this.onChromeChanged(this.chrome);});
  }
  private imageMenuOpen:boolean=false;
  private imageSaving:boolean=false;
  private imageMenuChanged(shown:boolean):void{
    this.imageMenuOpen=shown;this.chromeTap.cancel();if(shown){this.cancelDrag();this.onPointerActivity(false);}
  }
  private async saveOriginalImage(index:number,toGallery:boolean):Promise<void>{
    if(this.imageSaving||!this.alive||!this.hostActive||!this.stillCurrent()||index<0||index>=this.book.chapters.length){return;}
    const book=this.book,entry=book.chapters[index].comicEntry;if(!entry){return;}
    this.imageSaving=true;this.chromeTap.cancel();this.cancelDrag();
    const active=():boolean=>this.alive&&this.stillCurrent()&&this.book.id===book.id;
    try{
      const ctx=this.getUIContext().getHostContext() as common.UIAbilityContext;
      const saved=await ComicImageSave.save(ctx,book.uri,book.fingerprint,book.comicDirectoryStart,entry,book.cache,index,active,()=>this.hostActive,toGallery);
      if(saved&&active()){this.getUIContext().getPromptAction().showToast({message:toGallery?'图片已保存到图库':'图片已保存'});}
    }catch(_){if(active()){this.getUIContext().getPromptAction().showToast({message:appUiText('图片保存失败，请重试', this.appUiLanguage)});}}
    finally{this.imageSaving=false;}
  }
  private cancelZoomAnchor():void{if(this.zoomTimer>=0){clearTimeout(this.zoomTimer);this.zoomTimer=-1;}}
  private zoomAt(event:GestureEvent):void{
    if(event.source===SourceType.TouchScreen&&!this.chromeTap.consume(Date.now()))return;
    if(!this.alive||!this.mountedList||!this.stillCurrent()||!this.hostActive||this.switching||
      this.navigationBusy||this.directoryOpen||this.imageMenuOpen||this.dragArmed||this.reveal!==0||this.seeking||this.layoutWidth<=0)return;
    const finger=event.fingerList[0];if(!finger)return;
    const x=Math.max(0,Math.min(this.layoutWidth,finger.localX)),y=Math.max(0,Math.min(this.layoutHeight,finger.localY));
    if(!Number.isFinite(x)||!Number.isFinite(y))return;
    const before=this.zoom,next=before>1?1:2;
    let anchor=this.center,offset=0;
    // Only currently laid-out rows are examined; no full-book offset scan.
    for(let i=Math.max(0,this.visibleStart);i<=this.visibleEnd;i++){
      try{const rect=this.scroller.getItemRect(i);
        if(rect.height>0&&y>=rect.y&&y<=rect.y+rect.height){anchor=i;offset=(y-rect.y)*next/before-y;break;}
      }catch(_){}
    }
    this.cancelDrag();this.cancelZoomAnchor();this.finishStartup('zoom');this.prefetch.clear();
    this.zoomOffset=Math.max(0,Math.min(this.layoutWidth*(next-1),(this.zoomOffset+x)*next/before-x));
    this.zoom=next;this.refreshVisibleExtras();
    // Wait for the native list to apply new item heights before anchoring.
    this.zoomTimer=setTimeout(()=>{
      this.zoomTimer=-1;if(!this.alive||!this.hostActive||!this.stillCurrent()||!this.mountedList||this.zoom!==next)return;
      try{this.scroller.scrollToIndex(anchor,false,ScrollAlign.START,{extraOffset:LengthMetrics.vp(offset)});}catch(_){}
      this.warmAdjacent();
    },32);
  }
  private observeChromeTap(event:TouchEvent):void{
    if(event.type===TouchType.Cancel||event.touches.length>1){this.chromeTap.cancel();return;}
    if(event.type===TouchType.Down){
      if(event.touches.length!==1){this.chromeTap.cancel();return;}
      const point=event.touches[0];this.chromeTap.begin(point.id,point.windowX,point.windowY,Date.now());return;
    }
    if(event.type!==TouchType.Move&&event.type!==TouchType.Up)return;
    const id=this.chromeTap.id();
    if(id<0)return;
    const point=event.changedTouches.find((value:TouchObject):boolean=>value.id===id);
    if(!point){this.chromeTap.cancel();return;}
    this.chromeTap.observe(point.id,point.windowX,point.windowY);
    if(event.type===TouchType.Up){this.chromeTap.finish(Date.now());}
  }
  /** Raw touch observation shares List's built-in scrolling without competing
   * with its vertical Pan recognizer. Use window-relative vp, stable across rows. */
  private async onListTouch(event:TouchEvent):Promise<void>{
    if(this.imageMenuOpen){this.chromeTap.cancel();this.cancelDrag();return;}
    this.observeChromeTap(event);
    if(event.type===TouchType.Down){this.cancelZoomAnchor();this.onPointerActivity(true);if(!this.firstViewportReady){this.finishStartup('touch');this.warmAdjacent();}}
    else if(event.type===TouchType.Up||event.type===TouchType.Cancel){this.onPointerActivity(false);}
    if(this.switching)return;
    if(event.type===TouchType.Cancel||event.touches.length>1){
      if(this.fingerId>=0){console.info('JYCOMIC_END cancelled='+String(event.type===TouchType.Cancel));}
      this.cancelDrag();return;
    }
    if(event.type===TouchType.Down){
      this.cancelDrag();
      const allowed=this.eligible(),edge=this.atEnd();
      console.info('JYCOMIC_END down allowed='+allowed+' edge='+edge+' decoded='+this.loaded.has(this.book.chapters.length-1)+
        ' native='+this.lastNativeEnd+' geometry='+this.lastGeometryEnd);
      if(!allowed||event.touches.length!==1)return;
      const point=event.touches[0];
      if(!Number.isFinite(point.windowX)||!Number.isFinite(point.windowY))return;
      this.fingerId=point.id;this.fingerX=point.windowX;this.fingerY=point.windowY;
      this.drag.begin(point.windowY,edge,true);
      this.timer=setInterval(()=>{this.showProgress(this.drag.tick(this.atEnd(),this.eligible(),Date.now()));},40);
      return;
    }
    if(this.fingerId<0)return;
    const point=event.changedTouches.find((value:TouchObject):boolean=>value.id===this.fingerId);
    if(!point||!Number.isFinite(point.windowX)||!Number.isFinite(point.windowY)){
      console.info('JYCOMIC_END cancelled=pointer');this.cancelDrag();return;
    }
    const horizontal=Math.abs(point.windowX-this.fingerX),vertical=Math.abs(point.windowY-this.fingerY);
    if(horizontal>24&&horizontal>vertical){console.info('JYCOMIC_END cancelled=sideways');this.cancelDrag();return;}
    if(event.type===TouchType.Move){
      this.showProgress(this.drag.update(point.windowY,this.atEnd(),this.eligible(),Date.now(),point.windowX));return;
    }
    if(event.type===TouchType.Up){await this.finishDrag(point.windowY,point.windowX);}
  }
  private cancelDrag():void{
    if(this.timer>=0){clearInterval(this.timer);this.timer=-1;}
    this.fingerId=-1;this.drag.cancel();this.reveal=0;this.dragArmed=false;
  }
  private async finishDrag(offset:number,horizontal:number):Promise<void>{
    if(this.timer>=0){clearInterval(this.timer);this.timer=-1;}
    this.fingerId=-1;
    const edge=this.atEnd(),allowed=this.eligible(),now=Date.now();
    this.drag.update(offset,edge,allowed,now,horizontal);
    const armed=this.drag.armed(),commit=this.drag.release(edge,allowed,now);
    console.info('JYCOMIC_END up allowed='+allowed+' edge='+edge+' armed='+armed+' commit='+commit);
    if(!commit){this.reveal=0;this.dragArmed=false;return;}
    if(this.switching)return;
    // A real single finger and decoded last page are both necessary. Fling,
    // initial layout, seek and rendering the last cached page cannot commit.
    this.publish(this.book.chapters.length-1);this.switching=true;this.reveal=1;
    try{await this.onOpenNext();}
    finally{if(this.alive){this.switching=false;this.reveal=0;this.dragArmed=false;}}
  }
  build(){
    Stack({alignContent:Alignment.Center}){
      List({scroller:this.scroller,initialIndex:this.initialPage,space:0}){
        LazyForEach(this.source,(index:number)=>{
          ListItem(){
            ComicScrollPage({uri:this.book.uri,fingerprint:this.book.fingerprint,cacheRoot:this.book.cache,directoryStart:this.book.comicDirectoryStart,
              entry:this.book.chapters[index].comicEntry||new ComicZipEntry(), index:index, decodeActive:this.pageWindow(index),workActive:this.hostActive,
              viewportWidth:this.layoutWidth*(index===this.center?this.zoom:1),viewportHeight:this.layoutHeight*(index===this.center?this.zoom:1),
              pageWidth:this.layoutWidth,pageHeight:this.layoutHeight,zoom:this.zoom,zoomOffset:this.zoomOffset,aspects:this.aspects,prefetch:this.prefetch,stillCurrent:this.stillCurrent,
              decodePriority:():number=>this.pageDecodePriority(index),
              onReady:(i:number):void=>this.ready(i),onFailed:(i:number):void=>this.failed(i),
              onRetired:(i:number):void=>{this.loaded.delete(i);},onSave:(i:number,toGallery:boolean):void=>{this.saveOriginalImage(i,toGallery);},onSaveMenu:(shown:boolean):void=>{this.imageMenuChanged(shown);}})
          }
        },(index:number):string=>this.book.id+':'+index)
      }.id('comicContinuousList').width('100%').height('100%').listDirection(Axis.Vertical)
        .cachedCount(2,true).maintainVisibleContentPosition(true).scrollBar(BarState.Off).edgeEffect(EdgeEffect.None)
        .onAppear(()=>{this.mountedList=true;}).onDisAppear(()=>{this.mountedList=false;this.cancelZoomAnchor();this.chromeTap.cancel();this.cancelDrag();this.onPointerActivity(false);})
        .onAreaChange((_:Area,next:Area)=>{this.layoutWidth=Number(next.width);this.layoutHeight=Number(next.height);this.zoomOffset=Math.min(this.zoomOffset,this.layoutWidth*(this.zoom-1));this.refreshStartup();this.refreshVisibleExtras();this.warmAdjacent();})
        .onScrollIndex((start:number,end:number,center:number)=>this.onRange(start,end,center))
        .onScrollStop(()=>this.onViewportSettled())
        .parallelGesture(GestureGroup(GestureMode.Parallel,
          GestureGroup(GestureMode.Exclusive,
            TapGesture({count:2,fingers:1}).onAction((event:GestureEvent)=>this.zoomAt(event)),
            TapGesture({count:1,fingers:1}).onAction((event:GestureEvent)=>this.toggleListChrome(event))),
          PanGesture({direction:PanDirection.Horizontal,fingers:1,distance:12})
            .onActionStart(()=>{this.zoomPanStart=this.zoomOffset;})
            .onActionUpdate((event:GestureEvent)=>{if(this.zoom>1&&this.hostActive&&!this.directoryOpen&&!this.imageMenuOpen){
              this.zoomOffset=Math.max(0,Math.min(this.layoutWidth*(this.zoom-1),this.zoomPanStart-event.offsetX));
            }})))
        .onTouch((event:TouchEvent)=>this.onListTouch(event))
      if(!this.firstViewportReady){
        // Same reader background and spinner; never reveal a half-loaded initial viewport.
        Stack(){LoadingProgress().width(24).height(24).color('#EEEEEE')}
          .width('100%').height('100%').backgroundColor('#111111').hitTestBehavior(HitTestMode.None)
      }
      if(this.chrome){
        Row(){
      Button({type:ButtonType.Circle}){
        Stack({alignContent:Alignment.Center}){AppIcon({name:'chevron-left',iconSize:20,centeredBack:true,themeKey:this.appUiThemeKey})}
          .width(20).height(20).hitTestBehavior(HitTestMode.None)
      }.id('comicReaderBack').width(40).height(40).padding(0).responseRegion({x:-4,y:-4,width:48,height:48})
        .backgroundColor(this.tv().surface).border({width:0.5,color:this.tv().border})
        .shadow({radius:10,color:'#2b1f2b23',offsetY:3}).accessibilityText(appUiText('返回书架', this.appUiLanguage)).onClick(()=>this.onExit())
      Row(){
        Row(){
          Text(this.book.title).fontSize(14).fontColor(this.tv().text).flexShrink(1).maxLines(1).textOverflow({overflow:TextOverflow.Ellipsis})
        }.height(34).padding({left:12,right:12}).backgroundColor(this.tv().surface).borderRadius(17)
          .border({width:0.5,color:this.tv().border}).shadow({radius:10,color:'#2b1f2b23',offsetY:3})
          .constraintSize({maxWidth:'100%'}).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
      }.layoutWeight(1).padding({left:8,right:8}).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
      Button({type:ButtonType.Circle}){
        AppIcon({name:'menu',iconSize:18,themeKey:this.appUiThemeKey})
      }.id('comicDirectoryToggle').width(40).height(40).padding(0).responseRegion({x:-4,y:-4,width:48,height:48})
        .backgroundColor(this.tv().surface).border({width:0.5,color:this.tv().border})
        .shadow({radius:10,color:'#2b1f2b23',offsetY:3})
        .accessibilityText(appUiText('目录', this.appUiLanguage)).enabled(this.directoryAvailable&&!this.navigationBusy)
        .onClick(()=>this.onDirectoryOpen(!this.directoryOpen))
        .bindPopup(this.directoryOpen,{
          builder:this.directoryPopup,placement:Placement.BottomRight,targetSpace:6,
          width:comicDirectoryWidth(this.layoutWidth),enableArrow:false,autoCancel:true,
          showInSubWindow:false,focusable:true,mask:{color:Color.Transparent},popupColor:this.tv().surface,
          radius:18,backgroundBlurStyle:BlurStyle.NONE,shadow:{radius:16,color:this.tv().dark?'#66000000':'#2b1f2b23',offsetY:4},
          transition:menuRevealTransition(),
          onStateChange:(event)=>{if(event.isVisible){this.locateDirectory();}else if(this.directoryOpen){this.onDirectoryOpen(false);}}
        })
    }.id('comicTopToolbar').width('100%').height(READER_TOOLBAR_HEIGHT).padding({left:8,right:8})
      .position({left:0,top:this.topInset}).transition(TransitionEffect.OPACITY)
      }
      if(this.chrome&&this.reveal===0&&!this.switching){
        Row({space:8}){
          Button(appUiText('上一本', this.appUiLanguage)).id('comicPreviousBook').height(READER_OVERLAY_ACTION_VISUAL).constraintSize({minWidth:READER_OVERLAY_TOUCH})
          .responseRegion({x:0,y:-readerTouchInset(READER_OVERLAY_ACTION_VISUAL),width:'100%',height:READER_OVERLAY_TOUCH})
          .fontSize(12).backgroundColor(Color.Transparent).fontColor(this.tv().text)
          .accessibilityText(appUiText('上一本', this.appUiLanguage)).enabled(this.previousAvailable&&!this.navigationBusy).onClick(()=>this.onOpenAdjacent(-1))
          Slider({value:this.seek,min:0,max:Math.max(1,this.book.chapters.length-1),step:1})
            .layoutWeight(1).height(READER_OVERLAY_TOUCH).trackThickness(2).blockSize({width:14,height:14})
            .selectedColor(this.tv().accent).trackColor(this.tv().border).blockColor(this.tv().accent)
            .enabled(this.book.chapters.length>1&&!this.navigationBusy)
            .onTouch((event:TouchEvent)=>{if(event.type===TouchType.Cancel){this.seeking=false;this.seek=this.center;}})
            .onChange((value:number,mode:SliderChangeMode):void=>{
              this.seek=Math.round(value);this.seeking=mode!==SliderChangeMode.End&&mode!==SliderChangeMode.Click;if(!this.seeking){this.seekPage(this.seek);}
            })
          Text((this.seek+1)+' / '+this.book.chapters.length).fontSize(12).fontColor(this.tv().muted).maxLines(1)
          Button(appUiText('下一本', this.appUiLanguage)).id('comicNextBook').height(READER_OVERLAY_ACTION_VISUAL).constraintSize({minWidth:READER_OVERLAY_TOUCH})
          .responseRegion({x:0,y:-readerTouchInset(READER_OVERLAY_ACTION_VISUAL),width:'100%',height:READER_OVERLAY_TOUCH})
          .fontSize(12).backgroundColor(Color.Transparent).fontColor(this.tv().text)
          .accessibilityText(appUiText('下一本', this.appUiLanguage)).enabled(this.nextAvailable&&!this.navigationBusy).onClick(()=>this.onOpenAdjacent(1))
        }.width('96%').padding({left:12,right:12,top:1,bottom:1}).borderRadius(18).backgroundColor(this.tv().surface)
          .position({left:'2%',bottom:this.bottomInset+8}).transition(TransitionEffect.OPACITY)
      }
      if(this.nextTitle&&(this.reveal>0||this.switching)){
        Column({space:4}){
          if(this.switching){LoadingProgress().width(22).height(22).color(this.tv().accent)}
          Text(appUiText(this.switching?'正在打开下一本':this.dragArmed?'松开打开下一本':'继续上滑并停留', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).width('100%').textAlign(TextAlign.Center)
          Text(this.nextTitle).fontSize(16).fontColor(this.tv().text).fontWeight(FontWeight.Medium)
            .width('100%').textAlign(TextAlign.Center).maxLines(1).textOverflow({overflow:TextOverflow.Ellipsis})
        }.id('comicNextPrompt').width('100%').padding({left:14,right:14,top:12,bottom:this.bottomInset+8})
          .borderRadius({topLeft:18,topRight:18}).backgroundColor(this.tv().surface)
          .alignItems(HorizontalAlign.Center).opacity(this.reveal).translate({y:Math.max(0,1-this.reveal)*80})
          .position({left:0,bottom:0}).hitTestBehavior(HitTestMode.BLOCK_DESCENDANTS)
          .animation({duration:90,curve:Curve.EaseOut})
      }
    }.width('100%').height('100%').backgroundColor('#111111')
  }
}
import { appUiText } from '../service/AppUiText';
import { Book } from '../model/Books';
import { fixedPageFormat, isComicFormat, fixedPagePositionValid, fixedPageProgress } from '../model/BookFormats';
import { Library } from '../service/Library';
import { ReadingTimeMeter } from '../service/ReadingTime';
import { WindowStyle } from '../service/WindowStyle';
import { AppRouteName, AppRouteParams, AppRoutePort, BoundAppRoute } from '../navigation/AppRoutePort';
import { ComicFixedPageView } from '../components/ComicFixedPageView';
import { PdfFixedPageView } from '../components/PdfFixedPageView';
import { common } from '@kit.AbilityKit';
import { ComicNextBook } from '../service/ComicNextBook';
import { ComicBookOrderEntry, sameFixedBookKind } from '../model/ComicContinuous';
import { image } from '@kit.ImageKit';
import { FIXED_VIEWPORT_SCALE, FIXED_VIEWPORT_MAX_WIDTH, FIXED_VIEWPORT_MAX_HEIGHT, fixedViewportInk } from '../model/FixedViewportInk';

@Component
export struct FixedReaderBody {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  route: AppRoutePort = new BoundAppRoute({
    active: (): boolean => false,
    push: async (_:AppRouteName,__:AppRouteParams):Promise<void>=>{throw new Error('Reader unavailable');},
    pop: ():void=>{},popToIndex:():void=>{}
  });
  @Prop params:AppRouteParams={};
  @Prop @Watch('onFixedVisibility') hostVisible:boolean=true;
  @StorageProp('readingAppActive') @Watch('onFixedVisibility') appActive:boolean=true;
  @State book:Book=new Book();
  @State ready:boolean=false;
  @State error:string='';
  @State nextTitle:string='';
  @State comicCatalogue:ComicBookOrderEntry[]=[];
  @State comicDirectoryAvailable:boolean=false;
  private comicDirectoryLoading:boolean=false;
  private comicDirectoryGeneration:number=0;
  @State comicDirectoryOpen:boolean=false;
  @State pdfDirectoryOpen:boolean=false;
  @State previousAvailable:boolean=false;
  @State nextAvailable:boolean=false;
  @State advancePending:boolean=false;
  @State fixedTopInset:number=0;
  @State fixedBottomInset:number=0;
  @State fixedInsetsReady:boolean=false;
  @State fixedChrome:boolean=false;
  @State fixedStatusShown:boolean=true;
  @State fixedComic:boolean=false;
  private folderScope:string='';
  private adjacentWaitingId:string='';
  private adjacentWaitingScope:string='';
  private nextId:string='';
  private previousId:string='';
  private bookEpoch:number=0;
  private initialOrdinal:number=0;
  private disposed:boolean=false;
  @State private leaving:boolean=false;
  private shown:boolean=false;
  private hasPage:boolean=false;
  private loadedPage:number=-1;
  private pageSettled:boolean=false;
  private accountReady:boolean=false;
  private epoch:number=0;
  private fixedViewportToken:number=0;
  private fixedViewportOff:(()=>void)|undefined=undefined;
  private meter:ReadingTimeMeter=new ReadingTimeMeter();
  private timer:number=-1;
  private barSampleTimer:number=-1;
  private barSampleGeneration:number=0;
  private barSampleBusy:boolean=false;
  private barPointerActive:boolean=false;
  private statusInk:string='';
  private navigationInk:string='';
  aboutToAppear():void{
    this.fixedComic=isComicFormat(Library.current?.format||'');this.measureFixedInsets();
    this.route.setBackHandler(():boolean=>{if(this.comicDirectoryOpen){this.setComicDirectory(this.book.id,false);return true;}if(this.pdfDirectoryOpen){this.setPdfDirectory(this.book.id,false);return true;}this.leaving=true;this.bookEpoch++;this.cancelBarSample();this.pause();WindowStyle.relinquishPendingColors();return false;});
    this.onFixedVisibility();this.prepare();
  }
  aboutToDisappear():void{const owned=this.paletteActive();this.disposed=true;this.stopFixedViewport();this.epoch++;this.bookEpoch++;this.cancelBarSample();this.pause();this.route.setBackHandler(undefined);if(owned){WindowStyle.relinquishPendingColors();}this.shown=false;}
  private async prepare():Promise<void>{
    const id=Library.current?.id;
    try{
      if(!id){throw new Error('请从书架打开书籍');}
      const book=await Library.consumeReaderOpen(id);
      if(this.disposed||this.leaving||Library.current?.id!==id)return;
      if(!fixedPageFormat(book.format)||!book.chapters.length){throw new Error('书籍分页格式无效，请重新导入');}
      this.book=book;Library.current=book;this.fixedComic=isComicFormat(book.format);this.initialOrdinal=this.safeInitialPage(book);this.measureFixedInsets();this.ready=true;this.onFixedVisibility();
      this.resolveAdjacent(book.id,this.params.comicFolderScope||'');
    }catch(e){if(!this.disposed&&!this.leaving){this.error=(e as Error).message;this.applyFixedWindow();}}
  }
  private cancelBarSample():void{
    this.barSampleGeneration++;
    if(this.barSampleTimer>=0){clearTimeout(this.barSampleTimer);this.barSampleTimer=-1;}
  }
  private onPointerActivity(id:string,active:boolean):void{
    if(this.book.id!==id||this.disposed)return;
    this.barPointerActive=active;
    if(active){this.cancelBarSample();}else{this.scheduleBarSample();}
  }
  private scheduleBarSample():void{
    this.cancelBarSample();
    if(!this.visible()||!this.fixedInsetsReady||this.barPointerActive||this.advancePending||this.comicDirectoryOpen||this.pdfDirectoryOpen)return;
    const token=this.barSampleGeneration;
    // Debounce rendered content updates (including old view's 220ms exit).
    this.barSampleTimer=setTimeout(()=>{this.barSampleTimer=-1;this.sampleBarInk(token);},260);
  }
  private async sampleBarInk(token:number):Promise<void>{
    if(this.barSampleBusy||token!==this.barSampleGeneration||!this.visible()||!this.fixedInsetsReady||this.barPointerActive||this.advancePending||this.comicDirectoryOpen||this.pdfDirectoryOpen)return;
    const id=this.book.id,comic=this.fixedComic;
    this.barSampleBusy=true;
    let pixels:image.PixelMap|undefined;
    try{
      // An ephemeral tiny app-owned content-component sample, not a window
      // screenshot or source file. Excludes chrome and other applications.
      pixels=await this.getUIContext().getComponentSnapshot().get(comic?'comicContinuousList':'pdfContinuousSurface',
        {scale:FIXED_VIEWPORT_SCALE,waitUntilRenderFinished:false});
      if(token!==this.barSampleGeneration||!this.visible()||this.book.id!==id||this.barPointerActive||this.advancePending||this.comicDirectoryOpen||this.pdfDirectoryOpen)return;
      const info=await pixels.getImageInfo(),width=info.size.width,height=info.size.height;
      if(width<8||height<8||width>FIXED_VIEWPORT_MAX_WIDTH||height>FIXED_VIEWPORT_MAX_HEIGHT)return;
      const buffer=new ArrayBuffer(width*height*4);
      await pixels.readPixels({pixels:buffer,offset:0,stride:width*4,region:{x:0,y:0,size:{width:width,height:height}}});
      if(token!==this.barSampleGeneration||!this.visible()||this.book.id!==id||this.barPointerActive||this.advancePending||this.comicDirectoryOpen||this.pdfDirectoryOpen)return;
      const windowHeight=WindowStyle.cachedWindowHeightPx();
      if(windowHeight<=0)return;
      const result=fixedViewportInk(new Uint8Array(buffer),width,height,
        this.getUIContext().vp2px(this.fixedTopInset)/windowHeight,this.getUIContext().vp2px(this.fixedBottomInset)/windowHeight,
        comic,this.statusInk,this.navigationInk);
      if(this.statusInk!==result.status||this.navigationInk!==result.navigation){
        this.statusInk=result.status;this.navigationInk=result.navigation;this.applyFixedWindow();
      }
    }catch(_){/* unsupported native snapshot: retain the actual backing-colour fallback */}
    finally{
      if(pixels){try{await pixels.release();}catch(_){}}
      this.barSampleBusy=false;
      if(token!==this.barSampleGeneration&&this.barSampleTimer<0&&this.visible()){this.scheduleBarSample();}
    }
  }
  private paletteActive():boolean{
    return !this.disposed&&!this.leaving&&this.hostVisible&&this.appActive&&this.route.active();
  }
  private visible():boolean{return this.ready&&this.paletteActive();}
  private stopFixedViewport():void{
    this.fixedViewportToken++;this.fixedViewportOff?.();this.fixedViewportOff=undefined;
  }
  private startFixedViewport():void{
    this.stopFixedViewport();const token=this.fixedViewportToken;
    WindowStyle.observeReaderViewport(()=>{},(top:number,bottom:number):void=>{
      if(token!==this.fixedViewportToken||!this.paletteActive())return;
      if(top<=0||bottom<0)return;
      const changed=!this.fixedInsetsReady;
      const topVp=this.getUIContext().px2vp(top),bottomVp=this.getUIContext().px2vp(bottom);
      if(!changed&&topVp===this.fixedTopInset&&bottomVp===this.fixedBottomInset)return;
      this.fixedTopInset=topVp;this.fixedBottomInset=bottomVp;this.fixedInsetsReady=true;
      if(changed)this.applyFixedWindow();
      this.scheduleBarSample();
    }).then((off:()=>void):void=>{
      if(token!==this.fixedViewportToken||!this.paletteActive())off();else this.fixedViewportOff=off;
    }).catch(()=>{});
  }
  private measureFixedInsets():void{
    // Capture the visible status bar/indicator pair once. Never derive a
    // control's inset from the zero-height hidden-status avoid area.
    const top=WindowStyle.cachedStatusTopInset(),bottom=WindowStyle.cachedStatusBottomInset();
    if(top>0&&bottom>=0){
      this.fixedTopInset=this.getUIContext().px2vp(top);
      this.fixedBottomInset=this.getUIContext().px2vp(bottom);
      this.fixedInsetsReady=true;
    }
  }
  private refreshFixedInsets(epoch:number):void{
    // If the platform has not exposed usable system geometry, retain its
    // safe-area layout and visible status bar until the confirmed measurement.
    if(this.fixedInsetsReady||!this.paletteActive())return;
    WindowStyle.settled().catch(()=>{}).then(()=>WindowStyle.statusTopInset()).then(()=>{
      if(this.epoch!==epoch||!this.paletteActive())return;
      this.measureFixedInsets();if(this.fixedInsetsReady){this.applyFixedWindow();this.scheduleBarSample();}
    }).catch(()=>{});
  }
  private fixedBackground():string{return this.fixedComic?'#111111':'#FFFFFF';}
  private applyFixedWindow():void{
    if(!this.paletteActive())return;
    const base=this.fixedBackground(),fallback=this.fixedComic?'#FFFFFF':'#000000';
    const ink=this.statusInk||fallback,navInk=this.navigationInk||fallback;
    this.fixedStatusShown=Library.style.hideReadingStatusBar!==true||this.fixedChrome||!!this.error||!this.fixedInsetsReady;
    // Main WindowStyle already serializes the native writes and restores the
    // next route's palette. Do not toggle full-layout or navigation visibility.
    WindowStyle.apply(this.fixedInsetsReady?'#00000000':base,ink,'#00000000',navInk,this.fixedStatusShown,base);
  }
  private onChromeChanged(id:string,shown:boolean):void{
    if(this.book.id!==id||!this.paletteActive())return;
    this.fixedChrome=shown;if(!shown){this.comicDirectoryGeneration++;this.comicDirectoryLoading=false;this.comicDirectoryOpen=false;this.pdfDirectoryOpen=false;}this.applyFixedWindow();this.scheduleBarSample();
  }
  private onFixedVisibility():void{
    const epoch=++this.epoch;this.shown=this.paletteActive();this.accountReady=false;
    this.stopFixedViewport();
    if(this.shown){
      this.startFixedViewport();this.measureFixedInsets();this.applyFixedWindow();this.refreshFixedInsets(epoch);
    }
    if(!this.visible()){this.comicDirectoryGeneration++;this.comicDirectoryLoading=false;this.comicDirectoryOpen=false;this.pdfDirectoryOpen=false;this.barPointerActive=false;this.cancelBarSample();this.pause();return;}
    this.scheduleBarSample();
    const book=this.book;
    Library.bindAccountReadingSession(book,book).then(()=>{
      if(this.epoch===epoch&&this.visible()){this.accountReady=true;if(this.loadedPage>=0){this.pageChanged(this.loadedPage);}}
    }).catch(()=>{});
  }
  private pageChanged(page:number):void{
    const book=this.book;
    if(!fixedPagePositionValid(page,book.chapters.length,0,0)||this.disposed||this.leaving)return;
    this.loadedPage=page;this.pageSettled=true;this.scheduleBarSample();this.beginAdjacent();
    if(!this.visible()||!this.accountReady||this.advancePending)return;
    if(this.hasPage&&page===book.chapter){this.start();return;}
    this.hasPage=true;book.chapter=page;book.paragraph=0;book.character=0;book.lastRead=Date.now();
    Library.progress(book,fixedPageProgress(page,book.chapters.length)).catch(()=>{});
    this.start();
  }
  private start():void{
    if(!this.visible()||!this.hasPage||this.advancePending)return;
    this.meter.start(Date.now());
    if(this.timer<0){this.timer=setTimeout(()=>{this.timer=-1;this.flush();this.start();},5000);}
  }
  private flush():void{
    const elapsed=this.meter.drain(Date.now());
    if(elapsed>0&&this.book.id){Library.addReadingTime(this.book.id,elapsed,this.book).catch(()=>{});}
  }
  private pause():void{
    if(this.timer>=0){clearTimeout(this.timer);this.timer=-1;}
    const elapsed=this.meter.pause(Date.now());if(elapsed>0&&this.book.id){Library.addReadingTime(this.book.id,elapsed,this.book).catch(()=>{});}
  }
  private pageError(_message:string):void{if(this.disposed||this.leaving)return;this.pageSettled=true;this.loadedPage=-1;this.hasPage=false;this.pause();this.beginAdjacent();}
  private safeInitialPage(book:Book):number{return fixedPagePositionValid(book.chapter,book.chapters.length,0,0)?book.chapter:0;}
  private initialPage():number{return this.initialOrdinal;}
  private clearAdjacent():void{
    this.adjacentWaitingId='';this.adjacentWaitingScope='';
    this.previousId='';this.nextId='';this.nextTitle='';this.previousAvailable=false;this.nextAvailable=false;
    this.comicDirectoryOpen=false;this.pdfDirectoryOpen=false;this.comicCatalogue=[];this.comicDirectoryAvailable=false;
    this.comicDirectoryGeneration++;this.comicDirectoryLoading=false;
  }
  private resolveAdjacent(id:string,requested:string):void{
    this.clearAdjacent();
    this.adjacentWaitingId=id;this.adjacentWaitingScope=requested;
    // Prioritize the first confirmed page over a large folder's
    // metadata projection and title sorting. A failed first page also
    // releases this gate, so adjacent-book recovery remains available.
    if(this.pageSettled||this.loadedPage>=0){this.beginAdjacent();}
  }
  private beginAdjacent():void{
    const id=this.adjacentWaitingId,requested=this.adjacentWaitingScope;
    if(!id||this.disposed||this.leaving||this.book.id!==id)return;
    this.adjacentWaitingId='';this.adjacentWaitingScope='';
    this.loadAdjacent(id,requested).catch(()=>{});
  }
  private async loadAdjacent(id:string,requested:string):Promise<void>{
    const token=++this.bookEpoch,format=this.book.format;
    const active=():boolean=>!this.disposed&&!this.leaving&&token===this.bookEpoch&&this.book.id===id;
    try{
      const pair=await ComicNextBook.resolve(id,requested,format,active);
      if(!active())return;
      this.folderScope=pair.scope;
      if(isComicFormat(format)){this.comicDirectoryAvailable=!!pair.scope;}
      if(pair.previous){this.previousId=pair.previous.id;this.previousAvailable=true;}
      if(pair.next){this.nextId=pair.next.id;this.nextTitle=pair.next.title||'下一本';this.nextAvailable=true;}
    }catch(_){if(active()){this.folderScope='';this.clearAdjacent();}}
  }
  private sameAdvance(id:string,scope:string,token:number,visit:number):boolean{
    return this.visible()&&this.book.id===id&&this.folderScope===scope&&this.bookEpoch===token&&this.epoch===visit;
  }
  private setPdfDirectory(id:string,open:boolean):void{
    if(this.book.id!==id||this.disposed)return;
    if(open&&(!this.visible()||!this.fixedChrome||this.book.format!=='pdf'||!this.book.chapters.length||this.advancePending))return;
    this.pdfDirectoryOpen=open;
    if(open){this.cancelBarSample();}else{this.scheduleBarSample();}
  }
  private setComicDirectory(id:string,open:boolean):void{
    if(this.book.id!==id||this.disposed)return;
    if(!open){this.comicDirectoryGeneration++;this.comicDirectoryLoading=false;this.comicDirectoryOpen=false;this.scheduleBarSample();return;}
    if(!this.visible()||!this.fixedChrome||!isComicFormat(this.book.format)||!this.comicDirectoryAvailable||this.advancePending||this.comicDirectoryLoading)return;
    this.loadComicDirectory(id).catch(()=>{});
  }
  private async loadComicDirectory(id:string):Promise<void>{
    const token=++this.comicDirectoryGeneration,scope=this.folderScope,format=this.book.format;
    this.comicDirectoryLoading=true;
    const active=():boolean=>this.visible()&&this.fixedChrome&&this.book.id===id&&this.folderScope===scope&&
      !this.advancePending&&token===this.comicDirectoryGeneration;
    try{
      const rows=await ComicNextBook.catalogue(scope,id,format,active);
      if(!active()||!rows.length)return;
      this.comicCatalogue=rows;this.comicDirectoryOpen=true;this.cancelBarSample();
    }finally{if(token===this.comicDirectoryGeneration){this.comicDirectoryLoading=false;}}
  }
  private async openDirectory(callerId:string,target:string):Promise<boolean>{
    if(!this.comicDirectoryOpen||!this.visible()||!isComicFormat(this.book.format)||this.book.id!==callerId||
      !this.comicCatalogue.some((row:ComicBookOrderEntry):boolean=>row.id===target))return false;
    this.setComicDirectory(callerId,false);
    if(target===callerId)return true;
    return this.openFixedTarget(callerId,target,0);
  }
  private async openNext(callerId:string):Promise<boolean>{
    return this.openAdjacent(callerId,1,true);
  }
  private async openAdjacent(callerId:string,direction:number,automatic:boolean=false):Promise<boolean>{
    const format=this.book.format,expected=direction===1?this.nextId:direction===-1?this.previousId:'';
    if(automatic&&(direction!==1||!isComicFormat(format)))return false;
    return this.openFixedTarget(callerId,expected,direction);
  }
  private async verifyFixedTarget(scope:string,id:string,format:string,expected:string,direction:number):Promise<ComicBookOrderEntry|undefined>{
    return direction===0?await ComicNextBook.target(scope,id,format,expected):await ComicNextBook.neighbor(scope,id,format,direction);
  }
  private async openFixedTarget(callerId:string,expected:string,direction:number):Promise<boolean>{
    const format=this.book.format;
    if(this.advancePending||!this.visible()||this.book.id!==callerId||!expected||expected===callerId||!this.folderScope||
      (direction!==-1&&direction!==0&&direction!==1)||(direction===0&&!isComicFormat(format)))return false;
    const id=this.book.id,scope=this.folderScope,token=this.bookEpoch,visit=this.epoch;
    const old=this.book;this.advancePending=true;
    try{
      const next=await this.verifyFixedTarget(scope,id,format,expected,direction);
      if(!next||next.id!==expected||!sameFixedBookKind(next.format,format)||!this.sameAdvance(id,scope,token,visit))return false;
      // The automatic comic release has already published the last page;
      // manual navigation keeps the current position. Settle only old duration.
      this.pause();
      const book=await Library.prepare(next.id);
      const confirmed=await this.verifyFixedTarget(scope,id,format,expected,direction);
      if(!this.sameAdvance(id,scope,token,visit)||!confirmed||confirmed.id!==book.id||
        !sameFixedBookKind(confirmed.format,format)||!sameFixedBookKind(book.format,format)||book.id!==expected||!book.chapters.length){
        return false;
      }
      this.epoch++;this.bookEpoch++;this.accountReady=false;this.hasPage=false;this.loadedPage=-1;this.pageSettled=false;
      this.clearAdjacent();this.barPointerActive=false;this.cancelBarSample();this.statusInk='';this.navigationInk='';this.fixedChrome=false;this.initialOrdinal=this.safeInitialPage(book);
      this.getUIContext().animateTo({duration:220,curve:Curve.FastOutSlowIn},():void=>{this.book=book;Library.current=book;});
      this.onFixedVisibility();
      this.resolveAdjacent(book.id,scope);return true;
    }catch(_){
      if(this.visible()&&this.book===old){
        this.getUIContext().getPromptAction().showToast({message:appUiText('无法打开书籍，请重试', this.appUiLanguage)});
      }return false;
    }finally{
      this.advancePending=false;this.scheduleBarSample();
      // The old visible page may have moved while preparation was pending.
      // Resume only that old book on failure, never start a stale timer.
      if(this.visible()&&this.book===old){
        if(this.loadedPage>=0){this.pageChanged(this.loadedPage);}else if(this.hasPage){this.start();}
      }
    }
  }
  private leave():void{if(this.route.active()){this.route.back();}}
  private context():common.UIAbilityContext{return this.getUIContext().getHostContext() as common.UIAbilityContext;}
  build(){
    Stack(){
      if(this.error){
        Column({space:16}){Text(this.error).fontSize(16);Button(appUiText('返回', this.appUiLanguage)).onClick(()=>this.leave())}.padding(18)
      }else if(!this.ready){
        LoadingProgress().width(36).height(36)
      }else if(this.book.format==='pdf'){
        ForEach([this.book],(current:Book)=>{
          PdfFixedPageView({sourceUri:current.uri,sourceId:current.id,fingerprint:current.fingerprint,cacheRoot:this.context().cacheDir,
            title:current.title,initialPage:this.initialOrdinal,pageCountHint:current.chapters.length,closing:this.leaving,stillCurrent:():boolean=>!this.disposed&&!this.leaving&&this.book.id===current.id,outlineEntries:current.pdfOutline,outlineVersion:current.pdfOutlineVersion||0,
            directoryOpen:this.pdfDirectoryOpen,onDirectoryOpen:(open:boolean):void=>this.setPdfDirectory(current.id,open),
            previousAvailable:this.previousAvailable,nextAvailable:this.nextAvailable,navigationBusy:this.advancePending,
            topInset:this.fixedTopInset,bottomInset:this.fixedBottomInset,onChromeChanged:(shown:boolean):void=>this.onChromeChanged(current.id,shown),
            onPageChanged:(page:number):void=>{if(this.book.id===current.id){this.pageChanged(page);}},
            onExit:():void=>this.leave(),onError:(message:string):void=>{if(this.book.id===current.id){this.pageError(message);}},
            onViewportSettled:():void=>{if(this.book.id===current.id){this.scheduleBarSample();}},
            onOpenAdjacent:(direction:number):Promise<boolean>=>this.openAdjacent(current.id,direction)})
            .transition(TransitionEffect.OPACITY)
        },(current:Book):string=>current.id)
      }else{
        ForEach([this.book],(current:Book)=>{
          ComicFixedPageView({book:current,initialPage:this.initialOrdinal,nextTitle:this.nextTitle,
            directoryEntries:this.comicCatalogue,directoryAvailable:this.comicDirectoryAvailable,directoryOpen:this.comicDirectoryOpen,
            onDirectoryOpen:(open:boolean):void=>this.setComicDirectory(current.id,open),
            onOpenDirectory:(target:string):Promise<boolean>=>this.openDirectory(current.id,target),
            previousAvailable:this.previousAvailable,nextAvailable:this.nextAvailable,navigationBusy:this.advancePending,
            topInset:this.fixedTopInset,bottomInset:this.fixedBottomInset,onChromeChanged:(shown:boolean):void=>this.onChromeChanged(current.id,shown),
            hostActive:this.hostVisible&&this.appActive&&!this.leaving,stillCurrent:():boolean=>!this.disposed&&!this.leaving&&this.book.id===current.id,onPageChanged:(page:number):void=>{if(this.book.id===current.id){this.pageChanged(page);}},
            onExit:():void=>this.leave(),onError:(message:string):void=>{if(this.book.id===current.id){this.pageError(message);}},
            onOpenNext:():Promise<boolean>=>this.openNext(current.id),
            onPointerActivity:(active:boolean):void=>this.onPointerActivity(current.id,active),
            onViewportSettled:():void=>{if(this.book.id===current.id){this.scheduleBarSample();}},
            onOpenAdjacent:(direction:number):Promise<boolean>=>this.openAdjacent(current.id,direction)})
            .transition(TransitionEffect.OPACITY.combine(TransitionEffect.translate({y:24})))
        },(current:Book):string=>current.id)
      }
      // Fixed content itself extends under both transparent system bars.
      // No independent status scrim/tint is painted over the rendered page.
    }.width('100%').height(WindowStyle.fullWindowLayout()?'100%':(this.fixedInsetsReady?LayoutPolicy.matchParent:'100%'))
      .backgroundColor(this.fixedBackground())
      .background(this.fixedBackground(),{ignoresLayoutSafeAreaEdges:[LayoutSafeAreaEdge.TOP,LayoutSafeAreaEdge.BOTTOM]})
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout()&&this.fixedInsetsReady?[LayoutSafeAreaType.SYSTEM]:[],
        !WindowStyle.fullWindowLayout()&&this.fixedInsetsReady?[LayoutSafeAreaEdge.TOP,LayoutSafeAreaEdge.BOTTOM]:[])
  }
}
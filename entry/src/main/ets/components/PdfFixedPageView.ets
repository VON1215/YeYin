import { appUiText } from '../service/AppUiText';
import { pdfService, pdfViewManager, PdfView } from '@kit.PDFKit';
import { PdfSourceLease, nativePdfAvailable, pdfParseError } from '../service/PdfBookService';
import { PDF_OUTLINE_VERSION, PdfOutlineEntry, PdfDirectoryRow, PdfDirectoryRows, PdfPageNavigation, pdfPageCountValid, pdfPageIndex, pdfSearchQuery } from '../model/PdfBookModel';
import { BookTasks } from '../service/BookTasks';
import { AppIcon } from './AppIcon';
import { menuRevealTransition } from './SettingsMotion';
import { comicDirectoryWidth, comicDirectoryHeight, COMIC_DIRECTORY_ROW_HEIGHT } from '../model/ComicContinuous';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';
import { READER_TOOLBAR_HEIGHT } from '../model/ReaderChromeLayout';
import { READER_OVERLAY_TOUCH, READER_OVERLAY_ACTION_VISUAL, readerTouchInset } from '../model/ReaderOverlayLayout';

/** One controller/source generation. Never release a native document while
 * its load promise is still in flight; late completions retire themselves. */
class PdfViewLease {
  controller: pdfViewManager.PdfController = new pdfViewManager.PdfController();
  source?: PdfSourceLease;
  loading: boolean = false;
  retired: boolean = false;
  disposed: boolean = false;
  release(): void {
    this.retired = true;
    if (this.loading || this.disposed) { return; }
    this.disposed = true;
    try { this.controller.releaseDocument(); } catch (_) {}
    if (this.source) { this.source.release(); this.source = undefined; }
  }
}

/** Official LazyForEach data source: outline rows bounded, plain pages virtual. */
class PdfDirectorySource implements IDataSource {
  private model:PdfDirectoryRows=new PdfDirectoryRows();
  private listeners:DataChangeListener[]=[];
  configure(count:number,outline:PdfOutlineEntry[]):void{
    this.model.configure(count,outline);
    this.listeners.forEach((listener:DataChangeListener):void=>listener.onDataReloaded());
  }
  totalCount():number{return this.model.count();}
  getData(index:number):PdfDirectoryRow{return this.model.row(index);}
  currentRow(page:number):number{return this.model.currentRow(page);}
  target(row:PdfDirectoryRow):number{return this.model.target(row);}
  registerDataChangeListener(listener:DataChangeListener):void{this.listeners.push(listener);}
  unregisterDataChangeListener(listener:DataChangeListener):void{
    this.listeners=this.listeners.filter((item:DataChangeListener):boolean=>item!==listener);
  }
}

/** Standalone native PDF fixed-page reader. Integration owns source grants,
 * page-index persistence, themed outer navigation and app-level marks. */
@Component
export struct PdfFixedPageView {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @Prop sourceUri: string = '';
  @Prop sourceId: string = '';
  @Prop fingerprint: string = '';
  @Prop cacheRoot: string = '';
  @Prop title: string = '';
  @Prop initialPage: number = 0;
  @Prop pageCountHint: number = 0;
  @Prop outlineEntries: PdfOutlineEntry[] = [];
  @Prop outlineVersion:number=0;
  @Prop showControls: boolean = true;
  @Prop @Watch('onClosing') closing:boolean=false;
  stillCurrent:()=>boolean=():boolean=>true;
  @Prop @Watch('onDirectoryVisibility') directoryOpen:boolean=false;
  onDirectoryOpen:(open:boolean)=>void=(_:boolean):void=>{};
  @Prop previousAvailable:boolean=false;
  @Prop nextAvailable:boolean=false;
  @Prop navigationBusy:boolean=false;
  @StorageProp('appUiResolvedThemeKey') appUiThemeKey:string=APP_UI_THEME_KEY;
  @Prop topInset:number=0;
  @Prop bottomInset:number=0;
  onViewportSettled:()=>void=():void=>{};
  onChromeChanged:(shown:boolean)=>void=(_:boolean):void=>{};
  onPageChanged: (page: number) => void = (_page: number): void => {};
  onOpenAdjacent:(direction:number)=>Promise<boolean>=async(_:number):Promise<boolean>=>false;
  onExit: () => void = (): void => {};
  onError: (message: string) => void = (_message: string): void => {};
  private tv():AppThemeTokens{return appThemeFor(this.appUiThemeKey);}
  private lease?: PdfViewLease;
  private generation: number = 0;
  private searchGeneration: number = 0;
  private jumpGeneration:number=0;
  private navigation:PdfPageNavigation=new PdfPageNavigation();
  @State mounted: boolean = false;
  @State loaded: boolean = false;
  @State errorMessage: string = '';
  @State count: number = 0;
  @State currentPage: number = 0;
  @State query: string = '';
  @State searchCount: number = 0;
  @State searchIndex: number = 0;
  @State searchPending: boolean = false;
  @State chrome:boolean=false;
  @State viewportW:number=0;
  @State viewportH:number=0;
  @State seekPage:number=0;
  private seeking:boolean=false;
  private directorySource:PdfDirectorySource=new PdfDirectorySource();
  private directoryScroller:Scroller=new Scroller();
  private directoryLocateTimer:number=-1;
  private refreshedOutline:PdfOutlineEntry[]=[];
  private outlineRefreshed:boolean=false;
  private outlinePending:boolean=false;
  private cancelOutline?:()=>void;
  @State directoryRows:number=0;
  @State directorySelected:number=-1;

  aboutToAppear(): void {
    this.generation++; this.errorMessage = ''; this.loaded = false;
    if (!nativePdfAvailable()) { this.fail('当前设备不支持 PDF 阅读'); return; }
    try { this.lease = new PdfViewLease(); this.mounted = true; }
    catch (_) { this.fail('当前设备无法初始化 PDF 阅读'); }
  }
  aboutToDisappear(): void {
    this.cancelDirectoryLocate();this.cancelOutline?.();this.cancelOutline=undefined;this.onDirectoryOpen(false);this.generation++; this.searchGeneration++; this.jumpGeneration++; this.mounted = false; this.loaded = false;
    const lease = this.lease; this.lease = undefined;
    if (lease) { lease.release(); }
  }
  private onClosing():void{if(this.closing){this.cancelDirectoryLocate();this.cancelOutline?.();this.cancelOutline=undefined;}}
  private active(lease: PdfViewLease, generation: number): boolean {
    return !this.closing && this.stillCurrent() && this.lease === lease && this.generation === generation && !lease.retired;
  }
  private fail(message: string): void { this.errorMessage = message; this.loaded = false; this.onDirectoryOpen(false); this.onError(message); }
  private async load(): Promise<void> {
    const lease = this.lease; const generation = this.generation;
    if (!lease || lease.loading || lease.retired || this.loaded || !this.active(lease,generation)) { return; }
    lease.loading = true; const active = (): boolean => this.active(lease, generation);
    const controller = lease.controller;
    try {
      const source = await PdfSourceLease.openAsync(this.sourceUri, this.sourceId, this.fingerprint); lease.source = source;
      if(!active()){return;}
      // Register page callbacks once before the first load, as the official API requires.
      controller.registerPageCountChangedListener((total: number): void => {
        if (active() && pdfPageCountValid(total) && this.count!==total) { this.count = total; }
      });
      controller.registerPageChangedListener((index: number): void => {
        if (active() && this.loaded && pdfPageCountValid(this.count) && Number.isSafeInteger(index) && index >= 0 && index < this.count) {
          this.publishPage(index);
        }
      });
      // PDF actions can target URIs. This reader never starts a remote or external action.
      controller.registerActionClickListener((_info: pdfViewManager.RedirectInfo): void => {});
      if (!source.path.startsWith('/')) { throw pdfParseError(pdfService.ParseResult.PARSE_ERROR_FILE); }
      if (!active()) { return; }
      const initial = pdfPageIndex(this.initialPage, this.pageCountHint);
      const result = await controller.loadDocument(source.path, '', initial);
      if (!active()) { return; }
      if (result !== pdfService.ParseResult.PARSE_SUCCESS) { throw pdfParseError(result); }
      await source.checkSourceAsync();if(!active()){return;} const count = controller.getPageCount();
      if (!pdfPageCountValid(count) || (pdfPageCountValid(this.pageCountHint) && count !== this.pageCountHint)) { throw new Error('PDF 页数已变化，请重新导入'); }
      // Native API 12 continuous scrolling is explicitly vertical; DisplayDirection applies only to non-continuous mode.
      if(!controller.isPageContinuous()){controller.setPageContinuous(true);}
      // API 12+ PDFKit defaults vertical spacing to 10px. Configure the
      // native layout, not a crop, and re-anchor the original saved page.
      controller.setPageSpacing(0,0);
      // loadDocument already requested the original page. Only correct an
      // observed mismatch after the one native spacing configuration.
      this.count=count;this.currentPage=initial;this.seekPage=initial;this.navigation.restore(initial);
      if(controller.getPageIndex()!==initial){controller.goToPage(initial);}
      this.loaded=true;this.publishPage(controller.getPageIndex());
      // A late layout callback is authoritative. If it has not arrived yet,
      // check once without performing another native jump or persisting p0.
      if(this.navigation.pendingPage()>=0){setTimeout(()=>{if(active()&&this.loaded){const page=controller.getPageIndex();this.publishPage(page);this.navigation.settleRestore(page);}},80);}
    } catch (e) {
      if (active()) { this.fail((e as Error).message || '无法打开 PDF 文档'); }
    } finally {
      lease.loading = false;
      if (!active() || !this.loaded) { lease.release(); }
    }
  }
  private publishPage(index:number):void{
    if(!this.navigation.accept(index,this.count)){return;}
    this.currentPage=index;if(!this.seeking){this.seekPage=index;}this.onPageChanged(index);
  }
  private async jump(index: number): Promise<void> {
    const lease=this.lease;const generation=this.generation;
    if(!lease||!this.loaded||!this.active(lease,generation)||!pdfPageCountValid(this.count)){return;}
    const target=pdfPageIndex(index,this.count);
    if(!this.navigation.request(target,this.currentPage)){return;}
    const serial=++this.jumpGeneration;
    try{await lease.source?.checkSourceAsync();
      if(!this.active(lease,generation)||serial!==this.jumpGeneration||!this.loaded){return;}
      if(lease.controller.getPageIndex()!==target){lease.controller.goToPage(target);}
      this.publishPage(lease.controller.getPageIndex());
    }catch(_){if(this.active(lease,generation)&&serial===this.jumpGeneration){this.navigation.manual();this.fail('PDF 原文件不可用，请重新打开');}}
  }
  private search(): void {
    const lease = this.lease; const query = pdfSearchQuery(this.query); const generation = this.generation;
    if (!lease || !this.loaded || lease.retired || !query || this.searchPending) { return; }
    this.jumpGeneration++;this.navigation.manual();
    const serial = ++this.searchGeneration; this.searchPending = true; this.searchCount = 0; this.searchIndex = 0;
    try {
      lease.controller.searchKey(query, (matches: number): void => {
        if (!this.active(lease, generation) || serial !== this.searchGeneration) { return; }
        this.searchPending = false;
        if (!Number.isSafeInteger(matches) || matches <= 0) { this.searchCount = 0; return; }
        this.searchCount = matches;
        try { lease.controller.setSearchIndex(0); } catch (_) {}
      });
    } catch (_) { this.searchPending = false; this.searchCount = 0; }
  }
  private nextMatch(delta: number): void {
    const lease = this.lease;
    if (!lease || !this.loaded || lease.retired || this.searchCount <= 0) { return; }
    const next = (this.searchIndex + delta + this.searchCount) % this.searchCount;
    try { this.jumpGeneration++;this.navigation.manual();lease.controller.setSearchIndex(next); this.searchIndex = next; } catch (_) {}
  }
  private cancelDirectoryLocate():void{
    if(this.directoryLocateTimer>=0){clearTimeout(this.directoryLocateTimer);this.directoryLocateTimer=-1;}
  }
  private locateDirectory():void{
    this.cancelDirectoryLocate();
    if(this.closing||!this.stillCurrent()||!this.directoryOpen||!this.loaded)return;
    this.directoryLocateTimer=setTimeout(()=>{
      this.directoryLocateTimer=-1;
      if(this.closing||!this.stillCurrent()||!this.directoryOpen||!this.loaded)return;
      try{this.directoryScroller.scrollToIndex(Math.max(0,this.directorySelected),false,ScrollAlign.CENTER);}catch(_){}
    },32);
  }
  private onDirectoryVisibility():void{
    if(!this.closing&&this.stillCurrent()&&this.directoryOpen&&this.loaded){
      this.directorySource.configure(this.count,this.outlineRefreshed?this.refreshedOutline:(this.outlineVersion===PDF_OUTLINE_VERSION?this.outlineEntries:[]));
      this.directoryRows=this.directorySource.totalCount();
      this.directorySelected=this.directorySource.currentRow(this.currentPage);
      this.locateDirectory();this.refreshLegacyOutline();
    }else{this.cancelDirectoryLocate();}
  }
  private async refreshLegacyOutline():Promise<void>{
    if(this.outlineVersion===PDF_OUTLINE_VERSION||this.outlineRefreshed||this.outlinePending)return;
    const lease=this.lease,generation=this.generation;
    if(!lease||!this.loaded||!this.active(lease,generation))return;
    this.outlinePending=true;
    try {
      const result=await BookTasks.pdfOutline(this.sourceUri,this.sourceId,this.fingerprint,this.count,(cancel:()=>void):void=>{this.cancelOutline=cancel;if(!this.active(lease,generation)){cancel();}});
      if(!this.active(lease,generation)||!this.loaded)return;
      this.refreshedOutline=result;this.outlineRefreshed=true;
      // A plain-page fallback was available immediately. Upgrade only this
      // reader generation, never navigate or change its saved position.
      if(this.directoryOpen){this.onDirectoryVisibility();}
    }catch(_){/* keep the page fallback and permit a later retry */}
    finally{this.outlinePending=false;this.cancelOutline=undefined;}
  }
  private selectDirectory(row:PdfDirectoryRow):void{
    if(!this.directoryOpen||!this.loaded||this.navigationBusy)return;
    const page=this.directorySource.target(row);
    if(page<0||page>=this.count)return;
    this.onDirectoryOpen(false);
    this.jump(page);
  }
  @Builder directoryPopup(){
    Column(){
      List({scroller:this.directoryScroller,initialIndex:Math.max(0,this.directorySelected),space:2}){
        LazyForEach(this.directorySource,(row:PdfDirectoryRow)=>{
          ListItem(){
            Row(){
              Text(row.title).fontSize(14).fontColor(row.ordinal===this.directorySelected?this.tv().accent:this.tv().text)
                .fontWeight(row.ordinal===this.directorySelected?FontWeight.Medium:FontWeight.Normal)
                .layoutWeight(1).maxLines(2).textOverflow({overflow:TextOverflow.Ellipsis})
              if(row.key.startsWith('o')){Text((row.page+1).toString()).fontSize(11).fontColor(this.tv().muted).margin({left:6}).maxLines(1)}
            }.id('pdfDirectoryItem_'+row.key).width('100%').height(COMIC_DIRECTORY_ROW_HEIGHT)
              .padding({left:12+row.depth*12,right:12}).borderRadius(10)
              .backgroundColor(row.ordinal===this.directorySelected?this.tv().accentSoft:Color.Transparent)
              .accessibilitySelected(row.ordinal===this.directorySelected)
              .accessibilityText(row.title+'，第 '+(row.page+1)+' 页')
              .onClick(()=>this.selectDirectory(row))
          }
        },(row:PdfDirectoryRow):string=>row.key)
      }.id('pdfDirectoryList').width('100%')
        .height(comicDirectoryHeight(this.directoryRows,this.viewportH,this.topInset,this.bottomInset))
        .cachedCount(2).scrollBar(BarState.Auto).edgeEffect(EdgeEffect.Spring)
        .onAppear(()=>this.locateDirectory())
    }.id('pdfDirectoryPanel').width(comicDirectoryWidth(this.viewportW)).padding(6)
  }
  private toggleAt(x:number,y:number):void{
    if(this.closing||!this.stillCurrent()||!this.showControls||this.directoryOpen||!Number.isFinite(x)||!Number.isFinite(y))return;
    this.getUIContext().animateTo({duration:150,curve:Curve.EaseOut},():void=>{
      this.chrome=!this.chrome;this.onChromeChanged(this.chrome);
    });
  }
  private zoomAt():void{
    const lease=this.lease;
    if(!lease||!this.loaded||!this.active(lease,this.generation)||this.directoryOpen||this.navigationBusy)return;
    try{
      const controller=lease.controller;
      if(controller.getPageFit()!==pdfService.PageFit.FIT_WIDTH){
        controller.setPageFit(pdfService.PageFit.FIT_WIDTH);
      }else{
        const current=controller.getPageZoom();
        if(!Number.isFinite(current)||current<=0)return;
        // PDFKit handles document scaling and native panning without raster snapshots.
        controller.setPageZoom(Math.min(10,current*2));
      }
    }catch(_){}
  }
  @Builder pdfToolbar(){
    Row(){
      Button({type:ButtonType.Circle}){
        Stack({alignContent:Alignment.Center}){AppIcon({name:'chevron-left',iconSize:20,centeredBack:true,themeKey:this.appUiThemeKey})}
          .width(20).height(20).hitTestBehavior(HitTestMode.None)
      }.id('pdfReaderBack').width(40).height(40).padding(0).responseRegion({x:-4,y:-4,width:48,height:48})
        .backgroundColor(this.tv().surface).border({width:0.5,color:this.tv().border})
        .shadow({radius:10,color:'#2b1f2b23',offsetY:3}).accessibilityText(appUiText('返回书架', this.appUiLanguage)).onClick(()=>this.onExit())
      Row(){
        Row(){
          Text(this.title || 'PDF').fontSize(14).fontColor(this.tv().text).flexShrink(1).maxLines(1).textOverflow({overflow:TextOverflow.Ellipsis})
        }.height(34).padding({left:12,right:12}).backgroundColor(this.tv().surface).borderRadius(17)
          .border({width:0.5,color:this.tv().border}).shadow({radius:10,color:'#2b1f2b23',offsetY:3})
          .constraintSize({maxWidth:'100%'}).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
      }.layoutWeight(1).padding({left:8,right:8}).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
      Button({type:ButtonType.Circle}){
        AppIcon({name:'menu',iconSize:18,themeKey:this.appUiThemeKey})
      }.id('pdfDirectoryToggle').width(40).height(40).padding(0).responseRegion({x:-4,y:-4,width:48,height:48})
        .backgroundColor(this.tv().surface).border({width:0.5,color:this.tv().border})
        .shadow({radius:10,color:'#2b1f2b23',offsetY:3})
        .accessibilityText(appUiText('目录', this.appUiLanguage)).enabled(this.loaded&&this.count>0&&!this.navigationBusy)
        .onClick(()=>this.onDirectoryOpen(!this.directoryOpen))
        .bindPopup(this.directoryOpen,{
          builder:this.directoryPopup,placement:Placement.BottomRight,targetSpace:6,
          width:comicDirectoryWidth(this.viewportW),enableArrow:false,autoCancel:true,
          showInSubWindow:false,focusable:true,mask:{color:Color.Transparent},popupColor:this.tv().surface,
          radius:18,backgroundBlurStyle:BlurStyle.NONE,shadow:{radius:16,color:this.tv().dark?'#66000000':'#2b1f2b23',offsetY:4},
          transition:menuRevealTransition(),
          onStateChange:(event)=>{if(event.isVisible){this.locateDirectory();}else if(this.directoryOpen){this.onDirectoryOpen(false);}}
        })
    }.id('pdfTopToolbar').width('100%').height(READER_TOOLBAR_HEIGHT).padding({left:8,right:8})
      .position({left:0,top:this.topInset}).transition(TransitionEffect.OPACITY)
    if(this.loaded&&this.count>0){
      Row({space:8}){
        Button(appUiText('上一本', this.appUiLanguage)).id('pdfPreviousBook').height(READER_OVERLAY_ACTION_VISUAL).constraintSize({minWidth:READER_OVERLAY_TOUCH})
          .responseRegion({x:0,y:-readerTouchInset(READER_OVERLAY_ACTION_VISUAL),width:'100%',height:READER_OVERLAY_TOUCH})
          .fontSize(12).backgroundColor(Color.Transparent).fontColor(this.tv().text)
          .accessibilityText(appUiText('上一本', this.appUiLanguage)).enabled(this.previousAvailable&&!this.navigationBusy).onClick(()=>this.onOpenAdjacent(-1))
        Slider({value:this.seekPage,min:0,max:Math.max(1,this.count-1),step:1}).layoutWeight(1).height(READER_OVERLAY_TOUCH)
          .trackThickness(2).blockSize({width:14,height:14}).selectedColor(this.tv().accent).trackColor(this.tv().border).blockColor(this.tv().accent)
          .enabled(this.count>1&&!this.navigationBusy)
          .onTouch((event:TouchEvent)=>{if(event.type===TouchType.Cancel){this.seeking=false;this.seekPage=this.currentPage;}})
          .onChange((value:number,mode:SliderChangeMode):void=>{
            this.seekPage=Math.round(value);this.seeking=mode!==SliderChangeMode.End&&mode!==SliderChangeMode.Click;
            if(!this.seeking){this.jump(this.seekPage);}
          })
        Text((this.seekPage+1)+' / '+this.count).fontSize(12).fontColor(this.tv().muted).maxLines(1)
        Button(appUiText('下一本', this.appUiLanguage)).id('pdfNextBook').height(READER_OVERLAY_ACTION_VISUAL).constraintSize({minWidth:READER_OVERLAY_TOUCH})
          .responseRegion({x:0,y:-readerTouchInset(READER_OVERLAY_ACTION_VISUAL),width:'100%',height:READER_OVERLAY_TOUCH})
          .fontSize(12).backgroundColor(Color.Transparent).fontColor(this.tv().text)
          .accessibilityText(appUiText('下一本', this.appUiLanguage)).enabled(this.nextAvailable&&!this.navigationBusy).onClick(()=>this.onOpenAdjacent(1))
      }.width('96%').padding({left:12,right:12,top:1,bottom:1}).borderRadius(18).backgroundColor(this.tv().surface)
        .position({left:'2%',bottom:this.bottomInset+8}).transition(TransitionEffect.OPACITY)
    }
  }
  build() {
    Stack({alignContent:Alignment.Center}){
      if(this.errorMessage){
        Column({space:16}){
          Text(appUiText(this.errorMessage, this.appUiLanguage)).fontSize(16).fontColor('#222222')
          Button({type:ButtonType.Circle}){AppIcon({name:'chevron-left',iconSize:20,centeredBack:true,themeKey:this.appUiThemeKey})}
            .width(40).height(40).backgroundColor(this.tv().surface).border({width:0.5,color:this.tv().border}).accessibilityText(appUiText('返回书架', this.appUiLanguage)).onClick(()=>this.onExit())
        }.padding(18)
      }else if(this.mounted&&this.lease){
        PdfView({controller:this.lease.controller,pageLayout:pdfService.PageLayout.LAYOUT_SINGLE,
          isContinuous:true,showScroll:false,pageFit:pdfService.PageFit.FIT_WIDTH})
          .id('pdfContinuousSurface').width('100%').height('100%').onAppear(()=>{this.load();})
          .onTouch((event:TouchEvent)=>{if(event.type===TouchType.Down&&this.loaded){this.jumpGeneration++;this.navigation.manual();}if(event.type===TouchType.Up||event.type===TouchType.Cancel){this.onViewportSettled();}})
          .onAreaChange((_:Area,next:Area)=>{this.viewportW=Number(next.width);this.viewportH=Number(next.height);})
          .parallelGesture(GestureGroup(GestureMode.Exclusive,
            TapGesture({count:2,fingers:1}).onAction(()=>this.zoomAt()),
            TapGesture({count:1,fingers:1}).onAction((event:GestureEvent)=>{
              if(event.fingerList.length){this.toggleAt(event.fingerList[0].localX,event.fingerList[0].localY);}
            })))
        if(!this.loaded){LoadingProgress().width(36).height(36)}
      }else{LoadingProgress().width(36).height(36)}
      if(this.showControls&&this.chrome&&!this.errorMessage){this.pdfToolbar()}
    }.width('100%').height('100%').backgroundColor(Color.White)
  }
}
import { image } from '@kit.ImageKit';
import { FolderCoverFrames } from '../service/FolderCoverFrames';
import { Book } from '../model/Books';
import { CoverThumbnails } from '../service/CoverThumbnails';
import { currentCoverPath } from '../model/CoverQuality';

interface CoverDecodeEvent { loadingStatus:number; }

/** A warmed thumbnail updates only its own lazy cell, never the folder list. */
@Component
export struct FolderCoverImage {
  @Prop @Watch('coverChanged') book:Book=new Book();
  @Prop coverBackground:string='';
  @Prop mini:boolean=false;
  @Prop recent:boolean=false;
  @Prop allowUpgrade:boolean=true;
  @State path:string='';
  @State frame:image.PixelMap|undefined=undefined;
  frames?:FolderCoverFrames;
  private detachFrame?:()=>void;
  private frameObserver?:((pixel:image.PixelMap|undefined)=>void);
  private active:boolean=false;
  private revision:number=0;
  private appearedAt:number=0;
  private painted:boolean=false;
  private sourceKey:string='';
  aboutToAppear():void{this.appearedAt=Date.now();this.active=true;this.coverChanged();}
  aboutToDisappear():void{this.active=false;this.revision++;this.detachFrame?.();this.detachFrame=undefined;this.frameObserver=undefined;this.frame=undefined;this.sourceKey='';}
  private connectFrame(path:string):void{
    this.detachFrame?.();this.detachFrame=undefined;this.frameObserver=undefined;this.frame=undefined;this.painted=false;
    if(this.active&&this.frames){
      // Only claim a map already prepared when the Image mounts. Never replace
      // a native asynchronous file source with a late speculative PixelMap.
      let claiming=true;
      this.frameObserver=(pixel:image.PixelMap|undefined):void=>{if(claiming&&this.active&&path===this.path&&!this.painted){this.frame=pixel;}};
      this.detachFrame=this.frames.observe(path,this.frameObserver,this.book.fingerprint,this.mini?'mini':this.recent?'recent':'');
      claiming=false;
    }
  }
  private coverChanged():void{
    const key=JSON.stringify([this.book.id,this.book.cache,this.book.cover,this.book.format,this.book.fingerprint,this.mini,this.recent]);
    if(this.sourceKey===key){return;}this.sourceKey=key;
    const revision=++this.revision;
    this.path=CoverThumbnails.displayPath(this.book);this.connectFrame(this.path);
    if(this.allowUpgrade&&this.active&&this.book.cache&&this.book.cover&&!currentCoverPath(this.book.cover)){
      // A completed upgrade stays in the thumbnail cache. A mounted Image
      // keeps its selected source until its actual book-cover identity changes.
      const active=():boolean=>this.active&&revision===this.revision;
      setTimeout(()=>{if(active()){CoverThumbnails.prepare([this.book],1,active).catch((_error:Error):void=>{});}},this.frames?250:0);
    }
  }
  private paintHandler(path:string,revision:number,fingerprint:string,observer?:((pixel:image.PixelMap|undefined)=>void)):((event?:CoverDecodeEvent)=>void){
    return (event?:CoverDecodeEvent):void=>{
      // SDK status 0 is data loaded, not decoded. Status 1 confirms native
      // decode only; this does not assert compositor pixels are presented.
      if(event?.loadingStatus===1&&this.active&&!this.painted&&revision===this.revision&&path===this.path&&observer===this.frameObserver){
        this.painted=true;this.frames?.recordPaint(path,Date.now()-this.appearedAt,this.frame!==undefined,fingerprint,observer,this.mini?'mini':this.recent?'recent':'');
      }
    };
  }
  // Every real cover fills the unchanged card with native proportional center cropping.
  // Generated TXT covers are rendered by their existing separate component.
  private frameFit():ImageFit{return ImageFit.Cover;}
  build(){
    Image(this.frame?this.frame:'file://'+(this.path||this.book.cover)).id((this.mini?'folderImage_':'epubCover_')+this.book.id)
      .syncLoad(false).autoResize(true).width('100%').height('100%').objectFit(this.frameFit())
      .onComplete(this.paintHandler(this.path,this.revision,this.book.fingerprint,this.frameObserver))
      .backgroundColor(this.coverBackground).draggable(false).hitTestBehavior(HitTestMode.None)
  }
}

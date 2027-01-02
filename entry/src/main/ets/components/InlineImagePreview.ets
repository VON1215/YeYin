import { appUiText } from '../service/AppUiText';
import { appThemeFor } from '../model/AppTheme';
import { AppIcon } from './AppIcon';
import { inlineImageGeometry, inlineImagePan, InlineImageGeometry } from '../model/InlineImageGeometry';

@Component
export struct InlineImagePreview {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @Prop uri:string='';
  @Prop alt:string='';
  @Prop ratio:number=1;
  @Prop paper:string='#111111';
  @Prop themeKey:string='';
  @Prop topInset:number=0;
  onClose:()=>void=():void=>{};
  @Prop saving:boolean=false;
  onSave:(toGallery:boolean)=>void=(_:boolean):void=>{};
  @State viewWidth:number=0;
  @State viewHeight:number=0;
  @State x:number=0;
  @State y:number=0;
  @State failed:boolean=false;
  private panStartX:number=0;
  private panStartY:number=0;
  private geometry():InlineImageGeometry {
    return inlineImageGeometry(this.viewWidth,this.viewHeight,this.ratio,this.getUIContext().vp2px(1));
  }
  private resize(w:number,h:number):void{
    this.viewWidth=w;this.viewHeight=h;const g=this.geometry();
    this.x=inlineImagePan(this.x,g.panX);this.y=inlineImagePan(this.y,g.panY);
  }
  @Builder imageSaveMenu(){
    Menu(){
      MenuItem({content:'保存到图库'}).id('readerZoomImageSaveGallery').enabled(!this.saving).onClick(()=>this.onSave(true))
      MenuItem({content:'保存到文件'}).id('readerZoomImageSave').enabled(!this.saving).onClick(()=>this.onSave(false))
    }
  }
  build(){
    Stack({alignContent:Alignment.Center}){
      // The interactive image and the close control are siblings. The image
      // recognizer cannot compete with a click on the overlaid close button.
      Stack({alignContent:Alignment.Center}){
      if(this.viewWidth>0&&this.viewHeight>0&&!this.failed){
        // The child layout is viewport-sized; transform uniformly enlarges
        // the contained original while sourceSize requests a bounded decode.
        Image(this.uri).id('readerInlineImageZoomImage')
          .width('100%').height('100%').objectFit(ImageFit.Contain)
          .sourceSize({width:this.getUIContext().px2vp(this.geometry().decodeWidth),height:this.getUIContext().px2vp(this.geometry().decodeHeight)})
          .syncLoad(false).interpolation(ImageInterpolation.High).draggable(false)
          .scale({x:2,y:2}).translate({x:this.x,y:this.y})
          .accessibilityText(this.alt||'插图')
          .bindContextMenu(this.imageSaveMenu(),ResponseType.LongPress)
          .onError(()=>{this.failed=true;})
      }else if(this.failed){Text(appUiText('图片无法读取', this.appUiLanguage)).fontColor('#888888').fontSize(14)}
      }.id('readerInlineImageZoomSurface').width('100%').height('100%').clip(true)
        .gesture(GestureGroup(GestureMode.Exclusive,
          TapGesture({count:2,fingers:1}).onAction(()=>this.onClose()),
          PanGesture({fingers:1,direction:PanDirection.All,distance:10})
            .onActionStart(()=>{this.panStartX=this.x;this.panStartY=this.y;})
            .onActionUpdate((event:GestureEvent)=>{const g=this.geometry();
              this.x=inlineImagePan(this.panStartX+event.offsetX,g.panX);
              this.y=inlineImagePan(this.panStartY+event.offsetY,g.panY);
            })))
      Button({type:ButtonType.Circle}){
        Stack(){AppIcon({name:'x',iconSize:18,themeKey:this.themeKey})}.width(18).height(18).hitTestBehavior(HitTestMode.None)
      }.id('readerInlineImageZoomClose').width(40).height(40).position({x:12,y:this.topInset+8})
        .backgroundColor(appThemeFor(this.themeKey).surface).border({width:0.5,color:appThemeFor(this.themeKey).border})
        .responseRegion({x:-4,y:-4,width:48,height:48}).zIndex(1).hitTestBehavior(HitTestMode.Block).accessibilityText(appUiText('关闭图片预览', this.appUiLanguage)).onClick(()=>this.onClose())
    }.id('readerInlineImageZoom').width('100%').height('100%').backgroundColor(this.paper).clip(true)
      .onAreaChange((_:Area,area:Area)=>this.resize(Number(area.width),Number(area.height)))
      .hitTestBehavior(HitTestMode.BLOCK_HIERARCHY)

  }
}

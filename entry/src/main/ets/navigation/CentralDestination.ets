import { AppRouteName, AppRouteParams, AppRoutePort, BoundAppRoute } from './AppRoutePort';
import { ReadingRecordsBody } from '../pages/ReadingRecords';
import { ListeningBody } from '../pages/Listening';
import { ReaderFormatBody } from '../pages/Reader';
import { PlayerBody } from '../pages/Player';
import { SettingsIslandHost } from '../pages/Settings';
import { parseReaderSpeechAnchor } from '../service/ReaderSpeechReturn';

export class CentralRouteEntry {
  id:number=0;
  name:AppRouteName='Index';
  params:AppRouteParams={};
  deferredShelfReader:boolean=false;
}
@Component
export struct CentralDestination {
  @Prop name:string='';
  @Prop entry:CentralRouteEntry=new CentralRouteEntry();
  @Prop hostVisible:boolean=false;
  @Prop ownerId:number=-1;
  @Prop shelfReaderAnchor:string='';
  @State private localVisible:boolean=false;
  @State private readingRecordsShown:boolean=false;
  @State private settingsShown:boolean=false;
  @State private readerNavigationHidden:boolean=false;
  private disposed:boolean=false;
  onOpen:(id:number,name:AppRouteName,params:AppRouteParams)=>Promise<void>=async (_:number,__ :AppRouteName,___:AppRouteParams):Promise<void>=>{};
  onPop:(id:number)=>void=(_:number):void=>{};
  onIndex:(id:number)=>void=(_:number):void=>{};
  onReaderReturn:(id:number,anchor:string)=>boolean=(_:number,__:string):boolean=>false;
  onActivate:(id:number,back:()=>void)=>void=(_:number,__:()=>void):void=>{};
  onHide:(id:number)=>void=(_:number):void=>{};
  onSettled:(id:number)=>void=(_:number):void=>{};
  isOwner:(id:number)=>boolean=(_:number):boolean=>false;
  private route:AppRoutePort=new BoundAppRoute({
    active:():boolean=>!this.disposed&&this.hostVisible&&this.localVisible&&this.isOwner(this.entry.id),
    push:(name:AppRouteName,params:AppRouteParams):Promise<void>=>this.onOpen(this.entry.id,name,params),
    pop:():void=>this.onPop(this.entry.id), popToIndex:():void=>this.onIndex(this.entry.id),
    returnToReader:(anchor:string):boolean=>this.name==='Player'&&this.onReaderReturn(this.entry.id,anchor)
  });
  private back():void {
    if(this.name==='Reader' && this.entry.params.fromShelfPlayerReturn===true && parseReaderSpeechAnchor(this.entry.params.readerSpeechAnchor||'')!==undefined){this.route.backToIndex();}
    else {this.route.back();}
  }
  private shown():void{if(!this.disposed){this.readerNavigationHidden=false;this.localVisible=true;this.onActivate(this.entry.id,():void=>this.back());}}
  private hidden():void{this.readingRecordsShown=false;this.settingsShown=false;this.localVisible=false;this.onHide(this.entry.id);}
  aboutToDisappear():void{this.disposed=true;this.route.setBackHandler(undefined);this.hidden();}
  build() {
    NavDestination() {
      if(this.name==='ReadingRecords') {
        ReadingRecordsBody({route:this.route,params:this.entry.params,hostVisible:this.hostVisible&&this.localVisible&&this.ownerId===this.entry.id,navigationShown:this.readingRecordsShown})
      } else if(this.name==='Listening') {
        ListeningBody({route:this.route,params:this.entry.params,hostVisible:this.hostVisible&&this.localVisible&&this.ownerId===this.entry.id})
      } else if(this.name==='Reader') {
        if(!this.entry.deferredShelfReader) {
          ReaderFormatBody({route:this.route,params:this.entry.params,navigationHidden:this.readerNavigationHidden,hostVisible:this.hostVisible&&this.localVisible&&this.ownerId===this.entry.id})
        } else if(this.shelfReaderAnchor) {
          ReaderFormatBody({route:this.route,params:{readerSpeechAnchor:this.shelfReaderAnchor},navigationHidden:this.readerNavigationHidden,
            hostVisible:this.hostVisible&&this.localVisible&&this.ownerId===this.entry.id})
        }
      } else if(this.name==='Player') {
        PlayerBody({route:this.route,params:this.entry.params,hostVisible:this.hostVisible&&this.localVisible&&this.ownerId===this.entry.id})
      } else if(this.name==='Settings') {
        SettingsIslandHost({route:this.route,params:this.entry.params,hostVisible:this.hostVisible&&this.localVisible&&this.ownerId===this.entry.id,navigationShown:this.settingsShown})
      }
    }.hideTitleBar(true).onWillShow(():void=>this.shown()).onShown(():void=>{this.shown();if(this.name==='ReadingRecords'){this.readingRecordsShown=true;}else if(this.name==='Settings'){this.settingsShown=true;}})
      .onWillHide(():void=>this.hidden()).onHidden(():void=>{this.readerNavigationHidden=true;this.hidden();}).onDisAppear(():void=>{this.hidden();this.onSettled(this.entry.id);})
      .onBackPressed(():boolean=>{this.back();return true;})
  }
}

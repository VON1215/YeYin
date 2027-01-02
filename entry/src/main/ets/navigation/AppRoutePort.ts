// Host-bound interface common to reusable page bodies and legacy wrappers.
export type AppRouteName = 'Index' | 'Reader' | 'Settings' | 'Listening' | 'VoiceManager' | 'AnalysisSettings' | 'CastLibrary' | 'ReplacementRules' | 'ReadingRecords' | 'Player' | 'DataStorage' | 'WebDavSettings' | 'About';
export interface AppRouteParams {
  section?: string;
  licenseId?: string;
  uiLanguage?: string;
  analysisNew?: boolean;
  analysisEditId?: string;
  openListening?: string;
  readerSpeechAnchor?: string;
  fromShelfPlayerReturn?: boolean;
  playerSpeechAnchor?: string;
  fromShelfListening?: boolean;
  comicFolderScope?: string;
}
export interface AppRoutePort {
  push(name: AppRouteName, params?: AppRouteParams): Promise<void>;
  back(): void;
  backToIndex(): void;
  returnToReader?: (anchor: string) => boolean;
  active(): boolean;
  setBackHandler(handler: (() => boolean) | undefined): void;
}
export interface AppRouteDriver {
  active(): boolean;
  push(name: AppRouteName, params: AppRouteParams): Promise<void>;
  pop(): void;
  popToIndex(): void;
  returnToReader?: (anchor: string) => boolean;
}
const ROUTES: AppRouteName[] = ['Index','Reader','Settings','Listening','VoiceManager','AnalysisSettings','CastLibrary','ReplacementRules','ReadingRecords','Player','DataStorage','WebDavSettings','About'];
function fields(name: AppRouteName): string[] {
  if (name === 'Settings') return ['section'];
  if (name === 'About') return ['section','licenseId','uiLanguage'];
  if (name === 'AnalysisSettings') return ['analysisNew','analysisEditId'];
  if (name === 'Reader') return ['openListening','readerSpeechAnchor','fromShelfPlayerReturn','comicFolderScope'];
  if (name === 'Player') return ['playerSpeechAnchor','fromShelfListening'];
  return [];
}
function checkString(value:string | undefined, max:number): void {
  if(value!==undefined && (typeof value!=='string'||value.length>max)) throw new Error('Invalid route string');
}
function checkBoolean(value:boolean | undefined): void {
  if(value!==undefined && typeof value!=='boolean') throw new Error('Invalid route flag');
}
export function validateAppRoute(name: AppRouteName, input:AppRouteParams = {}): AppRouteParams {
  if (!ROUTES.includes(name)||input===null||typeof input!=='object'||Array.isArray(input)) throw new Error('Unknown route or parameters');
  const allowed=fields(name);
  for(const k of Object.keys(input)) if(!allowed.includes(k)) throw new Error('Invalid route field');
  checkString(input.comicFolderScope,4096);checkString(input.section,256);checkString(input.licenseId,256);checkString(input.uiLanguage,256);checkString(input.analysisEditId,256);checkString(input.openListening,1);checkString(input.readerSpeechAnchor,16384);checkString(input.playerSpeechAnchor,16384);
  checkBoolean(input.analysisNew);checkBoolean(input.fromShelfPlayerReturn);checkBoolean(input.fromShelfListening);
  if(name==='Settings'&&input.section!==undefined&&!['','account','appearance','language','shelf','multiRole','voices','reader','other'].includes(input.section)) throw new Error('Invalid settings section');
  if(input.openListening!==undefined&&input.openListening!==''&&input.openListening!=='1')throw new Error('Invalid reader option');
  if(input.analysisNew===true&&input.analysisEditId)throw new Error('Conflicting editor options');
  // Copy a narrow, typed value. Route params contain no book objects, tokens or payloads.
  const out:AppRouteParams={};
  if(input.section!==undefined)out.section=input.section;
  if(input.licenseId!==undefined)out.licenseId=input.licenseId;
  if(input.uiLanguage!==undefined)out.uiLanguage=input.uiLanguage;
  if(input.analysisNew!==undefined)out.analysisNew=input.analysisNew;
  if(input.analysisEditId!==undefined)out.analysisEditId=input.analysisEditId;
  if(input.openListening!==undefined)out.openListening=input.openListening;
  if(input.readerSpeechAnchor!==undefined)out.readerSpeechAnchor=input.readerSpeechAnchor;
  if(input.fromShelfPlayerReturn!==undefined)out.fromShelfPlayerReturn=input.fromShelfPlayerReturn;
  if(input.playerSpeechAnchor!==undefined)out.playerSpeechAnchor=input.playerSpeechAnchor;
  if(input.fromShelfListening!==undefined)out.fromShelfListening=input.fromShelfListening;
  if(input.comicFolderScope!==undefined)out.comicFolderScope=input.comicFolderScope;
  return out;
}
export class BoundAppRoute implements AppRoutePort {
  private driver:AppRouteDriver;
  private pending:boolean=false;
  private gate:(()=>boolean)|undefined=undefined;
  returnToReader?: (anchor: string) => boolean;
  constructor(driver:AppRouteDriver){
    this.driver=driver;
    const revealReader=driver.returnToReader;
    if(revealReader){this.returnToReader=(anchor:string):boolean=>this.active()&&!this.pending&&revealReader(anchor);}
  }
  active():boolean{return this.driver.active();}
  setBackHandler(handler:(()=>boolean)|undefined):void{this.gate=handler;}
  async push(name:AppRouteName,params?:AppRouteParams):Promise<void>{
    if(!this.active()||this.pending||name==='Index')throw new Error('Route unavailable');
    const copy=validateAppRoute(name,params);this.pending=true;
    try{await this.driver.push(name,copy);}finally{this.pending=false;}
  }
  back():void{if(this.active()&&!this.pending&&!(this.gate&&this.gate()))this.driver.pop();}
  backToIndex():void{if(this.active()&&!this.pending&&!(this.gate&&this.gate()))this.driver.popToIndex();}
}
export class RouteVisibility {
  private top:boolean=false;
  private foreground:boolean=false;
  private visible:boolean=false;
  private dead:boolean=false;
  private show:()=>void;
  private hide:()=>void;
  private destroy:()=>void;
  constructor(show:()=>void,hide:()=>void,destroy:()=>void){this.show=show;this.hide=hide;this.destroy=destroy;}
  setTop(value:boolean):void{this.top=value;this.reconcile();}
  setForeground(value:boolean):void{this.foreground=value;this.reconcile();}
  private reconcile():void{const next=!this.dead&&this.top&&this.foreground;if(next===this.visible)return;this.visible=next;if(next)this.show();else this.hide();}
  dispose():void{if(this.dead)return;this.dead=true;this.reconcile();this.destroy();}
}
// Required ArkTS component field initializer; no route can escape before injection.
export function unboundAppRoute(): AppRoutePort {
  return new BoundAppRoute({active:():boolean=>false,push:async (_:AppRouteName,__:AppRouteParams):Promise<void>=>{throw new Error('No route host');},pop:():void=>{},popToIndex:():void=>{}});
}

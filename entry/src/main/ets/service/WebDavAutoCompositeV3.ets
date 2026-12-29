import { WebDavSync } from './WebDavSync';
import { ReadingDataCompositeOperationsV3, CompositeRestoreSelectionV3 } from './ReadingDataCompositeOperationsV3';
import { ProgressAutoProvider } from './ProgressAutoProvider';
import { canonicalSyncV4 } from '../model/ReadingDataSyncV4';
import { ReadingDataSyncOperationsV4, SyncRestoreResultV4 } from './ReadingDataSyncOperationsV4';

export type WebDavCompositeV3AutoState = 'idle'|'running'|'success'|'partial'|'failed';
/** Full-scope auto operation is independently opted in and never runs while
 * reading, audio is active, shelf hidden, or the consent epoch changed. */
export class WebDavAutoCompositeV3 {
  private static visible:boolean=false;
  private static generation:number=0;
  private static timer:number=-1;
  private static running?:Promise<void>;
  private static callback?:()=>void;
  private static retryEntry:boolean=false;
  private static lastAttempt:number=0;
  private static outcome:WebDavCompositeV3AutoState='idle';
  private static outcomeEpoch:number=-1;
  static status():WebDavCompositeV3AutoState { return WebDavAutoCompositeV3.outcomeEpoch===WebDavSync.compositeV3AutoGeneration()?WebDavAutoCompositeV3.outcome:'idle'; }
  static setShelfVisible(visible:boolean,callback?:()=>void):void {
    if(visible&&callback){WebDavAutoCompositeV3.callback=callback;}
    if(visible===WebDavAutoCompositeV3.visible){return;}
    WebDavAutoCompositeV3.visible=visible;++WebDavAutoCompositeV3.generation;
    if(WebDavAutoCompositeV3.timer>=0){clearTimeout(WebDavAutoCompositeV3.timer);WebDavAutoCompositeV3.timer=-1;}
    if(!visible){WebDavAutoCompositeV3.callback=undefined;WebDavAutoCompositeV3.retryEntry=false;return;}
    if(WebDavAutoCompositeV3.running){WebDavAutoCompositeV3.retryEntry=true;}else{WebDavAutoCompositeV3.schedule();}
  }
  private static schedule():void{
    if(!WebDavAutoCompositeV3.visible||WebDavAutoCompositeV3.timer>=0){return;}
    const generation=WebDavAutoCompositeV3.generation;
    const wait=Math.max(250,15000-(Date.now()-WebDavAutoCompositeV3.lastAttempt));
    WebDavAutoCompositeV3.timer=setTimeout(():void=>{
      WebDavAutoCompositeV3.timer=-1;if(generation===WebDavAutoCompositeV3.generation){WebDavAutoCompositeV3.requestSync().catch(()=>{});}
    },wait);
  }
  static requestSync():Promise<void>{
    if(!WebDavAutoCompositeV3.visible||!ReadingDataCompositeOperationsV3.idle()){return Promise.resolve();}
    if(WebDavAutoCompositeV3.running){return WebDavAutoCompositeV3.running;}
    if(Date.now()-WebDavAutoCompositeV3.lastAttempt<15000){return Promise.resolve();}
    const generation=WebDavAutoCompositeV3.generation;
    const task=WebDavAutoCompositeV3.run(generation);WebDavAutoCompositeV3.running=task;
    task.finally(():void=>{
      if(WebDavAutoCompositeV3.running!==task){return;}
      WebDavAutoCompositeV3.running=undefined;
      if(WebDavAutoCompositeV3.outcome==='running'){WebDavAutoCompositeV3.outcome='idle';}
      if(WebDavAutoCompositeV3.retryEntry&&WebDavAutoCompositeV3.visible){WebDavAutoCompositeV3.retryEntry=false;WebDavAutoCompositeV3.schedule();}
    }).catch(()=>{});
    return task;
  }
  private static async run(generation:number):Promise<void>{
    const current=():boolean=>generation===WebDavAutoCompositeV3.generation&&WebDavAutoCompositeV3.visible&&ReadingDataCompositeOperationsV3.idle();
    let token='';
    try{
      if(!current()||!(await WebDavSync.compositeV3AutoEnabled())||!current()){return;}
      const config=await WebDavSync.compositeV3Configuration();
      const consentEpoch=WebDavSync.compositeV3AutoGeneration();
      if(!current()||!config.key||!config.destination){return;}
      const guard=():boolean=>current()&&WebDavSync.compositeV3ConfigurationCurrent(config.key,consentEpoch);
      if(!guard()){return;}
      WebDavAutoCompositeV3.lastAttempt=Date.now();WebDavAutoCompositeV3.outcomeEpoch=consentEpoch;WebDavAutoCompositeV3.outcome='running';
      const local=await ReadingDataSyncOperationsV4.snapshot(guard);if(!guard()){return;}
      const preview=await WebDavSync.prepareCompositeV3Upload(local,config.key,config.destination,guard,true);token=preview.token;
      if(!guard()||!preview.candidate){return;}
      const selection=new CompositeRestoreSelectionV3();selection.preferences=true;selection.listening=true;
      selection.systemVoices=true;selection.toc=true;selection.shelfSort=true;
      const differs=canonicalSyncV4(local)!==canonicalSyncV4(preview.candidate);
      // Detect local-domain conflicts before remote commit, not after.
      if(differs){await ReadingDataSyncOperationsV4.preview(preview.candidate,selection,guard);}
      if(!guard()){return;}
      const committed=await WebDavSync.commitCompositeV3AutoUpload(token,config.key,config.destination,guard);
      if(!guard()){return;}
      if(canonicalSyncV4(local)!==canonicalSyncV4(committed.archive)){
        const result=await ProgressAutoProvider.exclusive(async ():Promise<SyncRestoreResultV4>=>{
          if(!guard()){throw new Error('V3 automatic operation canceled');}
          return ReadingDataSyncOperationsV4.restoreAutoLocked(committed.archive,selection,config.key,config.destination,consentEpoch,guard);
        });
        // A partial local transaction is still a change to the shelf, not a
        // success. The next genuine shelf entry can retry idempotent domains.
        if(!result.complete){WebDavAutoCompositeV3.outcome='partial';if(guard()){WebDavAutoCompositeV3.callback?.();}return;}
        if(guard()){WebDavAutoCompositeV3.callback?.();}
      }
      if(guard()){WebDavAutoCompositeV3.outcome='success';}
    }catch(_){if(current()){WebDavAutoCompositeV3.outcome='failed';}}
    finally{if(token){WebDavSync.discard(token);}}
  }
}

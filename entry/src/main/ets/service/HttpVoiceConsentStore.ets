import { Library } from './Library';
export class HttpVoiceGrantRecord { id:string=''; binding:string=''; }
const KEY='legacyHttpVoiceConsentsV1';
/** One local-only atomic registry. Never exported; no tokens, hosts or text. */
export class HttpVoiceConsentStore {
  private static revision:number=0;
  private static blocked:boolean=false;
  private static queue:Promise<void>=Promise.resolve();
  private static listeners:Set<()=>void>=new Set<()=>void>();
  static generation():number{return HttpVoiceConsentStore.revision;}
  static currentGeneration(g:number):boolean{return g===HttpVoiceConsentStore.revision&&!HttpVoiceConsentStore.blocked;}
  static subscribeChanged(listener:()=>void):()=>void {
    HttpVoiceConsentStore.listeners.add(listener);return ():void=>{HttpVoiceConsentStore.listeners.delete(listener);};
  }
  private static changed():void {
    HttpVoiceConsentStore.revision++;
    HttpVoiceConsentStore.listeners.forEach((listener:()=>void):void=>{try{listener();}catch(_){}});
  }
  private static valid(row:HttpVoiceGrantRecord):boolean {
    return !!row&&Object.keys(row).length===2&&/^custom:[a-f0-9-]{36}$/i.test(row.id)&&/^[a-f0-9]{64}$/.test(row.binding);
  }
  private static async read():Promise<HttpVoiceGrantRecord[]> {
    const raw=await Library.readSettingsPreference(KEY,'[]');
    if(raw.length>200000)throw new Error('HTTP授权记录无效');
    const rows=JSON.parse(raw) as HttpVoiceGrantRecord[];
    if(!Array.isArray(rows)||rows.length>1000||rows.some((row:HttpVoiceGrantRecord):boolean=>!HttpVoiceConsentStore.valid(row))||
      new Set(rows.map((row:HttpVoiceGrantRecord):string=>row.id)).size!==rows.length)throw new Error('HTTP授权记录无效');
    return rows;
  }
  /** Cheap candidate prefilter for list display only. The caller still checks
   * the current exact template binding; a candidate ID is not authorization. */
  static async candidateIds(g:number):Promise<Set<string>>{
    if(!HttpVoiceConsentStore.currentGeneration(g)){return new Set<string>();}
    try{const rows=await HttpVoiceConsentStore.read();return HttpVoiceConsentStore.currentGeneration(g)?
      new Set<string>(rows.map((row:HttpVoiceGrantRecord):string=>row.id)):new Set<string>();}
    catch(_){return new Set<string>();}
  }
  static async current(id:string,binding:string):Promise<boolean> {
    const g=HttpVoiceConsentStore.revision;
    if(!HttpVoiceConsentStore.currentGeneration(g))return false;
    try{const rows=await HttpVoiceConsentStore.read();return HttpVoiceConsentStore.currentGeneration(g)&&rows.some((row:HttpVoiceGrantRecord):boolean=>row.id===id&&row.binding===binding);}
    catch(_){return false;}
  }
  /** One write for an explicitly approved selected group. Failure leaves the
   * entire process blocked until a durable next change, not a stale grant. */
  static change(approved:HttpVoiceGrantRecord[],revokedIds:string[],validate?:()=>Promise<boolean>,expandRevocations?:()=>Promise<string[]>):Promise<void> {
    HttpVoiceConsentStore.blocked=true;HttpVoiceConsentStore.changed();
    const revision=HttpVoiceConsentStore.revision;
    const task=HttpVoiceConsentStore.queue.catch(()=>{}).then(async():Promise<void>=>{
      if(approved.length>1000||revokedIds.length>1000||approved.some((row:HttpVoiceGrantRecord):boolean=>!HttpVoiceConsentStore.valid(row)))throw new Error('HTTP授权记录无效');
      const previous=await HttpVoiceConsentStore.read();
      if(validate&&!await validate())throw new Error('HTTP音色配置已变更，请重试');
      const expanded=expandRevocations?await expandRevocations():[];
      if(expanded.length>1000||expanded.some((id:string):boolean=>!/^custom:[a-f0-9-]{36}$/i.test(id)))throw new Error('HTTP授权范围无效');
      const ids=new Set<string>(revokedIds.concat(expanded,approved.map((row:HttpVoiceGrantRecord):string=>row.id)));
      const rows=previous.filter((row:HttpVoiceGrantRecord):boolean=>!ids.has(row.id)).concat(approved);
      if(rows.length>1000||new Set(rows.map((row:HttpVoiceGrantRecord):string=>row.id)).size!==rows.length)throw new Error('HTTP授权记录无效');
      await Library.saveSettingsPreference(KEY,JSON.stringify(rows));
      // Verify durable local storage before allowing the new grant to be used.
      const saved=await HttpVoiceConsentStore.read();
      if(JSON.stringify(saved)!==JSON.stringify(rows))throw new Error('HTTP授权未保存，请重试');
      if(revision===HttpVoiceConsentStore.revision){HttpVoiceConsentStore.blocked=false;HttpVoiceConsentStore.changed();}
    });
    HttpVoiceConsentStore.queue=task;return task;
  }
}

import { deviceInfo } from '@kit.BasicServicesKit';
import { Voice } from '../model/Voice';
import { Library } from './Library';
import { isLegacyHttpVoice, legacyHttpEndpoint } from './LegacyVoiceConfig';
import { CustomVoiceImport } from './CustomVoiceImport';
import { HttpVoiceConsentStore, HttpVoiceGrantRecord } from './HttpVoiceConsentStore';
/** Independent, explicit consent to a selected set of fixed HTTP voices. */
export class HttpVoiceConsent {
  static generation():number{return HttpVoiceConsentStore.generation();}
  static currentGeneration(g:number):boolean{return HttpVoiceConsentStore.currentGeneration(g);}
  static subscribeChanged(listener:()=>void):()=>void{return HttpVoiceConsentStore.subscribeChanged(listener);}
  static source(voice:Voice):string{return isLegacyHttpVoice(voice)?legacyHttpEndpoint(voice.endpoint):'';}
  static async status(voice:Voice):Promise<boolean> {
    try{await HttpVoiceConsent.require(voice);return true;}catch(_){return false;}
  }
  /** UI-only status lookup: never decrypt assets for a row with no local
   * candidate grant. Exact bindings and generation are still mandatory. */
  static async statusBatch(voices:Voice[],active:()=>boolean):Promise<string[]>{
    const generation=HttpVoiceConsent.generation();
    if(deviceInfo.sdkApiVersion<26||!active()||!HttpVoiceConsent.currentGeneration(generation)){return [];}
    const candidates=await HttpVoiceConsentStore.candidateIds(generation);
    const selected=voices.filter((voice:Voice):boolean=>isLegacyHttpVoice(voice)&&candidates.has(voice.id));
    const ids:string[]=[];
    for(let first=0;first<selected.length;first+=4){
      if(!active()||!HttpVoiceConsent.currentGeneration(generation)){return [];}
      const batch=await Promise.all(selected.slice(first,first+4).map(async(voice:Voice):Promise<string>=>{
        try{await HttpVoiceConsent.require(voice);return voice.id;}catch(_){return '';}
      }));
      ids.push(...batch.filter((id:string):boolean=>!!id));
    }
    return active()&&HttpVoiceConsent.currentGeneration(generation)?ids:[];
  }
  static async require(voice:Voice):Promise<string>{
    const g=HttpVoiceConsent.generation();
    if(deviceInfo.sdkApiVersion<26||!HttpVoiceConsent.currentGeneration(g))throw new Error('HTTP音色尚未授权');
    const binding=await CustomVoiceImport.httpBinding(voice);
    if(!await HttpVoiceConsentStore.current(voice.id,binding)||!HttpVoiceConsent.currentGeneration(g))throw new Error('HTTP音色尚未授权，请在音色管理中确认');
    return binding;
  }
  static async current(voice:Voice,proof:string):Promise<boolean>{
    try{return await HttpVoiceConsent.require(voice)===proof;}catch(_){return false;}
  }
  private static sourceGroup(voices:Voice[]):string{
    if(!Array.isArray(voices)||!voices.length||voices.length>1000)throw new Error('HTTP音色授权范围无效');
    const source=HttpVoiceConsent.source(voices[0]);
    if(!source||voices.some((v:Voice):boolean=>HttpVoiceConsent.source(v)!==source||!/^custom:[a-f0-9-]{36}$/i.test(v.id))||
      new Set(voices.map((v:Voice):string=>v.id)).size!==voices.length)throw new Error('HTTP音色授权范围无效');
    return source;
  }
  static async authorize(voices:Voice[]):Promise<number>{
    if(deviceInfo.sdkApiVersion<26)throw new Error('当前系统不支持安全HTTP兼容');
    const generation=HttpVoiceConsent.generation();
    const selected=JSON.parse(JSON.stringify(voices)) as Voice[];HttpVoiceConsent.sourceGroup(selected);
    const approved:HttpVoiceGrantRecord[]=[];
    for(const voice of selected){const grant=new HttpVoiceGrantRecord();grant.id=voice.id;grant.binding=await CustomVoiceImport.httpBinding(voice);approved.push(grant);}
    if(generation!==HttpVoiceConsent.generation())throw new Error('HTTP授权范围已变更，请重试');
    await HttpVoiceConsentStore.change(approved,[],async():Promise<boolean>=>{
      for(let i=0;i<selected.length;i++)if(await CustomVoiceImport.httpBinding(selected[i])!==approved[i].binding)return false;
      return true;
    });
    return approved.length;
  }
  static async revoke(voices:Voice[]):Promise<number>{
    const selected=JSON.parse(JSON.stringify(voices)) as Voice[];const source=HttpVoiceConsent.sourceGroup(selected);
    const ids=selected.map((v:Voice):string=>v.id);let count=ids.length;
    // The user's action revokes the entire exact source, including currently
    // hidden rows. Expand inside the blocked write operation, never across paths.
    await HttpVoiceConsentStore.change([],ids,undefined,async():Promise<string[]>=>{
      const all=JSON.parse(await Library.readSettingsPreference('voices','[]')) as Voice[];
      if(!Array.isArray(all)||all.length>1000)throw new Error('HTTP音色授权范围无效');
      const same=all.filter((voice:Voice):boolean=>HttpVoiceConsent.source(voice)===source).map((voice:Voice):string=>voice.id);
      count=new Set(ids.concat(same)).size;return same;
    });return count;
  }
}

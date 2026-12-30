import { Library } from './Library';
import { Plugins } from './Plugins';
import { RemoteSpeechConsent, RemoteSpeechGrant } from './RemoteSpeechConsent';
import { AnalysisProfile } from '../model/Analysis';
import { Voice } from '../model/Voice';
import { CustomVoiceImport } from './CustomVoiceImport';

export class RemoteSpeechScopeSnapshot {
  enabled: boolean = false;
  checked: boolean = false;
  ready: boolean = false;
  scopes: RemoteSpeechGrant[] = [];
  identity: string = '';
}
export class RemoteSpeechScopeCatalog {
  private static key(scope: RemoteSpeechGrant): string {
    return scope.purpose + '|' + scope.origin + '|' + (scope.binding || '');
  }
  private static async collect(existing: RemoteSpeechGrant[]): Promise<RemoteSpeechGrant[]> {
    const result: RemoteSpeechGrant[] = [];
    const profiles = JSON.parse(await Library.readSettingsPreference('analysisProfiles','[]')) as AnalysisProfile[];
    if (!Array.isArray(profiles)) { throw new Error('分析服务配置无法读取'); }
    const endpoints: string[] = profiles.map((profile:AnalysisProfile):string=>profile.baseUrl || '');
    if (!profiles.length) { const legacy = await Library.readSettingsPreference('analysisUrl',''); const model=await Library.readSettingsPreference('analysisModel',''); if(legacy&&model){endpoints.push(legacy);} }
    for(const endpoint of endpoints){
      const origin=RemoteSpeechConsent.origin(endpoint);if(!origin){continue;}
      const analysis=new RemoteSpeechGrant();analysis.purpose='analysis';analysis.origin=origin;result.push(analysis);
      }
    const voices = JSON.parse(await Library.readSettingsPreference('voices','[]')) as Voice[];
    if(!Array.isArray(voices)){throw new Error('音色服务配置无法读取');}
    for(const voice of voices){
      if(voice.provider!=='openai'&&voice.provider!=='legacy-tts'){continue;}const origin=RemoteSpeechConsent.origin(voice.endpoint);if(!origin){continue;}
      const grant=new RemoteSpeechGrant();grant.purpose='tts';grant.origin=origin;
      if(voice.provider==='legacy-tts'){grant.binding=await CustomVoiceImport.binding(voice);}
      else if(voice.nativeAdapter!==undefined||voice.nativeAuthentication!==undefined){grant.binding=await CustomVoiceImport.nativeBinding(voice);}
      result.push(grant);
    }
    result.push(...await Plugins.knownConsentScopes(existing));
    const unique:Map<string,RemoteSpeechGrant>=new Map<string,RemoteSpeechGrant>();
    for(const scope of result){unique.set(RemoteSpeechScopeCatalog.key(scope),scope);}
    return Array.from(unique.values()).sort((a:RemoteSpeechGrant,b:RemoteSpeechGrant):number=>RemoteSpeechScopeCatalog.key(a).localeCompare(RemoteSpeechScopeCatalog.key(b)));
  }
  static async status(): Promise<RemoteSpeechScopeSnapshot> {
    const snapshot=new RemoteSpeechScopeSnapshot(); const revision=RemoteSpeechConsent.generation();
    try{
      const existing=await RemoteSpeechConsent.currentGrants();
      snapshot.scopes=await RemoteSpeechScopeCatalog.collect(existing);
      snapshot.enabled=await RemoteSpeechConsent.explicitNetworkEnabled();
      snapshot.checked=snapshot.enabled && snapshot.scopes.every((scope:RemoteSpeechGrant):boolean=>existing.some((granted:RemoteSpeechGrant):boolean=>RemoteSpeechScopeCatalog.key(granted)===RemoteSpeechScopeCatalog.key(scope)));
      if(revision!==RemoteSpeechConsent.generation()){return new RemoteSpeechScopeSnapshot();}
      snapshot.identity=JSON.stringify([revision,snapshot.scopes.map((scope:RemoteSpeechGrant):string=>RemoteSpeechScopeCatalog.key(scope))]);
      snapshot.ready=true; return snapshot;
    }catch(_){return snapshot;}
  }
  static async setChecked(checked:boolean,expectedIdentity:string):Promise<void>{
    if(!checked){await RemoteSpeechConsent.setNetworkEnabled(false);return;}
    const current=await RemoteSpeechScopeCatalog.status();
    if(!current.ready||!expectedIdentity||current.identity!==expectedIdentity){throw new Error('联网服务已变更，请查看更新后的服务再勾选。');}
    const expected=JSON.stringify(current.scopes.map((scope:RemoteSpeechGrant):string=>RemoteSpeechScopeCatalog.key(scope)));
    await RemoteSpeechConsent.setNetworkEnabled(true,current.scopes,async(previous:RemoteSpeechGrant[]):Promise<boolean>=>{
      const verified=await RemoteSpeechScopeCatalog.collect(previous);
      return JSON.stringify(verified.map((scope:RemoteSpeechGrant):string=>RemoteSpeechScopeCatalog.key(scope)))===expected;
    });
  }
}

import { GeneratedServiceGate } from './GeneratedServiceGate';
import { http } from '@kit.NetworkKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { DEBUG } from 'BuildProfile';
import { util } from '@kit.ArkTS';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { JSScriptSession, JSScriptSessionOptions } from '@devzeng/quickjs';
import { Library } from './Library';
import { VoiceLibrary } from './VoiceLibrary';
import { SecureStore } from './SecureStore';
import { RemoteSpeechConsent, RemoteSpeechGrant } from './RemoteSpeechConsent';
import { pluginRequestOrigin, pluginNetworkMatch, pluginVoiceFixedOrigins, pluginKnownEdgeRoute, pluginEdgeRequestAllowed, pluginEdgeSampleRequestAllowed, pluginEdgeSampleHeadersAllowed, TRUSTED_EDGE_SAMPLE_DIGEST, VOICE_PREVIEW_SAMPLE, PLUGIN_ROUTE_PERMISSION_MESSAGE, PLUGIN_FIXED_PERMISSION_MESSAGE, PLUGIN_INVALID_ROUTE_MESSAGE, PLUGIN_UNSUPPORTED_NETWORK_MESSAGE } from './PluginNetworkRoute';
import { PluginFiles } from './PluginFiles';
import { PluginRecord, PluginVoice, AudioResult, LoginRequest } from '../model/Listening';
import { pluginHttpsHost, validateLoginContract, loginCallbackMatches, loginContractResult, pluginActionExpression, pluginSynthesisExpression, blockedLoginDiagnostic, reviewedHuaweiLoginPage } from './PluginLoginContract';

class HostRequest {
  key: string = ''; value?: Object; ttlMs: number = 0;
  url: string = ''; method: string = 'GET'; headers: Record<string, string> = {}; body?: string; bodyBase64?: string;
  responseType: string = ''; timeoutMs: number = 25000;
}
class HostResponse { status: number = 0; text: string = ''; body: string = ''; base64: string = ''; headers: Record<string, string> = {}; finalUrl: string = ''; }
class StoredValue { value?: Object; expires: number = 0; }
class AudioMetadata { outputFormat: string = ''; sampleRate: number = 24000; }

class PluginSynthesisRoute {
  pluginId: string = ''; version: string = ''; directory: string = ''; voiceId: string = ''; binding: string = ''; generation:number=0;
  active:()=>boolean = ():boolean=>false; failure:string=''; samplePreview:boolean=false; sampleVerified:boolean=false;
  previewStage:string='validate'; previewStatus:number=-1;
}
export class Plugins {
  private static session?: JSScriptSession;
  private static current: string = '';
  private static runtimeRevisions: Map<string, number> = new Map();
  private static loadedRuntimeRevision: number = -1;
  private static loadedRuntimeDirectory:string = '';
  private static loadedRuntimeVersion:string = '';
  private static loginResolve?: (value: string) => void;
  private static loginReject?: (error: Error) => void;
  private static login?: LoginRequest;
  private static loginRecord?: PluginRecord;
  private static loginTimer: number = -1;
  private static loginConsentGeneration: number = -1;
  private static loginNetworkOff?: () => void;
  private static loginBlockedDiagnostics: Set<string> = new Set<string>();
  private static authTrace: boolean = false;
  private static authTraceIdentity: string = "family=other version=other handler=other";
  private static authTraceStages: Set<string> = new Set<string>();
  private static actionSession?: JSScriptSession;
  private static actionId: string = '';
  private static actionBusy: boolean = false;
  private static actionRecord?:PluginRecord;
  private static actionGeneration:number=-1;
  private static requests: Set<http.HttpRequest> = new Set();
  private static actionRequests: Set<http.HttpRequest> = new Set();
  private static synthesisQueue: Promise<void> = Promise.resolve();
  private static synthesisRoute?: PluginSynthesisRoute;
  private static routeGenerations:Map<string,number> = new Map();
  private static observedRoutes:Map<string,string[]> = new Map();
  static async list(): Promise<PluginRecord[]> { return JSON.parse(await Library.setting('plugins', '[]')) as PluginRecord[]; }
  static async install(uri: string): Promise<PluginRecord> {
    const record = await PluginFiles.install(uri, Library.context.filesDir + '/plugins');
    await VoiceLibrary.saveImportedPlugin(record);
    Plugins.observedRoutes.clear(); Plugins.bumpRouteGeneration(record.manifest.id); Plugins.release(true); return record;
  }
  static async remove(id: string, expectedDirectory?: string): Promise<void> {
    const record = await VoiceLibrary.removeInstalledPlugin(id, expectedDirectory);
    if (!record) { return; }
    Plugins.bumpRouteGeneration(id); Plugins.observedRoutes.clear();
    if (Plugins.current === id) { Plugins.release(); }
    if (Plugins.actionId === id) { Plugins.release(true); }
    await PluginFiles.removeCopy(Library.context.filesDir + '/plugins', record.directory);
  }
  private static traceAuth(stage: string, detail: string = ''): void {
    if (!Plugins.authTrace || !DEBUG) { return; }
    const line = 'stage=' + stage + (detail ? ' ' + detail : '');
    if (Plugins.authTraceStages.size >= 48 || Plugins.authTraceStages.has(line)) { return; }
    Plugins.authTraceStages.add(line);
    hilog.warn(0xB451, 'JYPLUGIN_AUTH', '%{public}s', line);
  }
  private static clearLogin(): void {
    clearTimeout(Plugins.loginTimer); Plugins.loginTimer = -1; Plugins.loginBlockedDiagnostics.clear();
    Plugins.loginNetworkOff?.(); Plugins.loginNetworkOff = undefined; Plugins.loginConsentGeneration = -1;
    Plugins.loginResolve = undefined; Plugins.loginReject = undefined; Plugins.login = undefined; Plugins.loginRecord = undefined;
    AppStorage.setOrCreate('pluginLoginRequest', ''); AppStorage.setOrCreate('pluginLoginError', '');
  }
  static finishLogin(callback: string, requestId: string, manual: boolean = false): void {
    const login = Plugins.login; const record = Plugins.loginRecord;
    if (!login || !record || login.requestId !== requestId) { return; }
    if (!RemoteSpeechConsent.current(Plugins.loginConsentGeneration)) { Plugins.cancelLogin(requestId); return; }
    const matched = loginCallbackMatches(callback, login.callbackUrlPrefix);
    if (!matched) {
      if (!manual) { return; }
      if (login.callbackUrlPrefix) { Plugins.traceAuth('manual_wait'); AppStorage.setOrCreate('pluginLoginError', '请完成登录并等待授权页面回跳，尚未收到有效回调'); return; }
      try { Plugins.allowed(callback, record); }
      catch (_) { AppStorage.setOrCreate('pluginLoginError', '只能在插件已声明的登录页面手动完成'); return; }
    }
    const resolve = Plugins.loginResolve; const result = loginContractResult(login, true, callback);
    if (matched) { Plugins.traceAuth(result.length <= 2 ? 'callback_rejected' : 'callback_delivered'); }
    Plugins.clearLogin(); resolve?.(result);
  }
  static cancelLogin(requestId: string = ''): void {
    if (requestId && Plugins.login?.requestId !== requestId) { return; }
    const login = Plugins.login; const resolve = Plugins.loginResolve;
    if (login) { Plugins.traceAuth('cancel'); }
    Plugins.clearLogin(); if (login) { resolve?.(loginContractResult(login, false)); }
  }
  static loginNavigation(url: string, requestId: string, mainFrame: boolean = true): boolean {
    const login = Plugins.login; const record = Plugins.loginRecord;
    if (!login || !record || login.requestId !== requestId) { return true; }
    if (!RemoteSpeechConsent.current(Plugins.loginConsentGeneration)) { Plugins.cancelLogin(requestId); return true; }
    if (loginCallbackMatches(url, login.callbackUrlPrefix)) { Plugins.traceAuth(mainFrame ? 'callback_main' : 'callback_sub'); if (mainFrame) { Plugins.finishLogin(url, requestId); } return true; }
    try { Plugins.allowed(url, record); if (mainFrame) { Plugins.traceAuth('main_declared_allowed'); AppStorage.setOrCreate('pluginLoginError', ''); } return false; }
    catch (_) {
      if (record.manifest.id === 'io.shengqiao.tts' && record.manifest.version === '1.1.94' && reviewedHuaweiLoginPage(login, url)) {
        if (mainFrame) { Plugins.traceAuth('main_reviewed_allowed'); AppStorage.setOrCreate('pluginLoginError', ''); } return false;
      }
      const diagnostic = blockedLoginDiagnostic(url, mainFrame);
      if (DEBUG && Plugins.loginBlockedDiagnostics.size < 24 && !Plugins.loginBlockedDiagnostics.has(diagnostic)) {
        Plugins.loginBlockedDiagnostics.add(diagnostic); console.warn('JYPLUGIN_AUTH_BLOCKED ' + diagnostic); Plugins.traceAuth('blocked', diagnostic);
      }
      // The main login page can remain usable when an optional iframe is blocked.
      // Retain its privacy-safe diagnostic, but do not label the whole page failed.
      if (mainFrame) {
        const base = '已阻止插件未声明或不安全的登录跳转';
        AppStorage.setOrCreate('pluginLoginError', DEBUG ? base + '\n诊断：' + Plugins.authTraceIdentity + ' ' + diagnostic : base);
      } return true;
    }
  }
  static release(includeInteractive: boolean = false): void {
    Plugins.session?.cancel(); Plugins.session?.release(); Plugins.session = undefined; Plugins.current = ''; Plugins.loadedRuntimeDirectory=''; Plugins.loadedRuntimeVersion='';
    if (includeInteractive) {
      Plugins.cancelLogin(); Plugins.actionSession?.cancel(); Plugins.actionSession?.release(); Plugins.actionSession = undefined; Plugins.actionId = ''; Plugins.actionRecord=undefined; Plugins.actionGeneration=-1;
      Plugins.actionRequests.forEach((request: http.HttpRequest) => request.destroy()); Plugins.actionRequests.clear();
    }
    Plugins.requests.forEach((request: http.HttpRequest) => request.destroy()); Plugins.requests.clear();
  }
  private static bumpRouteGeneration(id:string):void { Plugins.routeGenerations.set(id,(Plugins.routeGenerations.get(id)||0)+1); }
  private static routeCurrent(route:PluginSynthesisRoute):boolean {
    return !route.failure&&route.active()&&(Plugins.routeGenerations.get(route.pluginId)||0)===route.generation&&Plugins.synthesisRoute===route;
  }
  /** Bind the exact declared voice to current imported package and user-managed
   * plugin configuration epoch. Only the opaque digest is persisted in consent;
   * no account ID, secret, URL path, source sentence or local path is stored. */
  private static async routeBinding(record:PluginRecord,voiceId:string):Promise<string> {
    if(!(record.manifest.contributes.tts?.voices||[]).some((item:PluginVoice):boolean=>item.id===voiceId)) { return ''; }
    const epoch=await Library.setting('remoteSpeechRouteEpochV1:'+record.manifest.id,'legacy');
    const bytes=new util.TextEncoder().encodeInto(JSON.stringify([record.manifest.id,record.manifest.version,record.directory,voiceId,epoch]));
    try{
      const md=cryptoFramework.createMd('SHA256');await md.update({data:bytes});
      return Array.from((await md.digest()).data).map((n:number):string=>n.toString(16).padStart(2,'0')).join('');
    }finally{bytes.fill(0);}
  }
  private static observeRoute(binding:string,origin:string):void {
    if(!binding||!origin){return;}
    const previous=Plugins.observedRoutes.get(binding)||[];
    const existing=previous.indexOf(origin); if(existing>=0){previous.splice(existing,1);}
    if(previous.length>=8){previous.shift();}
    if(Plugins.observedRoutes.size>=64&&!Plugins.observedRoutes.has(binding)){
      const first:string|undefined=Plugins.observedRoutes.keys().next().value as string|undefined;
      if(first!==undefined){Plugins.observedRoutes.delete(first);}
    }
    // Refresh binding recency and always retain the currently blocked host.
    previous.push(origin);Plugins.observedRoutes.delete(binding);Plugins.observedRoutes.set(binding,previous);
  }
  // Local catalogue only: known reviewed provider origins and concrete current
  // observed or previously approved voice-bound regions, never wildcard hosts.
  static async knownConsentScopes(existing: RemoteSpeechGrant[]): Promise<RemoteSpeechGrant[]> {
    const result: RemoteSpeechGrant[] = [];
    const records=JSON.parse(await Library.readSettingsPreference('plugins','[]')) as PluginRecord[];
    if(!Array.isArray(records)){throw new Error('插件服务配置无法读取');}
    for (const record of records) {
      if (!record.manifest.permissions.includes('network')) { continue; }
      if (record.manifest.id !== 'io.shengqiao.tts' || record.manifest.version !== '1.1.94') {
        for(const grant of existing){if(grant.purpose==='tts'&&!grant.binding&&pluginNetworkMatch(record.manifest.domains||[],grant.origin)==='fixed'){result.push(grant);}}
        continue;
      }
      const generation = Plugins.routeGenerations.get(record.manifest.id) || 0;
      const fixed = ['https://oauth-login.cloud.huawei.com','https://ttsaccess-reader-drcn.media.dbankcloud.cn','https://hivoice-drcn.emui.dbankcloud.com','https://dev.microsofttranslator.com'];
      for (const origin of fixed) {
        if (pluginNetworkMatch(record.manifest.domains || [],origin)==='fixed') { const grant = new RemoteSpeechGrant(); grant.purpose='tts';grant.origin=origin;result.push(grant); }
      }
      if (Plugins.observedRoutes.size || existing.some((grant: RemoteSpeechGrant): boolean => !!grant.binding)) {
        for (const voice of record.manifest.contributes.tts?.voices || []) {
          if (!pluginKnownEdgeRoute(record.manifest.id,record.manifest.version,voice.id)) { continue; }
          const binding = await Plugins.routeBinding(record,voice.id);
          if (!binding || generation !== (Plugins.routeGenerations.get(record.manifest.id) || 0)) { continue; }
          const origins = Array.from(new Set((Plugins.observedRoutes.get(binding) || []).concat(existing.filter((grant: RemoteSpeechGrant): boolean => grant.purpose==='tts'&&grant.binding===binding).map((grant: RemoteSpeechGrant): string => grant.origin))));
          for(const origin of origins){
            if(!/^https:\/\/[a-z0-9-]+\.tts\.speech\.microsoft\.com$/i.test(origin)||pluginNetworkMatch(record.manifest.domains||[],origin)!=='dynamic'){continue;}
            const grant=new RemoteSpeechGrant();grant.purpose='tts';grant.origin=origin;grant.binding=binding;result.push(grant);
          }
        }
      }
      if (generation !== (Plugins.routeGenerations.get(record.manifest.id) || 0)) { throw new Error('音色服务已变更，请重试'); }
    }
    return result;
  }
  private static async reviewedEdgeScript(record:PluginRecord):Promise<string>{
    const script=await PluginFiles.sampleScript(record.directory,record.manifest.main);
    const bytes=new util.TextEncoder().encodeInto(JSON.stringify([record.manifest,script]));
    try{
      const md=cryptoFramework.createMd('SHA256');await md.update({data:bytes});
      const digest=Array.from((await md.digest()).data).map((n:number):string=>n.toString(16).padStart(2,'0')).join('');
      return digest===TRUSTED_EDGE_SAMPLE_DIGEST?script:'';
    }finally{bytes.fill(0);}
  }
  private static edgeRegion(record:PluginRecord,voiceId:string,origin:string):boolean{
    return pluginKnownEdgeRoute(record.manifest.id,record.manifest.version,voiceId)&&
      /^https:\/\/[a-z0-9-]+\.tts\.speech\.microsoft\.com$/i.test(origin)&&pluginNetworkMatch(record.manifest.domains||[],origin)==='dynamic';
  }
  private static async approveObservedEdgeRegion(record:PluginRecord,voiceId:string,binding:string,origin:string,generation:number,active:()=>boolean):Promise<boolean>{
    if(!binding||!active()||!Plugins.edgeRegion(record,voiceId,origin)||!(Plugins.observedRoutes.get(binding)||[]).includes(origin)){return false;}
    const revision=RemoteSpeechConsent.generation();
    if(!await Plugins.reviewedEdgeScript(record)||!active()){return false;}
    return await RemoteSpeechConsent.approveTtsScope(origin,binding,revision,async():Promise<boolean>=>{
      if(!active()||generation!==(Plugins.routeGenerations.get(record.manifest.id)||0)){return false;}
      const installed=(await Plugins.list()).find((row:PluginRecord):boolean=>row.manifest.id===record.manifest.id&&row.directory===record.directory&&row.manifest.version===record.manifest.version);
      return !!installed&&Plugins.edgeRegion(installed,voiceId,origin)&&await Plugins.routeBinding(installed,voiceId)===binding&&
        (Plugins.observedRoutes.get(binding)||[]).includes(origin)&&active();
    });
  }
  /** Foreground consent only. An observed wildcard is never itself a grant:
   * only this exact current voice/package binding and exact origin can permit
   * its future synthesis; a changed region remains fail-closed. */
  static async requestVoiceConsent(record:PluginRecord,voiceId:string,_confirm:(message:string)=>Promise<boolean>,requireObserved:boolean=false,explicitUse:boolean=false,active:()=>boolean=():boolean=>true):Promise<boolean> {
    if(!record.manifest.permissions.includes('network')||!RemoteSpeechConsent.transportSupported()){return true;}
    await RemoteSpeechConsent.requireNetworkEnabled();
    const generation=Plugins.routeGenerations.get(record.manifest.id)||0;
    const fixed=pluginVoiceFixedOrigins(record.manifest.id,record.manifest.version,voiceId,record.manifest.domains||[]);
    const binding=await Plugins.routeBinding(record,voiceId);
    const observed=(Plugins.observedRoutes.get(binding)||[]).filter((origin:string):boolean=>pluginNetworkMatch(record.manifest.domains||[],origin)==='dynamic');
    if(generation!==(Plugins.routeGenerations.get(record.manifest.id)||0)||requireObserved&&(!binding||!observed.length)){return false;}
    if(!fixed.length&&!observed.length){throw Plugins.routeError(undefined,PLUGIN_INVALID_ROUTE_MESSAGE);}
    for(const origin of fixed){
      if(binding&&await RemoteSpeechConsent.allowed('tts',origin,binding))continue;
      if(!explicitUse&&await RemoteSpeechConsent.allowed('tts',origin))continue;
      if(!explicitUse||!binding||!active())throw Plugins.routeError(undefined,PLUGIN_FIXED_PERMISSION_MESSAGE);
      const revision=RemoteSpeechConsent.generation();
      const current=async():Promise<boolean>=>{
        if(!active()||generation!==(Plugins.routeGenerations.get(record.manifest.id)||0))return false;
        const installed=(await Plugins.list()).find((row:PluginRecord):boolean=>row.manifest.id===record.manifest.id&&row.directory===record.directory&&row.manifest.version===record.manifest.version);
        return !!installed&&pluginVoiceFixedOrigins(installed.manifest.id,installed.manifest.version,voiceId,installed.manifest.domains||[]).includes(origin)&&await Plugins.routeBinding(installed,voiceId)===binding&&active();
      };
      if(!await RemoteSpeechConsent.approveTtsScope(origin,binding,revision,current))throw Plugins.routeError(undefined,PLUGIN_FIXED_PERMISSION_MESSAGE);
    }
    if(observed.length){
      if(!binding){return false;}
      for(const origin of observed){
        if(await RemoteSpeechConsent.allowed('tts',origin,binding)){continue;}
        if(!explicitUse||!await Plugins.approveObservedEdgeRegion(record,voiceId,binding,origin,generation,active)){throw Plugins.routeError(undefined,PLUGIN_ROUTE_PERMISSION_MESSAGE);}
      }
    }
    return generation===(Plugins.routeGenerations.get(record.manifest.id)||0);
  }
  /** Read-only proof for automatic dialogue assignment. Never discover a route or
   * send source text here; unknown wildcard/plugin routes remain manual-only. */
  static async automaticVoiceAuthorized(record:PluginRecord,voiceId:string):Promise<boolean> {
    try {
      if (!record.manifest.permissions.includes('network') || !RemoteSpeechConsent.transportSupported() ||
          !(record.manifest.contributes.tts?.voices||[]).some((voice:PluginVoice):boolean=>voice.id===voiceId)) { return false; }
      const generation=Plugins.routeGenerations.get(record.manifest.id)||0;
      const consent=RemoteSpeechConsent.generation();
      const domains=record.manifest.domains||[];
      const fixed=pluginVoiceFixedOrigins(record.manifest.id,record.manifest.version,voiceId,domains);
      if(!fixed.length)return false;
      const chosenBinding=await Plugins.routeBinding(record,voiceId);
      for(const origin of fixed){if(!await RemoteSpeechConsent.allowed('tts',origin)&&(!chosenBinding||!await RemoteSpeechConsent.allowed('tts',origin,chosenBinding)))return false;}
      if (domains.some((domain:string):boolean=>domain.startsWith('*.'))) {
        if (!pluginKnownEdgeRoute(record.manifest.id,record.manifest.version,voiceId)) { return false; }
        const binding=await Plugins.routeBinding(record,voiceId);
        if (!binding) { return false; }
        const grants=await RemoteSpeechConsent.grantedTtsOrigins(binding);
        if(!grants.some((origin:string):boolean=>/^https:\/\/[a-z0-9-]+\.tts\.speech\.microsoft\.com$/i.test(origin)&&pluginNetworkMatch(domains,origin)==='dynamic')) { return false; }
      }
      return generation===(Plugins.routeGenerations.get(record.manifest.id)||0)&&RemoteSpeechConsent.current(consent);
    } catch (_) { return false; }
  }
  /** Local route eligibility for a user-invoked assignment. Never runs a
   * plugin, probes its server, or writes any authorization. */
  static async automaticVoiceSelectable(record:PluginRecord,voiceId:string):Promise<boolean>{
    try{
      if(!record.manifest.permissions.includes('tts')||!record.manifest.permissions.includes('network')||!RemoteSpeechConsent.transportSupported()||
        !(record.manifest.contributes.tts?.voices||[]).some((voice:PluginVoice):boolean=>voice.id===voiceId)){return false;}
      const generation=Plugins.routeGenerations.get(record.manifest.id)||0;
      const consent=RemoteSpeechConsent.generation();
      if(!await RemoteSpeechConsent.explicitNetworkEnabled()){return false;}
      const domains=record.manifest.domains||[];
      const fixed=pluginVoiceFixedOrigins(record.manifest.id,record.manifest.version,voiceId,domains);
      if(!fixed.length||!await Plugins.routeBinding(record,voiceId)){return false;}
      if(record.manifest.id==='io.shengqiao.tts'&&record.manifest.version!=='1.1.94'){return false;}
      const wildcard=domains.some((domain:string):boolean=>domain.startsWith('*.'));
      if(wildcard&&!await Plugins.automaticVoiceAuthorized(record,voiceId)){
        // The reviewed Edge plugin is the sole dynamic route whose exact
        // regional target may be safely bound on the actual selected request.
        if(!pluginKnownEdgeRoute(record.manifest.id,record.manifest.version,voiceId)||!await Plugins.reviewedEdgeScript(record)){return false;}
      }
      return generation===(Plugins.routeGenerations.get(record.manifest.id)||0)&&RemoteSpeechConsent.current(consent);
    }catch(_){return false;}
  }
  private static async hasOrdinaryEdgePreviewGrant(record:PluginRecord,route:PluginSynthesisRoute):Promise<boolean> {
    if(!route.binding){return false;}
    const generation=RemoteSpeechConsent.generation();
    const fixed=await RemoteSpeechConsent.allowed('tts','https://dev.microsofttranslator.com')||await RemoteSpeechConsent.allowed('tts','https://dev.microsofttranslator.com',route.binding);
    const origins=fixed ? await RemoteSpeechConsent.grantedTtsOrigins(route.binding) : [];
    if(!Plugins.routeCurrent(route)||!RemoteSpeechConsent.current(generation)){throw Plugins.routeError(route,PLUGIN_FIXED_PERMISSION_MESSAGE);}
    // The presence of a previous exact scoped grant only decides the runtime.
    // authorizeSynthesisRequest still checks each actual outbound URL afresh.
    return fixed&&origins.some((origin:string):boolean=>/^https:\/\/[a-z0-9-]+\.tts\.speech\.microsoft\.com$/i.test(origin)&&pluginNetworkMatch(record.manifest.domains||[],origin)==='dynamic');
  }
  private static routeError(route:PluginSynthesisRoute|undefined,message:string):Error {
    if(route&&!route.failure){route.failure=message;}return new Error(message);
  }
  private static async authorizeSynthesisRequest(input:HostRequest,record:PluginRecord):Promise<number> {
    const route=Plugins.synthesisRoute;
    if(route?.samplePreview&&pluginKnownEdgeRoute(route.pluginId,route.version,route.voiceId)){
      route.previewStage=pluginRequestOrigin(input.url)==='https://dev.microsofttranslator.com'?'guard-bootstrap':'guard-synthesis';
      route.previewStatus=-1;
    }
    if(route&&(!Plugins.routeCurrent(route)||route.pluginId!==record.manifest.id||route.version!==record.manifest.version||
        route.directory!==record.directory)){throw Plugins.routeError(route,route.failure||PLUGIN_INVALID_ROUTE_MESSAGE);}
    if(!RemoteSpeechConsent.transportSupported()){throw Plugins.routeError(route,PLUGIN_UNSUPPORTED_NETWORK_MESSAGE);}
    if(record.manifest.id==='io.shengqiao.tts'&&record.manifest.version!=='1.1.94'){throw Plugins.routeError(route,PLUGIN_INVALID_ROUTE_MESSAGE);}
    const origin=pluginRequestOrigin(input.url);const match=pluginNetworkMatch(record.manifest.domains||[],origin);
    if(!origin||match==='none'){throw Plugins.routeError(route,PLUGIN_INVALID_ROUTE_MESSAGE);}
    if(route&&pluginKnownEdgeRoute(route.pluginId,route.version,route.voiceId)&&!pluginEdgeRequestAllowed(input.url,input.method,input.body,input.bodyBase64)){
      throw Plugins.routeError(route,PLUGIN_INVALID_ROUTE_MESSAGE);
    }
    const consentGeneration=RemoteSpeechConsent.generation();
    try { await RemoteSpeechConsent.requireNetworkEnabled(); } catch (error) { throw Plugins.routeError(route, (error as Error).message); }
    const sampleEdge:boolean=!!route&&route.samplePreview&&route.sampleVerified&&!!route.binding&&pluginKnownEdgeRoute(route.pluginId,route.version,route.voiceId);
    if(sampleEdge&&route){
      if(!pluginEdgeSampleRequestAllowed(input.url,input.method,input.body,input.bodyBase64,route.voiceId)||!pluginEdgeSampleHeadersAllowed(input.url,input.headers||{})){throw Plugins.routeError(route,PLUGIN_INVALID_ROUTE_MESSAGE);}
      if(match==='dynamic'&&route){Plugins.observeRoute(route.binding,origin);}
    }else if(match==='dynamic'){
      // Without a current, catalog-declared synthesis voice, a wildcard
      // request remains denied, even with an unrelated generic TTS grant.
      if(!route||!route.binding){throw Plugins.routeError(route,PLUGIN_INVALID_ROUTE_MESSAGE);}
      if(!await RemoteSpeechConsent.allowed('tts',origin,route.binding)){
        if(Plugins.routeCurrent(route)){Plugins.observeRoute(route.binding,origin);}
        if(!await RemoteSpeechConsent.allowed('tts','https://dev.microsofttranslator.com',route.binding)||
          !await Plugins.approveObservedEdgeRegion(record,route.voiceId,route.binding,origin,route.generation,():boolean=>Plugins.routeCurrent(route))){
          throw Plugins.routeError(route,PLUGIN_ROUTE_PERMISSION_MESSAGE);
        }
      }
    }else{
      try{if(!route||!route.binding||!await RemoteSpeechConsent.allowed('tts',origin,route.binding)){await RemoteSpeechConsent.require('tts',origin);}}catch(_){throw Plugins.routeError(route,PLUGIN_FIXED_PERMISSION_MESSAGE);}
    }
    if((route&&!Plugins.routeCurrent(route))||!RemoteSpeechConsent.current(consentGeneration)){
      throw Plugins.routeError(route,PLUGIN_FIXED_PERMISSION_MESSAGE);
    }
    return consentGeneration;
  }
  private static allowed(url: string, record: PluginRecord): void {
    const host = pluginHttpsHost(url);
    const allowed = (record.manifest.domains || []).some((domain: string) => domain.startsWith('*.') ? host.endsWith(domain.substring(1).toLowerCase()) && host.length > domain.length - 1 : host === domain.toLowerCase());
    if (!allowed) { throw new Error('插件未声明该网络域名'); }
  }
  /** Only fixed reviewed Microsoft auditions get this coarse diagnostic. Never
   * log provider text, headers, token, URL, region, raw errors or audio. Record
   * the final completed request, so provider-side retry/fallback remains intact. */
  private static edgePreviewFailure(route: PluginSynthesisRoute): string {
    if (!route.samplePreview || !pluginKnownEdgeRoute(route.pluginId, route.version, route.voiceId)) { return ''; }
    const stage = route.previewStage;
    const status = route.previewStatus;
    if (route.failure) {
      const guard = route.failure === PLUGIN_INVALID_ROUTE_MESSAGE ? 'invalid' : route.failure === PLUGIN_ROUTE_PERMISSION_MESSAGE ? 'region-consent' :
        route.failure === PLUGIN_UNSUPPORTED_NETWORK_MESSAGE ? 'unsupported-sdk' : 'consent';
      console.info('JYPLUGIN_TTS stage=' + stage + ' guard=' + guard);
      return '';
    }
    console.info('JYPLUGIN_TTS stage=' + stage + ' status=' + status);
    if (status < 0) { return ''; }
    if (status === 0) { return '微软音色服务网络连接失败，请检查网络后重试'; }
    if (status === 401 || status === 403) { return '微软音色服务授权失败（HTTP ' + status + '）'; }
    if (status === 429) { return '微软音色服务繁忙（HTTP 429），请稍后重试'; }
    if (status >= 500 && status <= 599) { return '微软音色服务暂不可用（HTTP ' + status + '），请稍后重试'; }
    if (status >= 300 && status <= 499) { return '微软音色服务拒绝请求（HTTP ' + status + '）'; }
    return '';
  }
  private static actionCurrent(record:PluginRecord):boolean {
    return Plugins.actionBusy&&Plugins.actionRecord===record&&Plugins.actionId===record.manifest.id&&
      Plugins.actionGeneration===(Plugins.routeGenerations.get(record.manifest.id)||0);
  }
  /** A declared, user-invoked config/login action may contact its exact fixed
   * HTTPS hosts for this action only, without writing a broad TTS grant. */
  private static async authorizeInteractive(url:string,record:PluginRecord):Promise<number>{
    Plugins.allowed(url,record);
    const origin=pluginRequestOrigin(url);const generation=RemoteSpeechConsent.generation();
    if(!origin||!RemoteSpeechConsent.transportSupported()){throw new Error(PLUGIN_UNSUPPORTED_NETWORK_MESSAGE);}
    await RemoteSpeechConsent.requireNetworkEnabled();
    if(Plugins.actionCurrent(record)&&pluginNetworkMatch(record.manifest.domains||[],origin)==='fixed'){
      const installed=(await Plugins.list()).find((row:PluginRecord):boolean=>row.manifest.id===record.manifest.id&&row.directory===record.directory&&row.manifest.version===record.manifest.version);
      if(!installed||!Plugins.actionCurrent(record)||pluginNetworkMatch(installed.manifest.domains||[],origin)!=='fixed'){throw new Error(PLUGIN_FIXED_PERMISSION_MESSAGE);}
    }else{
      await RemoteSpeechConsent.require('tts',RemoteSpeechConsent.actualOrigin(url));
    }
    if(!RemoteSpeechConsent.current(generation)){throw new Error(PLUGIN_FIXED_PERMISSION_MESSAGE);}
    return generation;
  }
  private static async request(input: HostRequest, record: PluginRecord, interactive: boolean = false): Promise<HostResponse> {
    if (!record.manifest.permissions.includes('network')) { if(!interactive){throw Plugins.routeError(Plugins.synthesisRoute,PLUGIN_INVALID_ROUTE_MESSAGE);}throw new Error('插件未声明网络权限'); }
    let consentGeneration = RemoteSpeechConsent.generation();
    const loginExchange = interactive && Plugins.authTrace && input.method === 'POST' && (input.url === 'https://oauth-login.cloud.huawei.com/oauth2/v3/token' || input.url === 'https://oauth-login.cloud.huawei.com:443/oauth2/v3/token');
    if(interactive){try{consentGeneration=await Plugins.authorizeInteractive(input.url,record);}catch(error){if(loginExchange){Plugins.traceAuth('exchange_denied');}throw error as Error;}}
    else{
      consentGeneration=await Plugins.authorizeSynthesisRequest(input,record);
      if(!RemoteSpeechConsent.current(consentGeneration)||(Plugins.synthesisRoute&&!Plugins.routeCurrent(Plugins.synthesisRoute))){
        throw Plugins.routeError(Plugins.synthesisRoute,PLUGIN_FIXED_PERMISSION_MESSAGE);
      }
    }
    if (!RemoteSpeechConsent.current(consentGeneration)) { throw new Error('联网功能已关闭或授权已变更'); }
    const edgePreview = !interactive && Plugins.synthesisRoute?.samplePreview &&
      pluginKnownEdgeRoute(record.manifest.id,record.manifest.version,Plugins.synthesisRoute.voiceId) ? Plugins.synthesisRoute : undefined;
    if (edgePreview) {
      edgePreview.previewStage = pluginRequestOrigin(input.url) === 'https://dev.microsofttranslator.com' ? 'bootstrap' : 'synthesis';
      edgePreview.previewStatus = -1;
    }
    const client = http.createHttp(); const requests = interactive ? Plugins.actionRequests : Plugins.requests; requests.add(client);
    try {
      if (loginExchange) { Plugins.traceAuth('exchange_begin'); }
      const response = await client.request(input.url, { method: input.method === 'POST' ? http.RequestMethod.POST : http.RequestMethod.GET,
        header: input.headers, extraData: input.bodyBase64 ? new util.Base64Helper().decodeSync(input.bodyBase64).buffer : input.body,
        expectDataType: http.HttpDataType.ARRAY_BUFFER, connectTimeout: 12000, readTimeout: Math.min(45000, input.timeoutMs || 25000), maxLimit: 5242880, maxRedirects: 0, usingCache: false });
      if (edgePreview && Plugins.routeCurrent(edgePreview)) { const status=response.responseCode; edgePreview.previewStatus=Number.isInteger(status)&&status>=100&&status<=599?status:0; }
      if (!RemoteSpeechConsent.current(consentGeneration)) { throw new Error('联网功能已关闭或授权已变更'); }
      if (loginExchange) { const status = response.responseCode; Plugins.traceAuth('exchange_status', 'http=' + (Number.isInteger(status) && status >= 100 && status <= 599 ? String(status) : 'unknown')); }
      const result = new HostResponse(); result.status = response.responseCode;
      result.headers = JSON.parse(JSON.stringify(response.header || {})) as Record<string, string>; result.finalUrl = input.url;
      const bytes = response.result instanceof ArrayBuffer ? new Uint8Array(response.result) : new util.TextEncoder().encodeInto(String(response.result));
      result.base64 = new util.Base64Helper().encodeToStringSync(bytes);
      if (input.responseType !== 'bytes') { result.text = util.TextDecoder.create().decodeToString(bytes); result.body = result.text; }
      return result;
    } catch (error) { if (edgePreview && Plugins.routeCurrent(edgePreview) && edgePreview.previewStatus < 0) { edgePreview.previewStatus=0; } if (loginExchange) { Plugins.traceAuth('exchange_failed'); } throw error as Error; }
    finally { requests.delete(client); client.destroy(); }
  }
  private static async host(record: PluginRecord, name: string, raw: string, interactive: boolean = false, sampleRoute?: PluginSynthesisRoute): Promise<string> {
    if (!interactive && ((sampleRoute && Plugins.synthesisRoute !== sampleRoute) || (Plugins.synthesisRoute?.sampleVerified && Plugins.synthesisRoute !== sampleRoute))) { throw new Error(PLUGIN_INVALID_ROUTE_MESSAGE); }
    if (raw.length > 2097152) { throw new Error('插件请求过大'); }
    if (name === 'http.batch') {
      const inputs = JSON.parse(raw) as HostRequest[]; if (inputs.length > 8) { throw new Error('插件并发请求过多'); }
      if(!interactive){for(const input of inputs){await Plugins.authorizeSynthesisRequest(input,record);}}
      const results: HostResponse[] = [];
      // Four bounded concurrent requests at most.
      for (let index = 0; index < inputs.length; index += 4) { results.push(...await Promise.all(inputs.slice(index, index + 4).map((input: HostRequest): Promise<HostResponse> => Plugins.request(input, record, interactive)))); }
      return JSON.stringify(results);
    }
    const req = JSON.parse(raw || '{}') as HostRequest;
    if (name === 'http') { return JSON.stringify(await Plugins.request(req, record, interactive)); }
    if (!interactive && Plugins.synthesisRoute?.sampleVerified) {
      // Fresh fixed-sample runtime never receives persisted plugin secrets or cache.
      if (name === 'config.get') { return JSON.stringify((record.manifest.settings || []).find(item => item.key === req.key)?.default || ''); }
      if (name === 'kv.get') { return 'null'; }
      if (name === 'kv.set' || name === 'kv.delete') { return 'null'; }
      if (name.startsWith('secrets.') || name.startsWith('config.')) { throw new Error('试听不访问已存储凭据'); }
    }
    const prefix = 'plugin:' + record.manifest.id + ':';
    if (name.startsWith('config.')) {
      if (name === 'config.set') { await Library.setSetting(prefix + req.key, JSON.stringify(req.value)); return 'null'; }
      const fallback = (record.manifest.settings || []).find((item) => item.key === req.key)?.default || '';
      return await Library.setting(prefix + req.key, JSON.stringify(fallback));
    }
    if (name.startsWith('secrets.') || name.startsWith('kv.')) {
      const permission = name.startsWith('secrets.') ? 'secrets' : 'storage';
      if (!record.manifest.permissions.includes(permission)) { throw new Error('插件未声明存储权限'); }
      if (req.key.length > 128) { throw new Error('插件存储键过长'); }
      const key = prefix + (permission === 'secrets' ? 'secret:' : 'kv:') + req.key;
      if (name === 'secrets.set') {
        try { await SecureStore.set(key, String(req.value || '')); if (interactive) { Plugins.traceAuth('secure_saved'); } return 'null'; }
        catch (error) { if (interactive) { Plugins.traceAuth('secure_failed'); } throw error as Error; }
      }
      if (name === 'secrets.get') { return JSON.stringify(await SecureStore.get(key)); }
      if (name === 'kv.delete') { await SecureStore.set(key, ''); return 'null'; }
      if (name === 'kv.set') { const value = new StoredValue(); value.value = req.value; value.expires = req.ttlMs > 0 ? Date.now() + req.ttlMs : 0; await SecureStore.set(key, JSON.stringify(value)); return 'null'; }
      const saved = await SecureStore.get(key); if (!saved) { return 'null'; }
      const value = JSON.parse(saved) as StoredValue; return value.expires && value.expires < Date.now() ? 'null' : JSON.stringify(value.value === undefined ? null : value.value);
    }
    if (name === 'ui.verifyWeb' || name === 'ui.loginWeb') {
      if (!record.manifest.permissions.includes('webview.verify')) { throw new Error('插件未声明登录权限'); }
      if (!interactive || Plugins.actionId !== record.manifest.id) { throw new Error('请从插件操作按钮打开登录，朗读后台不能弹出登录'); }
      if (DEBUG && !Plugins.authTrace) { Plugins.authTrace = true; Plugins.traceAuth('verify_action', Plugins.authTraceIdentity); }
      Plugins.traceAuth('verify_requested', Plugins.authTraceIdentity);
      const consentGeneration = RemoteSpeechConsent.generation(); await RemoteSpeechConsent.requireNetworkEnabled();
      if (!RemoteSpeechConsent.current(consentGeneration)) { throw new Error('联网功能已关闭或授权已变更'); }
      const login = JSON.parse(raw) as LoginRequest; validateLoginContract(login, name === 'ui.verifyWeb' && !login.detail && record.manifest.id === 'io.shengqiao.tts' && record.manifest.version === '1.1.94'); await Plugins.authorizeInteractive(login.url,record);
      if (!RemoteSpeechConsent.current(consentGeneration)) { throw new Error('联网功能已关闭或授权已变更'); }
      login.mode = name === 'ui.loginWeb' ? 'login' : 'verify'; login.requestId = util.generateRandomUUID();
      Plugins.cancelLogin(); Plugins.login = login; Plugins.loginRecord = record; Plugins.loginConsentGeneration = consentGeneration;
      Plugins.loginNetworkOff = RemoteSpeechConsent.subscribeNetworkDisabled((): void => { Plugins.cancelLogin(login.requestId); });
      return await new Promise<string>((resolve, reject) => {
        Plugins.loginResolve = resolve; Plugins.loginReject = reject;
        Plugins.loginTimer = setTimeout(() => {
          if (Plugins.login?.requestId !== login.requestId) { return; }
          Plugins.traceAuth('timeout'); const fail = Plugins.loginReject; Plugins.clearLogin(); fail?.(new Error('登录等待超时，请重新打开登录'));
        }, 285000);
        Plugins.traceAuth('dialog_published'); AppStorage.setOrCreate('pluginLoginRequest', JSON.stringify(login));
      });
    }
    if (name === 'cast.summary') { return '{"enabled":true,"appName":"阅听"}'; }
    if (name.startsWith('cast.')) { AppStorage.setOrCreate('castRoute', name === 'cast.route' ? raw : ''); return 'null'; }
    throw new Error('暂不支持该插件宿主接口：' + name);
  }
  private static async runtime(record: PluginRecord): Promise<JSScriptSession> {
    const revision = Plugins.runtimeRevisions.get(record.manifest.id) || 0;
    if (Plugins.current === record.manifest.id && Plugins.session && Plugins.loadedRuntimeRevision === revision && Plugins.loadedRuntimeDirectory===record.directory && Plugins.loadedRuntimeVersion===record.manifest.version) { return Plugins.session; }
    Plugins.release(); const session = await Plugins.createRuntime(record);
    Plugins.session = session; Plugins.current = record.manifest.id; Plugins.loadedRuntimeRevision = revision; Plugins.loadedRuntimeDirectory=record.directory;Plugins.loadedRuntimeVersion=record.manifest.version; return session;
  }
  private static async createRuntime(record: PluginRecord, interactive: boolean = false, verifiedScript: string = '', sampleRoute?: PluginSynthesisRoute): Promise<JSScriptSession> {
    const options = new JSScriptSessionOptions(); options.memoryLimitBytes = 67108864; options.hostTimeoutMs = 300000;
    const session = new JSScriptSession((name: string, payload: string): Promise<string> => Plugins.host(record, name, payload, interactive, sampleRoute), options);
    try {
      const bytes = await Library.context.resourceManager.getRawFileContent('qy-host.js');
      const result = await session.evaluate(util.TextDecoder.create().decodeToString(bytes) + '\n' + (verifiedScript || await PluginFiles.script(record.directory)), 'plugin.js', 3000);
      if (!result.success) { throw new Error('插件初始化失败'); } return session;
    } catch (error) { session.release(); throw error as Error; }
  }
  static async action(record: PluginRecord, handler: string): Promise<string> {
    if (!(record.manifest.actions || []).some((action) => action.handler === handler) && handler !== 'getStatus') { throw new Error('插件未声明该操作'); }
    if (Plugins.actionBusy) { throw new Error('已有插件操作正在进行，请先完成或关闭登录'); }
    Plugins.actionBusy = true; Plugins.actionId = record.manifest.id;
    const shengqiao = record.manifest.id === 'io.shengqiao.tts';
    Plugins.authTraceIdentity = 'family=' + (shengqiao ? 'shengqiao' : 'other') + ' version=' + (shengqiao && record.manifest.version === '1.1.94' ? 'reviewed' : 'other') + ' handler=' + (handler === 'loginHuawei' ? 'loginHuawei' : 'other');
    Plugins.authTrace = DEBUG && handler !== 'getStatus';
    Plugins.authTraceStages.clear(); Plugins.traceAuth('action_begin', Plugins.authTraceIdentity);
    let runtime: JSScriptSession | undefined;
    try {
      if(handler!=='getStatus'){Plugins.bumpRouteGeneration(record.manifest.id);Plugins.observedRoutes.clear();
        await Library.setSetting('remoteSpeechRouteEpochV1:'+record.manifest.id,util.generateRandomUUID());}
      if(handler!=='getStatus'){Plugins.actionRecord=record;Plugins.actionGeneration=Plugins.routeGenerations.get(record.manifest.id)||0;}
      runtime = await Plugins.createRuntime(record, true); Plugins.actionSession = runtime; Plugins.traceAuth('runtime_ready');
      const result = await runtime.evaluate(pluginActionExpression(handler), 'action.js', 3000);
      if (!result.success) { throw new Error('插件操作失败，请检查登录流程或插件兼容性'); }
      // A successful declared action can change plugin credentials/config.
      // Let in-flight synthesis finish; the next serialized request reloads
      // the runtime so a module-level credential cache cannot stay stale.
      if (handler !== 'getStatus') {
        const id = record.manifest.id;
        Plugins.runtimeRevisions.set(id, (Plugins.runtimeRevisions.get(id) || 0) + 1);
      }
      Plugins.traceAuth('action_success'); return result.value;
    } catch (error) { Plugins.traceAuth('action_failed'); throw error as Error; }
    finally {
      if (Plugins.actionSession === runtime) { Plugins.actionSession = undefined; }
      runtime?.release(); Plugins.actionId = ''; Plugins.actionRecord=undefined; Plugins.actionGeneration=-1; Plugins.actionBusy = false; Plugins.cancelLogin(); Plugins.authTrace = false; Plugins.authTraceStages.clear(); Plugins.authTraceIdentity = 'family=other version=other handler=other';
      Plugins.actionRequests.forEach((request: http.HttpRequest) => request.destroy()); Plugins.actionRequests.clear();
    }
  }
  static async synthesize(id: string, voice: string, text: string, active: () => boolean = (): boolean => true): Promise<AudioResult> {
    return await Plugins.synthesisJob(id,voice,text,active,false);
  }
  // Ordinary private narration carries its own live playback ownership, not a Huawei account.
  static async synthesizeNarration(id:string,voice:string,text:string,active:()=>boolean):Promise<AudioResult> {
    return await Plugins.synthesisJob(id,voice,text,active,false,true);
  }
  static async previewSample(id:string,voice:string,active:()=>boolean):Promise<AudioResult> {
    return await Plugins.synthesisJob(id,voice,VOICE_PREVIEW_SAMPLE,active,true);
  }
  private static async synthesisJob(id:string,voice:string,text:string,active:()=>boolean,samplePreview:boolean,narration:boolean=false):Promise<AudioResult> {
    const accountLease = narration ? undefined : await GeneratedServiceGate.require();
    const generationActive = (): boolean => active() && (narration || (accountLease!==undefined&&GeneratedServiceGate.current(accountLease)));
    // A runtime uses one __audio slot. Keep synthesis and byte extraction atomic across lookahead requests.
    const before = Plugins.synthesisQueue; let unlock: () => void = (): void => {};
    Plugins.synthesisQueue = new Promise<void>((done) => { unlock = done; });
    await before;
    try { if (!generationActive()) { throw new Error('朗读已停止'); } if(accountLease!==undefined){GeneratedServiceGate.assert(accountLease);} return await Plugins.synthesizeLocked(id, voice, text, generationActive, samplePreview); }
    catch (error) { if (active()) { Plugins.release(); } throw new Error((error as Error).message); }
    finally { unlock(); }
  }
  private static async synthesizeLocked(id: string, voice: string, text: string, active:()=>boolean, samplePreview:boolean=false): Promise<AudioResult> {
    const record = (await Plugins.list()).find((item: PluginRecord) => item.manifest.id === id);
    if (!record || !record.manifest.contributes.tts || !record.manifest.permissions.includes('tts')) { throw new Error('对应的音色插件尚未导入或已移除'); }
    const route=new PluginSynthesisRoute();route.pluginId=id;route.version=record.manifest.version;route.directory=record.directory;route.voiceId=voice;
    route.active=active;route.samplePreview=samplePreview&&text===VOICE_PREVIEW_SAMPLE;route.generation=Plugins.routeGenerations.get(id)||0;
    route.binding=await Plugins.routeBinding(record,voice);Plugins.synthesisRoute=route;
    let isolatedSample: JSScriptSession | undefined;
    try{
      if(!Plugins.routeCurrent(route)){throw Plugins.routeError(route,PLUGIN_FIXED_PERMISSION_MESSAGE);}
      if (route.samplePreview && pluginKnownEdgeRoute(id,route.version,voice) && !await Plugins.hasOrdinaryEdgePreviewGrant(record,route)) {
        route.previewStage='digest';
        const script=await Plugins.reviewedEdgeScript(record);
        if(!script||!Plugins.routeCurrent(route)){throw Plugins.routeError(route,PLUGIN_INVALID_ROUTE_MESSAGE);}
        route.sampleVerified=true;route.previewStage='runtime';
        isolatedSample = await Plugins.createRuntime(record,false,script,route);
      }
      route.previewStage='runtime';
      const runtime = isolatedSample || await Plugins.runtime(record); const payload = JSON.stringify({ voiceId: voice, text: text, speed: 1 });
      if(!Plugins.routeCurrent(route)){throw Plugins.routeError(route,route.failure||PLUGIN_FIXED_PERMISSION_MESSAGE);}
      route.previewStage='evaluate';
      const result = await runtime.evaluate(pluginSynthesisExpression(record.manifest.contributes.tts.handler, payload), 'synthesize.js', 5000);
      if(route.failure){throw new Error(route.failure);}
      if (!result.success) { throw new Error('插件音色合成失败，请检查网络、音色服务或登录状态。'); }
      const metadata = JSON.parse(result.value) as AudioMetadata;
      const audio = await runtime.evaluateBinary('__audio.__bytes instanceof ArrayBuffer ? __audio.__bytes : __audio.__bytes.buffer.slice(__audio.__bytes.byteOffset,__audio.__bytes.byteOffset+__audio.__bytes.byteLength)', new Uint8Array(), 'audio.js', 1000);
      if (!audio.success) { throw new Error('插件音频传输失败，请更换音色或重试。'); }
      if (!audio.bytes.length) { throw new Error('插件返回的音频为空，请检查音色服务或登录状态'); }
      if(route.failure){throw new Error(route.failure);}
      const output = new AudioResult(); output.bytes = audio.bytes; output.outputFormat = metadata.outputFormat; output.sampleRate = metadata.sampleRate; return output;
    }catch(_){
      const safeFailure=active()?Plugins.edgePreviewFailure(route):'';
      if(route.failure){throw new Error(route.failure);}
      if(!active()){throw new Error('朗读已停止');}
      throw new Error(safeFailure||'插件音色合成失败，请检查网络、音色服务或登录状态。');
    }finally{isolatedSample?.release();if(Plugins.synthesisRoute===route){Plugins.synthesisRoute=undefined;}}
  }
}

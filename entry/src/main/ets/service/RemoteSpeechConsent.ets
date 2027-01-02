import { Library } from './Library';
import { deviceInfo } from '@kit.BasicServicesKit';

export type RemoteSpeechPurpose = 'analysis' | 'tts' | 'translation';
export class RemoteSpeechGrant {
  purpose: RemoteSpeechPurpose = 'analysis';
  origin: string = '';
  binding?: string;
}
class RemoteSpeechState {
  enabled: boolean = true;
  capabilityDefaultVersion?:number;
  grants: RemoteSpeechGrant[] = [];
}
class RemoteSpeechReadState {
  state: RemoteSpeechState = new RemoteSpeechState();
  legacy: boolean = false;
}
export class RemoteSpeechConsent {
  private static key: string = 'remoteSpeechConsentV1';
  private static queue: Promise<void> = Promise.resolve();
  private static revision: number = 0;
  private static blocked: boolean = false;
  private static masterEnabled: boolean = false;
  // Preserve explicit in-process revocation; an old saved switch is not a new user action.
  private static runtimeDisabled: boolean = false;
  private static masterPendingOrFailed: boolean = false;
  private static masterDisabledListeners: Set<() => void> = new Set<() => void>();

  // NetworkKit maxRedirects=0 is guaranteed only from API23.
  static transportSupported(): boolean { return deviceInfo.sdkApiVersion >= 23; }
  static assertTransportSupported(): void {
    if (!RemoteSpeechConsent.transportSupported()) { throw new Error('当前系统版本无法安全限制网络重定向，为保护书籍文字，暫不支持远程分析及朗读，请使用系统离线或本地音色。'); }
  }
  static origin(endpoint: string): string {
    const match = /^https:\/\/(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::(\d{1,5}))?(?:\/[^?#@\s]*)?$/i.exec((endpoint || '').trim());
    if (!match || !match[1] || match[1].includes('..')) { return ''; }
    const port = match[2] ? Number(match[2]) : 443;
    if (!Number.isInteger(port) || port < 1 || port > 65535) { return ''; }
    return 'https://' + match[1].toLowerCase() + (port === 443 ? '' : ':' + port);
  }
  static pluginOrigins(domains: string[]): string[] {
    return Array.from(new Set(domains.filter((domain: string): boolean => !!domain && !domain.includes('*') && !domain.includes('/')).map((domain: string): string => RemoteSpeechConsent.origin('https://' + domain)).filter((origin: string): boolean => !!origin)));
  }
  static actualOrigin(url: string): string {
    // Strip request query/fragment before normalizing; never persist a signed path or credential.
    return RemoteSpeechConsent.origin((url || '').split(/[?#]/)[0]);
  }
  private static async readState(): Promise<RemoteSpeechReadState> {
    // A missing preference defaults to enabled with no grants. A stored value still controls its own state.
    const raw = await Library.readSettingsPreference(RemoteSpeechConsent.key, JSON.stringify(new RemoteSpeechState()));
    const out = new RemoteSpeechReadState();
    if (raw.trim().startsWith('[')) {
      const grants = JSON.parse(raw) as RemoteSpeechGrant[];
      if (!Array.isArray(grants)) { throw new Error('联网授权记录无效'); }
      out.state.grants = grants; out.legacy = grants.length>0;
    } else {
      const state = JSON.parse(raw) as RemoteSpeechState;
      if (!state || typeof state.enabled !== 'boolean' || !Array.isArray(state.grants)) { throw new Error('联网授权记录无效'); }
      // The old master switch no longer exists. A cold read of its known
      // persisted disabled formats recovers capability only, not any grants.
      // A new disable in this process (including a pending or failed write)
      // remains denied; unknown future formats must not be silently migrated.
      const oldVersion=state.capabilityDefaultVersion===undefined||state.capabilityDefaultVersion===1||state.capabilityDefaultVersion===2;
      if(!state.enabled&&!RemoteSpeechConsent.runtimeDisabled&&oldVersion){
        out.state=new RemoteSpeechState();
      }else{out.state = state;}
    }
    out.state.grants = out.state.enabled ? out.state.grants.filter((grant: RemoteSpeechGrant): boolean => !!grant &&
      (grant.purpose === 'analysis' || grant.purpose === 'tts' || grant.purpose === 'translation') &&
      RemoteSpeechConsent.origin(grant.origin) === grant.origin && grant.origin.length > 0 &&
      (grant.binding === undefined || ((grant.purpose === 'tts' || grant.purpose === 'translation') && typeof grant.binding === 'string' && /^[0-9a-f]{64}$/.test(grant.binding)))) : [];
    return out;
  }
  private static publishMaster(enabled: boolean, revision: number): boolean {
    if (revision !== RemoteSpeechConsent.revision || RemoteSpeechConsent.masterPendingOrFailed) { return false; }
    RemoteSpeechConsent.masterEnabled = enabled; return enabled;
  }
  static async networkEnabled(): Promise<boolean> {
    const revision = RemoteSpeechConsent.revision;
    if (RemoteSpeechConsent.masterPendingOrFailed) { return false; }
    try {
      await RemoteSpeechConsent.queue.catch(() => {});
      const value = await RemoteSpeechConsent.readState();
      return RemoteSpeechConsent.publishMaster(value.state.enabled, revision);
    } catch (_) { RemoteSpeechConsent.publishMaster(false, revision); return false; }
  }
  static async currentGrants(): Promise<RemoteSpeechGrant[]> {
    const revision = RemoteSpeechConsent.revision;
    await RemoteSpeechConsent.queue.catch(() => {});
    const loaded = await RemoteSpeechConsent.readState();
    if (revision !== RemoteSpeechConsent.revision) { throw new Error('联网授权已变更，请重试'); }
    return RemoteSpeechConsent.masterPendingOrFailed || RemoteSpeechConsent.blocked || !loaded.state.enabled ? [] : loaded.state.grants;
  }
  static async explicitNetworkEnabled(): Promise<boolean> {
    const revision = RemoteSpeechConsent.revision;
    if (!await RemoteSpeechConsent.networkEnabled() || revision !== RemoteSpeechConsent.revision) { return false; }
    try {
      const loaded = await RemoteSpeechConsent.readState();
      return RemoteSpeechConsent.current(revision) && loaded.state.enabled && (!loaded.legacy || loaded.state.grants.length > 0);
    } catch (_) { RemoteSpeechConsent.publishMaster(false, revision); return false; }
  }
  static async requireNetworkEnabled(): Promise<void> {
    if (!await RemoteSpeechConsent.explicitNetworkEnabled()) { throw new Error('联网授权暂不可用，请重试。'); }
  }
  static async checkOrigins(purpose: RemoteSpeechPurpose, endpoints: string[], binding: string = ''): Promise<boolean> {
    RemoteSpeechConsent.assertTransportSupported();
    const revision = RemoteSpeechConsent.revision;
    if (!endpoints.length || !await RemoteSpeechConsent.explicitNetworkEnabled()) { return false; }
    for (const endpoint of endpoints) { if (!await RemoteSpeechConsent.allowed(purpose, endpoint, binding)) { return false; } }
    return RemoteSpeechConsent.current(revision);
  }
  static async requireOrigins(purpose: RemoteSpeechPurpose, endpoints: string[], binding: string = ''): Promise<void> {
    if (!await RemoteSpeechConsent.checkOrigins(purpose,endpoints,binding)) { throw new Error('此服务未取得当前联网授权，请确认具体服务的授权。'); }
  }
  static subscribeNetworkDisabled(listener: () => void): () => void {
    RemoteSpeechConsent.masterDisabledListeners.add(listener);
    return (): void => { RemoteSpeechConsent.masterDisabledListeners.delete(listener); };
  }
  static async setNetworkEnabled(enabled: boolean, approvedScopes: RemoteSpeechGrant[] = [], stillDisclosed?: (previous: RemoteSpeechGrant[]) => Promise<boolean>): Promise<void> {
    const disclosed: RemoteSpeechGrant[] = [];
    for (const scope of approvedScopes) {
      if (!scope || RemoteSpeechConsent.origin(scope.origin) !== scope.origin || !scope.origin ||
        (scope.purpose !== 'analysis' && scope.purpose !== 'tts' && scope.purpose !== 'translation') ||
        (scope.binding && ((scope.purpose !== 'tts' && scope.purpose !== 'translation') || !/^[0-9a-f]{64}$/.test(scope.binding)))) { throw new Error('联网授权服务无效'); }
      const copy = new RemoteSpeechGrant(); copy.purpose=scope.purpose; copy.origin=scope.origin; if(scope.binding){copy.binding=scope.binding;} disclosed.push(copy);
    }
    const revision = ++RemoteSpeechConsent.revision;
    RemoteSpeechConsent.masterPendingOrFailed = true; RemoteSpeechConsent.masterEnabled = false;
    if (!enabled) { RemoteSpeechConsent.runtimeDisabled = true; RemoteSpeechConsent.masterDisabledListeners.forEach((listener: () => void): void => { try { listener(); } catch (_) {} }); }
    // One durable value contains both master state and exact grants. A failed
    // write cannot publish enabled=true, nor revive grants within this process.
    const task = RemoteSpeechConsent.queue.catch(() => {}).then(async (): Promise<void> => {
      const state = new RemoteSpeechState(); state.enabled = enabled; if(!enabled){state.capabilityDefaultVersion=2;}
      if (enabled) {
        const previous = await RemoteSpeechConsent.readState();
        if (stillDisclosed && !await stillDisclosed(previous.state.grants)) { throw new Error('联网服务已变更，请查看更新后的服务再勾选。'); }
        if (revision !== RemoteSpeechConsent.revision) { return; }
        for (const scope of disclosed) {
          if (!state.grants.some((grant: RemoteSpeechGrant): boolean => grant.purpose === scope.purpose && grant.origin === scope.origin && (grant.binding || '') === (scope.binding || ''))) { state.grants.push(scope); }
        }
      }
      await Library.saveSettingsPreference(RemoteSpeechConsent.key, JSON.stringify(state));
      if (revision === RemoteSpeechConsent.revision) {
        RemoteSpeechConsent.runtimeDisabled = !enabled;
        RemoteSpeechConsent.masterPendingOrFailed = false; RemoteSpeechConsent.masterEnabled = enabled; RemoteSpeechConsent.blocked = false;
      }
    });
    RemoteSpeechConsent.queue = task; await task;
  }
  /** Explicit foreground approval of a single imported HTTPS TTS scope. Never
   * enables the master, replaces unrelated grants, or authorizes HTTP. */
  static async approveTtsScope(endpoint:string,binding:string,revision:number,stillCurrent:()=>Promise<boolean>):Promise<boolean>{
    const origin=RemoteSpeechConsent.origin(endpoint);
    if(!RemoteSpeechConsent.transportSupported()||!origin||(binding&&!/^[0-9a-f]{64}$/.test(binding))||!RemoteSpeechConsent.current(revision)){return false;}
    let approved=false;
    const task=RemoteSpeechConsent.queue.catch(()=>{}).then(async():Promise<void>=>{
      if(!RemoteSpeechConsent.current(revision)||!await stillCurrent()){return;}
      const loaded=await RemoteSpeechConsent.readState();
      if(!loaded.state.enabled||(loaded.legacy&&!loaded.state.grants.length)||!RemoteSpeechConsent.current(revision)||!await stillCurrent()||!RemoteSpeechConsent.current(revision)){return;}
      if(!loaded.state.grants.some((g:RemoteSpeechGrant):boolean=>g.purpose==='tts'&&g.origin===origin&&(g.binding||'')===binding)){
        const grant=new RemoteSpeechGrant();grant.purpose='tts';grant.origin=origin;if(binding){grant.binding=binding;}
        loaded.state.grants.push(grant);
        await Library.saveSettingsPreference(RemoteSpeechConsent.key,JSON.stringify(loaded.state));
      }
      approved=RemoteSpeechConsent.current(revision);
    });
    RemoteSpeechConsent.queue=task;
    try{await task;}catch(_){return false;}
    return approved&&RemoteSpeechConsent.current(revision);
  }
  /** Only the explicit, disclosed selection-cloud enable action may add a
   * purpose-specific profile binding. Never enable master networking or copy
   * a legacy unbound translation, analysis, or TTS permission. */
  static async approveSelectionTranslationScope(endpoint: string, binding: string, revision: number, stillCurrent: () => Promise<boolean>): Promise<boolean> {
    const origin = RemoteSpeechConsent.origin(endpoint);
    if (!RemoteSpeechConsent.transportSupported() || !origin || !/^[0-9a-f]{64}$/.test(binding) || !RemoteSpeechConsent.current(revision)) { return false; }
    let approved = false;
    const task = RemoteSpeechConsent.queue.catch(() => {}).then(async (): Promise<void> => {
      if (!RemoteSpeechConsent.current(revision) || !await stillCurrent()) { return; }
      const loaded = await RemoteSpeechConsent.readState();
      if (!loaded.state.enabled || (loaded.legacy && !loaded.state.grants.length) ||
          !RemoteSpeechConsent.current(revision) || !await stillCurrent() || !RemoteSpeechConsent.current(revision)) { return; }
      if (!loaded.state.grants.some((grant: RemoteSpeechGrant): boolean => grant.purpose === 'translation' && grant.origin === origin && grant.binding === binding)) {
        const grant = new RemoteSpeechGrant(); grant.purpose = 'translation'; grant.origin = origin; grant.binding = binding;
        loaded.state.grants.push(grant);
        await Library.saveSettingsPreference(RemoteSpeechConsent.key, JSON.stringify(loaded.state));
      }
      approved = RemoteSpeechConsent.current(revision);
    });
    RemoteSpeechConsent.queue = task;
    try { await task; } catch (_) { return false; }
    return approved && RemoteSpeechConsent.current(revision) && await stillCurrent();
  }
  static async allowed(purpose: RemoteSpeechPurpose, endpoint: string, binding: string = ''): Promise<boolean> {
    const origin = RemoteSpeechConsent.origin(endpoint);
    if (!RemoteSpeechConsent.transportSupported() || !origin || RemoteSpeechConsent.blocked || RemoteSpeechConsent.masterPendingOrFailed || (binding && ((purpose !== 'tts' && purpose !== 'translation') || !/^[0-9a-f]{64}$/.test(binding)))) { return false; }
    const revision = RemoteSpeechConsent.revision;
    try {
      await RemoteSpeechConsent.queue;
      const state = (await RemoteSpeechConsent.readState()).state;
      return RemoteSpeechConsent.publishMaster(state.enabled, revision) && !RemoteSpeechConsent.blocked &&
        state.grants.some((grant: RemoteSpeechGrant): boolean => grant.purpose === purpose && grant.origin === origin && (grant.binding || '') === binding);
    } catch (_) { RemoteSpeechConsent.publishMaster(false, revision); return false; }
  }
  /** Selection hint only: actual outbound requests must still require the
   * exact currently granted origin and binding. No wildcard permission. */
  static async grantedTtsOrigins(binding:string):Promise<string[]> {
    if(!RemoteSpeechConsent.transportSupported()||RemoteSpeechConsent.blocked||RemoteSpeechConsent.masterPendingOrFailed||!/^[0-9a-f]{64}$/.test(binding)){return [];}
    const revision=RemoteSpeechConsent.revision;
    try{
      await RemoteSpeechConsent.queue;
      const state=(await RemoteSpeechConsent.readState()).state;
      if(!RemoteSpeechConsent.publishMaster(state.enabled,revision)||!RemoteSpeechConsent.current(revision)){return [];}
      return state.grants.filter((grant:RemoteSpeechGrant):boolean=>grant.purpose==='tts'&&grant.binding===binding).map((grant:RemoteSpeechGrant):string=>grant.origin);
    }catch(_){RemoteSpeechConsent.publishMaster(false, revision);return [];}
  }
  static generation(): number { return RemoteSpeechConsent.revision; }
  static current(generation:number): boolean { return RemoteSpeechConsent.masterEnabled && !RemoteSpeechConsent.masterPendingOrFailed && !RemoteSpeechConsent.blocked && RemoteSpeechConsent.revision === generation; }
  static async require(purpose: RemoteSpeechPurpose, endpoint: string, binding:string = ''): Promise<void> {
    RemoteSpeechConsent.assertTransportSupported();
    await RemoteSpeechConsent.requireNetworkEnabled();
    if (!await RemoteSpeechConsent.allowed(purpose, endpoint, binding)) { throw new Error('此服务未取得当前联网授权，请确认具体服务的授权。'); }
  }
  // Compatibility wrappers intentionally never show runtime prompts or grant.
  static async request(purpose: RemoteSpeechPurpose, endpoint: string,
    _confirm: (message: string) => Promise<boolean>): Promise<boolean> {
    return await RemoteSpeechConsent.checkOrigins(purpose,[endpoint]);
  }
  static async requestOrigins(purpose: RemoteSpeechPurpose, endpoints: string[],
    _confirm: (message: string) => Promise<boolean>, binding:string = ''): Promise<boolean> {
    return await RemoteSpeechConsent.checkOrigins(purpose,endpoints,binding);
  }
  static async revokeAll(): Promise<void> {
    const revision = ++RemoteSpeechConsent.revision;
    RemoteSpeechConsent.blocked = true;
    const task = RemoteSpeechConsent.queue.catch(() => {}).then(async (): Promise<void> => {
      const loaded = await RemoteSpeechConsent.readState(); loaded.state.grants = [];
      await Library.saveSettingsPreference(RemoteSpeechConsent.key, loaded.legacy ? '[]' : JSON.stringify(loaded.state));
      if (revision === RemoteSpeechConsent.revision) { RemoteSpeechConsent.blocked = false; RemoteSpeechConsent.publishMaster(loaded.state.enabled,revision); }
    });
    RemoteSpeechConsent.queue = task;
    await task;
  }
}

import { deviceInfo } from '@kit.BasicServicesKit';
import { util } from '@kit.ArkTS';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { Voice, VoiceImportSource, isImportedVoice, voiceImportSources, safeVoiceImportName } from '../model/Voice';
import { LegacyVoiceTemplate, LegacyVoiceImportRow, parseVoiceImport, legacyEndpoint, legacyTemplateComparison, selectCompatibleVoiceImport, LegacyVoiceImportSelection, buildLegacyRequest, LegacyVoiceRequest } from './LegacyVoiceConfig';
import { SecureStore } from './SecureStore';
import { VoiceImportFileOutcome } from '../model/VoiceImportBatch';
import { VoiceLibrary } from './VoiceLibrary';
import { Library } from './Library';
import { VoiceImportTasks } from './VoiceImportTasks';
import { PendingVoiceCatalogStore } from './PendingVoiceCatalogStore';
import { HttpVoiceConsentStore } from './HttpVoiceConsentStore';
import { identifiedVoiceSource, voiceSourceMissing } from './VoiceManagement';
import { isLegacyHttpVoice, legacyHttpEndpoint, httpTemplateComparison, buildLegacyHttpRequest } from './LegacyVoiceConfig';
import { nativeVoiceIdentity, requiresOfficialVoiceCredential, isOfficialOpenAiSpeechVoice } from './NativeVoiceConfig';
class HttpVoiceSnapshot { template:LegacyVoiceTemplate=new LegacyVoiceTemplate(); binding:string=''; }

/** No executable script or network operation is involved in import. Full
 * request configuration (including static query parameters) is local only. */
export class CustomVoiceImport {
  private static templateKey(id:string):string { return 'legacyVoiceTemplate:'+id; }
  private static authKey(id:string):string { return 'legacyVoiceAuth:'+id; }
  private static assertSecretLength(value:string):void {
    // HarmonyOS util.TextEncoder.encodeInto('') returns undefined, unlike Node.
    // No asset is stored for an absent credential; its byte length is zero.
    if(value.length===0){return;}
    const bytes=new util.TextEncoder().encodeInto(value);
    try{if(bytes.length>1024){throw new Error('音色安全配置超过本机存储限制');}}finally{bytes.fill(0);}
  }
  private static publicComparison(voice:Voice):string {
    if(!voice || !['legacy-tts','openai'].includes(voice.provider) ||
      typeof voice.name!=='string'||typeof voice.endpoint!=='string'||typeof voice.voiceId!=='string'||typeof voice.model!=='string'){return '';}
    let endpoint=voice.endpoint;
    if(voice.provider==='openai'){
      // Same effective endpoint as Speech.url; do not collapse different paths.
      endpoint=endpoint.trim().replace(/\/+$/,'');
      if(!/^https:\/\//i.test(endpoint)){return '';}
      if(!endpoint.endsWith('/audio/speech')){endpoint+='/audio/speech';}
      // Only canonicalize an ordinary, unambiguous HTTPS host/default port.
      const authority=/^https:\/\/([a-z0-9.-]+)(?::([0-9]+))?(\/[^?#]*)$/i.exec(endpoint);
      if(authority){endpoint='https://'+authority[1].toLowerCase()+(authority[2]&&authority[2]!=='443'?':'+authority[2]:'')+authority[3];}
    }
    // Native declared auth/route must not deduplicate against legacy openai
    // records or a different credential policy, including keyless vs BYOK.
    if(voice.nativeAdapter!==undefined||voice.nativeAuthentication!==undefined){
      try{return JSON.stringify([voice.provider,requiresOfficialVoiceCredential(voice)&&!isOfficialOpenAiSpeechVoice(voice)?'':voice.name,nativeVoiceIdentity(voice)]);}catch(_){return '';}
    }
    // Enabled/hidden and edited metadata are user preferences, not import identity.
    return JSON.stringify([voice.provider,voice.name,endpoint,voice.voiceId,voice.model]);
  }
  private static async candidateMatches(candidate:Voice,row:LegacyVoiceImportRow,template:string,
    templateCache:Map<string,string>,credentialCache:Map<string,string>):Promise<boolean>{
    if(typeof candidate.id!=='string'||!candidate.id.startsWith('custom:')){return false;}
    if(row.template){
      // Only called after exact nonsecret metadata comparison. Do not read
      // unrelated templates, and do not read credentials for a different template.
      const key=CustomVoiceImport.templateKey(candidate.id);
      let comparison=templateCache.get(key);
      if(comparison===undefined){
        const stored=await SecureStore.get(key);comparison='';
        if(stored){try{comparison=legacyTemplateComparison(JSON.parse(stored) as LegacyVoiceTemplate);}catch(_){}}
        templateCache.set(key,comparison);
      }
      if(!template||comparison!==template){return false;}
      return (await CustomVoiceImport.candidateCredential(CustomVoiceImport.authKey(candidate.id),credentialCache))===row.authorization;
    }
    // Native v1 import cannot contain a credential. A manually supplied key
    // is not file identity, never inspect or duplicate it during reimport.
    if(row.voice.nativeAdapter!==undefined){return candidate.nativeAdapter===row.voice.nativeAdapter&&candidate.nativeAuthentication===row.voice.nativeAuthentication;}
    // OpenAI JSON intentionally imports no credential. Do not overwrite or
    // collapse an otherwise identical voice with a different saved key.
    return (await CustomVoiceImport.candidateCredential('voice:'+candidate.id,credentialCache))===row.authorization;
  }
  private static async candidateCredential(key:string,cache:Map<string,string>):Promise<string>{
    let credential=cache.get(key);
    if(credential===undefined){credential=await SecureStore.get(key);cache.set(key,credential);}
    return credential;
  }
  static async importJson(raw:string):Promise<number>{
    const rows:LegacyVoiceImportRow[]=parseVoiceImport(raw);
    // Strict callers keep the original whole-document transaction.
    for(const row of rows){CustomVoiceImport.validateStorage(row);}
    return await CustomVoiceImport.storeRows(rows, '');
  }
  private static validateStorage(row:LegacyVoiceImportRow):void {
    if(row.template){CustomVoiceImport.assertSecretLength(JSON.stringify(row.template));CustomVoiceImport.assertSecretLength(row.authorization);}
  }
  static async importJsonCompatible(raw:string,fileName:string=''):Promise<VoiceImportFileOutcome>{
    let selected:LegacyVoiceImportSelection;
    try{selected=selectCompatibleVoiceImport(raw,true);}catch(_){console.warn('R3VOICEIMPORT stage=parse');throw new Error('音色配置无效');}
    return await CustomVoiceImport.persistCompatible(selected,fileName);
  }
  /** File bytes and parser work run in the bounded TaskPool task; the local
   * secure store/catalogue commit remains in the existing serial queue. */
  static async importFileCompatible(uri:string,fileName:string=''):Promise<VoiceImportFileOutcome>{
    let selected:LegacyVoiceImportSelection;
    try{selected=await VoiceImportTasks.prepare(uri);}catch(_){console.warn('R3VOICEIMPORT stage=prepare');throw new Error('音色配置无效');}
    const sourceId = !selected.pendingCatalog && safeVoiceImportName(fileName) ? await CustomVoiceImport.fileIdentity(uri) : '';
    return await CustomVoiceImport.persistCompatible(selected,fileName,sourceId);
  }
  private static async persistCompatible(selected:LegacyVoiceImportSelection,fileName:string,sourceId:string=''):Promise<VoiceImportFileOutcome>{
    const result=new VoiceImportFileOutcome();result.insecureHttp=selected.insecureHttp;result.unsupported=selected.unsupported;
    if(selected.pendingCatalog){
      result.pendingAdded=await PendingVoiceCatalogStore.add(selected.pendingCatalog);
      result.pendingDuplicates=selected.pendingCatalog.voiceCount-result.pendingAdded;return result;
    }
    const rows:LegacyVoiceImportRow[]=[];
    // Validate every candidate first, and atomically commit only the accepted
    // subset. No invalid row reaches the secure store or the voice catalog.
    const fileSource = identifiedVoiceSource(fileName, true);
    for (const row of selected.rows) {
      try {
        CustomVoiceImport.validateStorage(row);
        row.voice.group = identifiedVoiceSource(row.voice.name) || fileSource || row.voice.group;
        rows.push(row);
      } catch (_) { result.unsupported++; }
    }
    const sourceUpdates: Map<string, string> = new Map();
    const restoredIds: Set<string> = new Set();
    if (rows.length > 0) {
      result.committed = await CustomVoiceImport.storeRows(rows, fileName, (accepted: LegacyVoiceImportRow[]): void => {
        result.httpImported = accepted.filter((row: LegacyVoiceImportRow): boolean => isLegacyHttpVoice(row.voice)).length;
      }, sourceUpdates, restoredIds, sourceId);
      result.duplicates = rows.length - result.committed;
    }
    const updatedDuplicates = Array.from(sourceUpdates.keys()).filter((id: string): boolean => !restoredIds.has(id)).length;
    if (updatedDuplicates > 0) { result.sourceUpdated = updatedDuplicates; }
    console.info('R3VOICEIMPORT stage=complete imported='+result.committed+' duplicates='+result.duplicates+' http='+result.insecureHttp+' unsupported='+result.unsupported);
    return result;
  }
  private static async storeRows(rows: LegacyVoiceImportRow[], fileName: string, onAccepted?: (rows: LegacyVoiceImportRow[]) => void,
    sourceUpdates?: Map<string, string>, restoredIds: Set<string> = new Set(), explicitSourceId:string=''): Promise<number> {
    let stage: string = 'catalog';
    const staged:string[]=[];
    const templateCache:Map<string,string>=new Map();
    const credentialCache:Map<string,string>=new Map();
    const fileUpdates = new Map<string, VoiceImportSource[]>();
    try{
      return await VoiceLibrary.planCustomBatch(async (existing:Voice[], hidden: Set<string>):Promise<Voice[]>=>{
        stage='dedup';
        const candidates:Map<string,Voice[]>=new Map();
        for(const voice of existing){
          const key=CustomVoiceImport.publicComparison(voice);
          if(!key){continue;}
          const matches=candidates.get(key)||[];matches.push(voice);candidates.set(key,matches);
        }
        const accepted:LegacyVoiceImportRow[]=[];
        const matched = new Set<string>();
        const selectedKeys:string[]=[];
        const selectedTemplates:string[]=[];
        // Compare only within this call. No secret, comparison string or hash
        // is persisted. Exact repeats keep their IDs and secure assets.
        for(const row of rows){
          const key=CustomVoiceImport.publicComparison(row.voice);
          const template=row.template?legacyTemplateComparison(row.template):'';
          if(!key||(row.template&&!template)){throw new Error('音色配置无效');}
          let duplicate=false;
          for(let i=0;i<accepted.length;i++){
            if(selectedKeys[i]===key&&selectedTemplates[i]===template&&accepted[i].authorization===row.authorization){duplicate=true;break;}
          }
          if(duplicate){continue;}
          const matches=candidates.get(key)||[];
          // Prefer a visible exact match (including one restored earlier in this
          // batch). Only restore a hidden row if no visible equivalent exists.
          let exact: Voice | undefined;
          for (const candidate of matches) {
            if (!await CustomVoiceImport.candidateMatches(candidate,row,template,templateCache,credentialCache)) { continue; }
            if (!exact) { exact = candidate; }
            if (!hidden.has(candidate.id) || restoredIds.has(candidate.id)) { exact = candidate; break; }
          }
          if (exact) {
            duplicate = true;
            if (isImportedVoice(exact)) { matched.add(exact.id); }
            if (hidden.has(exact.id)) { restoredIds.add(exact.id); }
            if (sourceUpdates && voiceSourceMissing(exact.group) && !voiceSourceMissing(row.voice.group)) {
              sourceUpdates.set(exact.id, row.voice.group);
            }
          }
          if(!duplicate){accepted.push(row);selectedKeys.push(key);selectedTemplates.push(template);}
        }
        if(existing.length+accepted.length>1000){throw new Error('音色配置数量无效');}
        stage='secure';
        const values:string[]=[];
        const occupied=new Set<string>(existing.map((voice:Voice):string=>voice.id));
        const importFileName = safeVoiceImportName(fileName);
        const source = importFileName && (matched.size > 0 || accepted.length > 0) ? CustomVoiceImport.resolveFileSource(existing, matched, accepted.length, importFileName,
          explicitSourceId, fileUpdates) : undefined;
        for(const row of accepted){
          row.voice.id='custom:'+util.generateRandomUUID();
          if (source) {
            row.voice.importSources = [source]; row.voice.importBatch = source.id; row.voice.importFileName = source.name;
          } else { row.voice.importSources = []; }
          if(occupied.has(row.voice.id)){throw new Error('音色配置编号冲突');}
          occupied.add(row.voice.id);
          if(!row.template){continue;}
          staged.push(CustomVoiceImport.templateKey(row.voice.id));values.push(JSON.stringify(row.template));
          if(row.authorization){staged.push(CustomVoiceImport.authKey(row.voice.id));values.push(row.authorization);}
        }
        // Native API 26 batchAdd saves independent newly allocated aliases
        // in bounded IPC chunks; earlier systems retain the same single adds.
        if(staged.length){await SecureStore.setImportBatch(staged,values);}
        stage='catalog';
        if(onAccepted)onAccepted(accepted);
        return accepted.map((row:LegacyVoiceImportRow):Voice=>row.voice);
      }, sourceUpdates, restoredIds, fileUpdates);
    }catch(_){
      console.warn('R3VOICEIMPORT stage='+stage);
      for(const key of staged){try{await SecureStore.set(key,'');}catch(__){}}
      throw new Error('无法保存音色配置，请重试');
    }finally{templateCache.clear();credentialCache.clear();}
  }
  private static async fileIdentity(uri: string): Promise<string> {
    // Official picker URI uniquely identifies the selected local file. Hash
    // only the URI, never the raw JSON/request template or its credentials.
    const bytes = new util.TextEncoder().encodeInto('yueting-voice-file-v1:' + uri);
    try {
      const md = cryptoFramework.createMd('SHA256'); await md.update({data:bytes});
      return 'file:' + Array.from((await md.digest()).data).map((n:number):string=>n.toString(16).padStart(2,'0')).join('');
    } finally { bytes.fill(0); }
  }

  private static resolveFileSource(existing: Voice[], matched: Set<string>, newCount: number, name: string,
    explicitId: string, updates: Map<string, VoiceImportSource[]>): VoiceImportSource {
    // Historical builds assigned the batch UUID from the first newly inserted
    // voice, so shared duplicates were absent from that batch. Recover a partial
    // batch only on a repeated real picker URI whose complete, exact matching
    // membership is unchanged; a matching basename alone proves nothing.
    const candidates = new Map<string, string[]>();
    const stableMembers = new Set<string>();
    let competingStable = false;
    let inconsistentStable = false;
    for (const voice of existing) {
      for (const source of voiceImportSources(voice)) {
        if (explicitId && source.id === explicitId) {
          if (source.name !== name) { inconsistentStable = true; }
          stableMembers.add(voice.id);
          continue;
        }
        if (source.name !== name) { continue; }
        if (explicitId && source.id.startsWith('file:')) { competingStable = true; continue; }
        const ids = candidates.get(source.id) || []; ids.push(voice.id); candidates.set(source.id, ids);
      }
    }
    let adopted = '';
    if (newCount === 0 && matched.size > 0 && candidates.size === 1 && !competingStable && !inconsistentStable) {
      const stableExact = explicitId.startsWith('file:') && stableMembers.size === matched.size &&
        Array.from(stableMembers).every((value: string): boolean => matched.has(value));
      for (const id of candidates.keys()) {
        const ids = candidates.get(id) || [];
        if (!ids.every((value: string): boolean => matched.has(value))) { continue; }
        const wholeBatch = ids.length === matched.size && (!explicitId || stableMembers.size === 0 || stableExact);
        const originalBatchRoot = ids.includes('custom:' + id);
        if (wholeBatch || (stableExact && originalBatchRoot)) { adopted = id; }
      }
    }
    const source = new VoiceImportSource();
    source.id = explicitId || adopted || util.generateRandomUUID(); source.name = name;
    for (const voice of existing) {
      if (!matched.has(voice.id)) { continue; }
      const before = voiceImportSources(voice);
      // Update an existing association in place; moving it to the tail would
      // rewrite exact repeats of the first of two overlapping files and switch
      // the primary importFileName/importBatch to a different source. A genuine
      // historical alias adoption replaces its earliest matching position only.
      const next: VoiceImportSource[] = [];
      let retained = false;
      for (const old of before) {
        if (old.id === source.id || (adopted && old.id === adopted)) {
          if (!retained) { next.push(source); retained = true; }
        } else { next.push(old); }
      }
      if (!retained) { next.push(source); }
      // An exactly repeated selection must not write preferences or secure assets.
      if (JSON.stringify(before) !== JSON.stringify(next)) { updates.set(voice.id, next); }
    }
    return source;
  }
  static async removeImportedFile(id: string): Promise<number> {
    const removed = await VoiceLibrary.removeImportedFile(id, async (rows: Voice[]): Promise<void> => {
      const httpIds = rows.filter((voice: Voice): boolean => isLegacyHttpVoice(voice)).map((voice: Voice): string => voice.id);
      if (httpIds.length) { await HttpVoiceConsentStore.change([], httpIds); }
    });
    // Only a durably removed last owner loses its secure assets. A catalogue
    // write failure retains the file and assets, but never reinstates grants.
    for (const voice of removed) {
      await SecureStore.set(CustomVoiceImport.templateKey(voice.id), '');
      await SecureStore.set(CustomVoiceImport.authKey(voice.id), '');
      await SecureStore.set('voice:' + voice.id, '');
    }
    return removed.length;
  }
  /** Re-read the actual local catalog and fixed secure template every time.
   * A changed endpoint/template or newly inserted configuration has no grant. */
  private static async httpSnapshot(voice:Voice):Promise<HttpVoiceSnapshot>{
    if(!isLegacyHttpVoice(voice)||!/^custom:[a-f0-9-]{36}$/i.test(voice.id))throw new Error('HTTP音色配置无效');
    const rawCatalog=await Library.readSettingsPreference('voices','[]');
    const rows=JSON.parse(rawCatalog) as Voice[];
    if(!Array.isArray(rows)||rows.length>1000)throw new Error('HTTP音色配置无效');
    const matching=rows.filter((row:Voice):boolean=>row.id===voice.id);
    if(matching.length!==1||matching[0].provider!==voice.provider||matching[0].endpoint!==voice.endpoint||matching[0].voiceId!==voice.voiceId||matching[0].model!==voice.model)throw new Error('HTTP音色配置已变更');
    const raw=await SecureStore.get(CustomVoiceImport.templateKey(voice.id));
    if(!raw)throw new Error('HTTP音色配置未保存');
    let template:LegacyVoiceTemplate;try{template=JSON.parse(raw) as LegacyVoiceTemplate;}catch(_){throw new Error('HTTP音色配置无效');}
    const comparison=httpTemplateComparison(template);
    if(!comparison||template.endpoint!==voice.endpoint||legacyHttpEndpoint(voice.endpoint)!==voice.endpoint||
      await SecureStore.get(CustomVoiceImport.authKey(voice.id)))throw new Error('HTTP音色配置无效');
    const bytes=new util.TextEncoder().encodeInto(JSON.stringify(['legacy-http-voice-v1',voice.id,comparison]));
    try{
      const md=cryptoFramework.createMd('SHA256');await md.update({data:bytes});
      const out=new HttpVoiceSnapshot();out.template=template;
      out.binding=Array.from((await md.digest()).data).map((n:number):string=>n.toString(16).padStart(2,'0')).join('');
      return out;
    }finally{bytes.fill(0);}
  }
  static async httpBinding(voice:Voice):Promise<string>{return (await CustomVoiceImport.httpSnapshot(voice)).binding;}
  static async buildHttpRequest(voice:Voice,text:string,proof:string):Promise<LegacyVoiceRequest>{
    const generation=HttpVoiceConsentStore.generation();
    if(deviceInfo.sdkApiVersion<26||!HttpVoiceConsentStore.currentGeneration(generation))throw new Error('HTTP音色尚未授权');
    const snapshot=await CustomVoiceImport.httpSnapshot(voice);
    if(snapshot.binding!==proof||!await HttpVoiceConsentStore.current(voice.id,snapshot.binding)||
      !HttpVoiceConsentStore.currentGeneration(generation))throw new Error('HTTP音色尚未授权');
    return buildLegacyHttpRequest(snapshot.template,text,util.generateRandomUUID());
  }
  /** Exact identity for newly authorized old-style OpenAI JSON. Existing
   * origin-only grants remain readable for backward compatibility. */
  static async openaiBinding(voice:Voice):Promise<string>{
    if(!isImportedVoice(voice)||voice.provider!=='openai'||voice.nativeAdapter!==undefined||voice.nativeAuthentication!==undefined)throw new Error('音色服务地址无效');
    const base=voice.endpoint.trim().replace(/\/+$/,'');
    const endpoint=legacyEndpoint(base.endsWith('/audio/speech')?base:base+'/audio/speech');
    const bytes=new util.TextEncoder().encodeInto(JSON.stringify(['yueting-legacy-openai-tts-v1',voice.id,endpoint,voice.model,voice.voiceId]));
    try{const md=cryptoFramework.createMd('SHA256');await md.update({data:bytes});return Array.from((await md.digest()).data).map((n:number):string=>n.toString(16).padStart(2,'0')).join('');}
    finally{bytes.fill(0);}
  }
  static async nativeBinding(voice:Voice,verifyCatalog:boolean=false):Promise<string>{
    if(!/^custom:[a-f0-9-]{36}$/i.test(voice.id)){throw new Error('原生音色配置无效');}
    const identity=nativeVoiceIdentity(voice);
    if(verifyCatalog){
      const rows=JSON.parse(await Library.readSettingsPreference('voices','[]')) as Voice[];
      if(!Array.isArray(rows)||rows.length>1000){throw new Error('原生音色配置无效');}
      const matching=rows.filter((row:Voice):boolean=>row.id===voice.id);
      if(matching.length!==1||nativeVoiceIdentity(matching[0])!==identity){throw new Error('原生音色配置已变更，请重新选择');}
    }
    const bytes=new util.TextEncoder().encodeInto(JSON.stringify(['yueting-native-tts-v1',voice.id,identity]));
    try{
      const md=cryptoFramework.createMd('SHA256');await md.update({data:bytes});
      return Array.from((await md.digest()).data).map((n:number):string=>n.toString(16).padStart(2,'0')).join('');
    }finally{bytes.fill(0);}
  }
  static async binding(voice:Voice):Promise<string>{
    if(voice.provider!=='legacy-tts'||!/^custom:[a-f0-9-]{36}$/i.test(voice.id)||legacyEndpoint(voice.endpoint)!==voice.endpoint){
      throw new Error('音色服务地址无效');
    }
    const bytes=new util.TextEncoder().encodeInto(JSON.stringify(['legacy-tts-v1',voice.id,voice.endpoint]));
    try{
      const md=cryptoFramework.createMd('SHA256');await md.update({data:bytes});
      return Array.from((await md.digest()).data).map((n:number):string=>n.toString(16).padStart(2,'0')).join('');
    }finally{bytes.fill(0);}
  }
  static async buildRequest(voice:Voice,text:string):Promise<LegacyVoiceRequest>{
    if(isLegacyHttpVoice(voice))throw new Error('HTTP音色需要独立授权');
    const raw=await SecureStore.get(CustomVoiceImport.templateKey(voice.id));
    if(!raw){throw new Error('音色配置未保存在本机，请重新导入');}
    let template:LegacyVoiceTemplate;
    try{template=JSON.parse(raw) as LegacyVoiceTemplate;}catch(_){throw new Error('音色配置无效');}
    if(!template||template.endpoint!==voice.endpoint){throw new Error('音色服务地址已变更，请重新导入');}
    const authorization=await SecureStore.get(CustomVoiceImport.authKey(voice.id));
    // Keep consistent with existing synthesized-audio path (remote neutral
    // rate, per-role speed applied once by the media player).
    return buildLegacyRequest(template,authorization,text,1);
  }
}

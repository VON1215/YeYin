import { ReadingDataDomainLocalResult } from '../model/ReadingDataValidationTypes';
import { Voice, VoiceProfile, VoiceImportSource, voiceImportSources, isImportedVoice } from '../model/Voice';
import { ImportedVoiceFile, importedVoiceFiles } from '../model/ImportedVoiceFile';
import { PluginRecord } from '../model/Listening';
import { Library } from './Library';
import { SecureStore } from './SecureStore';
import { requiresOfficialVoiceCredential, validateNativeVoiceCredential, nativeVoiceIdentity } from './NativeVoiceConfig';
import { managedVoices, moveVoice, voiceSourceMissing, uniformVoiceSpeedProfiles } from './VoiceManagement';
import { compareReadingDataRevision } from '../model/ReadingDataArchive';
import { ReadingDataRevisionJournal } from './ReadingDataRevisionJournal';
import { SystemVoiceDataV3Archive, SystemVoiceProfileV3, SYSTEM_VOICE_JOURNAL_V3, systemVoiceIdV3,
  parseSystemVoiceDataV3, canonicalSystemVoiceDataV3, mergeSystemVoiceDataV3, mergeLocalSystemVoiceDataV3, sameVoiceProfileV3, sameVoiceOrderV3,
  voiceProfileProjectionV3, voiceOrderProjectionV3, applySystemVoiceOrderV3, applySystemVoiceProfilesV3 } from '../model/SystemVoiceDataV3';

class LocalVoiceStateV3 {
  profilesText: string = '[]'; orderText: string = '[]'; journalText: string = '';
  profiles: VoiceProfile[] = []; order: string[] = []; journal: SystemVoiceDataV3Archive = new SystemVoiceDataV3Archive();
}
export class VoiceLibrary {
  private static writes: Promise<void> = Promise.resolve();
  private static failureEpoch: number = 0;
  private static autoDisabledListeners: Set<(id:string)=>void> = new Set();
  static importedFailureLease(): number { return VoiceLibrary.failureEpoch; }
  static invalidateImportedFailureLeases():void { VoiceLibrary.failureEpoch++; }
  static subscribeAutoDisabled(listener:(id:string)=>void):()=>void {
    VoiceLibrary.autoDisabledListeners.add(listener);return ():void=>{VoiceLibrary.autoDisabledListeners.delete(listener);};
  }
  private static enqueue(change: () => Promise<void>, invalidate:boolean=true): Promise<void> {
    if(invalidate)VoiceLibrary.invalidateImportedFailureLeases();
    const task = VoiceLibrary.writes.catch(() => {}).then(change); VoiceLibrary.writes = task; return task;
  }
  static async apply(voices: Voice[], includeHidden: boolean = false): Promise<Voice[]> {
    await VoiceLibrary.writes.catch(() => {});
    return managedVoices(voices, JSON.parse(await Library.setting('voiceProfiles', '[]')) as VoiceProfile[], JSON.parse(await Library.setting('voiceOrder', '[]')) as string[], includeHidden);
  }
  private static async stateV3(): Promise<LocalVoiceStateV3> {
    const out=new LocalVoiceStateV3();
    out.profilesText=await Library.readSettingsPreference('voiceProfiles','[]');
    out.orderText=await Library.readSettingsPreference('voiceOrder','[]');
    out.journalText=await Library.readSettingsPreference(SYSTEM_VOICE_JOURNAL_V3,'');
    out.profiles=JSON.parse(out.profilesText) as VoiceProfile[];out.order=JSON.parse(out.orderText) as string[];
    if (!Array.isArray(out.profiles) || !Array.isArray(out.order)) { throw new Error('Invalid local voice preferences'); }
    if (out.journalText) { out.journal=parseSystemVoiceDataV3(out.journalText); }
    return out;
  }
  private static projectionV3(state: LocalVoiceStateV3): SystemVoiceDataV3Archive {
    const a=new SystemVoiceDataV3Archive();
    for (const profile of state.profiles) {
      const row=voiceProfileProjectionV3(profile);if (!row) { continue; }
      if (a.profiles.some((p: SystemVoiceProfileV3): boolean => p.id===row.id)) { throw new Error('Duplicate local system voice profile'); }
      const old=state.journal.profiles.find((p: SystemVoiceProfileV3): boolean => p.id===row.id);
      if (old && !sameVoiceProfileV3(row,old)) { throw new Error('System voice profile revision mismatch'); }
      a.profiles.push(old||row);
    }
    const order=voiceOrderProjectionV3(state.order);
    if (order) {
      if (state.journal.order && !sameVoiceOrderV3(order,state.journal.order)) { throw new Error('System voice order revision mismatch'); }
      a.order=state.journal.order||order;
    }
    return parseSystemVoiceDataV3(JSON.stringify(a));
  }
  private static async commitV3(state: LocalVoiceStateV3,profiles: VoiceProfile[],order: string[],
    journal: SystemVoiceDataV3Archive,guard: () => boolean): Promise<void> {
    await Library.saveSystemVoicePreferencesV3(JSON.stringify(profiles),JSON.stringify(order),canonicalSystemVoiceDataV3(journal),
      state.profilesText,state.orderText,state.journalText,guard);
  }
  private static async localChangeV3(state: LocalVoiceStateV3,profiles: VoiceProfile[],order: string[]): Promise<void> {
    const before=VoiceLibrary.projectionV3(state);
    // Missing an unavailable official voice in a local visible list does not
    // erase the previous durable relative order.
    if (before.order && !voiceOrderProjectionV3(order)) { order=applySystemVoiceOrderV3(order,before.order); }
    const changed=new SystemVoiceDataV3Archive();
    for (const profile of profiles) {
      const row=voiceProfileProjectionV3(profile);if (!row) { continue; }
      const old=before.profiles.find((p: SystemVoiceProfileV3): boolean=>p.id===row.id);
      if (!old || !sameVoiceProfileV3(old,row)) { changed.profiles.push(row); }
    }
    const projectedOrder=voiceOrderProjectionV3(order);
    if (projectedOrder && (!before.order || !sameVoiceOrderV3(projectedOrder,before.order))) { changed.order=projectedOrder; }
    let journal=state.journal;
    if (changed.profiles.length || changed.order) {
      const revision=await ReadingDataRevisionJournal.reserveRevision(Library.db());
      for (const row of changed.profiles) { row.revision=revision; }
      if (changed.order) { changed.order.revision=revision; }
      journal=mergeSystemVoiceDataV3(journal,changed);
    }
    await VoiceLibrary.commitV3(state,profiles,order,journal,(): boolean=>true);
  }

  /** Only the exact imported row may be disabled. Preserve every preference except
   * enabled/autoDisabled, and reject results from superseded requests or edits. */
  static async disableImportedFailure(voice:Voice,lease:number,valid:()=>boolean):Promise<boolean> {
    if(!isImportedVoice(voice)||voice.hidden||lease!==VoiceLibrary.failureEpoch||!valid())return false;
    let changed=false;
    const current=():boolean=>lease===VoiceLibrary.failureEpoch&&valid();
    await VoiceLibrary.enqueue(async ():Promise<void>=>{
      if(!current())return;
      const catalog=JSON.parse(await Library.readSettingsPreference('voices','[]')) as Voice[];
      const raw=catalog.find((v:Voice):boolean=>v.id===voice.id);
      if(!raw||!isImportedVoice(raw)||raw.provider!==voice.provider||raw.endpoint!==voice.endpoint||raw.model!==voice.model||raw.voiceId!==voice.voiceId||!voiceImportSources(raw).length)return;
      const state=await VoiceLibrary.stateV3();if(!current())return;
      const previous=state.profiles.find((p:VoiceProfile):boolean=>p.id===voice.id);
      if(previous?previous.autoDisabled===true||previous.hidden===true:raw.hidden===true)return;
      const next=previous?JSON.parse(JSON.stringify(previous)) as VoiceProfile:new VoiceProfile();
      if(!previous){next.id=raw.id;next.name=voice.name;next.gender=voice.gender;next.ages=(voice.ages||[]).slice();next.description=voice.description;next.speed=voice.speed;next.hidden=false;next.nameEdited=false;}
      next.enabled=false;next.autoDisabled=true;
      if(!current())return;
      await Library.saveSystemVoicePreferencesV3(JSON.stringify(state.profiles.filter((p:VoiceProfile):boolean=>p.id!==next.id).concat(next)),state.orderText,state.journalText,state.profilesText,state.orderText,state.journalText,current);
      changed=true;
    },false);
    if(changed)for(const listener of VoiceLibrary.autoDisabledListeners){try{listener(voice.id);}catch(_){}}
    return changed;
  }
  static save(voice: Voice, nameEdited: boolean = false): Promise<void> {
    const p = new VoiceProfile(); p.id = voice.id; p.name = voice.name; p.gender = voice.gender; p.ages = (voice.ages || []).slice(); p.description = voice.description; p.speed = voice.speed; p.enabled = voice.enabled; p.hidden = voice.hidden; p.autoDisabled = !voice.enabled && voice.autoDisabled === true ? true : undefined;
    return VoiceLibrary.enqueue(async (): Promise<void> => {
      if(p.enabled&&requiresOfficialVoiceCredential(voice)){
        const catalog=JSON.parse(await Library.readSettingsPreference('voices','[]')) as Voice[];
        const raw=catalog.find((candidate:Voice):boolean=>candidate.id===p.id);
        if(!raw||raw.provider!==voice.provider||raw.endpoint!==voice.endpoint||raw.model!==voice.model||raw.voiceId!==voice.voiceId||
          ((voice.nativeAdapter!==undefined||voice.nativeAuthentication!==undefined)&&nativeVoiceIdentity(raw)!==nativeVoiceIdentity(voice)))throw new Error('音色配置已变更，请重新选择');
        validateNativeVoiceCredential(raw,await SecureStore.get('voice:'+p.id),true);
      }
      if (systemVoiceIdV3(p.id) && voice.provider !== 'system') { throw new Error('Reserved system voice identity'); }
      const state=await VoiceLibrary.stateV3();
      const previous = state.profiles.find((item: VoiceProfile): boolean => item.id === p.id);
      if (nameEdited || previous?.nameEdited === true) {
        p.nameEdited = true;
        if (!nameEdited && previous) { p.name = previous.name; }
      } else {
        p.nameEdited = previous && previous.name === p.name ? previous.nameEdited : false;
      }
      await VoiceLibrary.localChangeV3(state,state.profiles.filter((item: VoiceProfile): boolean => item.id !== p.id).concat(p),state.order);
    });
  }
  static setAllSpeeds(voices: Voice[], speed: number): Promise<void> {
    const requested = JSON.parse(JSON.stringify(voices)) as Voice[];
    return VoiceLibrary.enqueue(async (): Promise<void> => {
      const state = await VoiceLibrary.stateV3();
      const imported = JSON.parse(await Library.readSettingsPreference('voices','[]')) as Voice[];
      if (!Array.isArray(imported)) { throw new Error('音色配置无效'); }
      // A missing profile must preserve the stored enable flag, not the
      // temporary HTTP authorization projection in the management list.
      const rows = requested.map((voice: Voice): Voice => {
        if (systemVoiceIdV3(voice.id) && voice.provider !== 'system') { throw new Error('Reserved system voice identity'); }
        const raw = imported.find((item: Voice): boolean => item.id === voice.id);
        if (isImportedVoice(voice) && (!raw || raw.provider !== voice.provider || raw.endpoint !== voice.endpoint ||
          raw.voiceId !== voice.voiceId || raw.model !== voice.model)) { throw new Error('音色配置已变更，请重新加载'); }
        if (!raw || state.profiles.some((profile: VoiceProfile): boolean => profile.id === voice.id)) { return voice; }
        voice.enabled = raw.enabled !== false; voice.hidden = raw.hidden === true; voice.autoDisabled = raw.autoDisabled;
        return voice;
      });
      const profiles = uniformVoiceSpeedProfiles(rows, state.profiles, speed);
      if (JSON.stringify(profiles) !== state.profilesText) { await VoiceLibrary.localChangeV3(state,profiles,state.order); }
    });
  }

  static order(voices: Voice[], id: string, direction: number, visible?: string[]): Promise<void> {
    const ids = moveVoice(voices.map((voice: Voice) => voice.id), id, direction, visible);
    return VoiceLibrary.saveOrder(ids);
  }
  static saveOrder(ids: string[]): Promise<void> {
    const requested=ids.slice();
    return VoiceLibrary.enqueue(async (): Promise<void> => {
      const state=await VoiceLibrary.stateV3(); await VoiceLibrary.localChangeV3(state,state.profiles,requested);
    });
  }
  static async restore(localVoiceIds: string[]): Promise<number> {
    let count = 0;
    await VoiceLibrary.enqueue(async (): Promise<void> => {
      const state=await VoiceLibrary.stateV3();
      const custom = JSON.parse(await Library.readSettingsPreference('voices','[]')) as Voice[];
      const plugins = JSON.parse(await Library.readSettingsPreference('plugins','[]')) as PluginRecord[];
      if (!Array.isArray(custom) || !Array.isArray(plugins)) { throw new Error('音色配置无效'); }
      const existing = new Set<string>(localVoiceIds);
      for (const voice of custom) { existing.add(voice.id); }
      for (const record of plugins) {
        for (const voice of record.manifest.contributes?.tts?.voices || []) { existing.add(record.manifest.id + ':' + voice.id); }
      }
      const profiles=state.profiles.map((profile: VoiceProfile): VoiceProfile => {
        if (!profile.hidden || (!systemVoiceIdV3(profile.id) && !existing.has(profile.id))) { return profile; }
        count++;
        const next=JSON.parse(JSON.stringify(profile)) as VoiceProfile;next.hidden=false;return next;
      });
      if (count > 0) { await VoiceLibrary.localChangeV3(state,profiles,state.order); }
    });
    return count;
  }
  static async importedFiles(): Promise<ImportedVoiceFile[]> {
    await VoiceLibrary.writes.catch(() => {});
    const voices = JSON.parse(await Library.readSettingsPreference('voices','[]')) as Voice[];
    if (!Array.isArray(voices) || voices.length > 1000) { throw new Error('音色配置无效'); }
    return importedVoiceFiles(voices);
  }
  static async removeImportedFile(id: string, beforeRemove?: (voices: Voice[]) => Promise<void>): Promise<Voice[]> {
    let removed: Voice[] = [];
    await VoiceLibrary.enqueue(async (): Promise<void> => {
      const catalogText = await Library.readSettingsPreference('voices','[]');
      const voices = JSON.parse(catalogText) as Voice[];
      if (!Array.isArray(voices) || voices.length > 1000) { throw new Error('音色配置无效'); }
      const file = importedVoiceFiles(voices).find((entry: ImportedVoiceFile): boolean => entry.id === id && entry.known);
      if (!file) { return; }
      const targets = new Set<string>(file.voiceIds);
      const ids = new Set<string>();
      const next: Voice[] = [];
      for (const voice of voices) {
        if (!targets.has(voice.id)) { next.push(voice); continue; }
        const remaining = voiceImportSources(voice).filter((source: VoiceImportSource): boolean => source.id !== id);
        if (remaining.length === 0) { ids.add(voice.id); continue; }
        const copy = JSON.parse(JSON.stringify(voice)) as Voice;
        copy.importSources = remaining; copy.importBatch = remaining[0].id; copy.importFileName = remaining[0].name;
        next.push(copy);
      }
      const finalRows = voices.filter((voice: Voice): boolean => ids.has(voice.id));
      // Revoke only the rows with no remaining source while the exact ownership
      // decision is serialized. If durable revocation fails, leave the file
      // selectable and its assets intact so removal can be retried.
      if (beforeRemove && finalRows.length > 0) { await beforeRemove(finalRows); }
      const state = await VoiceLibrary.stateV3();
      await Library.saveSystemVoicePreferencesV3(
        JSON.stringify(state.profiles.filter((item: VoiceProfile): boolean => !ids.has(item.id))),
        JSON.stringify(state.order.filter((voiceId: string): boolean => !ids.has(voiceId))), state.journalText,
        state.profilesText, state.orderText, state.journalText, (): boolean => true,
        'voices', JSON.stringify(next), catalogText);
      removed = finalRows;
    });
    return removed;
  }
  static async removeInstalledPlugin(id: string, expectedDirectory?: string): Promise<PluginRecord | undefined> {
    let removed: PluginRecord | undefined;
    await VoiceLibrary.enqueue(async (): Promise<void> => {
      const catalogText = await Library.readSettingsPreference('plugins','[]');
      const records = JSON.parse(catalogText) as PluginRecord[];
      if (!Array.isArray(records)) { throw new Error('插件配置无效'); }
      const record = records.find((entry: PluginRecord): boolean => entry.manifest.id === id);
      if (!record) { return; }
      if (expectedDirectory !== undefined && expectedDirectory !== record.directory) { throw new Error('插件已更新，请重新选择'); }
      const state = await VoiceLibrary.stateV3();
      const prefix = id + ':';
      const isPluginVoice = (voiceId: string): boolean => !['system','local','custom'].includes(id) && voiceId.startsWith(prefix);
      await Library.saveSystemVoicePreferencesV3(
        JSON.stringify(state.profiles.filter((profile: VoiceProfile): boolean => !isPluginVoice(profile.id))),
        JSON.stringify(state.order.filter((voiceId: string): boolean => !isPluginVoice(voiceId))), state.journalText,
        state.profilesText, state.orderText, state.journalText, (): boolean => true,
        'plugins', JSON.stringify(records.filter((entry: PluginRecord): boolean => entry.manifest.id !== id)), catalogText);
      removed = record;
    });
    return removed;
  }
  static async snapshotSystemVoicesV3(guard: () => boolean): Promise<SystemVoiceDataV3Archive> {
    let archive=new SystemVoiceDataV3Archive();
    await VoiceLibrary.enqueue(async (): Promise<void> => {
      if (!guard()) { throw new Error('Voice preference operation canceled'); }
      archive=VoiceLibrary.projectionV3(await VoiceLibrary.stateV3());
      if (!guard()) { throw new Error('Voice preference operation canceled'); }
    });return archive;
  }
  private static changesV3(local: SystemVoiceDataV3Archive,incoming: SystemVoiceDataV3Archive): SystemVoiceDataV3Archive {
    // Merge first validates same-version conflicts; only take actual winners.
    const merged=mergeSystemVoiceDataV3(local,incoming),changed=new SystemVoiceDataV3Archive();
    for (const row of merged.profiles) {
      const previous=local.profiles.find((p: SystemVoiceProfileV3): boolean=>p.id===row.id);
      if (!previous || compareReadingDataRevision(previous.revision,row.revision)<0) { changed.profiles.push(row); }
    }
    if (merged.order && (!local.order || compareReadingDataRevision(local.order.revision,merged.order.revision)<0)) { changed.order=merged.order; }
    return changed;
  }
  static async previewSystemVoicesV3(candidate: SystemVoiceDataV3Archive,guard: () => boolean): Promise<number> {
    const incoming=parseSystemVoiceDataV3(JSON.stringify(candidate));
    const local=await VoiceLibrary.snapshotSystemVoicesV3(guard),changes=VoiceLibrary.changesV3(local,incoming);
    return changes.profiles.length+(changes.order?1:0);
  }
  static async restoreSystemVoicesV3(candidate: SystemVoiceDataV3Archive,guard: () => boolean): Promise<number> {
    const incoming=parseSystemVoiceDataV3(JSON.stringify(candidate));let count=0;
    await VoiceLibrary.enqueue(async (): Promise<void> => {
      if (!guard()) { throw new Error('Voice preference operation canceled'); }
      const state=await VoiceLibrary.stateV3(),local=VoiceLibrary.projectionV3(state),changes=VoiceLibrary.changesV3(local,incoming);
      if (!changes.profiles.length && !changes.order) { return; }
      for (const row of changes.profiles) { await ReadingDataRevisionJournal.observeRevision(Library.db(),row.revision); }
      if (changes.order) { await ReadingDataRevisionJournal.observeRevision(Library.db(),changes.order.revision); }
      const profiles=applySystemVoiceProfilesV3(state.profiles,changes.profiles);
      const order=changes.order?applySystemVoiceOrderV3(state.order,changes.order):state.order;
      const journal=mergeSystemVoiceDataV3(state.journal,changes);
      await VoiceLibrary.commitV3(state,profiles,order,journal,guard);
      count=changes.profiles.length+(changes.order?1:0);
    });return count;
  }
  static async previewSystemVoicesV3Local(candidate:SystemVoiceDataV3Archive,guard:()=>boolean):Promise<ReadingDataDomainLocalResult> {
    const incoming=parseSystemVoiceDataV3(JSON.stringify(candidate));const local=await VoiceLibrary.snapshotSystemVoicesV3(guard);
    const merged=mergeLocalSystemVoiceDataV3(local,incoming),changes=VoiceLibrary.changesV3(local,merged.archive);
    const result=new ReadingDataDomainLocalResult();result.conflicts=merged.conflicts;result.changes=changes.profiles.length+(changes.order?1:0);
    return result;
  }
  static async restoreSystemVoicesV3Local(candidate:SystemVoiceDataV3Archive,guard:()=>boolean):Promise<ReadingDataDomainLocalResult> {
    const incoming=parseSystemVoiceDataV3(JSON.stringify(candidate));const result=new ReadingDataDomainLocalResult();
    await VoiceLibrary.enqueue(async():Promise<void>=>{
      if(!guard()){throw new Error('Voice preference operation canceled');}
      const state=await VoiceLibrary.stateV3(),local=VoiceLibrary.projectionV3(state);
      const merged=mergeLocalSystemVoiceDataV3(local,incoming),changes=VoiceLibrary.changesV3(local,merged.archive);
      result.conflicts=merged.conflicts;
      if(!changes.profiles.length&&!changes.order){return;}
      for(const row of changes.profiles){await ReadingDataRevisionJournal.observeRevision(Library.db(),row.revision);}
      if(changes.order){await ReadingDataRevisionJournal.observeRevision(Library.db(),changes.order.revision);}
      const profiles=applySystemVoiceProfilesV3(state.profiles,changes.profiles);
      const order=changes.order?applySystemVoiceOrderV3(state.order,changes.order):state.order;
      const journal=mergeSystemVoiceDataV3(state.journal,changes);
      await VoiceLibrary.commitV3(state,profiles,order,journal,guard);
      result.changes=changes.profiles.length+(changes.order?1:0);
    });return result;
  }
  // Compare against raw local catalog rows and commit under the same queue as
  // edits. A no-op plan must perform no preference write or identity replacement.
  static async planCustomBatch(plan: (existing: Voice[], hidden: Set<string>) => Promise<Voice[]>, sourceUpdates?: Map<string, string>,
    restoredIds?: Set<string>, fileUpdates?: Map<string, VoiceImportSource[]>): Promise<number> {
    let committed = 0;
    await VoiceLibrary.enqueue(async (): Promise<void> => {
      const catalogText = await Library.readSettingsPreference('voices','[]');
      const voices = JSON.parse(catalogText) as Voice[];
      if (!Array.isArray(voices) || voices.length>1000) { throw new Error('音色配置数量或编号无效'); }
      const state = restoredIds ? await VoiceLibrary.stateV3() : undefined;
      const hidden = new Set<string>();
      if (state) {
        for (const voice of voices) {
          if (typeof voice.id !== 'string' || !voice.id.startsWith('custom:')) { continue; }
          const profile = state.profiles.find((p: VoiceProfile): boolean => p.id === voice.id);
          if (profile ? profile.hidden === true : voice.hidden === true) { hidden.add(voice.id); }
        }
      }
      const rows = await plan(voices,hidden);
      let sourceChanged = false;
      for (const voice of voices) {
        const files = fileUpdates?.get(voice.id);
        if (files && files.length > 0 && isImportedVoice(voice)) {
          voice.importSources = files; voice.importBatch = files[0].id; voice.importFileName = files[0].name;
          sourceChanged = true;
        }
        const source = sourceUpdates?.get(voice.id);
        if (source && voiceSourceMissing(voice.group)) {
          voice.group = source;
          sourceChanged = true;
        }
      }
      const restore = restoredIds ? Array.from(restoredIds).filter((id: string): boolean => hidden.has(id)) : [];
      if (rows.length === 0 && !sourceChanged && restore.length === 0) { return; }
      if (voices.length+rows.length>1000 ||
        rows.some((row:Voice,index:number):boolean=>voices.some((v:Voice):boolean=>v.id===row.id) ||
          rows.slice(0,index).some((v:Voice):boolean=>v.id===row.id))) {
        throw new Error('音色配置数量或编号无效');
      }
      // The serial queue has already classified exact duplicates. Preserve the
      // in-flight native synthesis lease for a real no-op, but invalidate
      // stale requests before publishing any actual catalogue/profile change.
      VoiceLibrary.invalidateImportedFailureLeases();
      if (restore.length > 0 && state) {
        const restored = new Set<string>(restore);
        for (const voice of voices) { if (restored.has(voice.id)) { voice.hidden = false; } }
        const profiles = state.profiles.map((p: VoiceProfile): VoiceProfile => {
          if (!restored.has(p.id)) { return p; }
          const next = JSON.parse(JSON.stringify(p)) as VoiceProfile; next.hidden = false; return next;
        });
        // All changes publish under the existing preference CAS/rollback queue.
        // Non-system profiles never alter the portable system-voice journal.
        await Library.saveSystemVoicePreferencesV3(JSON.stringify(profiles),state.orderText,state.journalText,
          state.profilesText,state.orderText,state.journalText,(): boolean => true,'voices',JSON.stringify(voices.concat(rows)),catalogText);
      } else { await Library.setSetting('voices',JSON.stringify(voices.concat(rows))); }
      committed = rows.length + restore.length;
    },false);
    return committed;
  }
  static async insertCustomBatch(input: Voice[]): Promise<void> {
    const rows = JSON.parse(JSON.stringify(input)) as Voice[];
    await VoiceLibrary.planCustomBatch(async (_: Voice[]): Promise<Voice[]> => rows);
  }
  /** Explicit plugin import restores only declared voice IDs from this package.
   * Existing display profiles and relative order are kept; reserved identities
   * cannot be restored by a third-party manifest. */
  static saveImportedPlugin(record: PluginRecord): Promise<void> {
    return VoiceLibrary.enqueue(async (): Promise<void> => {
      const catalogText = await Library.readSettingsPreference('plugins','[]');
      const records = JSON.parse(catalogText) as PluginRecord[];
      if (!Array.isArray(records)) { throw new Error('Invalid plugin preferences'); }
      const index = records.findIndex((item: PluginRecord): boolean => item.manifest.id === record.manifest.id);
      if (index >= 0) { records[index] = record; } else { records.push(record); }
      const ids = new Set<string>();
      const pluginId = record.manifest.id;
      if (/^[a-zA-Z0-9._-]{1,100}$/.test(pluginId) && !['system','custom','local'].includes(pluginId)) {
        const declared = record.manifest.contributes?.tts?.voices;
        if (Array.isArray(declared)) {
          for (const voice of declared) {
            if (typeof voice.id === 'string' && voice.id.length > 0) { ids.add(pluginId + ':' + voice.id); }
          }
        }
      }
      const state = await VoiceLibrary.stateV3();
      const profiles = state.profiles.map((profile: VoiceProfile): VoiceProfile => {
        if (!profile.hidden || !ids.has(profile.id)) { return profile; }
        const next = JSON.parse(JSON.stringify(profile)) as VoiceProfile; next.hidden = false; return next;
      });
      const profileText = JSON.stringify(profiles);
      const nextCatalog = JSON.stringify(records);
      if (profileText === state.profilesText) { await Library.setSetting('plugins',nextCatalog); return; }
      await Library.saveSystemVoicePreferencesV3(profileText,state.orderText,state.journalText,state.profilesText,
        state.orderText,state.journalText,(): boolean => true,'plugins',nextCatalog,catalogText);
    });
  }
  static upsertCustom(voice: Voice): Promise<void> {
    const snapshot = JSON.parse(JSON.stringify(voice)) as Voice;
    return VoiceLibrary.enqueue(async (): Promise<void> => {
      const voices = JSON.parse(await Library.setting('voices', '[]')) as Voice[];
      if(requiresOfficialVoiceCredential(snapshot)&&snapshot.enabled){
        validateNativeVoiceCredential(snapshot,await SecureStore.get('voice:'+snapshot.id),true);
      }
      const index=voices.findIndex((item:Voice):boolean=>item.id===snapshot.id);
      if(index>=0){
        // The raw import name is part of duplicate identity. Display renames
        // live in VoiceProfile; replacing in place also preserves implicit order.
        snapshot.name = voices[index].name;
        snapshot.group = voices[index].group;
        snapshot.importBatch = voices[index].importBatch;
        snapshot.importFileName = voices[index].importFileName;
        snapshot.importSources = voices[index].importSources;
        voices[index] = snapshot;
      }else{voices.push(snapshot);}
      await Library.setSetting('voices',JSON.stringify(voices));
    });
  }
}

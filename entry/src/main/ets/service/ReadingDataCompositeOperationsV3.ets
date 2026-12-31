import { ReadingDataCompositeV3 } from '../model/ReadingDataCompositeV3';
import { ReadingDataOperations } from './ReadingDataOperations';
import { ReadingDataRestorePreview, ReadingDataRestoreResult, ReadingDataApplyStatus } from './ReadingDataArchiveService';
import { ListeningDataV3Store, ListeningDataV3Preview, ListeningDataV3RestoreResult } from './ListeningDataV3Store';
import { SystemVoiceDataV3Store } from './SystemVoiceDataV3Store';
import { ReadingDataTocV3 } from './ReadingDataTocV3';
import { ReadingDataShelfSortV3 } from './ReadingDataShelfSortV3';
import { ProgressAutoProvider } from './ProgressAutoProvider';
import { WebDavSync } from './WebDavSync';
import { Speech } from './Speech';
import { UnresolvedAnnotationStore } from './UnresolvedAnnotationStore';
import { UnresolvedAnnotationArchive } from '../model/UnresolvedAnnotations';
import { LocalReadingDataV4 } from '../model/LocalReadingDataV4';
import { ReadingDataValidationTasks } from './ReadingDataValidationTasks';

export type CompositeRestoreBlock = 'ready' | 'listening' | 'preview' | 'huawei' | 'webdav';

export class CompositeRestoreSelectionV3 {
  preferences: boolean = false;
  listening: boolean = false;
  systemVoices: boolean = false;
  toc: boolean = false;
  shelfSort: boolean = false;
}
export class CompositeRestorePreviewV3 {
  reading: ReadingDataRestorePreview = new ReadingDataRestorePreview();
  listening?: ListeningDataV3Preview;
  systemVoiceChanges: number = 0; tocChanges: number = 0; shelfSortChanges: number = 0;
  systemVoiceConflicts:number=0;tocConflicts:number=0;shelfSortConflicts:number=0;
}
export class CompositeRestoreResultV3 {
  reading?: ReadingDataRestoreResult;
  readingStatus: ReadingDataApplyStatus = 'canceled';
  listening?: ListeningDataV3RestoreResult;
  listeningStatus: ReadingDataApplyStatus = 'preserved';
  systemVoiceStatus: ReadingDataApplyStatus = 'preserved'; systemVoiceChanges: number = 0;
  tocStatus: ReadingDataApplyStatus = 'preserved'; tocChanges: number = 0;
  shelfSortStatus: ReadingDataApplyStatus = 'preserved'; shelfSortChanges: number = 0;
  systemVoiceConflicts:number=0;tocConflicts:number=0;shelfSortConflicts:number=0;
  unresolvedChanges: number = 0; unresolvedConflicts: number = 0; unresolvedFailed: boolean = false;
  complete: boolean = false;
}

/** Explicit V3 operations. Legacy auto providers cannot export these domains.
 * All chosen domains preflight before any write; separate native stores cannot
 * share one transaction, so later failures retain and report earlier commits. */
export class ReadingDataCompositeOperationsV3 {
  private static check(guard:()=>boolean): void { if(!guard()){throw new Error('Composite operation canceled; stop listening first');} }
  private static count(n:number):number { if(!Number.isSafeInteger(n)||n<0){throw new Error('Invalid composite domain count');}return n; }
  static idle():boolean { return ReadingDataOperations.idle(); }
  private static audioBlock():CompositeRestoreBlock {
    if (ReadingDataCompositeOperationsV3.idle()) { return 'ready'; }
    return Speech.playing && !Speech.activeBookId && !Speech.pausing ? 'preview' : 'listening';
  }
  static async restoreBlockReason():Promise<CompositeRestoreBlock> {
    const audio = ReadingDataCompositeOperationsV3.audioBlock(); if(audio !== 'ready') { return audio; }
    if(await ProgressAutoProvider.huaweiConfigured()){return 'huawei';}
    if(await ProgressAutoProvider.webDavConfigured()){return 'webdav';}
    // Native sync and audio can begin while the preference checks await I/O.
    if(ProgressAutoProvider.accountReadingInFlight()){return 'huawei';}
    return ReadingDataCompositeOperationsV3.audioBlock();
  }
  static async canRestore():Promise<boolean> { return (await ReadingDataCompositeOperationsV3.restoreBlockReason())==='ready'; }
  static async snapshot(active:()=>boolean):Promise<ReadingDataCompositeV3> {
    const guard=():boolean=>active()&&ReadingDataCompositeOperationsV3.idle();ReadingDataCompositeOperationsV3.check(guard);
    const out=new ReadingDataCompositeV3();
    out.reading=await ReadingDataOperations.snapshot(guard);ReadingDataCompositeOperationsV3.check(guard);
    out.listening=await ListeningDataV3Store.snapshot(guard);ReadingDataCompositeOperationsV3.check(guard);
    out.systemVoices=await SystemVoiceDataV3Store.snapshot(guard);ReadingDataCompositeOperationsV3.check(guard);
    out.toc=await ReadingDataTocV3.snapshot(guard);ReadingDataCompositeOperationsV3.check(guard);
    out.shelfSort=await ReadingDataShelfSortV3.snapshot(guard);ReadingDataCompositeOperationsV3.check(guard);
    const clean=await ReadingDataValidationTasks.composite(out);ReadingDataCompositeOperationsV3.check(guard);return clean;
  }
  /** User-initiated local file export. Retain the existing provider lock so
   * a cloud exchange/restore cannot interleave with the captured domains.
   * The listening FIFO uses an actual audible cutoff; RDB reads retain their
   * own transaction snapshot. Do not use this route for cloud or restore. */
  static async snapshotLocal(active:()=>boolean):Promise<LocalReadingDataV4> {
    const check=():void=>{if(!active()){throw new Error('Local export canceled');}};
    return ProgressAutoProvider.exclusive(async ():Promise<LocalReadingDataV4>=>{
      check();
      const snapshot=new LocalReadingDataV4();
      const out=snapshot.portable;
      out.listening=await Speech.snapshotListeningForLocalExport(active);check();
      out.reading=await ReadingDataOperations.snapshot(active);check();
      out.systemVoices=await SystemVoiceDataV3Store.snapshot(active);check();
      out.toc=await ReadingDataTocV3.snapshot(active);check();
      out.shelfSort=await ReadingDataShelfSortV3.snapshot(active);check();
      snapshot.portable=await ReadingDataValidationTasks.composite(out);check();
      snapshot.unresolved=await UnresolvedAnnotationStore.snapshot();check();
      return snapshot;
    });
  }
  /** The expanded validator is only for explicitly selected local reading-position and annotation
   * imports, never a remote exchange or an archive changing other domains. */
  private static readingRecordsOnly(archive:ReadingDataCompositeV3,selection:CompositeRestoreSelectionV3):boolean {
    const r=archive.reading;
    return !selection.preferences&&!selection.listening&&!selection.systemVoices&&!selection.toc&&!selection.shelfSort&&
      !archive.listening&&!archive.systemVoices&&!archive.toc&&!archive.shelfSort&&
      !r.groups.length&&!r.memberships.length&&!r.rules.length&&!r.globalRulesEnabled.length&&!r.preferences.length&&
      r.books.length>0&&r.books.every(b=>!b.metadata&&!b.progressReset&&
        (b.progress!==undefined||b.marks.length+b.notes.length>0)&&b.marks.every(a=>!a.deleted)&&b.notes.every(a=>!a.deleted));
  }
  static async preview(archive:ReadingDataCompositeV3,selection:CompositeRestoreSelectionV3,active:()=>boolean,completeLocalValidation:boolean=false):Promise<CompositeRestorePreviewV3> {
    const guard=():boolean=>active()&&ReadingDataCompositeOperationsV3.idle();ReadingDataCompositeOperationsV3.check(guard);
    let clean:ReadingDataCompositeV3;try{clean=await ReadingDataValidationTasks.composite(archive);}catch(e){if(completeLocalValidation){throw new Error('local-preview-validation');}throw new Error((e as Error).message);}ReadingDataCompositeOperationsV3.check(guard);
    const result=new CompositeRestorePreviewV3();
    result.reading=await ReadingDataOperations.preview(clean.reading,selection.preferences,guard,completeLocalValidation&&ReadingDataCompositeOperationsV3.readingRecordsOnly(clean,selection),completeLocalValidation&&selection.preferences,completeLocalValidation);ReadingDataCompositeOperationsV3.check(guard);
    await ReadingDataCompositeOperationsV3.previewExtras(clean,selection,guard,result,completeLocalValidation);
    return result;
  }
  private static async previewExtras(clean:ReadingDataCompositeV3,selection:CompositeRestoreSelectionV3,
    guard:()=>boolean,result:CompositeRestorePreviewV3,localImport:boolean=false):Promise<void> {
    ReadingDataCompositeOperationsV3.check(guard);
    if(clean.listening&&selection.listening){
      try{result.listening=localImport?await ListeningDataV3Store.previewLocal(clean.listening,guard):await ListeningDataV3Store.preview(clean.listening,guard);}
      catch(e){if(localImport){throw new Error('local-preview-listening');}throw new Error((e as Error).message);}ReadingDataCompositeOperationsV3.check(guard);
    }
    if(clean.systemVoices&&selection.systemVoices){
      try{if(localImport){const r=await SystemVoiceDataV3Store.previewLocal(clean.systemVoices,guard);result.systemVoiceChanges=ReadingDataCompositeOperationsV3.count(r.changes);result.systemVoiceConflicts=ReadingDataCompositeOperationsV3.count(r.conflicts);}
        else{result.systemVoiceChanges=ReadingDataCompositeOperationsV3.count(await SystemVoiceDataV3Store.preview(clean.systemVoices,guard));}}
      catch(e){if(localImport){throw new Error('local-preview-systemVoices');}throw new Error((e as Error).message);}ReadingDataCompositeOperationsV3.check(guard);
    }
    if(clean.toc&&selection.toc){
      try{if(localImport){const r=await ReadingDataTocV3.previewLocal(clean.toc,guard);result.tocChanges=ReadingDataCompositeOperationsV3.count(r.changes);result.tocConflicts=ReadingDataCompositeOperationsV3.count(r.conflicts);}
        else{result.tocChanges=ReadingDataCompositeOperationsV3.count(await ReadingDataTocV3.preview(clean.toc,guard));}}
      catch(e){if(localImport){throw new Error('local-preview-toc');}throw new Error((e as Error).message);}ReadingDataCompositeOperationsV3.check(guard);
    }
    if(clean.shelfSort&&selection.shelfSort){
      try{if(localImport){const r=await ReadingDataShelfSortV3.previewLocal(clean.shelfSort,guard);result.shelfSortChanges=ReadingDataCompositeOperationsV3.count(r.changes);result.shelfSortConflicts=ReadingDataCompositeOperationsV3.count(r.conflicts);}
        else{result.shelfSortChanges=ReadingDataCompositeOperationsV3.count(await ReadingDataShelfSortV3.preview(clean.shelfSort,guard));}}
      catch(e){if(localImport){throw new Error('local-preview-shelfSort');}throw new Error((e as Error).message);}ReadingDataCompositeOperationsV3.check(guard);
    }
  }
  static async restoreLocal(archive:ReadingDataCompositeV3,selection:CompositeRestoreSelectionV3,active:()=>boolean,completeLocalValidation:boolean=false,unresolved?:UnresolvedAnnotationArchive):Promise<CompositeRestoreResultV3> {
    return ProgressAutoProvider.exclusive(async ():Promise<CompositeRestoreResultV3>=>{
      if(!(await ReadingDataCompositeOperationsV3.canRestore())||!active()){throw new Error('Disable automatic synchronization and stop listening before restoring composite data');}
      const guard=():boolean=>active()&&ReadingDataCompositeOperationsV3.idle();
      // Keep the immutable annotation sidecar in the same provider lock.
      // The store itself repeats the identity check in its write transaction.
      if(unresolved?.records.length){await UnresolvedAnnotationStore.previewLocal(unresolved,guard);}
      ReadingDataCompositeOperationsV3.check(guard);
      const out=await ReadingDataCompositeOperationsV3.applySelected(archive,selection,guard,completeLocalValidation,true);
      if(out.complete&&unresolved?.records.length){
        try{ReadingDataCompositeOperationsV3.check(guard);const sidecar=await UnresolvedAnnotationStore.restoreLocal(unresolved,guard);out.unresolvedChanges=sidecar.added+sidecar.updated;out.unresolvedConflicts=sidecar.conflicts;}
        catch(_){out.unresolvedFailed=true;out.complete=false;}
      }
      return out;
    });
  }
  /** The caller has exclusive provider lock; no nested lock or provider send here. */
  static async restoreLocked(archive:ReadingDataCompositeV3,selection:CompositeRestoreSelectionV3,active:()=>boolean):Promise<CompositeRestoreResultV3> {
    if(!(await ReadingDataCompositeOperationsV3.canRestore())){throw new Error('Disable automatic synchronization before restoring composite data');}
    return ReadingDataCompositeOperationsV3.applySelected(archive,selection,active);
  }
  /** Called only under the exclusive provider lock, after conditional exchange,
   * with the exact independently authorized V3 destination and consent epoch. */
  static async restoreAutoLocked(archive:ReadingDataCompositeV3,selection:CompositeRestoreSelectionV3,
    key:string,destination:string,generation:number,active:()=>boolean):Promise<CompositeRestoreResultV3> {
    const guard=():boolean=>active()&&WebDavSync.compositeV3ConfigurationCurrent(key,generation)&&ReadingDataCompositeOperationsV3.idle();
    await WebDavSync.authorizeCompositeV3Apply(key,destination,generation,guard);
    ReadingDataCompositeOperationsV3.check(guard);
    return ReadingDataCompositeOperationsV3.applySelected(archive,selection,guard);
  }
  private static async applySelected(archive:ReadingDataCompositeV3,selection:CompositeRestoreSelectionV3,active:()=>boolean,completeLocalValidation:boolean=false,explicitLocal:boolean=false):Promise<CompositeRestoreResultV3> {
    const guard=():boolean=>active()&&ReadingDataCompositeOperationsV3.idle();ReadingDataCompositeOperationsV3.check(guard);
    const clean=await ReadingDataValidationTasks.composite(archive);ReadingDataCompositeOperationsV3.check(guard);
    const complete=completeLocalValidation&&ReadingDataCompositeOperationsV3.readingRecordsOnly(clean,selection);
    // All extra domains still preflight before any writes. ReadingDataOperations
    // owns its complete reading-domain preflight and fresh IMMEDIATE transaction;
    // calling it here as well would duplicate a full source validation pass.
    await ReadingDataCompositeOperationsV3.previewExtras(clean,selection,guard,new CompositeRestorePreviewV3(),explicitLocal);
    const out=new CompositeRestoreResultV3();
    out.listeningStatus=clean.listening&&selection.listening?'canceled':clean.listening?'preserved':'empty';
    out.systemVoiceStatus=clean.systemVoices&&selection.systemVoices?'canceled':clean.systemVoices?'preserved':'empty';
    out.tocStatus=clean.toc&&selection.toc?'canceled':clean.toc?'preserved':'empty';
    out.shelfSortStatus=clean.shelfSort&&selection.shelfSort?'canceled':clean.shelfSort?'preserved':'empty';
    try {
      ReadingDataCompositeOperationsV3.check(guard);out.reading=await ReadingDataOperations.restore(clean.reading,selection.preferences,guard,complete,explicitLocal&&selection.preferences,explicitLocal);
      out.readingStatus=out.reading.complete?'applied':'failed';if(!out.reading.complete){return out;}
    } catch(_){out.readingStatus=guard()?'failed':'canceled';return out;}
    if(clean.listening&&selection.listening){
      if(!guard()){return out;}
      try{out.listening=explicitLocal?await ListeningDataV3Store.restoreLocal(clean.listening,guard):await ListeningDataV3Store.restore(clean.listening,guard);out.listeningStatus='applied';}
      catch(_){out.listeningStatus=guard()?'failed':'canceled';return out;}
    }
    if(clean.systemVoices&&selection.systemVoices){
      if(!guard()){return out;}
      try{if(explicitLocal){const r=await SystemVoiceDataV3Store.restoreLocal(clean.systemVoices,guard);out.systemVoiceChanges=ReadingDataCompositeOperationsV3.count(r.changes);out.systemVoiceConflicts=ReadingDataCompositeOperationsV3.count(r.conflicts);}else{out.systemVoiceChanges=ReadingDataCompositeOperationsV3.count(await SystemVoiceDataV3Store.restore(clean.systemVoices,guard));}out.systemVoiceStatus='applied';}
      catch(_){out.systemVoiceStatus=guard()?'failed':'canceled';return out;}
    }
    if(clean.toc&&selection.toc){
      if(!guard()){return out;}
      try{if(explicitLocal){const r=await ReadingDataTocV3.restoreLocal(clean.toc,guard);out.tocChanges=ReadingDataCompositeOperationsV3.count(r.changes);out.tocConflicts=ReadingDataCompositeOperationsV3.count(r.conflicts);}else{out.tocChanges=ReadingDataCompositeOperationsV3.count(await ReadingDataTocV3.restore(clean.toc,guard));}out.tocStatus='applied';}
      catch(_){out.tocStatus=guard()?'failed':'canceled';return out;}
    }
    if(clean.shelfSort&&selection.shelfSort){
      if(!guard()){return out;}
      try{if(explicitLocal){const r=await ReadingDataShelfSortV3.restoreLocal(clean.shelfSort,guard);out.shelfSortChanges=ReadingDataCompositeOperationsV3.count(r.changes);out.shelfSortConflicts=ReadingDataCompositeOperationsV3.count(r.conflicts);}else{out.shelfSortChanges=ReadingDataCompositeOperationsV3.count(await ReadingDataShelfSortV3.restore(clean.shelfSort,guard));}out.shelfSortStatus='applied';}
      catch(_){out.shelfSortStatus=guard()?'failed':'canceled';return out;}
    }
    out.complete=true;return out;
  }
}

import { LocalReadingDataV4 } from '../model/LocalReadingDataV4';
import { validatedSyncV4 } from '../model/ReadingDataSyncV4';
import { ReadingDataCompositeOperationsV3, CompositeRestoreSelectionV3, CompositeRestorePreviewV3, CompositeRestoreResultV3 } from './ReadingDataCompositeOperationsV3';
import { UnresolvedAnnotationStore } from './UnresolvedAnnotationStore';

export class SyncPreviewV4 {
  portable:CompositeRestorePreviewV3=new CompositeRestorePreviewV3();
  unresolvedChanges:number=0;
}
export class SyncRestoreResultV4 {
  portable:CompositeRestoreResultV3=new CompositeRestoreResultV3();
  unresolvedChanges:number=0;
  unresolvedFailed:boolean=false;
  complete:boolean=false;
}
/** Network-only glue. The V4 envelope adds an immutable local history domain;
 * never turn opaque historical records into reading anchors or book records. */
export class ReadingDataSyncOperationsV4 {
  private static check(active:()=>boolean):void {
    if(!active()||!ReadingDataCompositeOperationsV3.idle())throw new Error('Synchronization canceled');
  }
  static async snapshot(active:()=>boolean):Promise<LocalReadingDataV4>{
    ReadingDataSyncOperationsV4.check(active);
    const portable=await ReadingDataCompositeOperationsV3.snapshot(active);
    ReadingDataSyncOperationsV4.check(active);
    const history=await UnresolvedAnnotationStore.snapshot();
    ReadingDataSyncOperationsV4.check(active);
    return validatedSyncV4(portable,history);
  }
  static async preview(value:LocalReadingDataV4,selection:CompositeRestoreSelectionV3,active:()=>boolean):Promise<SyncPreviewV4>{
    ReadingDataSyncOperationsV4.check(active);
    const clean=validatedSyncV4(value.portable,value.unresolved);
    const out=new SyncPreviewV4();
    if(clean.unresolved.records.length)out.unresolvedChanges=await UnresolvedAnnotationStore.preview(clean.unresolved,active);
    ReadingDataSyncOperationsV4.check(active);
    out.portable=await ReadingDataCompositeOperationsV3.preview(clean.portable,selection,active);
    ReadingDataSyncOperationsV4.check(active);
    return out;
  }
  private static async apply(value:LocalReadingDataV4,active:()=>boolean,restorePortable:(archive:LocalReadingDataV4)=>Promise<CompositeRestoreResultV3>):Promise<SyncRestoreResultV4>{
    ReadingDataSyncOperationsV4.check(active);
    const clean=validatedSyncV4(value.portable,value.unresolved),out=new SyncRestoreResultV4();
    // Prove immutable-identity union before any portable-domain write.
    // The store repeats that proof in its own IMMEDIATE transaction.
    if(clean.unresolved.records.length)await UnresolvedAnnotationStore.preview(clean.unresolved,active);
    ReadingDataSyncOperationsV4.check(active);
    out.portable=await restorePortable(clean);
    if(!out.portable.complete)return out;
    try{
      ReadingDataSyncOperationsV4.check(active);
      if(clean.unresolved.records.length)out.unresolvedChanges=await UnresolvedAnnotationStore.restore(clean.unresolved,active);
      out.complete=true;
    }catch(_){out.unresolvedFailed=true;}
    return out;
  }
  /** Called only inside existing exact WebDAV provider lock. */
  static async restoreLocked(value:LocalReadingDataV4,selection:CompositeRestoreSelectionV3,active:()=>boolean):Promise<SyncRestoreResultV4>{
    return ReadingDataSyncOperationsV4.apply(value,active,(clean:LocalReadingDataV4):Promise<CompositeRestoreResultV3>=>
      ReadingDataCompositeOperationsV3.restoreLocked(clean.portable,selection,active));
  }
  static async restoreAutoLocked(value:LocalReadingDataV4,selection:CompositeRestoreSelectionV3,key:string,destination:string,epoch:number,active:()=>boolean):Promise<SyncRestoreResultV4>{
    return ReadingDataSyncOperationsV4.apply(value,active,(clean:LocalReadingDataV4):Promise<CompositeRestoreResultV3>=>
      ReadingDataCompositeOperationsV3.restoreAutoLocked(clean.portable,selection,key,destination,epoch,active));
  }
}

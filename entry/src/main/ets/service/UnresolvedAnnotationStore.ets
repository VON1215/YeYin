import { relationalStore } from '@kit.ArkData';
import { Library } from './Library';
import { UnresolvedAnnotationArchive, UNRESOLVED_ANNOTATION_MAX_BYTES,
  UNRESOLVED_ANNOTATION_MAX_RECORD_BYTES, UNRESOLVED_ANNOTATION_MAX_RECORDS } from '../model/UnresolvedAnnotations';
import { ReadingDataValidationTasks } from './ReadingDataValidationTasks';
import { UnresolvedLocalMergeResult } from '../model/ReadingDataValidationTypes';

/** Durable local orphan history only. No book rows, file grants, anchors,
 * cloud synchronization, or external reads. Omission never deletes history. */
export class UnresolvedAnnotationStore {
  private static active(guard: ()=>boolean): void {
    if (!guard()) { throw new Error('Unresolved annotation restore canceled'); }
  }
  private static async initialize(guard: ()=>boolean): Promise<void> {
    UnresolvedAnnotationStore.active(guard);
    await Library.db().executeSql('CREATE TABLE IF NOT EXISTS unresolved_annotations_v1(legacy_identity TEXT PRIMARY KEY NOT NULL,payload TEXT NOT NULL)');
    UnresolvedAnnotationStore.active(guard);
  }
  private static async read(transaction: relationalStore.Transaction,guard: ()=>boolean,validateWhole:boolean=true): Promise<UnresolvedAnnotationArchive> {
    UnresolvedAnnotationStore.active(guard);
    const budget = await transaction.querySql('SELECT COUNT(*),COALESCE(SUM(length(CAST(payload AS BLOB))),0),COALESCE(MAX(length(CAST(payload AS BLOB))),0),COALESCE(MAX(length(CAST(legacy_identity AS BLOB))),0),COALESCE(MIN(length(CAST(legacy_identity AS BLOB))),0) FROM unresolved_annotations_v1');
    try {
      UnresolvedAnnotationStore.active(guard);
      if (!budget.goToFirstRow() || budget.getLong(0)>UNRESOLVED_ANNOTATION_MAX_RECORDS ||
        budget.getLong(1)>UNRESOLVED_ANNOTATION_MAX_BYTES ||
        budget.getLong(2)>UNRESOLVED_ANNOTATION_MAX_RECORD_BYTES ||
        (budget.getLong(0)>0 && (budget.getLong(3)!==64 || budget.getLong(4)!==64))) {
        throw new Error('Invalid unresolved annotation storage budget');
      }
    } finally { budget.close(); }
    UnresolvedAnnotationStore.active(guard);
    const rows = await transaction.querySql('SELECT legacy_identity,payload FROM unresolved_annotations_v1 ORDER BY legacy_identity LIMIT ?',[UNRESOLVED_ANNOTATION_MAX_RECORDS+1]);
    const out = new UnresolvedAnnotationArchive();
    // Bound each transfer and cursor-processing turn; the read transaction
    // remains on its original owner thread throughout.
    let ids: string[] = [], payloads: string[] = [];
    let chars: number = 0;
    const flush = async (): Promise<void> => {
      if (!ids.length) { return; }
      UnresolvedAnnotationStore.active(guard);
      const batch=await ReadingDataValidationTasks.unresolvedRows(ids,payloads);
      UnresolvedAnnotationStore.active(guard);
      for(const row of batch){out.records.push(row);}
      ids=[];payloads=[];chars=0;
    };
    try {
      UnresolvedAnnotationStore.active(guard);
      while (rows.goToNextRow()) {
        if (out.records.length+ids.length>=UNRESOLVED_ANNOTATION_MAX_RECORDS) { throw new Error('Too many unresolved annotations'); }
        const payload=rows.getString(1);
        ids.push(rows.getString(0));payloads.push(payload);chars+=payload.length;
        if(ids.length>=128||chars>=262144){await flush();}
      }
      await flush();
    } finally { rows.close(); }
    UnresolvedAnnotationStore.active(guard);
    // Merge validates its complete inputs again; only a standalone snapshot
    // needs an additional whole-envelope roundtrip.
    if(!validateWhole){return out;}
    const clean=await ReadingDataValidationTasks.unresolved(out);
    UnresolvedAnnotationStore.active(guard);return clean;
  }
  static async snapshot(): Promise<UnresolvedAnnotationArchive> {
    const guard = ():boolean => true;
    await UnresolvedAnnotationStore.initialize(guard);
    const transaction = await Library.db().createTransaction({transactionType:relationalStore.TransactionType.DEFERRED});
    try {
      const prior = await UnresolvedAnnotationStore.read(transaction,guard);
      await transaction.commit(); return prior;
    } catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  /** Preview/restore return new records only (not total history count). */
  private static async apply(incoming: UnresolvedAnnotationArchive,guard: ()=>boolean,write: boolean,localImport: boolean=false): Promise<UnresolvedLocalMergeResult> {
    UnresolvedAnnotationStore.active(guard);
    const clean=await ReadingDataValidationTasks.unresolved(incoming);
    UnresolvedAnnotationStore.active(guard);
    await UnresolvedAnnotationStore.initialize(guard);
    UnresolvedAnnotationStore.active(guard);
    const transaction = await Library.db().createTransaction({transactionType:write?relationalStore.TransactionType.IMMEDIATE:relationalStore.TransactionType.DEFERRED});
    try {
      UnresolvedAnnotationStore.active(guard);
      const prior = await UnresolvedAnnotationStore.read(transaction,guard,false);
      // Validate entire union and reject any stable-ID conflict before writes.
      const plan=await ReadingDataValidationTasks.unresolvedMerge(prior,clean,write,localImport);
      UnresolvedAnnotationStore.active(guard);
      if (write) {
        let written=0;
        for (const row of plan.added) {
          UnresolvedAnnotationStore.active(guard);
          await transaction.execute('INSERT INTO unresolved_annotations_v1(legacy_identity,payload) VALUES(?,?)',[row.legacyIdentity,JSON.stringify(row)]);
          UnresolvedAnnotationStore.active(guard);
          written++;
          if(written%128===0){
            await new Promise<void>((done:()=>void):void=>{setTimeout(done,0);});
            UnresolvedAnnotationStore.active(guard);
          }
        }
        for (const row of plan.updated) {
          UnresolvedAnnotationStore.active(guard);
          await transaction.execute('UPDATE unresolved_annotations_v1 SET payload=? WHERE legacy_identity=?',[JSON.stringify(row),row.legacyIdentity]);
          UnresolvedAnnotationStore.active(guard);
          written++;
          if(written%128===0){await new Promise<void>((done:()=>void):void=>{setTimeout(done,0);});UnresolvedAnnotationStore.active(guard);}
        }
      }
      UnresolvedAnnotationStore.active(guard);
      await transaction.commit(); const out=new UnresolvedLocalMergeResult();out.added=plan.count;out.updated=plan.updateCount;out.conflicts=plan.conflicts;return out;
    } catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  static async preview(incoming: UnresolvedAnnotationArchive,guard: ()=>boolean = ()=>true): Promise<number> {
    return (await UnresolvedAnnotationStore.apply(incoming,guard,false)).added;
  }
  static async restore(incoming: UnresolvedAnnotationArchive,guard: ()=>boolean = ()=>true): Promise<number> {
    return (await UnresolvedAnnotationStore.apply(incoming,guard,true)).added;
  }
  static async previewLocal(incoming: UnresolvedAnnotationArchive,guard: ()=>boolean = ()=>true): Promise<UnresolvedLocalMergeResult> {
    return UnresolvedAnnotationStore.apply(incoming,guard,false,true);
  }
  static async restoreLocal(incoming: UnresolvedAnnotationArchive,guard: ()=>boolean = ()=>true): Promise<UnresolvedLocalMergeResult> {
    return UnresolvedAnnotationStore.apply(incoming,guard,true,true);
  }
}
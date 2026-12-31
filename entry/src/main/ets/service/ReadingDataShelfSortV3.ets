import { relationalStore } from '@kit.ArkData';
import { Library } from './Library';
import { ReadingDataOrganizationV2, ORGANIZATION_JOURNAL_KEY } from './ReadingDataOrganizationV2';
import { OrganizationJournal, parseOrganizationJournal } from './ReadingDataOrganizationModel';
import { ReadingDataRevision, compareReadingDataRevision } from '../model/ReadingDataArchive';
import { ShelfSortDataV3Archive, ShelfSortDataV3Record, canonicalShelfSortDataV3, parseShelfSortDataV3,
  mergeShelfSortDataV3, shelfSortDataV3Mode } from '../model/ReadingDataShelfSortV3';
import { ReadingDataRevisionJournal } from './ReadingDataRevisionJournal';
import { shelfSortMode } from './ShelfSort';
import { ReadingDataDomainLocalResult } from '../model/ReadingDataValidationTypes';

const FOLDER_SORT_V3_TABLE: string = 'reading_data_folder_sort_v3';
class ShelfSortLocalMergePlan {
  archive: ShelfSortDataV3Archive = new ShelfSortDataV3Archive();
  result: ReadingDataDomainLocalResult = new ReadingDataDomainLocalResult();
  rows: ShelfSortDataV3Record[] = [];
}
class FolderSortScope {
  groupId: string = ''; localScope: string = '';
}
/** Local-only projection context, never serialized or returned as an archive.
 * A sort register is pending until organization has an actual local binding. */
export class FolderSortProjectionV3 {
  archive: ShelfSortDataV3Archive = new ShelfSortDataV3Archive();
  scopes: FolderSortScope[] = [];
  mode(scope: string,fallback: string): string {
    if(!scope){return shelfSortMode(fallback);}
    const binding=this.scopes.find((item:FolderSortScope):boolean=>item.localScope===scope);
    const record=binding?this.archive.records.find((item:ShelfSortDataV3Record):boolean=>item.groupId===binding.groupId):undefined;
    return record?.mode || shelfSortMode(fallback);
  }
}
/** Organization scope identity is stable random group ID, not physical URI.
 * The local mapping is resolved at read time, so future imported matching
 * folders automatically attach pending sorts, no fictitious roots/books. */
export class ReadingDataShelfSortV3 {
  private static initialized: Promise<void> | undefined = undefined;
  private static assertActive(guard:()=>boolean):void { if(!guard()){throw new Error('Folder sort operation canceled');} }
  private static async ensure(): Promise<void> {
    if(!ReadingDataShelfSortV3.initialized){
      const db=Library.db();ReadingDataShelfSortV3.initialized=db.executeSql('CREATE TABLE IF NOT EXISTS '+FOLDER_SORT_V3_TABLE+' (singleton INTEGER PRIMARY KEY CHECK(singleton=1), archive TEXT NOT NULL)').then(()=>{},(e:Error)=>{ReadingDataShelfSortV3.initialized=undefined;throw e;});
    }
    const ready=ReadingDataShelfSortV3.initialized;if(ready){await ready;}
  }
  private static decode(rows:relationalStore.ResultSet):ShelfSortDataV3Archive {
    try{return rows.goToFirstRow()?parseShelfSortDataV3(rows.getString(0)):new ShelfSortDataV3Archive();}finally{rows.close();}
  }
  private static async read():Promise<ShelfSortDataV3Archive> {
    await ReadingDataShelfSortV3.ensure();return ReadingDataShelfSortV3.decode(await Library.db().querySql('SELECT archive FROM '+FOLDER_SORT_V3_TABLE+' WHERE singleton=1'));
  }
  private static async readTx(tx:relationalStore.Transaction):Promise<ShelfSortDataV3Archive> {
    return ReadingDataShelfSortV3.decode(await tx.querySql('SELECT archive FROM '+FOLDER_SORT_V3_TABLE+' WHERE singleton=1'));
  }
  private static async scopes():Promise<FolderSortScope[]> {
    const raw=await Library.readSettingsPreference(ORGANIZATION_JOURNAL_KEY,'');if(!raw){return [];}
    const j:OrganizationJournal=parseOrganizationJournal(raw);const active=new Set<string>();
    for(const g of j.archive.groups){if(!g.deleted){active.add(g.id);}}
    const out:FolderSortScope[]=[];
    for(const b of j.bindings){if(active.has(b.portableId)){const s=new FolderSortScope();s.groupId=b.portableId;s.localScope=b.physical?b.localId:'group:'+b.localId;out.push(s);}}
    return out;
  }
  static async projection():Promise<FolderSortProjectionV3> {
    const out=new FolderSortProjectionV3();out.archive=await ReadingDataShelfSortV3.read();out.scopes=await ReadingDataShelfSortV3.scopes();return out;
  }
  private static async legacy(scopes:FolderSortScope[],guard:()=>boolean):Promise<ShelfSortDataV3Archive> {
    const archive=new ShelfSortDataV3Archive();
    for(const s of scopes){ReadingDataShelfSortV3.assertActive(guard);const stored=await Library.readSettingsPreference('shelfSort:'+s.localScope,'');
      if(stored){const row=new ShelfSortDataV3Record();row.groupId=s.groupId;row.mode=shelfSortDataV3Mode(stored);archive.records.push(row);}}
    return parseShelfSortDataV3(JSON.stringify(archive));
  }
  private static withBaseline(current:ShelfSortDataV3Archive,baseline:ShelfSortDataV3Archive):ShelfSortDataV3Archive {
    const out=new ShelfSortDataV3Archive();out.records=current.records.slice();const known=new Set<string>(current.records.map((x:ShelfSortDataV3Record):string=>x.groupId));
    for(const row of baseline.records){if(!known.has(row.groupId)){out.records.push(row);}}
    return parseShelfSortDataV3(JSON.stringify(out));
  }
  private static changes(before:ShelfSortDataV3Archive,after:ShelfSortDataV3Archive):number {
    let n=0;for(const row of after.records){if(!before.records.some((prior:ShelfSortDataV3Record):boolean=>prior.groupId===row.groupId&&JSON.stringify(prior)===JSON.stringify(row))){n++;}}return n;
  }
  static async snapshot(guard:()=>boolean):Promise<ShelfSortDataV3Archive> {
    ReadingDataShelfSortV3.assertActive(guard);const ctx=await ReadingDataShelfSortV3.projection();const legacy=await ReadingDataShelfSortV3.legacy(ctx.scopes,guard);ReadingDataShelfSortV3.assertActive(guard);
    return ReadingDataShelfSortV3.withBaseline(ctx.archive,legacy);
  }
  static async preview(archive:ShelfSortDataV3Archive,guard:()=>boolean):Promise<number> {
    const remote=parseShelfSortDataV3(JSON.stringify(archive));const current=await ReadingDataShelfSortV3.snapshot(guard);
    return ReadingDataShelfSortV3.changes(current,mergeShelfSortDataV3(current,remote));
  }
  static async restore(archive:ShelfSortDataV3Archive,guard:()=>boolean):Promise<number> {
    const remote=parseShelfSortDataV3(JSON.stringify(archive));ReadingDataShelfSortV3.assertActive(guard);
    await ReadingDataShelfSortV3.ensure();const scopes=await ReadingDataShelfSortV3.scopes();const baseline=await ReadingDataShelfSortV3.legacy(scopes,guard);
    ReadingDataShelfSortV3.assertActive(guard);const tx=await Library.db().createTransaction({transactionType:relationalStore.TransactionType.IMMEDIATE});
    try{
      const stored=await ReadingDataShelfSortV3.readTx(tx);const current=ReadingDataShelfSortV3.withBaseline(stored,baseline);const merged=mergeShelfSortDataV3(current,remote);
      const count=ReadingDataShelfSortV3.changes(current,merged);ReadingDataShelfSortV3.assertActive(guard);
      if(count){
        let newest=new ReadingDataRevision();for(const row of merged.records){if(compareReadingDataRevision(newest,row.revision)<0){newest=row.revision;}}
        if(newest.counter){await ReadingDataRevisionJournal.observe(tx,newest);}
        ReadingDataShelfSortV3.assertActive(guard);await tx.execute('INSERT OR REPLACE INTO '+FOLDER_SORT_V3_TABLE+'(singleton,archive) VALUES(1,?)',[canonicalShelfSortDataV3(merged)]);
      }
      ReadingDataShelfSortV3.assertActive(guard);await tx.commit();return count;
    }catch(e){try{await tx.rollback();}catch(_){}throw new Error((e as Error).message);}
  }
  /** Local-only equal-revision conflicts do not veto unrelated registers.
   * Still parse the entire payload and enforce exact group identity and budgets. */
  private static planLocal(current:ShelfSortDataV3Archive,remote:ShelfSortDataV3Archive):ShelfSortLocalMergePlan{
    const plan=new ShelfSortLocalMergePlan();const accepted=new ShelfSortDataV3Archive();
    for(const row of remote.records){
      const old=current.records.find((prior:ShelfSortDataV3Record):boolean=>prior.groupId===row.groupId);
      if(old){
        if(row.revision.writer&&row.revision.writer===old.revision.writer&&row.revision.counter===old.revision.counter&&row.revision.time!==old.revision.time){plan.result.conflicts++;continue;}
        const order=compareReadingDataRevision(row.revision,old.revision);
        if(order===0){if(old.mode!==row.mode){plan.result.conflicts++;}continue;}
        if(order<0){continue;}
      }
      accepted.records.push(row);
    }
    plan.archive=mergeShelfSortDataV3(current,accepted);plan.rows=accepted.records;plan.result.changes=plan.rows.length;return plan;
  }
  static async previewLocal(archive:ShelfSortDataV3Archive,guard:()=>boolean):Promise<ReadingDataDomainLocalResult>{
    const remote=parseShelfSortDataV3(JSON.stringify(archive));const current=await ReadingDataShelfSortV3.snapshot(guard);
    const plan=ReadingDataShelfSortV3.planLocal(current,remote);ReadingDataShelfSortV3.assertActive(guard);return plan.result;
  }
  static async restoreLocal(archive:ShelfSortDataV3Archive,guard:()=>boolean):Promise<ReadingDataDomainLocalResult>{
    const remote=parseShelfSortDataV3(JSON.stringify(archive));ReadingDataShelfSortV3.assertActive(guard);
    await ReadingDataShelfSortV3.ensure();const scopes=await ReadingDataShelfSortV3.scopes();const baseline=await ReadingDataShelfSortV3.legacy(scopes,guard);
    ReadingDataShelfSortV3.assertActive(guard);const tx=await Library.db().createTransaction({transactionType:relationalStore.TransactionType.IMMEDIATE});
    try{
      const stored=await ReadingDataShelfSortV3.readTx(tx);const current=ReadingDataShelfSortV3.withBaseline(stored,baseline);
      const plan=ReadingDataShelfSortV3.planLocal(current,remote);ReadingDataShelfSortV3.assertActive(guard);
      if(plan.result.changes){
        for(const row of plan.rows){ReadingDataShelfSortV3.assertActive(guard);await ReadingDataRevisionJournal.observe(tx,row.revision);}
        ReadingDataShelfSortV3.assertActive(guard);await tx.execute('INSERT OR REPLACE INTO '+FOLDER_SORT_V3_TABLE+'(singleton,archive) VALUES(1,?)',[canonicalShelfSortDataV3(plan.archive)]);
      }
      ReadingDataShelfSortV3.assertActive(guard);await tx.commit();return plan.result;
    }catch(e){try{await tx.rollback();}catch(_){}throw new Error((e as Error).message);}
  }
  /** Explicit user choice only. Root's V2 preference never passes this method.
   * Legacy mode acts as baseline; unchanged selection does not stamp a revision. */
  static async saveChoice(scope:string,mode:string):Promise<void> {
    if(!scope||scope==='root'){throw new Error('Folder sort scope required');}
    const selected=shelfSortDataV3Mode(mode);let scopes=await ReadingDataShelfSortV3.scopes();let mapping=scopes.find((item:FolderSortScope):boolean=>item.localScope===scope);
    if(!mapping){await new ReadingDataOrganizationV2().snapshot();scopes=await ReadingDataShelfSortV3.scopes();mapping=scopes.find((item:FolderSortScope):boolean=>item.localScope===scope);}
    if(!mapping){throw new Error('Folder organization unavailable');}
    const groupId=mapping.groupId;const legacy=shelfSortMode(await Library.readSettingsPreference('shelfSort:'+scope,'title'));await ReadingDataShelfSortV3.ensure();
    const tx=await Library.db().createTransaction({transactionType:relationalStore.TransactionType.IMMEDIATE});
    try{
      const archive=await ReadingDataShelfSortV3.readTx(tx);const current=archive.records.find((item:ShelfSortDataV3Record):boolean=>item.groupId===groupId);
      if((current?.mode||legacy)!==selected){
        const row=new ShelfSortDataV3Record();row.groupId=groupId;row.mode=selected;row.revision=await ReadingDataRevisionJournal.allocateRevision(tx);
        archive.records=archive.records.filter((item:ShelfSortDataV3Record):boolean=>item.groupId!==groupId);archive.records.push(row);
        await tx.execute('INSERT OR REPLACE INTO '+FOLDER_SORT_V3_TABLE+'(singleton,archive) VALUES(1,?)',[canonicalShelfSortDataV3(archive)]);
      }
      await tx.commit();
    }catch(e){try{await tx.rollback();}catch(_){}throw new Error((e as Error).message);}
  }
}

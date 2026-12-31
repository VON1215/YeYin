import { relationalStore } from '@kit.ArkData';
import { util } from '@kit.ArkTS';
import { Library } from './Library';
import { BookGroup, BOOK_GROUPS_SETTING, parseBookGroups, serializeBookGroups } from './BookGroups';
import { folderDisplayTitle } from './ShelfFolders';
import { ReadingDataArchive, ReadingDataRevision, ReadingDataLocalMergeConflicts } from '../model/ReadingDataArchive';
import { ReadingDataDomainAdapter, ReadingDataDomain } from './ReadingDataArchiveService';
import { ReadingDataDomainLocalResult } from '../model/ReadingDataValidationTypes';
import { ReadingDataRevisionJournal } from './ReadingDataRevisionJournal';
import { OrganizationJournal, OrganizationSource, parseOrganizationJournal, seedOrganization, mutateOrganization,
  mergeOrganization, projectOrganization, mutatePhysicalOrganization, markPhysicalImport, removeOrganizationBooks } from './ReadingDataOrganizationModel';

export const ORGANIZATION_JOURNAL_KEY: string = 'readingDataOrganizationV2';
class OrganizationInputs {
  journal: OrganizationJournal = new OrganizationJournal(); groups: BookGroup[] = []; visible: string[] = []; sources: OrganizationSource[] = [];
  rawJournal: string = ''; rawGroups: string = '[]';
}
/** Existing shelf preferences remain UI projection only. This journal preserves
 * the stable portable IDs and unmaterialized pending memberships independently. */
export class ReadingDataOrganizationV2 implements ReadingDataDomainAdapter {
  domain: ReadingDataDomain = 'organization';
  private static queue: Promise<void> = Promise.resolve();
  private static uuid(): string { return util.generateRandomUUID(true); }
  private static async input(skipUntrackedRemoval: boolean = false): Promise<OrganizationInputs> {
    const i = new OrganizationInputs();
    i.rawJournal = await Library.readSettingsPreference(ORGANIZATION_JOURNAL_KEY, '');
    i.rawGroups = await Library.readSettingsPreference(BOOK_GROUPS_SETTING, '[]');
    i.groups = parseBookGroups(i.rawGroups);
    // Removing a book cannot mutate organization that has never been tracked.
    // Check inside the serialized operation, before touching the catalog.
    if (skipUntrackedRemoval && !i.rawJournal && !i.groups.length) { return i; }
    if(i.rawJournal){i.journal = parseOrganizationJournal(i.rawJournal);}
    for(const g of i.groups){const s=new OrganizationSource();s.localId=g.id;s.name=g.name;s.bookIds=g.bookIds;i.sources.push(s);}
    const db=Library.db(); const visible=await db.querySql('SELECT id FROM books WHERE visible=1');
    try{while(visible.goToNextRow()){i.visible.push(visible.getString(0));}}finally{visible.close();}
    const roots=await Library.roots();
    const rootSources=new Map<string,OrganizationSource>();
    for(const uri of roots){
      const s=new OrganizationSource();s.localId=uri;s.physical=true;s.name=folderDisplayTitle(Library.fileName(uri),await Library.folderTitle(uri));
      i.sources.push(s);rootSources.set(uri,s);
    }
    // One bounded SQL read per batch instead of a separate cross-process
    // query for every physical folder; retain each folder's exact book ID order.
    for(let offset=0;offset<roots.length;offset+=64){
      const batch=roots.slice(offset,offset+64);
      const slots=batch.map((_:string):string=>'?').join(',');
      const rows=await db.querySql('SELECT f.root_uri,f.book_id FROM folder_books f JOIN books b ON b.id=f.book_id WHERE f.root_uri IN ('+slots+') AND b.visible=1 ORDER BY f.root_uri,f.book_id',batch);
      try{while(rows.goToNextRow()){rootSources.get(rows.getString(0))?.bookIds.push(rows.getString(1));}}finally{rows.close();}
    }
    seedOrganization(i.journal,i.sources,():string=>ReadingDataOrganizationV2.uuid());
    return i;
  }
  private static async commit(i: OrganizationInputs,groups: BookGroup[] | undefined,guard: ()=>boolean): Promise<void> {
    const journal=JSON.stringify(i.journal);const groupText=groups===undefined?i.rawGroups:serializeBookGroups(groups);
    if(!guard()){throw new Error('Organization operation canceled');}
    if(journal===i.rawJournal&&groupText===i.rawGroups){return;}
    // Strict shared batch writes public projection and private journal together.
    await Library.saveOrganizationPreferences(ORGANIZATION_JOURNAL_KEY,journal,groupText,guard,i.rawJournal,i.rawGroups);
  }
  private static async observe(archive: ReadingDataArchive): Promise<void> {
    let newest=new ReadingDataRevision();
    for(const row of archive.groups){if(row.revision.time>newest.time){newest=row.revision;}}
    for(const row of archive.memberships){if(row.revision.time>newest.time){newest=row.revision;}}
    if(!newest.counter){return;}
    const tx=await Library.db().createTransaction({transactionType:relationalStore.TransactionType.IMMEDIATE});
    try{await ReadingDataRevisionJournal.observe(tx,newest);await tx.commit();}catch(e){try{await tx.rollback();}catch(_){}throw new Error((e as Error).message);}
  }
  private static changes(before: ReadingDataArchive,after: ReadingDataArchive): number {
    let count=0;for(const g of after.groups){if(!before.groups.some(x=>x.id===g.id&&JSON.stringify(x)===JSON.stringify(g))){count++;}}
    for(const m of after.memberships){if(!before.memberships.some(x=>x.bookId===m.bookId&&JSON.stringify(x)===JSON.stringify(m))){count++;}}return count;
  }
  async snapshot(): Promise<ReadingDataArchive> {
    const task=ReadingDataOrganizationV2.queue.then(async():Promise<ReadingDataArchive>=>{
      const i=await ReadingDataOrganizationV2.input();await ReadingDataOrganizationV2.commit(i,undefined,():boolean=>true);return i.journal.archive;
    });ReadingDataOrganizationV2.queue=task.then(()=>{},()=>{});return await task;
  }
  async preview(archive: ReadingDataArchive,guard: ()=>boolean): Promise<number> {
    await ReadingDataOrganizationV2.queue;const i=await ReadingDataOrganizationV2.input();if(!guard()){throw new Error('Organization operation canceled');}
    const before=i.journal.archive;mergeOrganization(i.journal,archive);return ReadingDataOrganizationV2.changes(before,i.journal.archive);
  }
  async restore(archive: ReadingDataArchive,guard: ()=>boolean): Promise<number> {
    const task=ReadingDataOrganizationV2.queue.then(async():Promise<number>=>{
      const i=await ReadingDataOrganizationV2.input();if(!guard()){throw new Error('Organization operation canceled');}const before=i.journal.archive;
      mergeOrganization(i.journal,archive);await ReadingDataOrganizationV2.observe(i.journal.archive);const groups=projectOrganization(i.journal,i.visible);
      await ReadingDataOrganizationV2.commit(i,groups,guard);return ReadingDataOrganizationV2.changes(before,i.journal.archive);
    });ReadingDataOrganizationV2.queue=task.then(()=>{},()=>{});return await task;
  }
  async previewLocal(archive: ReadingDataArchive,guard: ()=>boolean): Promise<ReadingDataDomainLocalResult> {
    await ReadingDataOrganizationV2.queue; const i=await ReadingDataOrganizationV2.input(); if(!guard()){throw new Error('Organization operation canceled');}
    const before=i.journal.archive; const conflicts=new ReadingDataLocalMergeConflicts(); mergeOrganization(i.journal,archive,conflicts);
    const out=new ReadingDataDomainLocalResult(); out.changes=ReadingDataOrganizationV2.changes(before,i.journal.archive); out.conflicts=conflicts.conflicts; return out;
  }
  async restoreLocal(archive: ReadingDataArchive,guard: ()=>boolean): Promise<ReadingDataDomainLocalResult> {
    const task=ReadingDataOrganizationV2.queue.then(async():Promise<ReadingDataDomainLocalResult>=>{
      const i=await ReadingDataOrganizationV2.input(); if(!guard()){throw new Error('Organization operation canceled');}
      const before=i.journal.archive; const conflicts=new ReadingDataLocalMergeConflicts(); mergeOrganization(i.journal,archive,conflicts);
      await ReadingDataOrganizationV2.observe(i.journal.archive); const groups=projectOrganization(i.journal,i.visible);
      await ReadingDataOrganizationV2.commit(i,groups,guard);
      const out=new ReadingDataDomainLocalResult(); out.changes=ReadingDataOrganizationV2.changes(before,i.journal.archive); out.conflicts=conflicts.conflicts; return out;
    }); ReadingDataOrganizationV2.queue=task.then(()=>{},()=>{}); return await task;
  }
  static async saveGroups(previous: BookGroup[],next: BookGroup[],dissolved: string[]=[]): Promise<void> {
    const task=ReadingDataOrganizationV2.queue.then(async():Promise<void>=>{
      const i=await ReadingDataOrganizationV2.input();
      const rev:ReadingDataRevision=await ReadingDataRevisionJournal.reserveRevision(Library.db());
      mutateOrganization(i.journal,previous,next,dissolved,():string=>ReadingDataOrganizationV2.uuid(),rev);
      const groups=projectOrganization(i.journal,i.visible);await ReadingDataOrganizationV2.commit(i,groups,():boolean=>true);
    });ReadingDataOrganizationV2.queue=task.catch(()=>{});await task;
  }
  static async removedBooks(ids:string[]): Promise<void> {
    const task=ReadingDataOrganizationV2.queue.then(async():Promise<void>=>{
      const i=await ReadingDataOrganizationV2.input(true);if(!i.rawJournal&&!i.groups.length){return;}
      const rev=await ReadingDataRevisionJournal.reserveRevision(Library.db());removeOrganizationBooks(i.journal,ids,rev);
      await ReadingDataOrganizationV2.commit(i,projectOrganization(i.journal,i.visible),():boolean=>true);
    });ReadingDataOrganizationV2.queue=task.catch(()=>{});await task;
  }
  static async physicalChanged(uri: string,name: string,deleted: boolean): Promise<void> {
    const task=ReadingDataOrganizationV2.queue.then(async():Promise<void>=>{
      const i=await ReadingDataOrganizationV2.input();if(!i.rawJournal){return;}
      const rev=await ReadingDataRevisionJournal.reserveRevision(Library.db());
      mutatePhysicalOrganization(i.journal,uri,name,deleted,rev);await ReadingDataOrganizationV2.commit(i,undefined,():boolean=>true);
    });ReadingDataOrganizationV2.queue=task.catch(()=>{});await task;
  }
  /** Explicit import completed: apply only pending records matching real rows. */
  static async attachVisible(importedRoots: string[] = []): Promise<void> {
    const task=ReadingDataOrganizationV2.queue.then(async():Promise<void>=>{
      const i=await ReadingDataOrganizationV2.input();if(!i.rawJournal&&!importedRoots.length){return;}
      if(importedRoots.length){const before=i.rawJournal?parseOrganizationJournal(i.rawJournal).archive:new ReadingDataArchive();const rev=await ReadingDataRevisionJournal.reserveRevision(Library.db());markPhysicalImport(i.journal,before,i.sources,importedRoots,rev,():string=>ReadingDataOrganizationV2.uuid());}
      const groups=projectOrganization(i.journal,i.visible);await ReadingDataOrganizationV2.commit(i,groups,():boolean=>true);
    });ReadingDataOrganizationV2.queue=task.catch(()=>{});await task;
  }
}

import { isMobiFormat, textBookFormat } from '../model/BookFormats';
import { MOBI_PARSER_VERSION, MOBI_TOC_VERSION } from '../model/MobiBookModel';
import { relationalStore } from '@kit.ArkData';
import { Library } from './Library';
import { ReadingDataRevisionJournal } from './ReadingDataRevisionJournal';
import { Book, PARSER_VERSION, EPUB_PARSER_VERSION } from '../model/Books';
import { EpubTocEntry, EPUB_TOC_VERSION, decodeCollapsedToc } from '../model/EpubToc';
import { TXT_TOC_VERSION } from './TxtStructure';
import { readingDataBookIdValid, readingDataUtf8Bytes, compareReadingDataRevision } from '../model/ReadingDataArchive';
import { TocDataV3Archive, TocDataV3Record, TOC_DATA_V3_MAX_BYTES, TOC_DATA_V3_MAX_RECORDS,
  tocDataV3Record, tocDataV3Key, tocDataV3Collapsed, tocDataMatchesGroups,
  parseTocDataV3, mergeTocDataV3 } from '../model/ReadingDataTocV3';

import { ReadingDataDomainLocalResult } from '../model/ReadingDataValidationTypes';
class TocLocalMergePlan {
  rows: TocDataV3Record[] = []; result: ReadingDataDomainLocalResult = new ReadingDataDomainLocalResult();
}
class TocStoreBudget { count: number = 0; bytes: number = 0; }
/** Separate V3-only typed domain. Exact epoch/scope rows survive missing books;
 * no synthetic source or pagination record is ever created. */
export class ReadingDataTocV3 {
  private static initDb?: relationalStore.RdbStore;
  private static initTask?: Promise<void>;
  private static saveTail: Promise<void> = Promise.resolve();
  private static guard(active: () => boolean): void { if (!active()) { throw new Error('TOC data operation canceled'); } }
  private static async init(db: relationalStore.RdbStore): Promise<void> {
    await ReadingDataRevisionJournal.initialize(db);
    await db.executeSql('CREATE TABLE IF NOT EXISTS reading_data_toc_v3(book_id TEXT NOT NULL,parser_version INTEGER NOT NULL,toc_version INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(book_id,parser_version,toc_version))');
  }
  private static async begin(write: boolean): Promise<relationalStore.Transaction> {
    const db = Library.db();
    if (ReadingDataTocV3.initDb !== db || !ReadingDataTocV3.initTask) { ReadingDataTocV3.initDb = db; ReadingDataTocV3.initTask = ReadingDataTocV3.init(db); }
    const task = ReadingDataTocV3.initTask;
    try { await task; } catch (e) { if (ReadingDataTocV3.initTask === task) { ReadingDataTocV3.initTask = undefined; } throw new Error((e as Error).message); }
    return db.createTransaction({ transactionType: write ? relationalStore.TransactionType.IMMEDIATE : relationalStore.TransactionType.DEFERRED });
  }
  private static scope(bookId: string, parserVersion: number, tocVersion: number): TocDataV3Record {
    const row = new TocDataV3Record(); row.bookId = bookId; row.parserVersion = parserVersion; row.tocVersion = tocVersion;
    return tocDataV3Record(row);
  }
  private static currentEpoch(parserVersion: number, tocVersion: number, format: string = ''): boolean {
    return ((!format || format === 'epub') && parserVersion === EPUB_PARSER_VERSION && tocVersion === EPUB_TOC_VERSION) ||
      ((!format || format === 'txt') && parserVersion === PARSER_VERSION && tocVersion === TXT_TOC_VERSION) || ((!format||isMobiFormat(format))&&parserVersion===MOBI_PARSER_VERSION&&tocVersion===MOBI_TOC_VERSION);
  }
  private static async groups(tx: relationalStore.Transaction, row: TocDataV3Record): Promise<EpubTocEntry[] | undefined> {
    // Earlier or later parser/TOC revisions remain independent pending rows.
    if (!ReadingDataTocV3.currentEpoch(row.parserVersion,row.tocVersion)) { return undefined; }
    const rs = await tx.querySql('SELECT metadata FROM books WHERE id=? AND visible=1',[row.bookId]);
    try {
      if (!rs.goToFirstRow()) { return undefined; }
      const book = JSON.parse(rs.getString(0)) as Book;
      if (book.id !== row.bookId || !textBookFormat(book.format) || !ReadingDataTocV3.currentEpoch(row.parserVersion,row.tocVersion,book.format) || !book.uri || book.parserVersion !== row.parserVersion ||
        book.tocVersion !== row.tocVersion || !Array.isArray(book.toc) || !Array.isArray(book.chapters) || !book.chapters.length) { return undefined; }
      return book.toc;
    } finally { rs.close(); }
  }
  private static decodeRow(payload: string, bookId: string, parserVersion: number, tocVersion: number): TocDataV3Record {
    readingDataUtf8Bytes(payload,TOC_DATA_V3_MAX_BYTES);
    const row = tocDataV3Record(JSON.parse(payload) as TocDataV3Record);
    if (row.bookId !== bookId || row.parserVersion !== parserVersion || row.tocVersion !== tocVersion) { throw new Error('Invalid stored TOC scope'); }
    return row;
  }
  private static async record(tx: relationalStore.Transaction, scope: TocDataV3Record): Promise<TocDataV3Record | undefined> {
    const rs = await tx.querySql('SELECT payload FROM reading_data_toc_v3 WHERE book_id=? AND parser_version=? AND toc_version=?',[scope.bookId,scope.parserVersion,scope.tocVersion]);
    try { return rs.goToFirstRow() ? ReadingDataTocV3.decodeRow(rs.getString(0),scope.bookId,scope.parserVersion,scope.tocVersion) : undefined; }
    finally { rs.close(); }
  }
  private static async budget(tx: relationalStore.Transaction): Promise<TocStoreBudget> {
    const rs = await tx.querySql('SELECT COUNT(*),COALESCE(SUM(length(CAST(payload AS BLOB))),0) FROM reading_data_toc_v3');
    try {
      if (!rs.goToFirstRow()) { throw new Error('Invalid TOC data store'); }
      const b = new TocStoreBudget(); b.count = rs.getLong(0); b.bytes = rs.getLong(1);
      if (b.count < 0 || b.bytes < 0 || b.count > TOC_DATA_V3_MAX_RECORDS || b.bytes+b.count+128 > TOC_DATA_V3_MAX_BYTES) { throw new Error('TOC data store is full'); }
      return b;
    } finally { rs.close(); }
  }
  private static async all(tx: relationalStore.Transaction): Promise<TocDataV3Archive> {
    await ReadingDataTocV3.budget(tx); const out = new TocDataV3Archive();
    const rs = await tx.querySql('SELECT book_id,parser_version,toc_version,payload FROM reading_data_toc_v3 ORDER BY book_id,parser_version,toc_version LIMIT ?',[TOC_DATA_V3_MAX_RECORDS+1]);
    try { while (rs.goToNextRow()) { out.records.push(ReadingDataTocV3.decodeRow(rs.getString(3),rs.getString(0),rs.getLong(1),rs.getLong(2))); } }
    finally { rs.close(); }
    return parseTocDataV3(JSON.stringify(out));
  }
  private static async write(tx: relationalStore.Transaction, row: TocDataV3Record): Promise<void> {
    const clean = tocDataV3Record(row); const payload = JSON.stringify(clean);
    await tx.execute('INSERT OR REPLACE INTO reading_data_toc_v3(book_id,parser_version,toc_version,payload) VALUES(?,?,?,?)',[clean.bookId,clean.parserVersion,clean.tocVersion,payload]);
  }
  private static async plan(tx: relationalStore.Transaction, incoming: TocDataV3Archive, active: () => boolean): Promise<TocDataV3Record[]> {
    const before = await ReadingDataTocV3.all(tx); const clean = parseTocDataV3(JSON.stringify(incoming));
    const merged = mergeTocDataV3(before,clean); const old = new Map<string,string>();
    for (const row of before.records) { old.set(tocDataV3Key(row),JSON.stringify(row)); }
    const changes = merged.records.filter((row: TocDataV3Record): boolean => old.get(tocDataV3Key(row)) !== JSON.stringify(row));
    for (const row of changes) {
      ReadingDataTocV3.guard(active); const groups = await ReadingDataTocV3.groups(tx,row);
      // If the exact source is available, an impossible group ID is invalid,
      // not a partial restore. If it is missing/mismatched, retain pending.
      if (groups !== undefined && !tocDataMatchesGroups(row,groups)) { throw new Error('TOC fold identity does not match the indexed groups'); }
    }
    return changes;
  }
  static async snapshot(active: () => boolean = (): boolean => true): Promise<TocDataV3Archive> {
    await ReadingDataTocV3.saveTail.catch(() => {}); ReadingDataTocV3.guard(active); const tx = await ReadingDataTocV3.begin(false);
    try { const data = await ReadingDataTocV3.all(tx); ReadingDataTocV3.guard(active); await tx.commit(); return data; }
    catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  static async preview(archive: TocDataV3Archive, active: () => boolean): Promise<number> {
    await ReadingDataTocV3.saveTail.catch(() => {}); ReadingDataTocV3.guard(active); const tx = await ReadingDataTocV3.begin(false);
    try { const changes = await ReadingDataTocV3.plan(tx,archive,active); ReadingDataTocV3.guard(active); await tx.commit(); return changes.length; }
    catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  static async restore(archive: TocDataV3Archive, active: () => boolean): Promise<number> {
    await ReadingDataTocV3.saveTail.catch(() => {}); ReadingDataTocV3.guard(active); const tx = await ReadingDataTocV3.begin(true);
    try {
      const changes = await ReadingDataTocV3.plan(tx,archive,active);
      for (const row of changes) { ReadingDataTocV3.guard(active); await ReadingDataRevisionJournal.observe(tx,row.revision); await ReadingDataTocV3.write(tx,row); }
      await ReadingDataTocV3.budget(tx); ReadingDataTocV3.guard(active); await tx.commit(); return changes.length;
    } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  /** Explicit local restore only: isolate each unprovable exact-scope change.
   * Structural validation, revision ordering, journal and transaction stay strict. */
  private static async planLocal(tx: relationalStore.Transaction,incoming: TocDataV3Archive,active:()=>boolean):Promise<TocLocalMergePlan> {
    const before=await ReadingDataTocV3.all(tx); const clean=parseTocDataV3(JSON.stringify(incoming));
    const old=new Map<string,TocDataV3Record>();
    for(const row of before.records){old.set(tocDataV3Key(row),row);}
    const plan=new TocLocalMergePlan(); const accepted=new TocDataV3Archive();
    for(const row of clean.records){
      ReadingDataTocV3.guard(active);const prior=old.get(tocDataV3Key(row));
      if(prior){
        if(row.revision.writer&&row.revision.writer===prior.revision.writer&&row.revision.counter===prior.revision.counter&&row.revision.time!==prior.revision.time){
          plan.result.conflicts++;continue;
        }
        const order=compareReadingDataRevision(row.revision,prior.revision);
        if(order===0){if(JSON.stringify(row)!==JSON.stringify(prior)){plan.result.conflicts++;}continue;}
        if(order<0){continue;}
      }
      const groups=await ReadingDataTocV3.groups(tx,row);
      if(groups!==undefined&&!tocDataMatchesGroups(row,groups)){plan.result.conflicts++;continue;}
      accepted.records.push(row);
    }
    // Enforce the same total archive budget and unique exact identities.
    mergeTocDataV3(before,accepted);
    plan.rows=accepted.records;plan.result.changes=plan.rows.length;return plan;
  }
  static async previewLocal(archive:TocDataV3Archive,active:()=>boolean):Promise<ReadingDataDomainLocalResult>{
    await ReadingDataTocV3.saveTail.catch(()=>{});ReadingDataTocV3.guard(active);const tx=await ReadingDataTocV3.begin(false);
    try{const plan=await ReadingDataTocV3.planLocal(tx,archive,active);ReadingDataTocV3.guard(active);await tx.commit();return plan.result;}
    catch(e){try{await tx.rollback();}catch(_){}throw new Error((e as Error).message);}
  }
  static async restoreLocal(archive:TocDataV3Archive,active:()=>boolean):Promise<ReadingDataDomainLocalResult>{
    await ReadingDataTocV3.saveTail.catch(()=>{});ReadingDataTocV3.guard(active);const tx=await ReadingDataTocV3.begin(true);
    try{
      const plan=await ReadingDataTocV3.planLocal(tx,archive,active);
      for(const row of plan.rows){ReadingDataTocV3.guard(active);await ReadingDataRevisionJournal.observe(tx,row.revision);await ReadingDataTocV3.write(tx,row);}
      await ReadingDataTocV3.budget(tx);ReadingDataTocV3.guard(active);await tx.commit();return plan.result;
    }catch(e){try{await tx.rollback();}catch(_){}throw new Error((e as Error).message);}
  }
  /** Preserve old unversioned preferences only as the local UI fallback. They
   * did not store their original parser epoch, so export never certifies one. */
  static async load(bookId: string, parserVersion: number, tocVersion: number, legacy: string[]): Promise<string[]> {
    if (!readingDataBookIdValid(bookId) || !ReadingDataTocV3.currentEpoch(parserVersion,tocVersion)) { return legacy.slice(); }
    await ReadingDataTocV3.saveTail.catch(() => {}); const tx = await ReadingDataTocV3.begin(false);
    try {
      const scope = ReadingDataTocV3.scope(bookId,parserVersion,tocVersion); const groups = await ReadingDataTocV3.groups(tx,scope);
      const stored = await ReadingDataTocV3.record(tx,scope); const result = groups !== undefined && stored !== undefined && tocDataMatchesGroups(stored,groups) ? stored.collapsed : legacy;
      await tx.commit(); return result.slice();
    } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  static async save(bookId: string, parserVersion: number, tocVersion: number, rawCollapsed: string): Promise<void> {
    const row = ReadingDataTocV3.scope(bookId,parserVersion,tocVersion);
    readingDataUtf8Bytes(rawCollapsed,256 * 1024);
    row.collapsed = tocDataV3Collapsed(JSON.parse(rawCollapsed) as string[]);
    const task = ReadingDataTocV3.saveTail.catch(() => {}).then(async (): Promise<void> => {
      const tx = await ReadingDataTocV3.begin(true);
      try {
        const groups = await ReadingDataTocV3.groups(tx,row);
        if (groups === undefined || !tocDataMatchesGroups(row,groups)) { throw new Error('TOC groups are unavailable'); }
        const prior = await ReadingDataTocV3.record(tx,row);
        let effective: string[] = [];
        if (prior !== undefined && tocDataMatchesGroups(prior,groups)) { effective = prior.collapsed; }
        else { effective = tocDataV3Collapsed(decodeCollapsedToc(await Library.setting('tocCollapsed:'+bookId,''),groups)); }
        if (JSON.stringify(effective) !== JSON.stringify(row.collapsed)) {
          row.revision = await ReadingDataRevisionJournal.allocateRevision(tx); await ReadingDataTocV3.write(tx,row); await ReadingDataTocV3.budget(tx);
        }
        await tx.commit();
      } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
    });
    ReadingDataTocV3.saveTail = task; await task;
  }
}

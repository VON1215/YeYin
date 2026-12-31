import { isMobiFormat } from '../model/BookFormats';
import { MOBI_PARSER_VERSION } from '../model/MobiBookModel';
import { relationalStore } from '@kit.ArkData';
import { Library } from './Library';
import { ReadingDataRevisionJournal } from './ReadingDataRevisionJournal';
import { ReadingDataDomainAdapter, ReadingDataDomain } from './ReadingDataArchiveService';
import { ReadingDataDomainLocalResult } from '../model/ReadingDataValidationTypes';
import { Book, PARSER_VERSION, EPUB_PARSER_VERSION } from '../model/Books';
import { ReadingDataArchive, ReadingDataRule, ReadingDataRuleFlag, readingDataBookIdValid, readingDataRuleKey,
  parseReadingDataArchive, mergeReadingDataArchives, ReadingDataLocalMergeConflicts, READING_DATA_MAX_BOOKS } from '../model/ReadingDataArchive';
import { ReplacementRule } from './Replacements';
import { legacyReplacementScope, overlayReplacementJournal, projectReplacementRules,
  replacementRuleDraft, ruleFlagDraft } from '../model/ReadingDataReplacementModel';

class LegacyGlobalRules { rules: ReplacementRule[] = []; }
export class ReadingDataReplacementScope {
  global: ReplacementRule[] = []; local: ReplacementRule[] = []; enabled: boolean = false;
}

/** Atomic rule registers over migration-only legacy preferences. The local RDB
 * journal is the single authoritative mutation source, including pending remote
 * registers and tombstones. No network or source file reads. */
export class ReadingDataReplacementV2 implements ReadingDataDomainAdapter {
  readonly domain: ReadingDataDomain = 'rules';
  private static initializedDb?: relationalStore.RdbStore;
  private static initialized?: Promise<void>;
  private static assertActive(guard: () => boolean): void { if (!guard()) { throw new Error('Reading data operation canceled'); } }
  private static async begin(write: boolean): Promise<relationalStore.Transaction> {
    const db = Library.db();
    if (ReadingDataReplacementV2.initializedDb !== db || !ReadingDataReplacementV2.initialized) {
      ReadingDataReplacementV2.initializedDb = db;
      ReadingDataReplacementV2.initialized = ReadingDataRevisionJournal.initialize(db);
    }
    const task = ReadingDataReplacementV2.initialized;
    try { await task; } catch (e) {
      if (ReadingDataReplacementV2.initialized === task) { ReadingDataReplacementV2.initialized = undefined; }
      throw new Error((e as Error).message);
    }
    return db.createTransaction({ transactionType: write ? relationalStore.TransactionType.IMMEDIATE : relationalStore.TransactionType.DEFERRED });
  }
  private static async legacy(bookId: string): Promise<ReadingDataArchive> {
    if (!bookId) {
      const old = JSON.parse(await Library.setting('replacementRules:global','{"version":"0","rules":[]}')) as LegacyGlobalRules;
      return legacyReplacementScope('',old.rules);
    }
    if (!readingDataBookIdValid(bookId)) { throw new Error('Invalid replacement scope'); }
    const rules = JSON.parse(await Library.setting('replacements:'+bookId,'[]')) as ReplacementRule[];
    const enabled = await Library.setting('globalReplacements:'+bookId,'');
    return legacyReplacementScope(bookId,rules,enabled);
  }
  private static async localBookIds(tx: relationalStore.Transaction): Promise<string[]> {
    const rows = await tx.querySql('SELECT id FROM books LIMIT ?',[READING_DATA_MAX_BOOKS+1]); const ids: string[] = [];
    try { while (rows.goToNextRow()) { const id = rows.getString(0); if (!readingDataBookIdValid(id)) { throw new Error('Invalid local book identity'); } ids.push(id); } }
    finally { rows.close(); }
    if (ids.length > READING_DATA_MAX_BOOKS) { throw new Error('Too many reading data books'); } return ids;
  }
  private static async matched(tx: relationalStore.Transaction, bookId: string): Promise<boolean> {
    if (!readingDataBookIdValid(bookId)) { return false; }
    const rows = await tx.querySql('SELECT metadata FROM books WHERE id=? AND visible=1',[bookId]);
    try {
      if (!rows.goToFirstRow()) { return false; }
      const b = JSON.parse(rows.getString(0)) as Book;
      return b.id === bookId && !!b.uri && Array.isArray(b.chapters) && b.chapters.length > 0 &&
        ((b.format === 'txt' && b.parserVersion === PARSER_VERSION) || (b.format === 'epub' && b.parserVersion === EPUB_PARSER_VERSION) || (isMobiFormat(b.format)&&b.parserVersion===MOBI_PARSER_VERSION));
    } finally { rows.close(); }
  }
  private static async current(tx: relationalStore.Transaction, scopeIds?: string[]): Promise<ReadingDataArchive> {
    const journalFull = await ReadingDataRevisionJournal.snapshotRules(tx,
      scopeIds !== undefined && (scopeIds.length === 1 || (scopeIds.length === 2 && scopeIds[0] === '')) ? scopeIds[scopeIds.length-1] : undefined); const journal = new ReadingDataArchive();
    journal.rules = journalFull.rules.filter((r: ReadingDataRule): boolean => scopeIds === undefined || scopeIds.includes(r.bookId));
    journal.globalRulesEnabled = journalFull.globalRulesEnabled.filter((r: ReadingDataRuleFlag): boolean => scopeIds === undefined || scopeIds.includes(r.bookId));
    const scopes = new Set<string>(scopeIds === undefined ? [''].concat(await ReadingDataReplacementV2.localBookIds(tx)) : scopeIds);
    // Previously accepted missing-book rules have a durable scope. Preserve
    // any old exact-ID preference for conflict checking, never scan arbitrary prefs.
    for (const row of journal.rules) { scopes.add(row.bookId); }
    for (const row of journal.globalRulesEnabled) { scopes.add(row.bookId); }
    const legacy = new ReadingDataArchive();
    for (const id of scopes) {
      const a = await ReadingDataReplacementV2.legacy(id); legacy.rules = legacy.rules.concat(a.rules);
      legacy.globalRulesEnabled = legacy.globalRulesEnabled.concat(a.globalRulesEnabled);
    }
    return overlayReplacementJournal(legacy,journal);
  }
  private static rulesOnly(incoming: ReadingDataArchive): ReadingDataArchive {
    const clean = parseReadingDataArchive(JSON.stringify(incoming));
    if (clean.books.length || clean.groups.length || clean.memberships.length || clean.preferences.length) { throw new Error('Invalid rules domain'); }
    return clean;
  }
  private static changed(before: ReadingDataArchive, after: ReadingDataArchive): ReadingDataArchive {
    const out = new ReadingDataArchive(); const rules = new Map<string,string>(); const flags = new Map<string,string>();
    for (const r of before.rules) { rules.set(readingDataRuleKey(r),JSON.stringify(r)); }
    for (const f of before.globalRulesEnabled) { flags.set(f.bookId,JSON.stringify(f)); }
    out.rules = after.rules.filter((r: ReadingDataRule): boolean => rules.get(readingDataRuleKey(r)) !== JSON.stringify(r));
    out.globalRulesEnabled = after.globalRulesEnabled.filter((f: ReadingDataRuleFlag): boolean => flags.get(f.bookId) !== JSON.stringify(f));
    return out;
  }
  private static async restorePlan(tx: relationalStore.Transaction, incoming: ReadingDataArchive, guard: () => boolean,local?: ReadingDataLocalMergeConflicts): Promise<ReadingDataArchive> {
    const clean = ReadingDataReplacementV2.rulesOnly(incoming); const scopes = new Set<string>();
    for (const row of clean.rules) { scopes.add(row.bookId); }
    for (const row of clean.globalRulesEnabled) { scopes.add(row.bookId); }
    ReadingDataReplacementV2.assertActive(guard);
    const before = await ReadingDataReplacementV2.current(tx,Array.from(scopes));
    return ReadingDataReplacementV2.changed(before,mergeReadingDataArchives(before,clean,local));
  }
  async snapshot(): Promise<ReadingDataArchive> {
    const tx = await ReadingDataReplacementV2.begin(false);
    try { const data = await ReadingDataReplacementV2.current(tx); await tx.commit(); return data; }
    catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  async preview(archive: ReadingDataArchive, guard: () => boolean): Promise<number> {
    ReadingDataReplacementV2.assertActive(guard); const tx = await ReadingDataReplacementV2.begin(false);
    try {
      const plan = await ReadingDataReplacementV2.restorePlan(tx,archive,guard); ReadingDataReplacementV2.assertActive(guard);
      await tx.commit(); return plan.rules.length+plan.globalRulesEnabled.length;
    } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  async restore(archive: ReadingDataArchive, guard: () => boolean): Promise<number> {
    ReadingDataReplacementV2.assertActive(guard); const tx = await ReadingDataReplacementV2.begin(true);
    try {
      const plan = await ReadingDataReplacementV2.restorePlan(tx,archive,guard); ReadingDataReplacementV2.assertActive(guard);
      if (plan.rules.length || plan.globalRulesEnabled.length) { await ReadingDataRevisionJournal.acceptRemote(tx,plan); }
      ReadingDataReplacementV2.assertActive(guard); await tx.commit(); return plan.rules.length+plan.globalRulesEnabled.length;
    } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  async previewLocal(archive: ReadingDataArchive,guard: () => boolean): Promise<ReadingDataDomainLocalResult> {
    return await ReadingDataReplacementV2.localPlan(archive,guard,false);
  }
  async restoreLocal(archive: ReadingDataArchive,guard: () => boolean): Promise<ReadingDataDomainLocalResult> {
    return await ReadingDataReplacementV2.localPlan(archive,guard,true);
  }
  private static async localPlan(archive: ReadingDataArchive,guard: () => boolean,write: boolean): Promise<ReadingDataDomainLocalResult> {
    ReadingDataReplacementV2.assertActive(guard); const tx=await ReadingDataReplacementV2.begin(write);
    try {
      const conflicts=new ReadingDataLocalMergeConflicts();
      const plan=await ReadingDataReplacementV2.restorePlan(tx,archive,guard,conflicts); ReadingDataReplacementV2.assertActive(guard);
      if (write && (plan.rules.length || plan.globalRulesEnabled.length)) { await ReadingDataRevisionJournal.acceptRemote(tx,plan); }
      ReadingDataReplacementV2.assertActive(guard); await tx.commit();
      const out=new ReadingDataDomainLocalResult(); out.changes=plan.rules.length+plan.globalRulesEnabled.length; out.conflicts=conflicts.conflicts; return out;
    } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  static async activeScope(bookId: string = ''): Promise<ReadingDataReplacementScope> {
    const tx = await ReadingDataReplacementV2.begin(false);
    try {
      const data = await ReadingDataReplacementV2.current(tx,bookId ? ['',bookId] : ['']);
      const out = new ReadingDataReplacementScope(); out.global = projectReplacementRules(data,'');
      // Missing/unsupported book has no playable scope; archived literals stay
      // pending until a real source with matching content ID/current parser exists.
      if (bookId && await ReadingDataReplacementV2.matched(tx,bookId)) {
        out.local = projectReplacementRules(data,bookId); out.enabled = data.globalRulesEnabled.find((r: ReadingDataRuleFlag): boolean => r.bookId === bookId)?.enabled || false;
      }
      await tx.commit(); return out;
    } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  static async saveRules(bookId: string, rules: ReplacementRule[]): Promise<void> {
    const tx = await ReadingDataReplacementV2.begin(true);
    try {
      if (bookId && !await ReadingDataReplacementV2.matched(tx,bookId)) { throw new Error('Replacement book is unavailable'); }
      const before = await ReadingDataReplacementV2.current(tx,[bookId]); const draft = replacementRuleDraft(before,bookId,rules);
      if (draft.rules.length) {
        await ReadingDataRevisionJournal.recordInTransaction(tx,draft);
        // Include retained tombstones in the canonical per-scope cap before commit.
        await ReadingDataReplacementV2.current(tx,[bookId]);
      }
      await tx.commit();
    } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  static async enable(bookId: string, enabled: boolean): Promise<void> {
    const tx = await ReadingDataReplacementV2.begin(true);
    try {
      if (!await ReadingDataReplacementV2.matched(tx,bookId)) { throw new Error('Replacement book is unavailable'); }
      const before = await ReadingDataReplacementV2.current(tx,[bookId]); const draft = ruleFlagDraft(before,bookId,enabled);
      if (draft.globalRulesEnabled.length) { await ReadingDataRevisionJournal.recordInTransaction(tx,draft); }
      await tx.commit();
    } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
}

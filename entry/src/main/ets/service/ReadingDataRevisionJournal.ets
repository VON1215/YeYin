import { relationalStore } from '@kit.ArkData';
import { util } from '@kit.ArkTS';
import {
  ReadingDataArchive, ReadingDataBook, ReadingDataEntityFragment, ReadingDataRevision,
  READING_DATA_MAX_ENTITY_COUNT, READING_DATA_MAX_FRAGMENT_BYTES, validateReadingDataRevision,
  parseReadingDataArchive, readingDataEntityFragments, assembleReadingDataEntityFragments, mergeReadingDataArchives,
  readingDataUtf8Bytes, readingDataBookIdValid
} from '../model/ReadingDataArchive';

class ReadingDataClock {
  writer: string = ''; counter: number = 0; time: number = 0;
}
class JournalIo {
  private tx?: relationalStore.Transaction; private store?: relationalStore.RdbStore;
  constructor(tx?: relationalStore.Transaction, store?: relationalStore.RdbStore) { this.tx = tx; this.store = store; }
  async querySql(sql: string,args: relationalStore.ValueType[] = []): Promise<relationalStore.ResultSet> {
    if (this.tx) { return await this.tx.querySql(sql,args); }
    if (this.store) { return await this.store.querySql(sql,args); }
    throw new Error('Reading data journal unavailable');
  }
  async execute(sql: string,args: relationalStore.ValueType[]): Promise<void> {
    if (this.tx) { await this.tx.execute(sql,args); return; }
    if (this.store) { await this.store.executeSql(sql,args); return; }
    throw new Error('Reading data journal unavailable');
  }
}
function journalConflict(): Error { return new Error('Reading data journal conflict: explicit resolution required'); }

/** Local mutation journal. The installation writer is random and unrelated to
 * account/provider/device identifiers. It is created once with the local RDB,
 * not inferred from a snapshot. Every actual local change is stamped within
 * its DB transaction; preference owners may reserve a version and persist it
 * in their own atomic preference batch (unused counters are harmless gaps). */
export class ReadingDataRevisionJournal {
  static async initialize(db: relationalStore.RdbStore): Promise<void> {
    await db.executeSql('CREATE TABLE IF NOT EXISTS reading_data_revision_clock(singleton INTEGER PRIMARY KEY CHECK(singleton=1),writer TEXT NOT NULL,counter INTEGER NOT NULL,last_time INTEGER NOT NULL)');
    await db.executeSql('CREATE TABLE IF NOT EXISTS reading_data_revision_journal(entity_key TEXT PRIMARY KEY NOT NULL,payload TEXT NOT NULL)');
    // SQLite's default LIKE is NOCASE; the existing BINARY primary key
    // alone cannot seek the four book-entity prefixes. Keep the original
    // query and validation semantics, add only a non-unique lookup index.
    await db.executeSql('CREATE INDEX IF NOT EXISTS reading_data_revision_prefix_nocase ON reading_data_revision_journal(entity_key COLLATE NOCASE)');
    // INSERT OR IGNORE never rotates the writer on reopens/upgrades.
    await db.executeSql('INSERT OR IGNORE INTO reading_data_revision_clock(singleton,writer,counter,last_time) VALUES(1,?,0,0)',[util.generateRandomUUID(true).toLowerCase()]);
  }
  private static async clock(transaction: JournalIo): Promise<ReadingDataClock> {
    const rows = await transaction.querySql('SELECT writer,counter,last_time FROM reading_data_revision_clock WHERE singleton=1');
    try {
      if (!rows.goToFirstRow()) { throw new Error('Reading data revision journal unavailable'); }
      const c = new ReadingDataClock(); c.writer = rows.getString(0); c.counter = rows.getLong(1); c.time = rows.getLong(2);
      // Validate actual writer without pretending that a not-yet-used clock
      // row already contains a mutation.
      const probe = new ReadingDataRevision(); probe.writer = c.writer; probe.counter = Math.max(1,c.counter); probe.time = Math.max(1,c.time);
      validateReadingDataRevision(probe);
      if (!Number.isSafeInteger(c.counter) || c.counter < 0 || !Number.isSafeInteger(c.time) || c.time < 0) { throw new Error('Reading data revision journal unavailable'); }
      return c;
    } finally { rows.close(); }
  }
  static async allocateRevision(transaction: relationalStore.Transaction): Promise<ReadingDataRevision> {
    return await ReadingDataRevisionJournal.allocate(new JournalIo(transaction));
  }
  private static async allocate(transaction: JournalIo,minimumTime: number = 0): Promise<ReadingDataRevision> {
    const c = await ReadingDataRevisionJournal.clock(transaction); const r = new ReadingDataRevision();
    r.writer = c.writer; r.counter = c.counter+1; r.time = Math.max(Date.now(),c.time+1,minimumTime);
    validateReadingDataRevision(r);
    await transaction.execute('UPDATE reading_data_revision_clock SET counter=?,last_time=? WHERE singleton=1',[r.counter,r.time]); return r;
  }
  static async reserveRevision(db: relationalStore.RdbStore,minimumTime: number = 0): Promise<ReadingDataRevision> {
    const tx = await db.createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try { const r = await ReadingDataRevisionJournal.allocate(new JournalIo(tx),minimumTime); await tx.commit(); return r; }
    catch (_) { try { await tx.rollback(); } catch (_) {} throw new Error('Reading data revision allocation failed'); }
  }
  /** View a genuinely accepted remote mutation. Later local edits use the
   * observed clock, rather than losing to a remote writer's small clock skew. */
  static async observe(transaction: relationalStore.Transaction, revision: ReadingDataRevision): Promise<void> {
    await ReadingDataRevisionJournal.observeIo(new JournalIo(transaction),revision);
  }
  private static async observeIo(transaction: JournalIo, revision: ReadingDataRevision): Promise<void> {
    const r = validateReadingDataRevision(revision);
    if (r.counter === 0) { return; }
    const c = await ReadingDataRevisionJournal.clock(transaction);
    const nextCounter = r.writer === c.writer ? Math.max(c.counter,r.counter) : c.counter;
    const nextTime = Math.max(c.time,r.time);
    if (nextCounter !== c.counter || nextTime !== c.time) {
      await transaction.execute('UPDATE reading_data_revision_clock SET counter=?,last_time=? WHERE singleton=1',[nextCounter,nextTime]);
    }
  }
  static async observeInStoreTransaction(db: relationalStore.RdbStore,revision: ReadingDataRevision): Promise<void> {
    await ReadingDataRevisionJournal.observeIo(new JournalIo(undefined,db),revision);
  }
  static async progressResetTime(db: relationalStore.RdbStore,id: string,parserVersion: number): Promise<number> {
    if (!readingDataBookIdValid(id) || !Number.isSafeInteger(parserVersion)) { return 0; }
    const key = JSON.stringify(['progressReset',id,parserVersion]);
    const rows = await db.querySql('SELECT payload FROM reading_data_revision_journal WHERE entity_key=?',[key]);
    try { if (!rows.goToFirstRow()) { return 0; } const f = new ReadingDataEntityFragment(); f.key=key; f.payload=rows.getString(0);
      const item = assembleReadingDataEntityFragments([f]).books[0]; return item.progressReset?.time || 0;
    } finally { rows.close(); }
  }
  static async observeRevision(db: relationalStore.RdbStore, revision: ReadingDataRevision): Promise<void> {
    const tx = await db.createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try { await ReadingDataRevisionJournal.observe(tx,revision); await tx.commit(); }
    catch (_) { try { await tx.rollback(); } catch (_) {} throw new Error('Reading data observed revision failed'); }
  }
  static async snapshot(transaction: relationalStore.Transaction): Promise<ReadingDataArchive> {
    return await ReadingDataRevisionJournal.snapshotIo(new JournalIo(transaction));
  }
  static async snapshotRules(transaction: relationalStore.Transaction, bookId?: string): Promise<ReadingDataArchive> {
    if (bookId === undefined) { return await ReadingDataRevisionJournal.snapshotIo(new JournalIo(transaction),' WHERE entity_key LIKE ? OR entity_key LIKE ?',['["rule",%','["ruleFlag",%']); }
    if (bookId === '') { return await ReadingDataRevisionJournal.snapshotIo(new JournalIo(transaction),' WHERE entity_key LIKE ?',['["rule","",%']); }
    if (!readingDataBookIdValid(bookId)) { throw new Error('Invalid book identity'); }
    return await ReadingDataRevisionJournal.snapshotIo(new JournalIo(transaction),' WHERE entity_key LIKE ? OR entity_key LIKE ? OR entity_key=?',['["rule","",%','["rule",'+JSON.stringify(bookId)+',%',JSON.stringify(['ruleFlag',bookId])]);
  }
  static async snapshotGroups(transaction: relationalStore.Transaction): Promise<ReadingDataArchive> {
    return await ReadingDataRevisionJournal.snapshotIo(new JournalIo(transaction),' WHERE entity_key LIKE ? OR entity_key LIKE ?',['["group",%','["membership",%']);
  }
  static async snapshotPreferences(transaction: relationalStore.Transaction): Promise<ReadingDataArchive> {
    return await ReadingDataRevisionJournal.snapshotIo(new JournalIo(transaction),' WHERE entity_key LIKE ?',['["preference",%']);
  }
  private static async bookRows(io: JournalIo,id: string): Promise<ReadingDataArchive> {
    if (!readingDataBookIdValid(id)) { throw new Error('Invalid book identity'); }
    return await ReadingDataRevisionJournal.snapshotIo(io,' WHERE entity_key LIKE ? OR entity_key LIKE ? OR entity_key LIKE ? OR entity_key LIKE ?',['["book",'+JSON.stringify(id)+',%','["progressReset",'+JSON.stringify(id)+',%','["mark",'+JSON.stringify(id)+',%','["note",'+JSON.stringify(id)+',%']);
  }
  static async snapshotBook(transaction: relationalStore.Transaction,id: string): Promise<ReadingDataArchive> {
    return await ReadingDataRevisionJournal.bookRows(new JournalIo(transaction),id);
  }
  static async snapshotMetadataStore(db: relationalStore.RdbStore,id: string,version: number): Promise<ReadingDataArchive> {
    if (!readingDataBookIdValid(id) || !Number.isSafeInteger(version)) { throw new Error('Invalid book identity'); }
    return await ReadingDataRevisionJournal.snapshotIo(new JournalIo(undefined,db),' WHERE entity_key=?',[JSON.stringify(['book',id,version])]);
  }
  /** Bounded metadata-only lookup for a single atomic shelf operation.
   * Each exact book/parser key is still verified by the canonical assembler. */
  static async snapshotMetadataBatchStore(db: relationalStore.RdbStore, books: ReadingDataBook[]): Promise<ReadingDataArchive> {
    if (!books.length) { return new ReadingDataArchive(); }
    if (books.length>64) { throw new Error('Invalid metadata batch'); }
    const keys: string[]=[];
    for (const book of books) {
      if (!readingDataBookIdValid(book.id) || !Number.isSafeInteger(book.parserVersion)) { throw new Error('Invalid book identity'); }
      keys.push(JSON.stringify(['book',book.id,book.parserVersion]));
    }
    return await ReadingDataRevisionJournal.snapshotIo(new JournalIo(undefined,db),
      ' WHERE entity_key IN ('+keys.map((_key:string):string=>'?').join(',')+')',keys);
  }
  static async snapshotBookStore(db: relationalStore.RdbStore,id: string): Promise<ReadingDataArchive> {
    return await ReadingDataRevisionJournal.bookRows(new JournalIo(undefined,db),id);
  }
  private static async snapshotIo(transaction: JournalIo, condition: string = '', args: relationalStore.ValueType[] = []): Promise<ReadingDataArchive> {
    const budget = await transaction.querySql('SELECT COUNT(*),COALESCE(SUM(length(CAST(entity_key AS BLOB))+length(CAST(payload AS BLOB))),0) FROM reading_data_revision_journal'+condition,args);
    try {
      if (!budget.goToFirstRow() || budget.getLong(0) > READING_DATA_MAX_ENTITY_COUNT || budget.getLong(1) > READING_DATA_MAX_FRAGMENT_BYTES) { throw new Error('Invalid reading data revision journal'); }
    } finally { budget.close(); }
    const rows = await transaction.querySql('SELECT entity_key,payload FROM reading_data_revision_journal'+condition+' ORDER BY entity_key LIMIT ?',args.concat([READING_DATA_MAX_ENTITY_COUNT+1]));
    const fragments: ReadingDataEntityFragment[] = [];
    try {
      while (rows.goToNextRow()) { const f = new ReadingDataEntityFragment(); f.key = rows.getString(0); f.payload = rows.getString(1); fragments.push(f); }
    } finally { rows.close(); }
    return assembleReadingDataEntityFragments(fragments);
  }
  // Progress has its independent LWW/max-time merge. It is not a revisioned
  // entity. Empty book-base fragments must not replace an existing metadata
  // row when an annotation alone changes.
  private static journalEntities(value: ReadingDataArchive): ReadingDataArchive {
    const clean = parseReadingDataArchive(JSON.stringify(value)); const out = new ReadingDataArchive();
    for (const b of clean.books) {
      if (!b.metadata && !b.progressReset && !b.marks.length && !b.notes.length) { continue; }
      const item = new ReadingDataBook(); item.id = b.id; item.parserVersion = b.parserVersion;
      item.metadata = b.metadata; item.progressReset = b.progressReset; item.marks = b.marks; item.notes = b.notes; out.books.push(item);
    }
    out.groups = clean.groups; out.memberships = clean.memberships; out.rules = clean.rules;
    out.globalRulesEnabled = clean.globalRulesEnabled; out.preferences = clean.preferences; return out;
  }
  private static fragments(value: ReadingDataArchive): ReadingDataEntityFragment[] {
    return readingDataEntityFragments(value).filter((f: ReadingDataEntityFragment): boolean => {
      if (!f.key.startsWith('["book",')) { return true; }
      const fragment = parseReadingDataArchive(f.payload); return !!fragment.books[0].metadata;
    });
  }
  private static async persist(transaction: JournalIo, value: ReadingDataArchive): Promise<void> {
    const entities = ReadingDataRevisionJournal.fragments(value);
    // Preflight every fragment against current authoritative identity before
    // using the first SQL write. Caller can rollback its entire domain change.
    const changes: ReadingDataEntityFragment[] = [];
    let bytesDelta = 0; let countDelta = 0;
    // Bounded lookup on the same transaction, with no skipped conflict checks.
    const existing = new Map<string,string>();
    const batchSize = 200;
    for (let offset = 0; offset < entities.length; offset += batchSize) {
      const keys = entities.slice(offset,offset+batchSize).map((row: ReadingDataEntityFragment): string => row.key);
      const rows = await transaction.querySql('SELECT entity_key,payload FROM reading_data_revision_journal WHERE entity_key IN ('+
        keys.map((_key: string): string => '?').join(',')+')',keys);
      try { while (rows.goToNextRow()) { existing.set(rows.getString(0),rows.getString(1)); } } finally { rows.close(); }
    }
    for (const row of entities) {
      const old = existing.get(row.key) || '';
      // Identical canonical payload already passed the same validation.
      if (old === row.payload) { continue; }
      if (old) {
        const f = new ReadingDataEntityFragment(); f.key = row.key; f.payload = old;
        const previous = assembleReadingDataEntityFragments([f]); const current = assembleReadingDataEntityFragments([row]);
        const merged = mergeReadingDataArchives(previous,current);
        const winner = ReadingDataRevisionJournal.fragments(merged).find((item: ReadingDataEntityFragment): boolean => item.key === row.key);
        if (!winner || winner.payload !== row.payload) { throw journalConflict(); }
      }
      if (old !== row.payload) {
        if (!old) { countDelta++; bytesDelta += readingDataUtf8Bytes(row.key,4096); }
        bytesDelta += readingDataUtf8Bytes(row.payload,65536) - readingDataUtf8Bytes(old,65536);
        changes.push(row);
      }
    }
    // Per-entity sizes were validated by the canonical model. A conservative
    // upper bound rejects an over-budget mutation before any journal write.
    if (changes.length) {
      const budget = await transaction.querySql('SELECT COUNT(*),COALESCE(SUM(length(CAST(entity_key AS BLOB))+length(CAST(payload AS BLOB))),0) FROM reading_data_revision_journal');
      try {
        if (!budget.goToFirstRow() || budget.getLong(0)+countDelta > READING_DATA_MAX_ENTITY_COUNT ||
            budget.getLong(1)+Math.max(0,bytesDelta) > READING_DATA_MAX_FRAGMENT_BYTES) { throw new Error('Reading data revision journal is full'); }
      } finally { budget.close(); }
      for (const row of changes) {
        await transaction.execute('INSERT OR REPLACE INTO reading_data_revision_journal(entity_key,payload) VALUES(?,?)',[row.key,row.payload]);
      }
    }
  }
  private static stamp(draft: ReadingDataArchive, r: ReadingDataRevision): ReadingDataArchive {
    // Stamp only the caller's explicit mutation draft (including tombstones).
    // Validate complete resulting shape before persistence.
    const a = JSON.parse(JSON.stringify(draft)) as ReadingDataArchive;
    for (const b of a.books) {
      if (b.progress !== undefined) { throw new Error('Progress is not a revisioned mutation'); }
      if (b.metadata) { b.metadata.revision = r; } if (b.progressReset) { b.progressReset = r; }
      for (const m of b.marks) { m.revision = r; } for (const n of b.notes) { n.revision = r; }
    }
    for (const g of a.groups) { g.revision = r; } for (const m of a.memberships) { m.revision = r; }
    for (const rule of a.rules) { rule.revision = r; } for (const f of a.globalRulesEnabled) { f.revision = r; }
    for (const p of a.preferences) { p.revision = r; }
    return ReadingDataRevisionJournal.journalEntities(a);
  }
  static async recordInTransaction(transaction: relationalStore.Transaction,draft: ReadingDataArchive): Promise<ReadingDataArchive> {
    return await ReadingDataRevisionJournal.recordIo(new JournalIo(transaction),draft);
  }
  static async recordInStoreTransaction(db: relationalStore.RdbStore,draft: ReadingDataArchive,minimumTime: number = 0): Promise<ReadingDataArchive> {
    return await ReadingDataRevisionJournal.recordIo(new JournalIo(undefined,db),draft,minimumTime);
  }
  private static async recordIo(transaction: JournalIo,draft: ReadingDataArchive,minimumTime: number = 0): Promise<ReadingDataArchive> {
    const r = await ReadingDataRevisionJournal.allocate(transaction,minimumTime);
    const next = ReadingDataRevisionJournal.stamp(draft,r);
    await ReadingDataRevisionJournal.persist(transaction,next); return next;
  }
  static async record(db: relationalStore.RdbStore,draft: ReadingDataArchive): Promise<ReadingDataArchive> {
    const tx = await db.createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try { const next = await ReadingDataRevisionJournal.recordInTransaction(tx,draft); await tx.commit(); return next; }
    catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  /** Preserve the exact revisions of actually committed imported data. Legacy
   * baseline is allowed only when explicitly accepted by the restore plan.
   * A stale caller cannot downgrade a newer authoritative entity. */
  static async acceptRemote(transaction: relationalStore.Transaction,applied: ReadingDataArchive): Promise<void> {
    await ReadingDataRevisionJournal.acceptIo(new JournalIo(transaction),applied);
  }
  static async acceptRemoteInStoreTransaction(db: relationalStore.RdbStore,applied: ReadingDataArchive): Promise<void> {
    await ReadingDataRevisionJournal.acceptIo(new JournalIo(undefined,db),applied);
  }
  private static async acceptIo(transaction: JournalIo,applied: ReadingDataArchive): Promise<void> {
    const next = ReadingDataRevisionJournal.journalEntities(applied);
    await ReadingDataRevisionJournal.persist(transaction,next);
    const c = await ReadingDataRevisionJournal.clock(transaction); let maximumTime = c.time; let maximumCounter = c.counter;
    const collect = (r: ReadingDataRevision): void => {
      maximumTime = Math.max(maximumTime,r.time);
      if (r.writer === c.writer) { maximumCounter = Math.max(maximumCounter,r.counter); }
    };
    for (const b of next.books) {
      if (b.metadata) { collect(b.metadata.revision); } if (b.progressReset) { collect(b.progressReset); }
      for (const m of b.marks) { collect(m.revision); } for (const n of b.notes) { collect(n.revision); }
    }
    for (const g of next.groups) { collect(g.revision); } for (const m of next.memberships) { collect(m.revision); }
    for (const r of next.rules) { collect(r.revision); } for (const f of next.globalRulesEnabled) { collect(f.revision); }
    for (const p of next.preferences) { collect(p.revision); }
    if (maximumCounter !== c.counter || maximumTime !== c.time) { await transaction.execute('UPDATE reading_data_revision_clock SET counter=?,last_time=? WHERE singleton=1',[maximumCounter,maximumTime]); }
  }
}

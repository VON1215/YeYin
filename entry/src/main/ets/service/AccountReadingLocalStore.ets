import { relationalStore } from '@kit.ArkData';
import { AccountReadingBookTime, AccountReadingContribution, AccountReadingFloor, AccountReadingLocalSnapshot, AccountReadingSettlement } from '../model/AccountReadingSync';
import { ProgressSyncRecord, progressSyncIdValid, validateProgressSyncRecord } from '../model/ProgressSync';

const MAX_ROWS: number = 10000;
const MAX_DURATION: number = 3155760000000;

function check(guard: () => boolean): void {
  if (!guard()) { throw new Error('阅读同步已取消'); }
}

function readPosition(rows: relationalStore.ResultSet): ProgressSyncRecord {
  const position = new ProgressSyncRecord();
  position.id = rows.getString(0);
  position.parserVersion = rows.getLong(1);
  position.chapter = rows.getLong(2);
  position.paragraph = rows.getLong(3);
  position.character = rows.getLong(4);
  position.lastRead = rows.getLong(5);
  position.progressBp = rows.getLong(6);
  return validateProgressSyncRecord(position);
}

/** Account data stays in local tables. Only the opted-in account's scoped
 * device contributions may be projected into a cloud exchange. */
export class AccountReadingLocalState {
  totalMs: number = 0;
  lastSyncAt: number = 0;
}
export class AccountReadingLocalStore {
  private static async ensureColumn(db: relationalStore.RdbStore, table: string, name: string): Promise<void> {
    const rows = await db.querySql('PRAGMA table_info(' + table + ')');
    let found = false;
    try { while (rows.goToNextRow()) { if (rows.getString(1) === name) { found = true; } } } finally { rows.close(); }
    if (!found) { await db.executeSql('ALTER TABLE ' + table + ' ADD COLUMN ' + name + ' INTEGER DEFAULT 0'); }
  }
  static async activate(db: relationalStore.RdbStore, scope: string, guard: () => boolean): Promise<AccountReadingLocalState> {
    check(guard);
    await db.executeSql('CREATE TABLE IF NOT EXISTS account_reading_scope(scope TEXT PRIMARY KEY, synced_total INTEGER, synced_local INTEGER, synced_at INTEGER DEFAULT 0)');
    await db.executeSql('CREATE TABLE IF NOT EXISTS account_reading_time(scope TEXT, book_id TEXT, baseline_ms INTEGER, added_ms INTEGER, legacy_floor_ms INTEGER DEFAULT 0, import_floor_ms INTEGER DEFAULT 0, PRIMARY KEY(scope,book_id))');
    await db.executeSql('CREATE TABLE IF NOT EXISTS account_reading_position(scope TEXT, book_id TEXT, parser_version INTEGER, downloaded INTEGER, chapter INTEGER, paragraph INTEGER, character INTEGER, last_read INTEGER, progress_bp INTEGER, PRIMARY KEY(scope,book_id,parser_version,downloaded))');
    await db.executeSql('CREATE TABLE IF NOT EXISTS account_reading_book_time(scope TEXT, book_id TEXT, total_ms INTEGER, synced_local INTEGER, PRIMARY KEY(scope,book_id))');
    await AccountReadingLocalStore.ensureColumn(db, 'account_reading_scope', 'per_book_ready');
    await AccountReadingLocalStore.ensureColumn(db, 'account_reading_scope', 'synced_at');
    await AccountReadingLocalStore.ensureColumn(db, 'account_reading_time', 'legacy_floor_ms');
    await AccountReadingLocalStore.ensureColumn(db, 'account_reading_time', 'import_floor_ms');
    check(guard);
    const tx = await db.createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try {
      // The first explicit grant may claim old on-device history once. Later
      // accounts must not inherit another account's local or downloaded data.
      const prior = await tx.querySql('SELECT scope FROM account_reading_scope LIMIT 1');
      let first: boolean;
      try { first = !prior.goToFirstRow(); } finally { prior.close(); }
      check(guard);
      await tx.execute('INSERT OR IGNORE INTO account_reading_scope(scope,synced_total,synced_local) VALUES(?,NULL,0)', [scope]);
      if (first) {
        await tx.execute("INSERT INTO account_reading_time(scope,book_id,baseline_ms,added_ms,legacy_floor_ms,import_floor_ms) SELECT ?,id,0,0,read_ms,0 FROM books WHERE length(id)=64 AND id NOT GLOB '*[^0-9a-f]*' AND read_ms BETWEEN 1 AND ?", [scope, MAX_DURATION]);
        const rows = await tx.querySql('SELECT id,metadata,chapter,paragraph,character,last_read,progress_bp FROM books WHERE visible=1 AND last_read>0 LIMIT ?', [MAX_ROWS + 1]);
        try {
          let visited: number = 0;
          while (rows.goToNextRow()) {
            check(guard);
            if (++visited > MAX_ROWS) { throw new Error('阅读记录超出同步容量'); }
            const pos = new ProgressSyncRecord();
            pos.id = rows.getString(0);
            try {
              const metadata = JSON.parse(rows.getString(1)) as LegacyBookVersion;
              pos.parserVersion = metadata.parserVersion;
              pos.chapter = rows.getLong(2);
              pos.paragraph = rows.getLong(3);
              pos.character = rows.getLong(4);
              pos.lastRead = rows.getLong(5);
              pos.progressBp = rows.getLong(6);
              validateProgressSyncRecord(pos);
            } catch (_) { continue; }
            await AccountReadingLocalStore.writePosition(tx, scope, pos, false);
          }
        } finally { rows.close(); }
      }
      const state = new AccountReadingLocalState();
      state.totalMs = await AccountReadingLocalStore.total(tx, scope);
      const last = await tx.querySql('SELECT COALESCE(synced_at,0) FROM account_reading_scope WHERE scope=?', [scope]);
      try { if (last.goToFirstRow()) { state.lastSyncAt = last.getLong(0); } } finally { last.close(); }
      check(guard);
      await tx.commit();
      return state;
    } catch (error) {
      try { await tx.rollback(); } catch (_) {}
      throw error as Error;
    }
  }

  private static async total(tx: relationalStore.Transaction, scope: string): Promise<number> {
    const rows = await tx.querySql('SELECT synced_total,synced_local,(SELECT COALESCE(SUM(added_ms),0) FROM account_reading_time WHERE scope=?),(SELECT COALESCE(SUM(MAX(baseline_ms,legacy_floor_ms,MAX(0,import_floor_ms-added_ms))),0) FROM account_reading_time WHERE scope=?) FROM account_reading_scope WHERE scope=?', [scope, scope, scope]);
    try {
      if (!rows.goToFirstRow()) { throw new Error('阅读同步尚未启用'); }
      const synced = !rows.isColumnNull(0);
      const added = rows.getLong(2);
      return synced ? rows.getLong(0) + Math.max(0, added - rows.getLong(1)) : rows.getLong(3) + added;
    } finally { rows.close(); }
  }

  /** Read-only projection for visible record cards; downloaded totals never
   * become local book history. Until the first successful complete exchange,
   * old aggregate databases can show only their known scoped ledger. */
  static recordDurationSql(): string {
    return 'CASE WHEN ar_scope.per_book_ready=1 THEN COALESCE(ar_book.total_ms,0)+MAX(0,COALESCE(ar_time.added_ms,0)-COALESCE(ar_book.synced_local,0)) ELSE MAX(COALESCE(ar_time.baseline_ms,0),COALESCE(ar_time.legacy_floor_ms,0),MAX(0,COALESCE(ar_time.import_floor_ms,0)-COALESCE(ar_time.added_ms,0)))+COALESCE(ar_time.added_ms,0) END';
  }
  static recordDurationJoinSql(): string {
    return ' LEFT JOIN account_reading_scope ar_scope ON ar_scope.scope=? LEFT JOIN account_reading_time ar_time ON ar_time.scope=? AND ar_time.book_id=b.id LEFT JOIN account_reading_book_time ar_book ON ar_book.scope=? AND ar_book.book_id=b.id';
  }

  static async addTime(tx: relationalStore.Transaction, scope: string, id: string, amount: number): Promise<number> {
    const book = await tx.querySql('SELECT id FROM books WHERE id=?', [id]);
    try { if (!book.goToFirstRow()) { return 0; } } finally { book.close(); }
    await tx.execute('INSERT INTO account_reading_time(scope,book_id,baseline_ms,added_ms) SELECT ?,id,0,? FROM books WHERE id=? ON CONFLICT(scope,book_id) DO UPDATE SET added_ms=account_reading_time.added_ms+excluded.added_ms', [scope, amount, id]);
    return amount;
  }

  static async recordImport(tx: relationalStore.Transaction, scope: string, id: string, duration: number): Promise<void> {
    if (!progressSyncIdValid(id) || !Number.isSafeInteger(duration) || duration <= 0 || duration > MAX_DURATION) { return; }
    await tx.execute('INSERT INTO account_reading_time(scope,book_id,baseline_ms,added_ms,legacy_floor_ms,import_floor_ms) VALUES(?,?,0,0,0,?) ON CONFLICT(scope,book_id) DO UPDATE SET import_floor_ms=MAX(account_reading_time.import_floor_ms,excluded.import_floor_ms)', [scope, id, duration]);
  }

  static async recordImportInStore(db: relationalStore.RdbStore, scope: string, id: string, duration: number): Promise<void> {
    if (!progressSyncIdValid(id) || !Number.isSafeInteger(duration) || duration <= 0 || duration > MAX_DURATION) { return; }
    await db.executeSql('INSERT INTO account_reading_time(scope,book_id,baseline_ms,added_ms,legacy_floor_ms,import_floor_ms) VALUES(?,?,0,0,0,?) ON CONFLICT(scope,book_id) DO UPDATE SET import_floor_ms=MAX(account_reading_time.import_floor_ms,excluded.import_floor_ms)', [scope, id, duration]);
  }
  static async writePositionInStore(db: relationalStore.RdbStore, scope: string, position: ProgressSyncRecord): Promise<void> {
    await db.executeSql('INSERT INTO account_reading_position(scope,book_id,parser_version,downloaded,chapter,paragraph,character,last_read,progress_bp) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(scope,book_id,parser_version,downloaded) DO UPDATE SET chapter=excluded.chapter,paragraph=excluded.paragraph,character=excluded.character,last_read=excluded.last_read,progress_bp=excluded.progress_bp WHERE (excluded.last_read,excluded.progress_bp,excluded.chapter,excluded.paragraph,excluded.character) > (account_reading_position.last_read,account_reading_position.progress_bp,account_reading_position.chapter,account_reading_position.paragraph,account_reading_position.character)', [scope, position.id, position.parserVersion, 0, position.chapter, position.paragraph, position.character, position.lastRead, position.progressBp]);
  }

  static async writePosition(tx: relationalStore.Transaction, scope: string, position: ProgressSyncRecord, downloaded: boolean): Promise<void> {
    // Stable ordering also permits intentional backward reading positions
    // when the read is newer than the existing one.
    await tx.execute('INSERT INTO account_reading_position(scope,book_id,parser_version,downloaded,chapter,paragraph,character,last_read,progress_bp) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(scope,book_id,parser_version,downloaded) DO UPDATE SET chapter=excluded.chapter,paragraph=excluded.paragraph,character=excluded.character,last_read=excluded.last_read,progress_bp=excluded.progress_bp WHERE (excluded.last_read,excluded.progress_bp,excluded.chapter,excluded.paragraph,excluded.character) > (account_reading_position.last_read,account_reading_position.progress_bp,account_reading_position.chapter,account_reading_position.paragraph,account_reading_position.character)', [scope, position.id, position.parserVersion, downloaded ? 1 : 0, position.chapter, position.paragraph, position.character, position.lastRead, position.progressBp]);
  }

  static async snapshot(db: relationalStore.RdbStore, scope: string, writer: string, guard: () => boolean): Promise<AccountReadingLocalSnapshot> {
    check(guard);
    const tx = await db.createTransaction({ transactionType: relationalStore.TransactionType.DEFERRED });
    try {
      const times = new Map<string, AccountReadingContribution>();
      const snapshot = new AccountReadingLocalSnapshot();
      const time = await tx.querySql('SELECT book_id,baseline_ms,added_ms,legacy_floor_ms,import_floor_ms FROM account_reading_time WHERE scope=? LIMIT ?', [scope, MAX_ROWS + 1]);
      try {
        while (time.goToNextRow()) {
          check(guard);
          if (times.size >= MAX_ROWS) { throw new Error('阅读时长超出同步容量'); }
          const item = new AccountReadingContribution();
          item.writer = writer;
          item.bookId = time.getString(0);
          item.baselineMs = time.getLong(1);
          item.addedMs = time.getLong(2);
          times.set(item.bookId, item);
          const floor = new AccountReadingFloor(); floor.bookId = item.bookId; floor.legacyMs = time.getLong(3); floor.importedMs = time.getLong(4);
          if (floor.legacyMs > 0 || floor.importedMs > 0) { snapshot.floors.push(floor); }
        }
      } finally { time.close(); }
      const result: AccountReadingContribution[] = [];
      const matched = new Set<string>();
      const positions = await tx.querySql('SELECT book_id,parser_version,chapter,paragraph,character,last_read,progress_bp FROM account_reading_position WHERE scope=? AND downloaded=0 LIMIT ?', [scope, MAX_ROWS + 1]);
      try {
        while (positions.goToNextRow()) {
          check(guard);
          if (result.length >= MAX_ROWS) { throw new Error('阅读进度超出同步容量'); }
          const position = readPosition(positions);
          const time = times.get(position.id);
          const item = new AccountReadingContribution();
          item.writer = writer;
          item.bookId = position.id;
          item.parserVersion = position.parserVersion;
          item.baselineMs = time?.baselineMs ?? 0;
          item.addedMs = time?.addedMs ?? 0;
          item.position = position;
          matched.add(item.bookId);
          result.push(item);
        }
      } finally { positions.close(); }
      for (const time of times.values()) {
        if (!matched.has(time.bookId)) { result.push(time); }
      }
      if (result.length > MAX_ROWS) { throw new Error('阅读记录超出同步容量'); }
      check(guard);
      await tx.commit();
      snapshot.contributions = result;
      return snapshot;
    } catch (error) {
      try { await tx.rollback(); } catch (_) {}
      throw error as Error;
    }
  }

  static async apply(db: relationalStore.RdbStore, scope: string, progress: ProgressSyncRecord[], totalMs: number,
    syncedLocalMs: number, localTimes: AccountReadingSettlement[], syncedAt: number, guard: () => boolean, bookTimes: AccountReadingBookTime[]): Promise<number> {
    check(guard);
    if (progress.length > MAX_ROWS || localTimes.length > MAX_ROWS || !Number.isSafeInteger(totalMs) || totalMs < 0 ||
      !Number.isSafeInteger(syncedLocalMs) || syncedLocalMs < 0 || syncedLocalMs > totalMs) { throw new Error('阅读同步数据无效'); }
    if (!Array.isArray(bookTimes) || bookTimes.length > MAX_ROWS) { throw new Error('阅读同步数据无效'); }
    const own = new Map<string,number>(); let ownTotal = 0;
    for (const item of localTimes) {
      if (!progressSyncIdValid(item.bookId) || own.has(item.bookId) || !Number.isSafeInteger(item.addedMs) || item.addedMs < 0) { throw new Error('阅读同步数据无效'); }
      own.set(item.bookId,item.addedMs); ownTotal += item.addedMs;
    }
    const seen = new Set<string>(); let bookTotal = 0; let representedOwn = 0;
    for (const item of bookTimes) {
      const local = own.get(item.bookId)||0;
      if (!progressSyncIdValid(item.bookId) || seen.has(item.bookId) || !Number.isSafeInteger(item.totalMs) || item.totalMs < local) { throw new Error('阅读同步数据无效'); }
      seen.add(item.bookId); bookTotal += item.totalMs; representedOwn += local;
    }
    if (bookTotal !== totalMs || ownTotal !== syncedLocalMs || representedOwn !== syncedLocalMs) { throw new Error('阅读同步数据无效'); }
    const tx = await db.createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try {
      for (const value of progress) {
        check(guard);
        const position = validateProgressSyncRecord(value);
        if (position.readMs !== 0) { throw new Error('阅读位置不包含时长'); }
        await AccountReadingLocalStore.writePosition(tx, scope, position, true);
      }
      for (const item of localTimes) {
        check(guard);
        // The remote confirmed our captured counter. Retain any actual read
        // committed locally after the snapshot, including a recovered own counter.
        await tx.execute('INSERT INTO account_reading_time(scope,book_id,baseline_ms,added_ms,legacy_floor_ms,import_floor_ms) VALUES(?,?,?,?,0,0) ON CONFLICT(scope,book_id) DO UPDATE SET baseline_ms=MAX(account_reading_time.baseline_ms,excluded.baseline_ms),added_ms=excluded.added_ms+MAX(0,account_reading_time.added_ms-?),legacy_floor_ms=CASE WHEN account_reading_time.legacy_floor_ms<=? THEN 0 ELSE account_reading_time.legacy_floor_ms END,import_floor_ms=CASE WHEN account_reading_time.import_floor_ms<=? THEN 0 ELSE account_reading_time.import_floor_ms END', [scope,item.bookId,item.baselineMs,item.addedMs,item.capturedAddedMs,item.legacyMs,item.importedMs]);
      }
      check(guard);
      // Replace only this account's fully validated snapshot. Remote books
      // without a local source remain here and project after exact-ID reimport.
      await tx.execute('DELETE FROM account_reading_book_time WHERE scope=?',[scope]);
      for (const item of bookTimes) {
        check(guard);
        await tx.execute('INSERT INTO account_reading_book_time(scope,book_id,total_ms,synced_local) VALUES(?,?,?,?)',[scope,item.bookId,item.totalMs,own.get(item.bookId)||0]);
      }
      await tx.execute('UPDATE account_reading_scope SET synced_total=?,synced_local=?,synced_at=?,per_book_ready=1 WHERE scope=?', [totalMs, syncedLocalMs, syncedAt, scope]);
      const total = await AccountReadingLocalStore.total(tx, scope);
      check(guard);
      await tx.commit();
      return total;
    } catch (error) {
      try { await tx.rollback(); } catch (_) {}
      throw error as Error;
    }
  }

  static async positions(db: relationalStore.RdbStore, scope: string, id: string, parserVersion: number): Promise<ProgressSyncRecord[]> {
    if (!progressSyncIdValid(id)) { return []; }
    const rows = await db.querySql('SELECT book_id,parser_version,chapter,paragraph,character,last_read,progress_bp FROM account_reading_position WHERE scope=? AND book_id=? AND parser_version=? ORDER BY last_read DESC,progress_bp DESC,chapter DESC,paragraph DESC,character DESC', [scope, id, parserVersion]);
    const result: ProgressSyncRecord[] = [];
    try { while (rows.goToNextRow()) { result.push(readPosition(rows)); } return result; } finally { rows.close(); }
  }
}

class LegacyBookVersion {
  parserVersion: number = 0;
}

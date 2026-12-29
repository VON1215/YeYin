import { relationalStore } from '@kit.ArkData';
import { util } from '@kit.ArkTS';
import { Book } from '../model/Books';
import { fixedPagePositionValid, fixedPageFormat } from '../model/BookFormats';
import { BackupBook, BackupProgress, BackupMark, BackupNote, ReadingBackup, READING_BACKUP_MAX_BYTES,
  READING_BACKUP_MAX_BOOKS, READING_BACKUP_MAX_ANNOTATIONS, parseReadingBackup, mergeBackupProgress,
  backupProgressChanged, planBackupAnnotations } from '../model/ReadingBackup';

export class PendingBackupBudget {
  books: number = 0;
  annotations: number = 0;
  bytes: number = 0;
}

/** Local-only deferred reading records. Never a book row, source link, cache,
 * cloud sync record, or implicit export. An exact real source must be imported. */
export class PendingReadingBackup {
  static async initialize(db: relationalStore.RdbStore): Promise<void> {
    await db.executeSql('CREATE TABLE IF NOT EXISTS pending_reading_backup(book_id TEXT NOT NULL, parser_version INTEGER NOT NULL, payload TEXT NOT NULL, annotation_count INTEGER NOT NULL, PRIMARY KEY(book_id,parser_version))');
  }

  static async budget(transaction: relationalStore.Transaction): Promise<PendingBackupBudget> {
    const result = new PendingBackupBudget();
    const rows = await transaction.querySql('SELECT COUNT(*),COALESCE(SUM(annotation_count),0),COALESCE(SUM(length(CAST(payload AS BLOB))),0) FROM pending_reading_backup');
    try {
      if (rows.goToFirstRow()) { result.books = rows.getLong(0); result.annotations = rows.getLong(1); result.bytes = rows.getLong(2); }
    } finally { rows.close(); }
    return result;
  }

  private static decode(payload: string, id: string, version: number): BackupBook {
    const envelope = new ReadingBackup(); envelope.books = [JSON.parse(payload) as BackupBook];
    const record = parseReadingBackup(JSON.stringify(envelope)).books[0];
    if (record.id !== id || record.parserVersion !== version) { throw new Error('Invalid deferred backup record'); }
    return record;
  }

  static async stage(transaction: relationalStore.Transaction, incoming: BackupBook, budget: PendingBackupBudget, write: boolean): Promise<void> {
    const rows = await transaction.querySql('SELECT payload,annotation_count,length(CAST(payload AS BLOB)) FROM pending_reading_backup WHERE book_id=? AND parser_version=?', [incoming.id,incoming.parserVersion]);
    let prior: BackupBook | undefined; let priorCount = 0; let priorBytes = 0;
    try {
      if (rows.goToFirstRow()) {
        prior = PendingReadingBackup.decode(rows.getString(0), incoming.id, incoming.parserVersion);
        priorCount = rows.getLong(1); priorBytes = rows.getLong(2);
      }
    } finally { rows.close(); }
    const record = new BackupBook(); record.id = incoming.id; record.parserVersion = incoming.parserVersion;
    const progress = prior ? mergeBackupProgress(prior, incoming) : incoming;
    record.chapter = progress.chapter; record.paragraph = progress.paragraph; record.character = progress.character;
    record.lastRead = progress.lastRead; record.readMs = progress.readMs; record.progressBp = progress.progressBp;
    const extra = planBackupAnnotations(incoming, prior?.marks || [], prior?.notes || []);
    record.marks = (prior?.marks || []).concat(extra.marks); record.notes = (prior?.notes || []).concat(extra.notes);
    const payload = JSON.stringify(record);
    PendingReadingBackup.decode(payload, record.id, record.parserVersion); // validate complete merged record
    const count = record.marks.length + record.notes.length;
    const bytes = new util.TextEncoder().encodeInto(payload).byteLength;
    const revisedBooks = budget.books + (prior ? 0 : 1); const revisedCount = budget.annotations - priorCount + count;
    const revisedBytes = budget.bytes - priorBytes + bytes;
    if (revisedBooks > READING_BACKUP_MAX_BOOKS || revisedCount > READING_BACKUP_MAX_ANNOTATIONS || revisedBytes > READING_BACKUP_MAX_BYTES) {
      throw new Error('待匹配的备份数据已达到本机保存上限，本次导入未完成');
    }
    budget.books = revisedBooks; budget.annotations = revisedCount; budget.bytes = revisedBytes;
    if (write) {
      await transaction.execute('INSERT OR REPLACE INTO pending_reading_backup(book_id,parser_version,payload,annotation_count) VALUES(?,?,?,?)', [record.id,record.parserVersion,payload,count]);
    }
  }

  /** Caller owns the same database transaction that imports/rebuilds the real book.
   * Only consume an exact parser revision and valid chapter ranges. */
  static async attach(db: relationalStore.RdbStore, book: Book,
    onImported?: (id: string, parserVersion: number, duration: number) => Promise<void>): Promise<void> {
    const saved = await db.querySql('SELECT payload FROM pending_reading_backup WHERE book_id=? AND parser_version=?', [book.id,book.parserVersion]);
    let incoming: BackupBook | undefined;
    try {
      if (saved.goToFirstRow()) {
        try { incoming = PendingReadingBackup.decode(saved.getString(0), book.id, book.parserVersion); } catch (_) { return; }
      }
    } finally { saved.close(); }
    if (!incoming || !book.chapters.length || incoming.chapter >= book.chapters.length ||
        incoming.marks.some((item: BackupMark): boolean => item.chapter >= book.chapters.length) ||
        incoming.notes.some((item: BackupNote): boolean => item.chapter >= book.chapters.length)) { return; }
    if(incoming && book.format && book.format!=='txt'&&book.format!=='epub'&&fixedPageFormat(book.format) &&
      (!fixedPagePositionValid(incoming.chapter,book.chapters.length,incoming.paragraph,incoming.character)||
       incoming.marks.some((m:BackupMark):boolean=>!fixedPagePositionValid(m.chapter,book.chapters.length,m.paragraph,m.character))||
       incoming.notes.some((n:BackupNote):boolean=>!fixedPagePositionValid(n.chapter,book.chapters.length,n.paragraph,n.character))))return;
    const rows = await db.querySql('SELECT metadata,chapter,paragraph,character,last_read,COALESCE(read_ms,0),COALESCE(progress_bp,0) FROM books WHERE id=? AND visible=1', [book.id]);
    let local: BackupProgress | undefined;
    try {
      if (rows.goToFirstRow()) {
        const actual = JSON.parse(rows.getString(0)) as Book;
        if (actual.parserVersion !== book.parserVersion || actual.id !== book.id) { return; }
        local = new BackupProgress(); local.chapter = rows.getLong(1); local.paragraph = rows.getLong(2); local.character = rows.getLong(3);
        local.lastRead = rows.getLong(4); local.readMs = rows.getLong(5); local.progressBp = rows.getLong(6);
      }
    } finally { rows.close(); }
    if (!local) { return; }
    const marks: BackupMark[] = []; const notes: BackupNote[] = [];
    const markRows = await db.querySql('SELECT id,chapter,paragraph,character,quote FROM marks WHERE book_id=? LIMIT ?', [book.id, READING_BACKUP_MAX_ANNOTATIONS + 1]);
    try { while (markRows.goToNextRow()) { const mark = new BackupMark(); mark.id = markRows.getString(0); mark.chapter = markRows.getLong(1); mark.paragraph = markRows.getLong(2); mark.character = markRows.getLong(3); mark.quote = markRows.getString(4); marks.push(mark); } }
    finally { markRows.close(); }
    const noteRows = await db.querySql('SELECT id,chapter,paragraph,character,quote,text FROM notes WHERE book_id=? LIMIT ?', [book.id, READING_BACKUP_MAX_ANNOTATIONS + 1]);
    try { while (noteRows.goToNextRow()) { const note = new BackupNote(); note.id = noteRows.getString(0); note.chapter = noteRows.getLong(1); note.paragraph = noteRows.getLong(2); note.character = noteRows.getLong(3); note.quote = noteRows.getString(4); note.text = noteRows.getString(5); notes.push(note); } }
    finally { noteRows.close(); }
    if (marks.length + notes.length > READING_BACKUP_MAX_ANNOTATIONS) { return; }
    const extra = planBackupAnnotations(incoming, marks, notes);
    const next = mergeBackupProgress(local, incoming);
    if (onImported) { await onImported(book.id,book.parserVersion,incoming.readMs); }
    if (backupProgressChanged(local, next)) {
      await db.executeSql('UPDATE books SET chapter=?,paragraph=?,character=?,last_read=?,read_ms=?,progress_bp=? WHERE id=? AND visible=1', [next.chapter,next.paragraph,next.character,next.lastRead,next.readMs,next.progressBp,book.id]);
    }
    for (const m of extra.marks) { await db.executeSql('INSERT INTO marks(id,book_id,chapter,paragraph,character,quote) VALUES(?,?,?,?,?,?)', [m.id,book.id,m.chapter,m.paragraph,m.character,m.quote]); }
    for (const n of extra.notes) { await db.executeSql('INSERT INTO notes(id,book_id,chapter,paragraph,character,quote,text) VALUES(?,?,?,?,?,?,?)', [n.id,book.id,n.chapter,n.paragraph,n.character,n.quote,n.text]); }
    // Same transaction: failure leaves the original pending record intact.
    await db.executeSql('DELETE FROM pending_reading_backup WHERE book_id=? AND parser_version=?', [book.id,book.parserVersion]);
    book.chapter = next.chapter; book.paragraph = next.paragraph; book.character = next.character; book.lastRead = next.lastRead;
  }
}

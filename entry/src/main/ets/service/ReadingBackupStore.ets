import { fileIo as fs } from '@kit.CoreFileKit';
import { relationalStore } from '@kit.ArkData';
import { util } from '@kit.ArkTS';
import { Library } from './Library';
import { PendingReadingBackup, PendingBackupBudget } from './PendingReadingBackup';
import { Book } from '../model/Books';
import { ReadingBackup, BackupBook, BackupMark, BackupNote, BackupSummary, BackupProgress,
  READING_BACKUP_MAX_BYTES, READING_BACKUP_MAX_BOOKS, READING_BACKUP_MAX_ANNOTATIONS,
  validBackupBookId, parseReadingBackup, mergeBackupProgress, backupProgressChanged, planBackupAnnotations } from '../model/ReadingBackup';

class LocalBackupBook extends BackupBook { chapterCount: number = 0; fixedPage: boolean = false; }

export class ReadingBackupStore {
  static async readFile(uri: string): Promise<ReadingBackup> {
    const file = await fs.open(uri, fs.OpenMode.READ_ONLY);
    try {
      const before = await fs.stat(file.fd);
      if (before.size <= 0 || before.size > READING_BACKUP_MAX_BYTES) { throw new Error('Backup exceeds supported size'); }
      const bytes = new Uint8Array(before.size);
      let offset = 0;
      while (offset < bytes.length) {
        const chunk = new ArrayBuffer(Math.min(262144, bytes.length - offset));
        const count = await fs.read(file.fd, chunk);
        if (count <= 0 || count > chunk.byteLength) { throw new Error('Incomplete backup file'); }
        bytes.set(new Uint8Array(chunk, 0, count), offset); offset += count;
      }
      const after = await fs.stat(file.fd);
      if (before.size !== after.size || before.mtime !== after.mtime) { throw new Error('Backup changed during read'); }
      const raw = util.TextDecoder.create('utf-8', { fatal: true }).decodeToString(bytes);
      return parseReadingBackup(raw);
    } finally { await fs.close(file); }
  }

  static encode(backup: ReadingBackup): Uint8Array {
    const clean = parseReadingBackup(JSON.stringify(backup));
    const bytes = new util.TextEncoder().encodeInto(JSON.stringify(clean));
    if (bytes.byteLength > READING_BACKUP_MAX_BYTES) { throw new Error('Backup exceeds supported size'); }
    return bytes;
  }

  static async writeFile(uri: string, data: Uint8Array): Promise<void> {
    if (!data.byteLength || data.byteLength > READING_BACKUP_MAX_BYTES) { throw new Error('Invalid backup size'); }
    const file = await fs.open(uri, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
    try {
      let offset = 0;
      while (offset < data.byteLength) {
        const chunk = data.slice(offset, Math.min(offset + 262144, data.byteLength));
        const count = await fs.write(file.fd, chunk.buffer as ArrayBuffer);
        if (count <= 0 || count > chunk.byteLength) { throw new Error('Incomplete backup write'); }
        offset += count;
      }
      await fs.fsync(file.fd);
    } finally { await fs.close(file); }
  }

  private static fromBookRow(rows: relationalStore.ResultSet): LocalBackupBook {
    const b = new LocalBackupBook();
    b.id = rows.getString(0); const metadata = JSON.parse(rows.getString(1)) as Book;
    b.parserVersion = metadata.parserVersion; b.chapterCount = metadata.chapters.length;
    b.fixedPage=metadata.format==='pdf'||metadata.format==='cbz'||metadata.format==='zip';
    b.chapter = rows.getLong(2); b.paragraph = rows.getLong(3); b.character = rows.getLong(4);
    b.lastRead = rows.getLong(5); b.readMs = rows.getLong(6); b.progressBp = rows.getLong(7);
    return b;
  }
  private static async marks(transaction: relationalStore.Transaction, id: string): Promise<BackupMark[]> {
    const rows = await transaction.querySql('SELECT id,chapter,paragraph,character,quote FROM marks WHERE book_id=? LIMIT ?', [id, READING_BACKUP_MAX_ANNOTATIONS + 1]);
    const result: BackupMark[] = [];
    try { while (rows.goToNextRow()) { const m = new BackupMark(); m.id = rows.getString(0); m.chapter = rows.getLong(1);
      m.paragraph = rows.getLong(2); m.character = rows.getLong(3); m.quote = rows.getString(4); result.push(m); } }
    finally { rows.close(); }
    if (result.length > READING_BACKUP_MAX_ANNOTATIONS) { throw new Error('Too many bookmarks'); } return result;
  }
  private static async notes(transaction: relationalStore.Transaction, id: string): Promise<BackupNote[]> {
    const rows = await transaction.querySql('SELECT id,chapter,paragraph,character,quote,text FROM notes WHERE book_id=? LIMIT ?', [id, READING_BACKUP_MAX_ANNOTATIONS + 1]);
    const result: BackupNote[] = [];
    try { while (rows.goToNextRow()) { const n = new BackupNote(); n.id = rows.getString(0); n.chapter = rows.getLong(1);
      n.paragraph = rows.getLong(2); n.character = rows.getLong(3); n.quote = rows.getString(4); n.text = rows.getString(5); result.push(n); } }
    finally { rows.close(); }
    if (result.length > READING_BACKUP_MAX_ANNOTATIONS) { throw new Error('Too many notes'); } return result;
  }

  static async snapshot(): Promise<ReadingBackup> {
    await Library.totalReadingMs(); // joins pending progress writes before read-only snapshot
    const transaction = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.DEFERRED });
    try {
      const result = new ReadingBackup(); result.createdAt = Date.now();
      // Hidden books with retained reading data are included; export metadata is
      // limited to content ID + parser revision, never URI/cache/cover/title.
      const rows = await transaction.querySql('SELECT id,metadata,chapter,paragraph,character,last_read,COALESCE(read_ms,0),COALESCE(progress_bp,0) FROM books WHERE last_read>0 OR COALESCE(read_ms,0)>0 OR COALESCE(progress_bp,0)>0 OR EXISTS(SELECT 1 FROM marks m WHERE m.book_id=books.id) OR EXISTS(SELECT 1 FROM notes n WHERE n.book_id=books.id) LIMIT ?', [READING_BACKUP_MAX_BOOKS + 1]);
      const books: LocalBackupBook[] = [];
      try { while (rows.goToNextRow()) { const book = ReadingBackupStore.fromBookRow(rows); if (validBackupBookId(book.id)) { books.push(book); } } }
      finally { rows.close(); }
      if (books.length > READING_BACKUP_MAX_BOOKS) { throw new Error('Too many books'); }
      let totalAnnotations = 0;
      for (const book of books) {
        book.marks = await ReadingBackupStore.marks(transaction, book.id); book.notes = await ReadingBackupStore.notes(transaction, book.id);
        totalAnnotations += book.marks.length + book.notes.length; if (totalAnnotations > READING_BACKUP_MAX_ANNOTATIONS) { throw new Error('Too many annotations'); }
        const clean = new BackupBook(); clean.id = book.id; clean.parserVersion = book.parserVersion;
        clean.chapter = book.chapter; clean.paragraph = book.paragraph; clean.character = book.character; clean.lastRead = book.lastRead;
        clean.readMs = book.readMs; clean.progressBp = book.progressBp; clean.marks = book.marks; clean.notes = book.notes;
        result.books.push(clean);
      }
      const validated = parseReadingBackup(JSON.stringify(result));
      await transaction.commit(); return validated;
    } catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }

  static async preview(backup: ReadingBackup): Promise<BackupSummary> {
    const clean = parseReadingBackup(JSON.stringify(backup));
    const transaction = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.DEFERRED });
    try { const result = await ReadingBackupStore.merge(transaction, clean, false); await transaction.commit(); return result; }
    catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }

  static async restore(backup: ReadingBackup): Promise<BackupSummary> {
    const clean = parseReadingBackup(JSON.stringify(backup)); // entire file before any write
    await Library.totalReadingMs();
    // Dedicated API14 transaction object: never attach unrelated audiobook or
    // reader writes to this transaction on the shared RdbStore instance.
    const transaction = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try { const result = await ReadingBackupStore.merge(transaction, clean, true); await transaction.commit(); return result; }
    catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }

  private static async merge(transaction: relationalStore.Transaction, backup: ReadingBackup, write: boolean): Promise<BackupSummary> {
    const summary = new BackupSummary(); summary.books = backup.books.length;
    let pendingBudget: PendingBackupBudget | undefined;
    for (const incoming of backup.books) {
      summary.marks += incoming.marks.length; summary.notes += incoming.notes.length;
      const rows = await transaction.querySql('SELECT id,metadata,chapter,paragraph,character,last_read,COALESCE(read_ms,0),COALESCE(progress_bp,0) FROM books WHERE id=? AND visible=1', [incoming.id]);
      let local: LocalBackupBook | undefined;
      try { if (rows.goToFirstRow()) { local = ReadingBackupStore.fromBookRow(rows); } } finally { rows.close(); }
      if (!local) {
        summary.skipped++; summary.skippedMarks += incoming.marks.length; summary.skippedNotes += incoming.notes.length;
        if (!pendingBudget) { pendingBudget = await PendingReadingBackup.budget(transaction); }
        await PendingReadingBackup.stage(transaction, incoming, pendingBudget, write);
        summary.pendingBooks++; summary.pendingMarks += incoming.marks.length; summary.pendingNotes += incoming.notes.length; continue;
      }
      const chapterCount: number = local.chapterCount;
      if (local.parserVersion !== incoming.parserVersion || !local.chapterCount || incoming.chapter >= local.chapterCount ||
          incoming.marks.some((item: BackupMark): boolean => item.chapter >= chapterCount) ||
          incoming.notes.some((item: BackupNote): boolean => item.chapter >= chapterCount) ||
          (local.fixedPage && (incoming.paragraph!==0||incoming.character!==0||incoming.marks.some((m:BackupMark):boolean=>m.paragraph!==0||m.character!==0)||incoming.notes.some((n:BackupNote):boolean=>n.paragraph!==0||n.character!==0)))) { summary.incompatible++; summary.skippedMarks += incoming.marks.length; summary.skippedNotes += incoming.notes.length;
        if (!pendingBudget) { pendingBudget = await PendingReadingBackup.budget(transaction); }
        await PendingReadingBackup.stage(transaction, incoming, pendingBudget, write);
        summary.pendingBooks++; summary.pendingMarks += incoming.marks.length; summary.pendingNotes += incoming.notes.length; continue; }
      summary.matched++;
      const next: BackupProgress = mergeBackupProgress(local, incoming);
      const changed = backupProgressChanged(local, next);
      if (write) { await Library.accountReadingImported(transaction,local.id,incoming.parserVersion,incoming.readMs); }
      if (changed) {
        summary.restoredProgress++;
        if (write) { await transaction.execute('UPDATE books SET chapter=?,paragraph=?,character=?,last_read=?,read_ms=?,progress_bp=? WHERE id=? AND visible=1',
          [next.chapter,next.paragraph,next.character,next.lastRead,next.readMs,next.progressBp,local.id]); }
      }
      const marks = await ReadingBackupStore.marks(transaction, local.id); const notes = await ReadingBackupStore.notes(transaction, local.id);
      const plan = planBackupAnnotations(incoming, marks, notes);
      summary.addedMarks += plan.marks.length; summary.addedNotes += plan.notes.length;
      if (write) {
        for (const m of plan.marks) { await transaction.execute('INSERT INTO marks(id,book_id,chapter,paragraph,character,quote) VALUES(?,?,?,?,?,?)',
          [m.id,local.id,m.chapter,m.paragraph,m.character,m.quote]); }
        for (const n of plan.notes) { await transaction.execute('INSERT INTO notes(id,book_id,chapter,paragraph,character,quote,text) VALUES(?,?,?,?,?,?,?)',
          [n.id,local.id,n.chapter,n.paragraph,n.character,n.quote,n.text]); }
      }
    }
    return summary;
  }
}

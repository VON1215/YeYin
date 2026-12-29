import { relationalStore } from '@kit.ArkData';
import { Library } from './Library';
import { Book } from '../model/Books';
import { ProgressSyncArchive, ProgressSyncRecord, PROGRESS_SYNC_MAX_RECORDS, parseProgressSync,
  mergeProgressRecord, progressSyncIdValid, progressSyncRecordChanged, validateProgressSyncRecord } from '../model/ProgressSync';

class LocalSyncRecord {
  record: ProgressSyncRecord = new ProgressSyncRecord();
  chapterCount: number = 0;
  fixedPage: boolean = false;
}

/** Portable reading position/time only; no annotations, credentials or content. */
export class ReadingProgressSyncStore {
  private static fromRow(rows: relationalStore.ResultSet): LocalSyncRecord {
    const out = new LocalSyncRecord();
    const book = JSON.parse(rows.getString(1)) as Book;
    out.record.id = rows.getString(0); out.record.parserVersion = book.parserVersion; out.chapterCount = book.chapters.length;
    out.fixedPage=book.format==='pdf'||book.format==='cbz'||book.format==='zip';
    out.record.chapter = rows.getLong(2); out.record.paragraph = rows.getLong(3); out.record.character = rows.getLong(4);
    out.record.lastRead = rows.getLong(5); out.record.readMs = rows.getLong(6); out.record.progressBp = rows.getLong(7);
    return out;
  }

  static async snapshot(): Promise<ProgressSyncArchive> {
    await Library.totalReadingMs(); // wait for queued progress writes
    const transaction = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.DEFERRED });
    try {
      const result = new ProgressSyncArchive();
      const rows = await transaction.querySql('SELECT id,metadata,chapter,paragraph,character,last_read,COALESCE(read_ms,0),COALESCE(progress_bp,0) FROM books WHERE visible=1 AND (last_read>0 OR COALESCE(read_ms,0)>0 OR COALESCE(progress_bp,0)>0 OR chapter>0 OR paragraph>0 OR character>0) LIMIT ?', [PROGRESS_SYNC_MAX_RECORDS + 1]);
      try {
        let visited: number = 0;
        while (rows.goToNextRow()) {
          if (++visited > PROGRESS_SYNC_MAX_RECORDS) { throw new Error('Too many progress records'); }
          const entry = ReadingProgressSyncStore.fromRow(rows);
          if (!progressSyncIdValid(entry.record.id) || !entry.chapterCount || entry.record.chapter >= entry.chapterCount || entry.fixedPage&&(entry.record.paragraph!==0||entry.record.character!==0)) { continue; }
          // An unsupported local record never removes a remote counterpart.
          try { result.records.push(validateProgressSyncRecord(entry.record)); } catch (_) {}
        }
      } finally { rows.close(); }
      // Validate before upload; do not silently publish a truncated file.
      const validated = parseProgressSync(JSON.stringify(result));
      await transaction.commit(); return validated;
    } catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }

  /** Called only at the opt-in safe shelf boundary. A fresh, isolated write
   * transaction rereads existing anchors so a newer local read cannot be lost. */
  static async restore(remote: ProgressSyncArchive, guard: () => boolean = () => true): Promise<number> {
    const validated = parseProgressSync(JSON.stringify(remote));
    if (!guard()) { throw new Error('Progress sync canceled'); }
    await Library.totalReadingMs();
    if (!guard()) { throw new Error('Progress sync canceled'); }
    const transaction = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try {
      let changed: number = 0;
      if (!guard()) { throw new Error('Progress sync canceled'); }
      for (const incoming of validated.records) {
        if (!guard()) { throw new Error('Progress sync canceled'); }
        const rows = await transaction.querySql('SELECT id,metadata,chapter,paragraph,character,last_read,COALESCE(read_ms,0),COALESCE(progress_bp,0) FROM books WHERE id=? AND visible=1', [incoming.id]);
        let local: LocalSyncRecord | undefined;
        try { if (rows.goToFirstRow()) { local = ReadingProgressSyncStore.fromRow(rows); } } finally { rows.close(); }
        if (!guard()) { throw new Error('Progress sync canceled'); }
        // A content ID alone is insufficient for offsets across parser revisions.
        if (!local || local.record.parserVersion !== incoming.parserVersion) { continue; }
        await Library.accountReadingImported(transaction,incoming.id,incoming.parserVersion,incoming.readMs);
        if (!local.chapterCount || incoming.chapter >= local.chapterCount || local.record.chapter >= local.chapterCount || local.fixedPage&&(incoming.paragraph!==0||incoming.character!==0||local.record.paragraph!==0||local.record.character!==0)) {
          if (incoming.readMs > local.record.readMs) {
            await transaction.execute('UPDATE books SET read_ms=? WHERE id=? AND visible=1', [incoming.readMs,incoming.id]);
            if (!guard()) { throw new Error('Progress sync canceled'); }
            changed++;
          }
          continue;
        }
        let current: ProgressSyncRecord;
        try { current = validateProgressSyncRecord(local.record); } catch (_) { continue; }
        const next = mergeProgressRecord(current, incoming);
        if (!progressSyncRecordChanged(local.record, next)) { continue; }
        if (!guard()) { throw new Error('Progress sync canceled'); }
        await transaction.execute('UPDATE books SET chapter=?,paragraph=?,character=?,last_read=?,read_ms=?,progress_bp=? WHERE id=? AND visible=1',
          [next.chapter,next.paragraph,next.character,next.lastRead,next.readMs,next.progressBp,next.id]);
        if (!guard()) { throw new Error('Progress sync canceled'); }
        changed++;
      }
      if (!guard()) { throw new Error('Progress sync canceled'); }
      await transaction.commit(); return changed;
    } catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }

  static merge(remote: ProgressSyncArchive, guard: () => boolean = () => true): Promise<number> { return ReadingProgressSyncStore.restore(remote, guard); }
}

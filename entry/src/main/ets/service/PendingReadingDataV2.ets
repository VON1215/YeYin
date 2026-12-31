import { isComicFormat } from '../model/BookFormats';
import { BOOK_TITLE_PRESERVED } from '../model/BookFilenameTitle';
import { relationalStore } from '@kit.ArkData';
import { Book } from '../model/Books';
import { ReadingAnchorTasks } from './ReadingAnchorTasks';
import { BookSourceAccess } from './BookSourceAccess';

import { ReadingDataRevisionJournal } from './ReadingDataRevisionJournal';
import { BackupBook, READING_BACKUP_FORMAT } from '../model/ReadingBackup';
import {
  ReadingDataArchive, ReadingDataBook, ReadingDataProgress, ReadingDataAnnotation, ReadingDataEntityFragment, READING_DATA_MAX_BYTES, READING_DATA_MAX_BOOKS, READING_DATA_MAX_ANNOTATIONS,
  READING_DATA_MAX_ENTITY_COUNT, READING_DATA_MAX_FRAGMENT_BYTES, parseReadingDataArchive,
  readingDataEntityFragments, assembleReadingDataEntityFragments, mergeReadingDataArchives, ReadingDataLocalMergeConflicts, migrateReadingBackupV1,
  readingDataBookIdValid, readingDataMetadataProjection, readingDataBoundedText, projectReadingDataAnnotations
} from '../model/ReadingDataArchive';

class LegacyPendingEnvelope { format: string = READING_BACKUP_FORMAT; version: number = 1; createdAt: number = 0; books: BackupBook[] = []; }

/** V2 local-only staging; never creates fake books, grants or sources. Each
 * entity is stored independently under an exact logical key so a large book's
 * annotation archive is not one oversized native database row. The caller
 * owns the DEFERRED read or IMMEDIATE write transaction and commits/rolls back. */
export class PendingReadingDataV2 {
  static async initialize(db: relationalStore.RdbStore): Promise<void> {
    await db.executeSql('CREATE TABLE IF NOT EXISTS pending_reading_data_v2(entity_key TEXT PRIMARY KEY NOT NULL,payload TEXT NOT NULL)');
    // SQLite's default LIKE is NOCASE; the existing BINARY primary key
    // alone cannot seek the four book-entity prefixes. Keep the original
    // query and validation semantics, add only a non-unique lookup index.
    await db.executeSql('CREATE INDEX IF NOT EXISTS pending_reading_data_prefix_nocase ON pending_reading_data_v2(entity_key COLLATE NOCASE)');
  }
  private static async fragments(transaction: relationalStore.Transaction): Promise<ReadingDataEntityFragment[]> {
    const rows = await transaction.querySql('SELECT COUNT(*),COALESCE(SUM(length(CAST(entity_key AS BLOB))+length(CAST(payload AS BLOB))),0) FROM pending_reading_data_v2');
    try {
      if (!rows.goToFirstRow() || rows.getLong(0) > READING_DATA_MAX_ENTITY_COUNT || rows.getLong(1) > READING_DATA_MAX_FRAGMENT_BYTES) { throw new Error('Invalid or incompatible pending reading data archive'); }
    } finally { rows.close(); }
    const result: ReadingDataEntityFragment[] = [];
    const records = await transaction.querySql('SELECT entity_key,payload FROM pending_reading_data_v2 ORDER BY entity_key LIMIT ?', [READING_DATA_MAX_ENTITY_COUNT+1]);
    try {
      while (records.goToNextRow()) { const f = new ReadingDataEntityFragment(); f.key = records.getString(0); f.payload = records.getString(1); result.push(f); }
    } finally { records.close(); }
    if (result.length > READING_DATA_MAX_ENTITY_COUNT) { throw new Error('Invalid or incompatible pending reading data archive'); }
    return result;
  }
  // Legacy data stays in its original table. Only a newly authorized V2
  // snapshot projects these retained rows into the wider portable archive.
  private static async legacy(transaction: relationalStore.Transaction): Promise<ReadingDataArchive> {
    const budget = await transaction.querySql('SELECT COUNT(*),COALESCE(SUM(annotation_count),0),COALESCE(SUM(length(CAST(payload AS BLOB))),0) FROM pending_reading_backup');
    try {
      if (!budget.goToFirstRow() || budget.getLong(0) > READING_DATA_MAX_BOOKS || budget.getLong(1) > READING_DATA_MAX_ANNOTATIONS || budget.getLong(2) > READING_DATA_MAX_BYTES) { throw new Error('Invalid or incompatible pending reading data archive'); }
    } finally { budget.close(); }
    const old = new ReadingDataArchive();
    const rows = await transaction.querySql('SELECT book_id,parser_version,payload FROM pending_reading_backup ORDER BY book_id,parser_version LIMIT ?', [READING_DATA_MAX_BOOKS+1]);
    try {
      while (rows.goToNextRow()) {
        const env = new LegacyPendingEnvelope(); env.books = [JSON.parse(rows.getString(2)) as BackupBook];
        const migrated = migrateReadingBackupV1(JSON.stringify(env)); const item = migrated.books[0];
        if (item.id !== rows.getString(0) || item.parserVersion !== rows.getLong(1)) { throw new Error('Invalid or incompatible pending reading data archive'); }
        old.books.push(item);
      }
    } finally { rows.close(); }
    return parseReadingDataArchive(JSON.stringify(old));
  }
  static async snapshot(transaction: relationalStore.Transaction): Promise<ReadingDataArchive> {
    const current = assembleReadingDataEntityFragments(await PendingReadingDataV2.fragments(transaction));
    return mergeReadingDataArchives(current,await PendingReadingDataV2.legacy(transaction));
  }
  /** Validate+merge all pending input before any write; identical repetitions
   * do not rewrite rows, conflicting baselines do not overwrite either side. */
  static async stage(transaction: relationalStore.Transaction, incoming: ReadingDataArchive, local?: ReadingDataLocalMergeConflicts, write: boolean = true): Promise<void> {
    const clean = parseReadingDataArchive(JSON.stringify(incoming));
    const prior = await PendingReadingDataV2.fragments(transaction);
    const current = assembleReadingDataEntityFragments(prior);
    const legacy = await PendingReadingDataV2.legacy(transaction);
    // Resolve only incoming local-file conflicts against already retained data.
    // Keep legacy rows intact and prove their strict compatibility after staging.
    const merged = local ? mergeReadingDataArchives(mergeReadingDataArchives(current,legacy),clean,local) : mergeReadingDataArchives(current,clean);
    // Also prove the newly staged archive will export with retained legacy
    // pending data; do not introduce a hidden incompatible baseline.
    mergeReadingDataArchives(merged,legacy);
    if (!write) { return; }
    const before = new Map<string,string>();
    for (const row of prior) { before.set(row.key,row.payload); }
    const next = readingDataEntityFragments(merged);
    for (const row of next) {
      if (before.get(row.key) !== row.payload) {
        await transaction.execute('INSERT OR REPLACE INTO pending_reading_data_v2(entity_key,payload) VALUES(?,?)',[row.key,row.payload]);
      }
    }
  }

  static async hasForBook(db: relationalStore.RdbStore,id: string,parserVersion: number): Promise<boolean> {
    if (!readingDataBookIdValid(id) || !Number.isSafeInteger(parserVersion) || parserVersion<0) { return false; }
    // Storage always writes an exact indexed book-base entity, including
    // annotation-only/reset-only archives. No table scan on normal opens.
    const rows = await db.querySql('SELECT 1 FROM pending_reading_data_v2 WHERE entity_key=? LIMIT 1',[JSON.stringify(['book',id,parserVersion])]);
    try { return rows.goToFirstRow(); } finally { rows.close(); }
  }
  private static async bookFragments(db: relationalStore.RdbStore, id: string): Promise<ReadingDataEntityFragment[]> {
    if (!readingDataBookIdValid(id)) { throw new Error('Invalid book identity'); }
    const suffix = JSON.stringify(id)+',%';
    const args: relationalStore.ValueType[] = ['["book",'+suffix,'["progressReset",'+suffix,'["mark",'+suffix,'["note",'+suffix,READING_DATA_MAX_ENTITY_COUNT+1];
    const rows = await db.querySql('SELECT entity_key,payload FROM pending_reading_data_v2 WHERE entity_key LIKE ? OR entity_key LIKE ? OR entity_key LIKE ? OR entity_key LIKE ? ORDER BY entity_key LIMIT ?',args);
    const result: ReadingDataEntityFragment[] = [];
    try { while (rows.goToNextRow()) { const f = new ReadingDataEntityFragment(); f.key = rows.getString(0); f.payload = rows.getString(1); result.push(f); } } finally { rows.close(); }
    return result;
  }
  /** Explicit clear gathers every compatible or incompatible stored parser
   * identity without exposing or attaching it. The caller journals tombstones
   * before deleting any pending records. */
  static async snapshotBookStore(db: relationalStore.RdbStore,id: string): Promise<ReadingDataArchive> {
    const current = assembleReadingDataEntityFragments(await PendingReadingDataV2.bookFragments(db,id));
    const legacy = new ReadingDataArchive();
    const rows = await db.querySql('SELECT parser_version,payload FROM pending_reading_backup WHERE book_id=? LIMIT ?',[id,READING_DATA_MAX_BOOKS+1]);
    try {
      while (rows.goToNextRow()) { const env = new LegacyPendingEnvelope(); env.books = [JSON.parse(rows.getString(1)) as BackupBook];
        const item = migrateReadingBackupV1(JSON.stringify(env)).books[0]; if (item.id !== id || item.parserVersion !== rows.getLong(0)) { throw new Error('Invalid pending identity'); } legacy.books.push(item); }
    } finally { rows.close(); }
    return mergeReadingDataArchives(current,legacy);
  }
  private static async rewriteBookFragments(db: relationalStore.RdbStore,original: ReadingDataEntityFragment[],remaining: ReadingDataArchive): Promise<void> {
    const next = readingDataEntityFragments(remaining); const keys = new Set<string>(next.map((f: ReadingDataEntityFragment):string => f.key));
    const before = new Map<string,string>(); for (const row of original) { before.set(row.key,row.payload); }
    for (const old of original) { if (!keys.has(old.key)) { await db.executeSql('DELETE FROM pending_reading_data_v2 WHERE entity_key=?',[old.key]); } }
    for (const row of next) {
      if (before.get(row.key)!==row.payload) {
        await db.executeSql('INSERT OR REPLACE INTO pending_reading_data_v2(entity_key,payload) VALUES(?,?)',[row.key,row.payload]);
      }
    }
  }
  static async clearReadingDataStore(db: relationalStore.RdbStore,id: string): Promise<void> {
    const original = await PendingReadingDataV2.bookFragments(db,id);
    const prior = assembleReadingDataEntityFragments(original); const remaining = new ReadingDataArchive();
    for (const item of prior.books) { if (item.metadata) { const b = new ReadingDataBook(); b.id = item.id; b.parserVersion = item.parserVersion; b.metadata = item.metadata; remaining.books.push(b); } }
    await PendingReadingDataV2.rewriteBookFragments(db,original,remaining);
  }
  private static async localBook(db: relationalStore.RdbStore,book: Book): Promise<ReadingDataBook | undefined> {
    const rows = await db.querySql('SELECT metadata,chapter,paragraph,character,last_read,COALESCE(read_ms,0),COALESCE(progress_bp,0) FROM books WHERE id=? AND visible=1',[book.id]);
    const result = new ReadingDataBook(); result.id = book.id; result.parserVersion = book.parserVersion; result.progress = new ReadingDataProgress();
    try {
      if (!rows.goToFirstRow()) { return undefined; }
      const actual = JSON.parse(rows.getString(0)) as Book; if (actual.id !== book.id || actual.parserVersion !== book.parserVersion || actual.uri !== book.uri || actual.fingerprint !== book.fingerprint) { return undefined; }
      result.progress.chapter = rows.getLong(1); result.progress.paragraph = rows.getLong(2); result.progress.character = rows.getDouble(3);
      result.progress.lastRead = rows.getLong(4); result.progress.readMs = rows.getLong(5); result.progress.progressBp = rows.getLong(6);
    } finally { rows.close(); }
    const marks = await db.querySql('SELECT id,chapter,paragraph,character,quote FROM marks WHERE book_id=? LIMIT ?',[book.id,READING_DATA_MAX_ANNOTATIONS+1]);
    try { while (marks.goToNextRow()) { const a = new ReadingDataAnnotation(); a.id = marks.getString(0); a.chapter = marks.getLong(1); a.paragraph = marks.getLong(2); a.character = marks.getDouble(3); a.quote = readingDataBoundedText(marks.getString(4),200); result.marks.push(a); } } finally { marks.close(); }
    const notes = await db.querySql('SELECT id,chapter,paragraph,character,quote,text FROM notes WHERE book_id=? LIMIT ?',[book.id,READING_DATA_MAX_ANNOTATIONS+1]);
    try { while (notes.goToNextRow()) { const a = new ReadingDataAnnotation(); a.id = notes.getString(0); a.chapter = notes.getLong(1); a.paragraph = notes.getLong(2); a.character = notes.getDouble(3); a.quote = readingDataBoundedText(notes.getString(4),200); a.text = readingDataBoundedText(notes.getString(5),4000); result.notes.push(a); } } finally { notes.close(); }
    return result;
  }
  static async anchorsValid(book: Book,incoming: ReadingDataBook,guard: ()=>boolean = ()=>true,completeLocalValidation: boolean = false): Promise<boolean> {
    return ReadingAnchorTasks.validate(book,incoming,guard,completeLocalValidation);
  }
  private static single(b: ReadingDataBook): ReadingDataArchive { const a = new ReadingDataArchive(); a.books = [b]; return a; }
  private static async applyAnnotations(db: relationalStore.RdbStore,book: Book,local: ReadingDataBook,merged: ReadingDataBook): Promise<void> {
    const projected = projectReadingDataAnnotations(merged);
    const projectedMarks=new Set<string>(projected.marks.map((m: ReadingDataAnnotation):string=>m.id));
    const projectedNotes=new Set<string>(projected.notes.map((n: ReadingDataAnnotation):string=>n.id));
    const markKey=(m: ReadingDataAnnotation):string=>JSON.stringify([m.chapter,m.paragraph,m.character]);
    const noteKey=(n: ReadingDataAnnotation):string=>JSON.stringify([n.chapter,n.paragraph,n.character,n.quote,n.text]);
    const marks = new Map<string,ReadingDataAnnotation>(); const notes = new Map<string,ReadingDataAnnotation>();
    for (const row of local.marks) { marks.set(row.id,row); } for (const row of local.notes) { notes.set(row.id,row); }
    const occupiedMarks=new Set<string>(); const occupiedNotes=new Set<string>();
    for (const row of merged.marks) { if (!row.deleted && marks.has(row.id)) { occupiedMarks.add(markKey(row)); } }
    for (const row of merged.notes) { if (!row.deleted && notes.has(row.id)) { occupiedNotes.add(noteKey(row)); } }
    for (const row of merged.marks) {
      const old = marks.get(row.id);
      if (row.deleted) { if (old) { await db.executeSql('DELETE FROM marks WHERE id=? AND book_id=?',[row.id,book.id]); } continue; }
      if (old) {
        if (old.chapter!==row.chapter || old.paragraph!==row.paragraph || old.character!==row.character || old.quote!==row.quote) { await db.executeSql('UPDATE marks SET chapter=?,paragraph=?,character=?,quote=? WHERE id=? AND book_id=?',[row.chapter,row.paragraph,row.character,row.quote,row.id,book.id]); }
      } else if (projectedMarks.has(row.id) && !occupiedMarks.has(markKey(row))) {
        await db.executeSql('INSERT INTO marks(id,book_id,chapter,paragraph,character,quote) VALUES(?,?,?,?,?,?)',[row.id,book.id,row.chapter,row.paragraph,row.character,row.quote]); occupiedMarks.add(markKey(row));
      }
    }
    for (const row of merged.notes) {
      const old = notes.get(row.id);
      if (row.deleted) { if (old) { await db.executeSql('DELETE FROM notes WHERE id=? AND book_id=?',[row.id,book.id]); } continue; }
      if (old) {
        if (old.chapter!==row.chapter || old.paragraph!==row.paragraph || old.character!==row.character || old.quote!==row.quote || old.text!==row.text) { await db.executeSql('UPDATE notes SET chapter=?,paragraph=?,character=?,quote=?,text=? WHERE id=? AND book_id=?',[row.chapter,row.paragraph,row.character,row.quote,row.text,row.id,book.id]); }
      } else if (projectedNotes.has(row.id) && !occupiedNotes.has(noteKey(row))) {
        await db.executeSql('INSERT INTO notes(id,book_id,chapter,paragraph,character,quote,text) VALUES(?,?,?,?,?,?,?)',[row.id,book.id,row.chapter,row.paragraph,row.character,row.quote,row.text]); occupiedNotes.add(noteKey(row));
      }
    }
  }
  /** Existing import/rebuild store transaction owns the actual book and its
   * source. Only an exact ID/parser, real visible row, and verified chapter
   * anchors can consume the matching pending fragments. */
  static async attach(db: relationalStore.RdbStore,book: Book,newlyImported: boolean = false,completeLocalValidation: boolean = false,
    onImported?: (id: string, parserVersion: number, progress: ReadingDataProgress) => Promise<void>): Promise<void> {
    if (!readingDataBookIdValid(book.id) || !book.chapters.length) { return; }
    const allRows = await PendingReadingDataV2.bookFragments(db,book.id);
    const rows = allRows.filter((f: ReadingDataEntityFragment):boolean => {
      const prefix = JSON.stringify(book.id)+','+String(book.parserVersion);
      return f.key.includes(prefix+']') || f.key.includes(prefix+',');
    });
    if (!rows.length) { return; }
    let incoming: ReadingDataBook;
    try { const a = assembleReadingDataEntityFragments(rows); if (a.books.length!==1 || a.books[0].id!==book.id || a.books[0].parserVersion!==book.parserVersion) { return; } incoming = a.books[0]; }
    catch (_) { return; }
    if (!newlyImported && incoming.metadata && !incoming.progress && !incoming.progressReset && !incoming.marks.length && !incoming.notes.length) {
      const projected = readingDataMetadataProjection(book.title,book.author,book.format,book.importedOrder,true); projected.revision=incoming.metadata.revision;
      if (JSON.stringify(projected)!==JSON.stringify(incoming.metadata)) { return; }
      await ReadingDataRevisionJournal.acceptRemoteInStoreTransaction(db,PendingReadingDataV2.single(incoming));
      await PendingReadingDataV2.rewriteBookFragments(db,rows,new ReadingDataArchive()); return;
    }
    if (!completeLocalValidation && !await PendingReadingDataV2.anchorsValid(book,incoming)) { return; }
    const local = await PendingReadingDataV2.localBook(db,book); if (!local) { return; }
    const incomingMetadata = incoming.metadata; incoming.metadata = undefined;
    let merged: ReadingDataBook;
    try {
      const authoritative = await ReadingDataRevisionJournal.snapshotBookStore(db,book.id);
      const known = authoritative.books.find((b: ReadingDataBook):boolean => b.parserVersion===book.parserVersion);
      let baseline = PendingReadingDataV2.single(local);
      if (known) { known.metadata = undefined; baseline = mergeReadingDataArchives(baseline,PendingReadingDataV2.single(known)); }
      merged = mergeReadingDataArchives(baseline,PendingReadingDataV2.single(incoming)).books[0];
    } catch (_) { return; } // unversioned divergence remains pending, no writes
    // Only the explicitly selected, real source can lift the background budget.
    // Validate the final canonical union, not just incoming coordinates, before
    // any annotations, journal records, or pending fragments are written.
    if (completeLocalValidation) {
      const guard = (): boolean => true;
      const validated = await BookSourceAccess.validationSource(book,book.sourceRoot || '',guard);
      if (!validated || !await PendingReadingDataV2.anchorsValid(validated,merged,guard,true) ||
          !await BookSourceAccess.fingerprintCurrent(validated,guard)) { return; }
    }
    if (onImported && (incoming.progress || incoming.progressReset)) {
      let anchor = incoming.progress;
      if (incoming.progressReset && (!anchor || anchor.lastRead <= incoming.progressReset.time)) {
        anchor = new ReadingDataProgress(); anchor.lastRead = incoming.progressReset.time;
        anchor.readMs = incoming.progress?.readMs || 0;
      }
      if (anchor) { await onImported(book.id,book.parserVersion,anchor); }
    }
    const remaining = new ReadingDataArchive();
    if (incomingMetadata) {
      const current = readingDataMetadataProjection(book.title,book.author,book.format,book.importedOrder,true);
      current.revision = incomingMetadata.revision;
      if (newlyImported && incomingMetadata.format===book.format) {
        await ReadingDataRevisionJournal.observeInStoreTransaction(db,incomingMetadata.revision);
        if (incomingMetadata.title) { if(isComicFormat(book.format)&&book.title!==incomingMetadata.title){book.titleSource=BOOK_TITLE_PRESERVED;} book.title=incomingMetadata.title; }
        if (incomingMetadata.author) { if(isComicFormat(book.format)&&book.author!==incomingMetadata.author){book.authorSource=BOOK_TITLE_PRESERVED;} book.author=incomingMetadata.author; }
        if (incomingMetadata.importOrder>0) { book.importedOrder=incomingMetadata.importOrder; }
        await db.executeSql('UPDATE books SET metadata=?,imported_order=? WHERE id=? AND visible=1',[JSON.stringify(book),book.importedOrder,book.id]);
      } else if (JSON.stringify(current)!==JSON.stringify(incomingMetadata)) {
        const keep = new ReadingDataBook(); keep.id=book.id; keep.parserVersion=book.parserVersion; keep.metadata=incomingMetadata; remaining.books=[keep];
      } else { merged.metadata=incomingMetadata; }
    }
    if (merged.progress) {
      const p = merged.progress;
      await db.executeSql('UPDATE books SET chapter=?,paragraph=?,character=?,last_read=?,read_ms=?,progress_bp=? WHERE id=? AND visible=1',[p.chapter,p.paragraph,p.character,p.lastRead,p.readMs,p.progressBp,book.id]);
      book.chapter=p.chapter; book.paragraph=p.paragraph; book.character=p.character; book.lastRead=p.lastRead;
    }
    await PendingReadingDataV2.applyAnnotations(db,book,local,merged);
    const applied = new ReadingDataBook(); applied.id=book.id; applied.parserVersion=book.parserVersion; applied.metadata=merged.metadata; applied.progressReset=merged.progressReset;
    const marks = new Set<string>(incoming.marks.map((m: ReadingDataAnnotation):string => m.id)); const notes = new Set<string>(incoming.notes.map((n: ReadingDataAnnotation):string => n.id));
    applied.marks=merged.marks.filter((m: ReadingDataAnnotation):boolean => marks.has(m.id)); applied.notes=merged.notes.filter((n: ReadingDataAnnotation):boolean => notes.has(n.id));
    await ReadingDataRevisionJournal.acceptRemoteInStoreTransaction(db,PendingReadingDataV2.single(applied));
    await PendingReadingDataV2.rewriteBookFragments(db,rows,remaining);
  }
}

import { isComicFormat } from '../model/BookFormats';
import { BOOK_TITLE_PRESERVED } from '../model/BookFilenameTitle';
import { relationalStore } from '@kit.ArkData';
import { Library } from './Library';
import { BookSourceAccess } from './BookSourceAccess';
import { Book } from '../model/Books';
import { PendingReadingDataV2 } from './PendingReadingDataV2';
import { ReadingDataRevisionJournal } from './ReadingDataRevisionJournal';
import { ReadingDataArchive, ReadingDataBook, ReadingDataMetadata, ReadingDataProgress, ReadingDataAnnotation,
  READING_DATA_MAX_BOOKS, READING_DATA_MAX_ANNOTATIONS, readingDataBookIdValid, parseReadingDataArchive, ReadingDataProjectedAnnotations,
  mergeReadingDataArchives, mergeReadingDataArchiveTriple, ReadingDataLocalMergeConflicts, readingDataMetadataProjection, projectReadingDataAnnotations } from '../model/ReadingDataArchive';

class LocalDataBook {
  record: ReadingDataBook = new ReadingDataBook();
  chapterCount: number = 0;
  rawProgress: ReadingDataProgress = new ReadingDataProgress();
  source?: Book;
}
class BookMergePlan {
  incoming: ReadingDataBook = new ReadingDataBook();
  local: LocalDataBook = new LocalDataBook();
  next: ReadingDataBook = new ReadingDataBook();
  projected: ReadingDataProjectedAnnotations = new ReadingDataProjectedAnnotations();
  root?: string;
  verifiedSource?: Book;
  localImport: boolean = false;
}
export class ReadingDataBookStoreSummary {
  books: number = 0; matched: number = 0; pendingBooks: number = 0; conflicts: number = 0;
  progress: number = 0; addedMarks: number = 0; addedNotes: number = 0; updatedAnnotations: number = 0; removedAnnotations: number = 0; metadataChanges: number = 0;
}
class AnnotationAdditions {
  marks: ReadingDataAnnotation[] = []; notes: ReadingDataAnnotation[] = [];
}

/** Book-domain local projection/merge. No network or file opening. Device
 * Book JSON is never exported and no missing source is fabricated. This
 * baseline adapter refuses versioned edits/tombstones until the mutation
 * journal is integrated; non-book domains must be handled independently. */
export class ReadingDataArchiveStore {
  private static readonly bookColumns: string = 'id,metadata,visible,COALESCE(imported_order,0),chapter,paragraph,character,last_read,COALESCE(read_ms,0),COALESCE(progress_bp,0)';
  private static assertActive(guard: () => boolean): void {
    if (!guard()) { throw new Error('Reading data restore canceled'); }
  }
  private static validated(archive: ReadingDataArchive): ReadingDataArchive {
    return parseReadingDataArchive(JSON.stringify(archive));
  }
  private static bookOnly(archive: ReadingDataArchive): ReadingDataArchive {
    const clean = ReadingDataArchiveStore.validated(archive);
    if (clean.groups.length || clean.memberships.length || clean.rules.length || clean.globalRulesEnabled.length || clean.preferences.length) {
      throw new Error('Cannot claim non-book reading data restored through the book-only adapter');
    }
    return clean;
  }
  private static fromRow(rows: relationalStore.ResultSet): LocalDataBook {
    const local = new LocalDataBook(); const existing = JSON.parse(rows.getString(1)) as Book;
    const b = local.record; b.id = rows.getString(0); b.parserVersion = existing.parserVersion;
    if (!readingDataBookIdValid(b.id) || existing.id !== b.id || !Array.isArray(existing.chapters)) { throw new Error('Invalid local book identity'); }
    local.chapterCount = existing.chapters.length;
    local.source = existing; b.metadata = readingDataMetadataProjection(existing.title, existing.author || '', existing.format, rows.getLong(3), rows.getLong(2) === 1);
    const p = local.rawProgress; p.chapter = rows.getLong(4); p.paragraph = rows.getLong(5); p.character = rows.getDouble(6);
    p.lastRead = rows.getLong(7); p.readMs = rows.getLong(8); p.progressBp = rows.getLong(9);
    if (p.chapter || p.paragraph || p.character || p.lastRead || p.readMs || p.progressBp) { b.progress = p; }
    return local;
  }
  private static async annotations(transaction: relationalStore.Transaction, id: string, note: boolean): Promise<ReadingDataAnnotation[]> {
    const query = note ?
      'SELECT id,chapter,paragraph,character,quote,text FROM notes WHERE book_id=? LIMIT ?' :
      'SELECT id,chapter,paragraph,character,quote FROM marks WHERE book_id=? LIMIT ?';
    const rows = await transaction.querySql(query,[id,READING_DATA_MAX_ANNOTATIONS+1]);
    const result: ReadingDataAnnotation[] = [];
    try {
      while (rows.goToNextRow()) {
        if (result.length >= READING_DATA_MAX_ANNOTATIONS) { throw new Error('Too many reading data annotations'); }
        const a = new ReadingDataAnnotation(); a.id = rows.getString(0); a.chapter = rows.getLong(1);
        a.paragraph = rows.getLong(2); a.character = rows.getDouble(3); a.quote = rows.getString(4);
        if (note) { a.text = rows.getString(5); } result.push(a);
      }
    } finally { rows.close(); }
    return result;
  }
  // One bounded stream for each annotation type replaces the per-book
  // queries during export. The same deferred snapshot makes pagination
  // stable; JOIN excludes historical orphan rows just as the old loop did.
  private static async snapshotAnnotations(transaction: relationalStore.Transaction,
    books: Map<string,ReadingDataBook>, note: boolean, count: number): Promise<number> {
    const table = note ? 'notes' : 'marks';
    const query = 'SELECT a.book_id,a.id,a.chapter,a.paragraph,a.character,a.quote' +
      (note ? ',a.text' : '') + ' FROM '+table+' a INNER JOIN books b ON a.book_id=b.id ORDER BY a.book_id,a.id LIMIT ? OFFSET ?';
    let offset = 0;
    const pageSize = 4000;
    while (true) {
      const rows = await transaction.querySql(query,[pageSize,offset]);
      let scanned = 0;
      try {
        while (rows.goToNextRow()) {
          scanned++;
          const book = books.get(rows.getString(0));
          if (!book) { throw new Error('Invalid annotation book identity'); }
          if (++count > READING_DATA_MAX_ANNOTATIONS) { throw new Error('Too many reading data annotations'); }
          const a = new ReadingDataAnnotation(); a.id = rows.getString(1); a.chapter = rows.getLong(2);
          a.paragraph = rows.getLong(3); a.character = rows.getDouble(4); a.quote = rows.getString(5);
          if (note) { a.text = rows.getString(6); book.notes.push(a); } else { book.marks.push(a); }
        }
      } finally { rows.close(); }
      if (scanned < pageSize) { return count; }
      offset += scanned;
    }
  }
  /** Includes unread and hidden retained rows, and explicitly opted-in pending
   * V1/V2 data. Read-only RDB transaction joins prior queued reading writes. */
  static async snapshotBooks(): Promise<ReadingDataArchive> {
    await Library.totalReadingMs(); await PendingReadingDataV2.initialize(Library.db()); await ReadingDataRevisionJournal.initialize(Library.db());
    const transaction = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.DEFERRED });
    try {
      const out = new ReadingDataArchive();
      const rows = await transaction.querySql('SELECT '+ReadingDataArchiveStore.bookColumns+' FROM books LIMIT ?', [READING_DATA_MAX_BOOKS+1]);
      const books: LocalDataBook[] = [];
      try {
        while (rows.goToNextRow()) {
          if (books.length >= READING_DATA_MAX_BOOKS) { throw new Error('Too many reading data books'); }
          books.push(ReadingDataArchiveStore.fromRow(rows));
        }
      } finally { rows.close(); }
      const byId = new Map<string,ReadingDataBook>();
      for (const local of books) { byId.set(local.record.id,local.record); out.books.push(local.record); }
      const count = await ReadingDataArchiveStore.snapshotAnnotations(transaction,byId,false,0);
      await ReadingDataArchiveStore.snapshotAnnotations(transaction,byId,true,count);
      const known = await ReadingDataRevisionJournal.snapshot(transaction); const bookJournal = new ReadingDataArchive(); bookJournal.books = known.books;
      const complete = mergeReadingDataArchives(mergeReadingDataArchives(ReadingDataArchiveStore.validated(out),bookJournal),await PendingReadingDataV2.snapshot(transaction));
      await transaction.commit(); return complete;
    } catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }

  private static async find(transaction: relationalStore.Transaction,id: string): Promise<LocalDataBook | undefined> {
    const rows = await transaction.querySql('SELECT '+ReadingDataArchiveStore.bookColumns+' FROM books WHERE id=? AND visible=1',[id]);
    try { return rows.goToFirstRow() ? ReadingDataArchiveStore.fromRow(rows) : undefined; }
    finally { rows.close(); }
  }

  private static single(book: ReadingDataBook): ReadingDataArchive {
    const out = new ReadingDataArchive(); out.books = [book]; return out;
  }
  private static annotationEqual(a: ReadingDataAnnotation,b: ReadingDataAnnotation): boolean {
    return a.chapter === b.chapter && a.paragraph === b.paragraph && a.character === b.character && a.quote === b.quote && a.text === b.text;
  }
  private static async applyAnnotations(transaction: relationalStore.Transaction, bookId: string, current: ReadingDataAnnotation[],
    desired: ReadingDataAnnotation[], note: boolean, summary: ReadingDataBookStoreSummary, write: boolean, guard: () => boolean): Promise<void> {
    const old = new Map<string,ReadingDataAnnotation>(); current.forEach((a: ReadingDataAnnotation): void => { old.set(a.id,a); });
    const keep = new Set<string>(); desired.forEach((a: ReadingDataAnnotation): void => { keep.add(a.id); });
    // This is the projection of an already validated canonical union. Deleting a
    // duplicate display row does not discard its canonical identity or revision.
    for (const a of current) {
      if (!keep.has(a.id)) {
        summary.removedAnnotations++;
        if (write) { ReadingDataArchiveStore.assertActive(guard);
          await transaction.execute(note ? 'DELETE FROM notes WHERE id=? AND book_id=?' : 'DELETE FROM marks WHERE id=? AND book_id=?',[a.id,bookId]); }
      }
    }
    for (const a of desired) {
      const previous = old.get(a.id);
      if (!previous) {
        if (note) { summary.addedNotes++; } else { summary.addedMarks++; }
        if (write) { ReadingDataArchiveStore.assertActive(guard);
          if (note) { await transaction.execute('INSERT INTO notes(id,book_id,chapter,paragraph,character,quote,text) VALUES(?,?,?,?,?,?,?)',[a.id,bookId,a.chapter,a.paragraph,a.character,a.quote,a.text]); }
          else { await transaction.execute('INSERT INTO marks(id,book_id,chapter,paragraph,character,quote) VALUES(?,?,?,?,?,?)',[a.id,bookId,a.chapter,a.paragraph,a.character,a.quote]); }
        }
      } else if (!ReadingDataArchiveStore.annotationEqual(previous,a)) {
        summary.updatedAnnotations++;
        if (write) { ReadingDataArchiveStore.assertActive(guard);
          if (note) { await transaction.execute('UPDATE notes SET chapter=?,paragraph=?,character=?,quote=?,text=? WHERE id=? AND book_id=?',[a.chapter,a.paragraph,a.character,a.quote,a.text,a.id,bookId]); }
          else { await transaction.execute('UPDATE marks SET chapter=?,paragraph=?,character=?,quote=? WHERE id=? AND book_id=?',[a.chapter,a.paragraph,a.character,a.quote,a.id,bookId]); }
        }
      }
    }
  }
  private static progressChanged(a: ReadingDataProgress,b: ReadingDataProgress): boolean {
    return a.chapter !== b.chapter || a.paragraph !== b.paragraph || a.character !== b.character ||
      a.lastRead !== b.lastRead || a.readMs !== b.readMs || a.progressBp !== b.progressBp;
  }

  private static async mergeDuration(transaction: relationalStore.Transaction, local: LocalDataBook, incoming: ReadingDataBook,
    summary: ReadingDataBookStoreSummary, write: boolean, guard: () => boolean): Promise<void> {
    const duration = incoming.progress?.readMs ?? 0;
    if (local.record.parserVersion !== incoming.parserVersion) { return; }
    if (write && duration > 0) { ReadingDataArchiveStore.assertActive(guard); await Library.accountReadingImported(transaction,incoming.id,incoming.parserVersion,duration); }
    if (duration <= local.rawProgress.readMs) { return; }
    ReadingDataArchiveStore.assertActive(guard);
    if (write) {
      await transaction.execute('UPDATE books SET read_ms=? WHERE id=? AND visible=1', [duration,incoming.id]);
      ReadingDataArchiveStore.assertActive(guard);
    }
    summary.progress++;
  }

  private static hasLiveAnchors(book: ReadingDataBook): boolean {
    return book.progress !== undefined || book.marks.some((a: ReadingDataAnnotation): boolean => !a.deleted) ||
      book.notes.some((a: ReadingDataAnnotation): boolean => !a.deleted);
  }
  private static async validationRoot(transaction: relationalStore.Transaction, book: Book, guard: () => boolean): Promise<string | undefined> {
    if (book.sourceRoot) { return book.sourceRoot; }
    const rows = await transaction.querySql('SELECT root_uri FROM folder_books WHERE book_id=? ORDER BY root_uri LIMIT 2',[book.id]);
    try {
      ReadingDataArchiveStore.assertActive(guard);
      if (!rows.goToFirstRow()) { return ''; }
      const root = rows.getString(0);
      // Do not guess which legacy folder supplied an absolute path.
      if (rows.goToNextRow()) { return undefined; }
      return root;
    } finally { rows.close(); }
  }
  // Source reads alone are parallelizable: each TaskPool job gets its own
  // book snapshot; never pass a native transaction or shared mutable DB
  // cursor to worker threads. Final writes retain the original serial order.
  private static async validatePlan(plan: BookMergePlan,guard: () => boolean,
    completeLocalValidation: boolean): Promise<boolean> {
    ReadingDataArchiveStore.assertActive(guard);
    const source = plan.local.source;
    if (!source) { return false; }
    if (!ReadingDataArchiveStore.hasLiveAnchors(plan.next)) { return true; }
    const validatedSource = plan.root === undefined ? undefined : await BookSourceAccess.validationSource(source,plan.root,guard);
    ReadingDataArchiveStore.assertActive(guard);
    const ok = validatedSource !== undefined && await PendingReadingDataV2.anchorsValid(validatedSource,plan.next,guard,completeLocalValidation) &&
      await BookSourceAccess.fingerprintCurrent(validatedSource,guard);
    if (ok) { plan.verifiedSource = validatedSource; }
    return ok;
  }
  private static async applyPlan(transaction: relationalStore.Transaction,plan: BookMergePlan,
    anchorsOkay: boolean, pending: ReadingDataArchive,summary: ReadingDataBookStoreSummary,write: boolean,
    guard: () => boolean): Promise<void> {
    const incoming=plan.incoming, local=plan.local, next=plan.next, projected=plan.projected, source=local.source;
    if (!anchorsOkay || !guard()) {
      await ReadingDataArchiveStore.mergeDuration(transaction,local,incoming,summary,write,guard);
      ReadingDataArchiveStore.assertActive(guard); pending.books.push(plan.localImport ? next : incoming); summary.pendingBooks++; summary.matched--; return;
    }
    if (next.metadata && source && next.metadata.format === source.format && next.metadata.visible &&
        (next.metadata.title !== source.title || next.metadata.author !== (source.author || '') ||
        next.metadata.importOrder !== local.record.metadata?.importOrder)) {
      summary.metadataChanges++;
      if (write) {
        ReadingDataArchiveStore.assertActive(guard);
        if(isComicFormat(source.format)){
          if(source.title!==next.metadata.title){source.titleSource=BOOK_TITLE_PRESERVED;}
          if((source.author||'')!==next.metadata.author){source.authorSource=BOOK_TITLE_PRESERVED;}
        }
        source.title = next.metadata.title; source.author = next.metadata.author;
        await transaction.execute('UPDATE books SET metadata=?,imported_order=? WHERE id=? AND visible=1',[JSON.stringify(source),next.metadata.importOrder,incoming.id]);
      }
    }
    if (next.progress && ReadingDataArchiveStore.progressChanged(local.rawProgress,next.progress)) {
      summary.progress++;
      if (write) { ReadingDataArchiveStore.assertActive(guard);
        await transaction.execute('UPDATE books SET chapter=?,paragraph=?,character=?,last_read=?,read_ms=?,progress_bp=? WHERE id=? AND visible=1',
          [next.progress.chapter,next.progress.paragraph,next.progress.character,next.progress.lastRead,next.progress.readMs,next.progress.progressBp,incoming.id]); }
    }
    // Only the imported anchor, not a merged global books position that may
    // belong to another account, is admitted into the current account ledger.
    if (write && (incoming.progress || incoming.progressReset)) {
      ReadingDataArchiveStore.assertActive(guard);
      let anchor = incoming.progress;
      if (incoming.progressReset && (!anchor || anchor.lastRead <= incoming.progressReset.time)) {
        anchor = new ReadingDataProgress(); anchor.lastRead = incoming.progressReset.time;
      }
      if (plan.localImport) {
        // Do not transfer the conflicting same-time position/reset to an account
        // ledger after the local merge has explicitly retained the local anchor.
        if (incoming.progressReset && JSON.stringify(incoming.progressReset) !== JSON.stringify(next.progressReset)) { anchor = undefined; }
        if (anchor && next.progress && anchor.lastRead === next.progress.lastRead &&
            (anchor.chapter !== next.progress.chapter || anchor.paragraph !== next.progress.paragraph ||
              anchor.character !== next.progress.character || anchor.progressBp !== next.progress.progressBp)) { anchor = undefined; }
      }
      await Library.accountReadingImported(transaction,incoming.id,incoming.parserVersion,incoming.progress?.readMs || 0,anchor);
    }
    await ReadingDataArchiveStore.applyAnnotations(transaction,incoming.id,local.record.marks,projected.marks,false,summary,write,guard);
    await ReadingDataArchiveStore.applyAnnotations(transaction,incoming.id,local.record.notes,projected.notes,true,summary,write,guard);
    if (write) {
      ReadingDataArchiveStore.assertActive(guard);
      // Journal keeps all canonical aliases/tombstones, including identities
      // omitted from physical display; never physically deletes source files.
      await ReadingDataRevisionJournal.acceptRemote(transaction,ReadingDataArchiveStore.single(next));
    }
  }
  private static async validateBatch(transaction: relationalStore.Transaction,plans: BookMergePlan[],
    pending: ReadingDataArchive,summary: ReadingDataBookStoreSummary,guard: () => boolean,
    completeLocalValidation: boolean,write: boolean): Promise<void> {
    // A failed/canceled worker is drained along with the other worker before
    // the transaction is closed. Any unexpected rejection remains a failure.
    const results = await Promise.allSettled(plans.map((p: BookMergePlan): Promise<boolean> =>
      ReadingDataArchiveStore.validatePlan(p,guard,completeLocalValidation)));
    ReadingDataArchiveStore.assertActive(guard);
    for (let i=0;i<results.length;i++) {
      const result=results[i];
      if (result.status!=='fulfilled') { throw new Error('Reading data source validation failed'); }
      const plan=plans[i];
      // A sibling read may have taken time; recheck the original fingerprint
      // immediately before applying, without trusting a prior preview result.
      const ok=result.value&&(!write||!plan.verifiedSource||
        await BookSourceAccess.fingerprintCurrent(plan.verifiedSource,guard));
      ReadingDataArchiveStore.assertActive(guard);
      await ReadingDataArchiveStore.applyPlan(transaction,plan,ok,pending,summary,write,guard);
    }
  }
  private static async mergeBooks(transaction: relationalStore.Transaction, clean: ReadingDataArchive, write: boolean,
    guard: () => boolean, completeLocalValidation: boolean = false,localImport: boolean = false): Promise<ReadingDataBookStoreSummary> {
    const summary = new ReadingDataBookStoreSummary(); summary.books = clean.books.length;
    const conflicts = localImport ? new ReadingDataLocalMergeConflicts() : undefined;
    const pending = new ReadingDataArchive();
    const plans: BookMergePlan[] = [];
    for (const incoming of clean.books) {
      ReadingDataArchiveStore.assertActive(guard);
      const local = await ReadingDataArchiveStore.find(transaction,incoming.id);
      ReadingDataArchiveStore.assertActive(guard);
      if (!local || local.record.parserVersion !== incoming.parserVersion || !local.chapterCount ||
          (!localImport && ((incoming.progress !== undefined && incoming.progress.chapter >= local.chapterCount) ||
          incoming.marks.some((a: ReadingDataAnnotation): boolean => !a.deleted && a.chapter >= local.chapterCount) ||
          incoming.notes.some((a: ReadingDataAnnotation): boolean => !a.deleted && a.chapter >= local.chapterCount)))) {
        if (local) { await ReadingDataArchiveStore.mergeDuration(transaction,local,incoming,summary,write,guard); }
        pending.books.push(incoming); summary.pendingBooks++; continue;
      }
      summary.matched++;
      local.record.marks = await ReadingDataArchiveStore.annotations(transaction,incoming.id,false);
      local.record.notes = await ReadingDataArchiveStore.annotations(transaction,incoming.id,true);
      const known = await ReadingDataRevisionJournal.snapshotBook(transaction,incoming.id);
      const merged = mergeReadingDataArchiveTriple(ReadingDataArchiveStore.single(local.record),known,ReadingDataArchiveStore.single(incoming),conflicts);
      const next = merged.books.find((book: ReadingDataBook): boolean => book.id === incoming.id && book.parserVersion === incoming.parserVersion);
      if (!next) { throw new Error('Missing merged book'); }
      // Revalidate final projected anchors, including journal aliases.
      const projected = projectReadingDataAnnotations(next);
      if (projected.marks.some((a: ReadingDataAnnotation): boolean => a.chapter >= local.chapterCount) ||
          projected.notes.some((a: ReadingDataAnnotation): boolean => a.chapter >= local.chapterCount)) {
        await ReadingDataArchiveStore.mergeDuration(transaction,local,incoming,summary,write,guard);
        pending.books.push(localImport ? next : incoming); summary.pendingBooks++; summary.matched--; continue;
      }
      const plan=new BookMergePlan();plan.incoming=incoming;plan.local=local;plan.next=next;plan.projected=projected;plan.localImport=localImport;
      if (local.source && ReadingDataArchiveStore.hasLiveAnchors(next)) {
        plan.root=await ReadingDataArchiveStore.validationRoot(transaction,local.source,guard);
        ReadingDataArchiveStore.assertActive(guard);
      }
      // Both preview and fresh IMMEDIATE restore use a bounded pair of
      // independent read-only source jobs. Keep all journal/account/row writes
      // on the owner transaction, serial, with no preview result reused.
      plans.push(plan);
      if (plans.length>=2) {
        await ReadingDataArchiveStore.validateBatch(transaction,plans,pending,summary,guard,completeLocalValidation,write);
        plans.length=0;
      }
    }
    if (plans.length) { await ReadingDataArchiveStore.validateBatch(transaction,plans,pending,summary,guard,completeLocalValidation,write); }
    if (pending.books.length) {
      // Preview also proves pending archive compatibility, without writing.
      if (conflicts) { await PendingReadingDataV2.stage(transaction,pending,conflicts,write); }
      else {
        mergeReadingDataArchives(await PendingReadingDataV2.snapshot(transaction),pending);
        ReadingDataArchiveStore.assertActive(guard);
        if (write) { await PendingReadingDataV2.stage(transaction,pending); }
      }
    }
    if (conflicts) { summary.conflicts = conflicts.conflicts; }
    ReadingDataArchiveStore.assertActive(guard); return summary;
  }

  static async previewBooks(archive: ReadingDataArchive, guard: () => boolean = (): boolean => true, completeLocalValidation: boolean = false,localImport: boolean = false): Promise<ReadingDataBookStoreSummary> {
    const clean = ReadingDataArchiveStore.bookOnly(archive); ReadingDataArchiveStore.assertActive(guard);
    await PendingReadingDataV2.initialize(Library.db()); await ReadingDataRevisionJournal.initialize(Library.db());
    const transaction = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.DEFERRED });
    try { const result = await ReadingDataArchiveStore.mergeBooks(transaction,clean,false,guard,completeLocalValidation,localImport); ReadingDataArchiveStore.assertActive(guard); await transaction.commit(); return result; }
    catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  static async restoreBooks(archive: ReadingDataArchive, guard: () => boolean = (): boolean => true, completeLocalValidation: boolean = false,localImport: boolean = false): Promise<ReadingDataBookStoreSummary> {
    const clean = ReadingDataArchiveStore.bookOnly(archive); ReadingDataArchiveStore.assertActive(guard);
    await Library.totalReadingMs(); ReadingDataArchiveStore.assertActive(guard);
    await PendingReadingDataV2.initialize(Library.db()); await ReadingDataRevisionJournal.initialize(Library.db());
    const transaction = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try { const result = await ReadingDataArchiveStore.mergeBooks(transaction,clean,true,guard,completeLocalValidation,localImport); ReadingDataArchiveStore.assertActive(guard); await transaction.commit(); return result; }
    catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
}

import { util } from '@kit.ArkTS';
import { Library } from './Library';
import { BookTasks } from './BookTasks';
import { Book } from '../model/Books';
import { ReadingDataRevisionJournal } from './ReadingDataRevisionJournal';
import { ListeningDataV3Archive, ListeningDataV3Record, ListeningDataV3Event, ListeningDataV3Anchor,
  parseListeningDataV3, canonicalListeningDataV3, mergeListeningDataV3, mergeLocalListeningDataV3, migrateLegacyListeningRecord,
  advanceListeningDataV3, clearListeningDataV3, projectListeningDataV3 } from '../model/ListeningDataV3';

export const LISTENING_DATA_V3_KEY: string = 'latestListeningDataV3';
class ListeningDataV3State {
  raw: string = ''; archive: ListeningDataV3Archive = new ListeningDataV3Archive();
}
export class ListeningDataV3Preview {
  conflicts: number = 0; changed: boolean = false; pending: boolean = false; anchorAvailable: boolean = false;
}
export class ListeningDataV3RestoreResult extends ListeningDataV3Preview {}
class ListeningDataV3Probe {
  book?: Book; pending: boolean = false; anchorAvailable: boolean = false;
}

/** Local single-slot persistence and separately portable V3 extension. All
 * writes, real audible intervals, snapshots, restores and clears share the
 * same sequence. No playback operations, provider or network credentials. */
export class ListeningDataV3Store {
  private static queue: Promise<void> = Promise.resolve();
  private static idleCheck?: () => boolean;
  /** Called once by Speech; an unbound guard fails closed for backup/restore. */
  static bindIdleGuard(check: () => boolean): boolean {
    if (!ListeningDataV3Store.idleCheck) { ListeningDataV3Store.idleCheck = check; }
    return true;
  }
  private static idle(): boolean { return !!ListeningDataV3Store.idleCheck && ListeningDataV3Store.idleCheck(); }
  private static guarded(guard: () => boolean): () => boolean { return (): boolean => guard() && ListeningDataV3Store.idle(); }
  private static assertActive(guard: () => boolean): void { if (!guard()) { throw new Error('Listening data operation canceled'); } }
  private static enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const task = ListeningDataV3Store.queue.then(operation);
    ListeningDataV3Store.queue = task.then((): void => {}).catch((): void => {});
    return task;
  }
  private static async read(): Promise<ListeningDataV3State> {
    const state = new ListeningDataV3State();
    state.raw = await Library.readSettingsPreference(LISTENING_DATA_V3_KEY,'');
    // A persisted canonical V3 envelope (including tombstone or empty slot)
    // is authoritative. Never resurrect the legacy preference after a V3 write.
    state.archive = state.raw ? parseListeningDataV3(state.raw) :
      migrateLegacyListeningRecord(await Library.readSettingsPreference('listenRecord',''));
    return state;
  }
  private static async persist(state: ListeningDataV3State, next: ListeningDataV3Archive, guard: () => boolean): Promise<void> {
    ListeningDataV3Store.assertActive(guard);
    // The Library method checks compare-and-swap and cancellation inside its
    // shared preferences queue, including rollback after interrupted flush.
    await Library.saveListeningDataV3(canonicalListeningDataV3(next),state.raw,guard);
  }
  static record(event: ListeningDataV3Event): Promise<void> {
    // Copy outside the queue; Speech may already be switching book/session.
    const copy = JSON.parse(JSON.stringify(event)) as ListeningDataV3Event;
    return ListeningDataV3Store.enqueue(async (): Promise<void> => {
      let state: ListeningDataV3State;
      try { state = await ListeningDataV3Store.read(); }
      catch (_){
        const raw = await Library.readSettingsPreference(LISTENING_DATA_V3_KEY,'');
        if (raw) { throw new Error('Invalid existing listening data'); }
        // A corrupt pre-V3 slot cannot block a real new audible interval. Keep
        // the original legacy preference untouched; actual V3 event supersedes.
        state = new ListeningDataV3State();
      }
      if (state.archive.latest && state.archive.latest.revision.counter > 0) {
        await ReadingDataRevisionJournal.observeRevision(Library.db(),state.archive.latest.revision);
      }
      const revision = await ReadingDataRevisionJournal.reserveRevision(Library.db());
      const next = advanceListeningDataV3(state.archive,copy,revision,util.generateRandomUUID(true).toLowerCase());
      await ListeningDataV3Store.persist(state,next,(): boolean => true);
    });
  }
  private static async actualAnchor(book: Book, a: ListeningDataV3Anchor, guard: () => boolean): Promise<boolean> {
    ListeningDataV3Store.assertActive(guard);
    if (!Number.isInteger(a.chapter) || a.chapter < 0 || a.chapter >= book.chapters.length) { return false; }
    let paragraphs: string[];
    try { paragraphs = await BookTasks.chapter(book,a.chapter); } catch (_) { return false; }
    ListeningDataV3Store.assertActive(guard);
    if (!paragraphs.length || a.paragraph >= paragraphs.length) { return false; }
    const text = paragraphs[a.paragraph];
    if (a.character > text.length) { return false; }
    // A UTF-16 offset cannot split a surrogate pair. Do not accept an invented
    // code-point offset from a different representation/parser.
    if (a.character > 0 && a.character < text.length) {
      const left = text.charCodeAt(a.character-1); const right = text.charCodeAt(a.character);
      if (left >= 0xd800 && left <= 0xdbff && right >= 0xdc00 && right <= 0xdfff) { return false; }
    }
    return true;
  }
  private static async probe(value: ListeningDataV3Archive, guard: () => boolean, verifyAnchor: boolean = true): Promise<ListeningDataV3Probe> {
    const result = new ListeningDataV3Probe(); const row = value.latest;
    ListeningDataV3Store.assertActive(guard);
    if (!row || row.deleted) { return result; }
    const book = await Library.find(row.bookId,true);
    ListeningDataV3Store.assertActive(guard);
    if (!book || book.id !== row.bookId || (row.parserVersion !== undefined && book.parserVersion !== row.parserVersion)) {
      result.pending = true; return result;
    }
    result.book = book;
    if (!row.anchor || !verifyAnchor) { return result; }
    const valid = await ListeningDataV3Store.actualAnchor(book,row.anchor,guard);
    ListeningDataV3Store.assertActive(guard);
    // Source can change while the chapter was read; do not attach against a
    // later file or parser even if the chapter number still looks plausible.
    const current = await Library.find(row.bookId,true);
    ListeningDataV3Store.assertActive(guard);
    if (!current || current.id !== book.id || current.parserVersion !== book.parserVersion ||
        current.uri !== book.uri || current.fingerprint !== book.fingerprint) { result.book = undefined; result.pending = true; return result; }
    result.anchorAvailable = valid; result.pending = !valid; return result;
  }
  static snapshot(guard: () => boolean = (): boolean => true): Promise<ListeningDataV3Archive> {
    const current = ListeningDataV3Store.guarded(guard);
    return ListeningDataV3Store.enqueue(async (): Promise<ListeningDataV3Archive> => {
      ListeningDataV3Store.assertActive(current); const state = await ListeningDataV3Store.read();
      ListeningDataV3Store.assertActive(current); return state.archive;
    });
  }
  /** Export-only projection at the caller's captured cutoff. The existing
   * latest slot merge selects an entire winning revision, never adds two
   * totals. Reserve a unique revision but do not persist the projected interval:
   * the next ordinary flush still records the whole real audible interval. */
  static snapshotLocal(guard: () => boolean, event?: ListeningDataV3Event): Promise<ListeningDataV3Archive> {
    const copy = event ? JSON.parse(JSON.stringify(event)) as ListeningDataV3Event : undefined;
    return ListeningDataV3Store.enqueue(async (): Promise<ListeningDataV3Archive> => {
      ListeningDataV3Store.assertActive(guard);
      const state = await ListeningDataV3Store.read();
      ListeningDataV3Store.assertActive(guard);
      if (!copy) { return state.archive; }
      if (state.archive.latest && state.archive.latest.revision.counter > 0) {
        await ReadingDataRevisionJournal.observeRevision(Library.db(),state.archive.latest.revision);
        ListeningDataV3Store.assertActive(guard);
      }
      const revision = await ReadingDataRevisionJournal.reserveRevision(Library.db());
      ListeningDataV3Store.assertActive(guard);
      return advanceListeningDataV3(state.archive,copy,revision,util.generateRandomUUID(true).toLowerCase());
    });
  }
  static preview(archive: ListeningDataV3Archive, guard: () => boolean, explicitLocal: boolean = false): Promise<ListeningDataV3Preview> {
    const incoming = parseListeningDataV3(JSON.stringify(archive)); const current = ListeningDataV3Store.guarded(guard);
    return ListeningDataV3Store.enqueue(async (): Promise<ListeningDataV3Preview> => {
      ListeningDataV3Store.assertActive(current); const state = await ListeningDataV3Store.read();
      const local=explicitLocal?mergeLocalListeningDataV3(state.archive,incoming):undefined;
      const next = local?local.archive:mergeListeningDataV3(state.archive,incoming); const probe = await ListeningDataV3Store.probe(next,current);
      ListeningDataV3Store.assertActive(current);
      const result = new ListeningDataV3Preview(); result.changed = canonicalListeningDataV3(state.archive) !== canonicalListeningDataV3(next);
      result.conflicts=local?.conflicts||0; result.pending = probe.pending; result.anchorAvailable = probe.anchorAvailable; return result;
    });
  }
  static restore(archive: ListeningDataV3Archive, guard: () => boolean, explicitLocal: boolean = false): Promise<ListeningDataV3RestoreResult> {
    const incoming = parseListeningDataV3(JSON.stringify(archive)); const current = ListeningDataV3Store.guarded(guard);
    return ListeningDataV3Store.enqueue(async (): Promise<ListeningDataV3RestoreResult> => {
      ListeningDataV3Store.assertActive(current); const state = await ListeningDataV3Store.read();
      const local=explicitLocal?mergeLocalListeningDataV3(state.archive,incoming):undefined;
      const next = local?local.archive:mergeListeningDataV3(state.archive,incoming); const probe = await ListeningDataV3Store.probe(next,current);
      const result = new ListeningDataV3RestoreResult(); result.changed = canonicalListeningDataV3(state.archive) !== canonicalListeningDataV3(next);
      result.conflicts=local?.conflicts||0; result.pending = probe.pending; result.anchorAvailable = probe.anchorAvailable;
      if (result.changed) {
        ListeningDataV3Store.assertActive(current);
        if (next.latest?.revision.counter) { await ReadingDataRevisionJournal.observeRevision(Library.db(),next.latest.revision); }
        ListeningDataV3Store.assertActive(current);
        // Pending latest is the canonical same global slot, not a second
        // contradictory per-book history. No fake books or autoplay.
        await ListeningDataV3Store.persist(state,next,current);
      } else { ListeningDataV3Store.assertActive(current); }
      return result;
    });
  }
  static previewLocal(archive: ListeningDataV3Archive, guard: () => boolean): Promise<ListeningDataV3Preview> {
    return ListeningDataV3Store.preview(archive,guard,true);
  }
  static restoreLocal(archive: ListeningDataV3Archive, guard: () => boolean): Promise<ListeningDataV3RestoreResult> {
    return ListeningDataV3Store.restore(archive,guard,true);
  }
  /** Only an explicitly confirmed future independent clear calls this.
   * The existing delete-reading-progress checkbox does not clear listening. */
  static clear(guard: () => boolean): Promise<void> {
    const current = ListeningDataV3Store.guarded(guard);
    return ListeningDataV3Store.enqueue(async (): Promise<void> => {
      ListeningDataV3Store.assertActive(current); const state = await ListeningDataV3Store.read();
      if (!state.archive.latest || state.archive.latest.deleted) { return; }
      if (state.archive.latest.revision.counter) { await ReadingDataRevisionJournal.observeRevision(Library.db(),state.archive.latest.revision); }
      const revision = await ReadingDataRevisionJournal.reserveRevision(Library.db());
      await ListeningDataV3Store.persist(state,clearListeningDataV3(revision),current);
    });
  }
  /** Only a still-current hidden identity is eligible. Read and compare in
   * the same listening queue; the ordinary global latest slot is never
   * cleared merely because another hidden book exists. */
  static clearOrphan(eligible: (id:string)=>Promise<boolean>, guard: ()=>boolean): Promise<boolean> {
    const current=ListeningDataV3Store.guarded(guard);
    return ListeningDataV3Store.enqueue(async ():Promise<boolean> => {
      ListeningDataV3Store.assertActive(current);const state=await ListeningDataV3Store.read();const row=state.archive.latest;
      if(!row||row.deleted||!(await eligible(row.bookId))){return false;}
      ListeningDataV3Store.assertActive(current);
      if(row.revision.counter){await ReadingDataRevisionJournal.observeRevision(Library.db(),row.revision);}
      const revision=await ReadingDataRevisionJournal.reserveRevision(Library.db(),row.lastAt);
      ListeningDataV3Store.assertActive(current);if(!(await eligible(row.bookId))){return false;}
      await ListeningDataV3Store.persist(state,clearListeningDataV3(revision),current);return true;
    });
  }
  /** Reader status display: no mutations. Real-source availability is checked
   * whenever queried, so a later import automatically projects retained data. */
  static recordForBook(bookId: string): Promise<ListeningDataV3Record | undefined> {
    return ListeningDataV3Store.enqueue(async (): Promise<ListeningDataV3Record | undefined> => {
      const state = await ListeningDataV3Store.read();
      if (state.archive.latest?.bookId !== bookId) { return undefined; }
      const probe = await ListeningDataV3Store.probe(state.archive,(): boolean => true,ListeningDataV3Store.idle());
      if (!probe.book) { return undefined; }
      return projectListeningDataV3(state.archive,bookId,probe.book.parserVersion,probe.anchorAvailable);
    });
  }
}

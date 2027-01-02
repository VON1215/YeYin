import { ReadingDataDomainLocalResult } from '../model/ReadingDataValidationTypes';
import { bookFormatFromName, fixedPageFormat, isComicFormat, isMobiFormat, equivalentBookFormat, COMIC_PARSER_VERSION, FIXED_PDF_PARSER_VERSION } from '../model/BookFormats';
import { bookTitleFromName, filenameFromUriFallback, cleanWorkTitle, legacyTitleChoice, BOOK_TITLE_FILENAME, BOOK_TITLE_MANUAL, BOOK_TITLE_PRESERVED, comicMetadataCorrection, ComicMetadataCorrection, comicFilenameMetadata, selectWorkTitle, movedFilenameTitle } from '../model/BookFilenameTitle';
import { common } from '@kit.AbilityKit';
import { relationalStore, preferences } from '@kit.ArkData';
import { fileShare, fileUri, fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { Book, Chapter, BookAnchor, Mark, Note, ReadingStyle, PARSER_VERSION, EPUB_PARSER_VERSION } from '../model/Books';
import { ReadingRecord } from '../model/ReadingRecord';
import { RecentReadFeed } from './RecentReadFeed';
import { readingSessionGate } from './ReadingSessionGate';
import { READER_EDGE_DEFAULT_MARGIN, READER_EDGE_LAYOUT_REVISION, resolveReaderEdgePreferences } from '../model/ReaderEdgeLayout';
import { READER_BOTTOM_ALIGN_REVISION, resolveReaderBottomAlignPreference } from '../model/ReaderBottomAlign';
import { EPUB_TOC_VERSION, EPUB_TOC_LAYOUT_VERSION } from '../model/EpubToc';
import { MOBI_PARSER_VERSION, MOBI_TOC_VERSION } from '../model/MobiBookModel';
import { mobiChapterPath } from '../model/MobiReadingRoute';
import { BookTasks } from './BookTasks';
import { BookSourceAccess } from './BookSourceAccess';
import { PendingReadingBackup } from './PendingReadingBackup';
import { PendingReadingDataV2 } from './PendingReadingDataV2';
import { AccountReadingLocalStore } from './AccountReadingLocalStore';
import { AccountReadingBookTime, AccountReadingLocalSnapshot, AccountReadingSettlement } from '../model/AccountReadingSync';
import { ProgressSyncRecord, progressSyncIdValid, validateProgressSyncRecord } from '../model/ProgressSync';
import { ReadingDataRevisionJournal } from './ReadingDataRevisionJournal';
import { ORPHAN_HISTORY_CANDIDATE_SQL, ORPHAN_HISTORY_PROTECTION_SQL, ORPHAN_HISTORY_MAX_IDS } from '../model/OrphanReadingHistory';
import { ReadingDataPreference, READING_DATA_PREFERENCE_KEYS, parseReadingDataArchive } from '../model/ReadingDataArchive';
import { READING_DATA_PREFERENCES_JOURNAL, localPortablePreference, portablePreferenceDefault, storedPortablePreference,
  preferenceBaseline, preferenceRow, preferenceUpdates, localPreferenceUpdates, parsePreferenceJournal, replacePreferenceRow } from '../model/ReadingDataPreferences';
import { ReadingDataArchive, ReadingDataBook, ReadingDataMetadata, ReadingDataAnnotation, ReadingDataProgress, ReadingDataRevision, readingDataBookIdValid, readingDataBoundedText, readingDataMetadataProjection } from '../model/ReadingDataArchive';
import { txtAuthorNeedsScan, TXT_AUTHOR_VERSION, epubAuthorNeedsScan, EPUB_AUTHOR_VERSION } from './TxtMetadata';
import { folderDisplayTitle, folderTitleKey } from './ShelfFolders';
import { ShelfRevision,ShelfRevisionStamp } from './ShelfRevision';
import { resolveImportOrder } from './ShelfSort';
import { ComicBookOrderEntry, sameFixedBookKind } from '../model/ComicContinuous';
import { BookGroup, groupBookIds } from './BookGroups';
import { parseOrganizationJournal } from './ReadingDataOrganizationModel';
import { importMayReuseIndex,ShelfImportControl,importMetadataFits,ShelfImportHashHint,importHashHintMatches, ShelfImportBook, ShelfReimportCandidate, ShelfReimportMetadata, REIMPORT_BATCH_SIZE, persistImportSelections } from './ShelfImport';

import { BackupPortableSettings, parseBackupPortableSettings } from '../model/ReadingBackup';
import { normalizePageMotion } from '../model/PageTurn';
import { normalizeScreenTimeout } from '../model/ScreenTimeout';
import { normalizeShelfMode } from './ShelfModes';

class PortablePreferenceWrite {
  key: string; value: preferences.ValueType;
  constructor(key: string, value: preferences.ValueType) { this.key = key; this.value = value; }
}
class PortablePreferencePrevious {
  key: string; had: boolean; value: preferences.ValueType;
  constructor(key: string, had: boolean, value: preferences.ValueType) { this.key = key; this.had = had; this.value = value; }
}
class AccountReadingSession {
  scope: string;
  totalMs: number = 0;
  lastSyncAt: number = 0;
  identity: () => boolean;
  constructor(scope: string, identity: () => boolean) { this.scope = scope; this.identity = identity; }
}
class RestoredAccountPosition {
  scope: string;
  record: ProgressSyncRecord;
  shadowOnly: boolean = true;
  ownerEpoch: number;
  constructor(scope: string, record: ProgressSyncRecord, ownerEpoch: number = 0) { this.scope = scope; this.record = record; this.ownerEpoch = ownerEpoch; }
}
export class Library {
  private static store: relationalStore.RdbStore | undefined;
  private static pref: preferences.Preferences | undefined;
  private static progressQueue: Promise<void> = Promise.resolve();
  private static orphanHistoryRunning: boolean = false;
  private static bookAccessInFlight: number = 0;
  private static accountReading?: AccountReadingSession;
  private static accountReadingGeneration: number = 0;
  private static accountReadingOwnerEpoch: number = 0;
  private static accountReadingRestore?: () => Promise<void>;
  private static restoredAccountPositions: WeakMap<Book, RestoredAccountPosition> = new WeakMap<Book, RestoredAccountPosition>();
  private static portableResetTimes: Map<string,number> = new Map<string,number>();
  private static settingsPreferenceQueue: Promise<void> = Promise.resolve();
  private static initializing?: Promise<void>;
  private static readerOpenSerial: number = 0;
  private static readerOpenId: string = '';
  private static readerOpenTask: Promise<Book> | undefined = undefined;
  private static readerOpenExpires: number = 0;
  private static readerOpenTimer: number = -1;
  static context: common.UIAbilityContext;
  static current: Book | undefined;
  static style: ReadingStyle = new ReadingStyle();
  static async init(context: common.UIAbilityContext): Promise<void> {
    Library.context = context;
    if (Library.store) { return; }
    if (Library.initializing) { return Library.initializing; }
    Library.initializing = Library.initialize(context);
    try { await Library.initializing; } finally { Library.initializing = undefined; }
  }
  private static async initialize(context: common.UIAbilityContext): Promise<void> {
    Library.context = context;
    const db = await relationalStore.getRdbStore(context, { name: 'jianye.db', securityLevel: relationalStore.SecurityLevel.S1 });
    await db.executeSql('CREATE TABLE IF NOT EXISTS books(id TEXT PRIMARY KEY, metadata TEXT NOT NULL, visible INTEGER DEFAULT 1, chapter INTEGER DEFAULT 0, paragraph INTEGER DEFAULT 0, last_read INTEGER DEFAULT 0, imported_order INTEGER DEFAULT 0)');
    await db.executeSql('CREATE TABLE IF NOT EXISTS marks(id TEXT PRIMARY KEY, book_id TEXT, chapter INTEGER, paragraph INTEGER, quote TEXT)');
    await db.executeSql('CREATE INDEX IF NOT EXISTS mark_book ON marks(book_id)');
    await db.executeSql('CREATE TABLE IF NOT EXISTS roots(uri TEXT PRIMARY KEY)');
    await db.executeSql('CREATE TABLE IF NOT EXISTS sources(uri TEXT PRIMARY KEY, book_id TEXT, fingerprint TEXT)');
    await db.executeSql('CREATE TABLE IF NOT EXISTS folder_books(root_uri TEXT, book_id TEXT, PRIMARY KEY(root_uri,book_id))');
    // Root shelf's correlated membership check searches by book id; the
    // composite root-first primary key cannot efficiently serve that lookup.
    await db.executeSql('CREATE INDEX IF NOT EXISTS folder_book_id ON folder_books(book_id)');
    await db.executeSql('CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, book_id TEXT, chapter INTEGER, paragraph INTEGER, character INTEGER DEFAULT 0, quote TEXT, text TEXT)');
    for (const table of ['books', 'marks']) {
      const columns = await db.querySql('PRAGMA table_info(' + table + ')'); let found = false;
      try { while (columns.goToNextRow()) { if (columns.getString(1) === 'character') { found = true; } } } finally { columns.close(); }
      if (!found) { await db.executeSql('ALTER TABLE ' + table + ' ADD COLUMN character INTEGER DEFAULT 0'); }
    }
    const statColumns = await db.querySql('PRAGMA table_info(books)'); let hasReadMs = false; let hasProgressBp = false; let hasImportedOrder = false;
    try { while (statColumns.goToNextRow()) { const column = statColumns.getString(1); if (column === 'read_ms') { hasReadMs = true; } if (column === 'progress_bp') { hasProgressBp = true; } if (column === 'imported_order') { hasImportedOrder = true; } } }
    finally { statColumns.close(); }
    if (!hasReadMs) { await db.executeSql('ALTER TABLE books ADD COLUMN read_ms INTEGER DEFAULT 0'); }
    if (!hasProgressBp) { await db.executeSql('ALTER TABLE books ADD COLUMN progress_bp INTEGER DEFAULT 0'); }
    if (!hasImportedOrder) {
      await db.executeSql('ALTER TABLE books ADD COLUMN imported_order INTEGER DEFAULT 0');
      // Books imported before this column existed keep their current row order as the best available history.
      await db.executeSql('UPDATE books SET imported_order = rowid WHERE imported_order = 0');
    }
    // Indexed MAX avoids scanning every previously imported book for each new import.
    await db.executeSql('CREATE INDEX IF NOT EXISTS books_imported_order ON books(imported_order)');
    await PendingReadingBackup.initialize(db);
    await PendingReadingDataV2.initialize(db);
    await ReadingDataRevisionJournal.initialize(db);
    await ShelfRevision.initialize(db);
    Library.pref = await preferences.getPreferences(context, { name: 'reading' });
    await Library.loadReadingStatusBar();
    await Library.loadBasicReadingStyle(Library.pref);
    const edgeRevision = Number(await Library.pref.get('readerEdgeLayoutRevision', 0));
    const hasHeaderMargin = await Library.pref.has('headerMargin');
    const hasFooterMargin = await Library.pref.has('footerMargin');
    const edge = resolveReaderEdgePreferences(edgeRevision,
      hasHeaderMargin ? Number(await Library.pref.get('headerMargin', READER_EDGE_DEFAULT_MARGIN)) : null,
      hasFooterMargin ? Number(await Library.pref.get('footerMargin', READER_EDGE_DEFAULT_MARGIN)) : null);
    Library.style.headerMargin = edge.headerMargin;
    Library.style.footerMargin = edge.footerMargin;
    if (edge.needsSave) {
      await Library.pref.put('headerMargin', edge.headerMargin);
      await Library.pref.put('footerMargin', edge.footerMargin);
      await Library.pref.put('readerEdgeLayoutRevision', Math.max(READER_EDGE_LAYOUT_REVISION, edge.revision));
      await Library.pref.flush();
    }
    const displayOptions=await Promise.all([Library.pref.get('animation','none'),Library.pref.get('traditional',false),Library.pref.get('fontFamily','')]);
    Library.style.animation=String(displayOptions[0]);Library.style.traditional=displayOptions[1]===true;Library.style.fontFamily=String(displayOptions[2]);
    await Library.migrateReaderBottomAlignPreference(Library.pref,db);
    Library.store = db;
  }
  /** Reader bottom alignment is always enabled (N97). Preserve the exact
   * historical journal of every other preference. An older accepted false
   * register must become a new true revision, not a raw-only rewrite. */
  private static async migrateReaderBottomAlignPreference(pref: preferences.Preferences,db: relationalStore.RdbStore): Promise<void> {
    const bottomAlignRevision = Number(await pref.get('readerBottomAlignRevision', 0));
    const hasBottomAlign = await pref.has('bottomAlign');
    const bottomAlign = resolveReaderBottomAlignPreference(bottomAlignRevision, hasBottomAlign,
      hasBottomAlign ? (await pref.get('bottomAlign', true)) === true : false);
    Library.style.bottomAlign = bottomAlign.enabled;
    const rawJournal = String(await pref.get(READING_DATA_PREFERENCES_JOURNAL,''));
    let journal: ReadingDataArchive;
    try { journal = parsePreferenceJournal(rawJournal); }
    catch (_) {
      // A malformed unrelated journal is not ours to replace. Keep ordinary
      // reading available and leave explicit backup/sync validation strict.
      return;
    }
    const prior = journal.preferences.find((row: ReadingDataPreference): boolean => row.key === 'bottomAlign');
    const retireFalse = prior !== undefined && prior.value === false;
    if (!bottomAlign.needsSave && !retireFalse) { return; }
    if (prior && retireFalse) {
      // The initialized RDB is passed in: Library.db() is not published yet.
      // Observe the old revision to guarantee monotonic counter/time, including
      // historical remote revisions, before reserving this explicit migration.
      await ReadingDataRevisionJournal.observeRevision(db,prior.revision);
      const revision = await ReadingDataRevisionJournal.reserveRevision(db,prior.revision.time+1);
      replacePreferenceRow(journal,'bottomAlign',preferenceRow('bottomAlign',true,revision));
    }
    const keys: string[] = ['bottomAlign','readerBottomAlignRevision'];
    if (retireFalse) { keys.push(READING_DATA_PREFERENCES_JOURNAL); }
    const previous: PortablePreferencePrevious[] = [];
    for (const key of keys) { previous.push(new PortablePreferencePrevious(key,await pref.has(key),await pref.get(key,''))); }
    try {
      await pref.put('bottomAlign',true);
      await pref.put('readerBottomAlignRevision',Math.max(READER_BOTTOM_ALIGN_REVISION,bottomAlign.revision));
      if (retireFalse) { await pref.put(READING_DATA_PREFERENCES_JOURNAL,JSON.stringify(journal)); }
      await pref.flush();
    } catch (_) {
      try {
        for (const item of previous) { if (item.had) { await pref.put(item.key,item.value); } else { await pref.delete(item.key); } }
        await pref.flush();
      } catch (_) { throw new Error('Bottom alignment migration rollback not confirmed'); }
      throw new Error('Bottom alignment migration preferences not saved');
    }
  }
  private static async loadBasicReadingStyle(pref:preferences.Preferences):Promise<void>{
    // Independent, known keys from the same cached Preferences instance.
    // Keep schema and reading-edge/bottom-align migrations serialized.
    const text=await Promise.all([pref.get('fontSize',22),pref.get('theme','paper'),pref.get('backgroundImage',''),pref.get('letterSpacing',0)]);
    Library.style.fontSize=Number(text[0]);Library.style.theme=String(text[1]);Library.style.backgroundImage=String(text[2]);Library.style.letterSpacing=Number(text[3]);
    const layout=await Promise.all([pref.get('lineSpacing',10),pref.get('paragraphSpacing',14),pref.get('horizontalMargin',24),pref.get('verticalMargin',12)]);
    Library.style.lineSpacing=Number(layout[0]);Library.style.paragraphSpacing=Number(layout[1]);Library.style.horizontalMargin=Number(layout[2]);Library.style.verticalMargin=Number(layout[3]);
  }
  static db(): relationalStore.RdbStore {
    if (!Library.store) { throw new Error('书库尚未就绪'); } return Library.store;
  }
  static fileName(uri: string): string {
    try { return new fileUri.FileUri(uri).name; }
    catch (_) { return filenameFromUriFallback(uri); }
  }
  static async persist(uri: string): Promise<boolean> {
    try { await fileShare.persistPermission([{ uri: uri, operationMode: fileShare.OperationMode.READ_MODE }]); return true; }
    catch (_) { return false; }
  }
  /** Native fileShare explicitly supports array policies (up to 500); retain
   * READ-only exact selected URIs and individual fallback on any partial error. */
  static async persistSelectedSources(uris:string[],active:()=>boolean):Promise<boolean[]>{
    return await persistImportSelections(uris,async(batch:string[]):Promise<void>=>{
      const policies:fileShare.PolicyInfo[]=batch.map((uri:string):fileShare.PolicyInfo=>({uri:uri,operationMode:fileShare.OperationMode.READ_MODE}));
      await fileShare.persistPermission(policies);
    },(uri:string):Promise<boolean>=>Library.persist(uri),active);
  }
  static async activate(uri: string): Promise<void> {
    await BookSourceAccess.activate(uri);
  }
  /** Read-only one-book lookahead. Known same-source URIs stay on the no-hash
   * fast path; only an unindexed supported book performs the original full SHA here.
   * No RDB write, index, archive copy or cover decode is started. */
  static async prefetchBookIdentity(uri:string,rootUri:string,control:ShelfImportControl):Promise<ShelfImportHashHint|undefined>{
    control.check();const format=bookFormatFromName(Library.fileName(uri));if(!format){return undefined;}
    if(rootUri){await Library.activate(rootUri);}await Library.activate(uri);control.check();
    const fingerprint=await BookTasks.info(uri);control.check();
    const rows=await Library.db().querySql('SELECT fingerprint FROM sources WHERE uri=?',[uri]);
    try{if(rows.goToFirstRow()&&rows.getString(0)===fingerprint){return undefined;}}finally{rows.close();}
    const identity=await BookTasks.identity(uri,format,control);control.check();
    if(await BookTasks.info(uri)!==fingerprint){return undefined;}
    const hint=new ShelfImportHashHint();hint.uri=uri;hint.root=rootUri;hint.format=format;hint.fingerprint=fingerprint;hint.id=identity;return hint;
  }
  /** Batch candidate proof preserves the existing SHA-backed same-URI size:mtime
   * trust policy. It does not infer an historical inode or accept a renamed URI.
   * No candidate write, group relink, source activation grant or pending attachment. */
  static async unchangedReimports(plan:ShelfImportBook[],grouped:boolean,groups:BookGroup[],control:ShelfImportControl):Promise<string[]> {
    control.check();if(!plan.length||plan.length>REIMPORT_BATCH_SIZE){return [];}
    await Library.progressQueue.catch(()=>{});control.check();
    const db=Library.db();const entries=new Map<string,ShelfImportBook>();
    for(const entry of plan){entries.set(entry.uri,entry);}
    const args=Array.from(entries.keys());const placeholders=args.map((_uri:string):string=>'?').join(',');
    const candidates=new Map<string,ShelfReimportMetadata>();let visited=0;let cachedPaths=0;
    const rows=await db.querySql('SELECT s.uri,s.fingerprint,b.metadata FROM sources s JOIN books b ON b.id=s.book_id WHERE b.visible=1 AND s.uri IN ('+placeholders+')',args);
    try{
      while(rows.goToNextRow()){
        control.check();if(++visited%8===0){await new Promise<void>((done)=>setTimeout(done,0));control.check();}
        const uri=rows.getString(0);const entry=entries.get(uri);if(!entry){continue;}
        try{
          const book=JSON.parse(rows.getString(2)) as Book;const name=Library.fileName(uri);const format=bookFormatFromName(name);
          if(!readingDataBookIdValid(book.id)||!format||book.format!==format||book.uri!==uri||(book.sourceRoot||'')!==entry.sourceRoot||book.fingerprint!==rows.getString(1)||!book.fingerprint||!Library.importIndexCurrent(book)){continue;}
          if(isComicFormat(book.format)){
            if(comicMetadataCorrection(name,book.format,book.title,book.titleSource,book.author,book.authorSource,book.authorVersion).changed){continue;}
          }else if(typeof book.title!=='string'||(book.titleSource!==BOOK_TITLE_MANUAL&&book.titleSource!==BOOK_TITLE_PRESERVED&&cleanWorkTitle(book.title)!==book.title)){continue;}
          if(book.format==='txt'&&txtAuthorNeedsScan(book.format,book.authorVersion)||book.format==='epub'&&epubAuthorNeedsScan(book.format,book.authorVersion)){continue;}
          const item=new ShelfReimportCandidate();item.uri=uri;item.fingerprint=book.fingerprint;
          if(book.format==='epub'){
            const expected=Library.context.filesDir+'/epub/'+book.id;
            if(book.cache!==expected||book.chapters.length>2000||cachedPaths+book.chapters.length+1>4096){continue;}
            item.cacheFiles=[expected+'/.ready'];let valid=true;
            for(const chapter of book.chapters){if(!chapter.path.startsWith(expected+'/')||chapter.path.includes('/../')){valid=false;break;}item.cacheFiles.push(chapter.path);}
            if(!valid){continue;}cachedPaths+=item.cacheFiles.length;
          }
          const meta=new ShelfReimportMetadata();meta.candidate=item;meta.id=book.id;meta.parserVersion=book.parserVersion;candidates.set(uri,meta);
        }catch(_){/* malformed cached index: ordinary path */}
      }
    }finally{rows.close();}
    control.check();if(!candidates.size){return [];}
    const ids=Array.from(new Set(Array.from(candidates.values()).map((book:ShelfReimportMetadata):string=>book.id)));
    const idPlaceholders=ids.map((_id:string):string=>'?').join(',');
    const pending=new Set<string>();
    const legacy=await db.querySql('SELECT DISTINCT book_id FROM pending_reading_backup WHERE book_id IN ('+idPlaceholders+')',ids);
    try{while(legacy.goToNextRow()){pending.add(legacy.getString(0));}}finally{legacy.close();}
    const keys=Array.from(candidates.values()).map((book:ShelfReimportMetadata):string=>JSON.stringify(['book',book.id,book.parserVersion]));
    const uniqueKeys=Array.from(new Set(keys));
    const portable=await db.querySql('SELECT entity_key FROM pending_reading_data_v2 WHERE entity_key IN ('+uniqueKeys.map((_key:string):string=>'?').join(',')+')',uniqueKeys);
    try{while(portable.goToNextRow()){const key=JSON.parse(portable.getString(0)) as string[];pending.add(String(key[1]));}}finally{portable.close();}
    const members=new Set<string>();
    if(grouped&&plan.some((entry:ShelfImportBook):boolean=>!!entry.sourceRoot)){
      const memberships=await db.querySql('SELECT f.root_uri,f.book_id FROM folder_books f JOIN roots r ON r.uri=f.root_uri WHERE f.book_id IN ('+idPlaceholders+')',ids);
      try{while(memberships.goToNextRow()){members.add(memberships.getString(0)+'\u0000'+memberships.getString(1));}}finally{memberships.close();}
    }
    const virtual=new Map<string,Set<string>>();const virtualLocal=new Map<string,string>();const ambiguous=new Set<string>();
    for(const group of groups){const key=group.name.toLowerCase();if(ambiguous.has(key)){continue;}if(virtual.has(key)){virtual.delete(key);virtualLocal.delete(key);ambiguous.add(key);continue;}virtual.set(key,new Set(groupBookIds(groups,group.id)));virtualLocal.set(key,group.id);}
    // Explicit reimport has organization-journal semantics even when local
    // folder links exist. Only a known active binding/member may bypass that work.
    const rawJournal=await Library.readSettingsPreference('readingDataOrganizationV2','');
    const journal=rawJournal?parseOrganizationJournal(rawJournal):undefined;
    const liveGroups=new Set<string>();const localBindings=new Map<string,string>();const liveMembers=new Map<string,string>();
    if(journal){
      for(const g of journal.archive.groups){if(!g.deleted){liveGroups.add(g.id);}}
      for(const binding of journal.bindings){if(liveGroups.has(binding.portableId)){localBindings.set((binding.physical?'p:':'v:')+binding.localId,binding.portableId);}}
      for(const member of journal.archive.memberships){if(!member.deleted&&liveGroups.has(member.groupId)){liveMembers.set(member.bookId,member.groupId);}}
    }
    const activateRoots=new Set<string>();const checks:ShelfReimportCandidate[]=[];
    for(const uri of candidates.keys()){
      const book=candidates.get(uri);const entry=entries.get(uri);if(!book||!entry||pending.has(book.id)){continue;}
      if(grouped&&entry.sourceRoot&&(!members.has(entry.sourceRoot+'\u0000'+book.id)||!localBindings.has('p:'+entry.sourceRoot)||!liveMembers.has(book.id))){continue;}
      if(grouped&&!entry.sourceRoot&&entry.folderName){
        const name=entry.folderName.toLowerCase();const local=virtualLocal.get(name);
        if(!local||!virtual.get(name)?.has(book.id)||liveMembers.get(book.id)!==localBindings.get('v:'+local)||!liveMembers.has(book.id)){continue;}
      }
      if(entry.sourceRoot){activateRoots.add(entry.sourceRoot);}
      checks.push(book.candidate);
    }
    for(const root of activateRoots){control.check();await Library.activate(root);}
    control.check();return await BookTasks.reimportCheck(checks,control);
  }
  static async import(uri: string, automatic: boolean = false, rootUri: string = '',control?:ShelfImportControl,hint?:ShelfImportHashHint,onIdentityReady?:()=>void): Promise<Book> {
    if (Library.orphanHistoryRunning) { throw new Error('Orphan history cleanup is active'); }
    Library.bookAccessInFlight++;
    try {
    control?.check();control?.phase('source');
    const name = Library.fileName(uri);
    const format=bookFormatFromName(name);
    if (!format) { throw new Error('请选择支持的电子书文件'); }
    if (rootUri) { await Library.activate(rootUri); }
    await Library.activate(uri);
    const fingerprint = await BookTasks.info(uri);control?.check();control?.phase('database');
    await Library.progressQueue.catch(() => {});
    let reusable: Book | undefined;
    let unchangedVisible: boolean = false;
    const previous = await Library.db().querySql('SELECT b.metadata,b.chapter,b.paragraph,b.last_read,b.visible,s.fingerprint,b.imported_order,b.character FROM sources s JOIN books b ON b.id=s.book_id WHERE s.uri=?', [uri]);
    try {
      if (previous.goToFirstRow() && (previous.getString(5) === fingerprint || (automatic && previous.getLong(4) === 0))) {
        const existing = JSON.parse(previous.getString(0)) as Book;
        existing.chapter = previous.getLong(1); existing.paragraph = previous.getLong(2); existing.lastRead = previous.getLong(3); existing.importedOrder = previous.getLong(6); existing.character = previous.getDouble(7);
        if (automatic && previous.getLong(4) === 0) { return existing; }
        if (existing.format!==format && !equivalentBookFormat(existing.format,format)) { throw new Error('相同原文件已使用其他格式导入'); }
        if (Library.importIndexCurrent(existing)) {
          // The source row proves identity and freshness; an already visible
          // matching metadata/source pair needs neither a hash nor a write.
          // A hidden book, changed grant/root or copied path still uses the
          // normal transactional reuse path.
          unchangedVisible = previous.getLong(4) !== 0 && existing.uri === uri && (existing.sourceRoot || '') === rootUri && existing.fingerprint === fingerprint;
          reusable = existing;
        }
      }
    } finally { previous.close(); }
    control?.check();
    if (reusable) {
      if(onIdentityReady){try{onIdentityReady();}catch(_){}}
      if (unchangedVisible) {
        if(control){control.outcome='existing';}console.info('R3IMPORT reuse=unchanged-visible');
        await Library.refreshAuthor(reusable, uri, fingerprint);
        await Library.attachPortablePending(reusable,!automatic);
        return reusable;
      }
      if(control){control.outcome='updated';}console.info('R3IMPORT reuse=same-source'); return await Library.reuseImportedBook(reusable, uri, fingerprint, rootUri,!automatic);
    }
    // Content identity is independent of title/path. A copied book reuses its
    // existing index and role assignments; same-named different content does not.
    const identity = importHashHintMatches(hint,uri,rootUri,format,fingerprint)&&hint?hint.id:await BookTasks.identity(uri,format,control);
    control?.check();control?.phase('database');if(onIdentityReady){try{onIdentityReady();}catch(_){}}
    const duplicate = await Library.db().querySql('SELECT metadata,chapter,paragraph,last_read,character,imported_order FROM books WHERE id=?', [identity]);
    try {
      if (duplicate.goToFirstRow()) {
        const existing = JSON.parse(duplicate.getString(0)) as Book;
        existing.chapter = duplicate.getLong(1); existing.paragraph = duplicate.getLong(2); existing.lastRead = duplicate.getLong(3); existing.character = duplicate.getDouble(4); existing.importedOrder = duplicate.getLong(5);
        if (existing.format!==format && !equivalentBookFormat(existing.format,format)) { throw new Error('相同原文件已使用其他格式导入'); }
        if (Library.importIndexCurrent(existing)) {
          if (await BookTasks.info(uri) !== fingerprint) { throw new Error('文件在导入期间发生变化，请重新导入'); }
          reusable = existing;
        }
      }
    } finally { duplicate.close(); }
    control?.check();
    if (reusable) { if(control){control.outcome='updated';}console.info('R3IMPORT reuse=same-content'); return await Library.reuseImportedBook(reusable, uri, fingerprint, rootUri,!automatic); }
    control?.check();
    const book = await BookTasks.index(uri, name, Library.context.filesDir + '/epub', identity, Library.context.cacheDir,control);
    if (await BookTasks.info(uri) !== fingerprint) { throw new Error('文件在导入期间发生变化，请重新导入'); }
    control?.check();
    control?.phase('database');book.fingerprint = fingerprint;
    book.sourceRoot = rootUri;
    if(isComicFormat(book.format)&&!importMetadataFits(JSON.stringify(book))){throw new Error('漫画页目录过大，暂无法安全保存；其他书籍可继续导入');}
    await Library.progressQueue;
    const rows = await Library.db().querySql('SELECT metadata,chapter,paragraph,last_read,character FROM books WHERE id=?', [book.id]);
    let old: Book | undefined;
    try { if (rows.goToFirstRow()) { old = JSON.parse(rows.getString(0)) as Book; old.chapter = rows.getLong(1); old.paragraph = rows.getLong(2); old.lastRead = rows.getLong(3); old.character = rows.getDouble(4); } }
    finally { rows.close(); }
    control?.check();
    await Library.writeRebuilt(book, old, true,!automatic);
    if(control){control.outcome=old?'updated':'imported';}
    return book;
    } finally { Library.bookAccessInFlight--; }
  }
  private static importIndexCurrent(book: Book): boolean {
    if(isMobiFormat(book.format)){
      return book.parserVersion===MOBI_PARSER_VERSION&&book.tocVersion===MOBI_TOC_VERSION&&Array.isArray(book.toc)&&book.toc.length>0&&Array.isArray(book.chapters)&&book.chapters.length>0&&book.chapters.length<=20000&&book.chapters.every((section:Chapter,index:number):boolean=>section.path===mobiChapterPath(index));
    }
    // Fixed pages have separate parser epochs and never enter a text parser.
    if (book.format !== 'txt' && book.format !== 'epub' && fixedPageFormat(book.format)) {
      return Array.isArray(book.chapters) && book.chapters.length>0 &&
        book.parserVersion===(isComicFormat(book.format)?COMIC_PARSER_VERSION:FIXED_PDF_PARSER_VERSION) &&
        (!isComicFormat(book.format)||book.comicDirectoryStart>0&&book.chapters.every((page:Chapter):boolean=>!!page.comicEntry));
    }
    // Author extraction is independent of the exact chapter/anchor index.
    return Array.isArray(book.chapters) && book.chapters.length > 0 &&
      (book.format !== 'epub' || book.tocLayoutVersion === EPUB_TOC_LAYOUT_VERSION) &&
      importMayReuseIndex(book.parserVersion, book.format === 'epub' ? EPUB_PARSER_VERSION : PARSER_VERSION, book.format, book.tocVersion, EPUB_TOC_VERSION,
        Array.isArray(book.toc) && book.toc.length > 0, true);
  }
  private static async refreshAuthor(book: Book, uri: string, fingerprint: string): Promise<void> {
    await Library.refreshWorkTitle(book);
    if ((book.format !== 'txt' && book.format !== 'epub') || !Library.importIndexCurrent(book) ||
        book.uri !== uri || book.fingerprint !== fingerprint) { return; }
    const version = book.format === 'epub' ? EPUB_AUTHOR_VERSION : TXT_AUTHOR_VERSION;
    if (Number.isFinite(book.authorVersion) && book.authorVersion >= version) { return; }
    const needsScan = book.format === 'epub' ? epubAuthorNeedsScan(book.format, book.authorVersion) : txtAuthorNeedsScan(book.format, book.authorVersion);
    if (!needsScan) { return; }
    let extracted: string = ''; let scanned: boolean = false;
    try {
      extracted = book.format === 'epub' ? await BookTasks.epubAuthor(book, Library.context.filesDir + '/epub') : await BookTasks.txtAuthor(uri);
      scanned = true;
    } catch (_) { /* keep the old metadata and retry later */ }
    let actual: string;
    try { actual = await BookTasks.info(uri); } catch (_) { return; }
    if (actual !== fingerprint) { throw new Error('书籍文件在读取作者时发生变化，请重新打开或导入'); }
    if (!scanned) { return; }
    try {
      const db = Library.db();
      const metadata = async (): Promise<string> => {
        const rows = await db.querySql('SELECT metadata FROM books WHERE id=?', [book.id]);
        try { return rows.goToFirstRow() ? rows.getString(0) : ''; } finally { rows.close(); }
      };
      const raw = await metadata(); if (!raw) { return; }
      const fresh = JSON.parse(raw) as Book;
      if (fresh.id !== book.id || fresh.format !== book.format || !Library.importIndexCurrent(fresh) ||
          fresh.uri !== uri || fresh.fingerprint !== fingerprint || fresh.cache !== book.cache) { return; }
      if (!Number.isFinite(fresh.authorVersion) || fresh.authorVersion < version) {
        // A concurrent author change is authoritative; do not overwrite it.
        if (fresh.author !== book.author) { book.author = fresh.author; book.authorVersion = fresh.authorVersion; return; }
        // Preserve any existing known author when the revised bounded scan finds none.
        if (extracted) { fresh.author = extracted; }
        fresh.authorVersion = version;
        // Metadata-only compare-and-set prevents overwriting concurrent source,
        // title or index changes. Progress and annotation columns are untouched.
        if (readingDataBookIdValid(book.id) && fresh.author !== book.author) {
          db.beginTransaction();
          try {
            await db.executeSql('UPDATE books SET metadata=? WHERE id=? AND metadata=?', [JSON.stringify(fresh), book.id, raw]);
            // Confirm the compare-and-set actually won and use the persisted
            // shelf visibility/order, not a stale prepared object's values.
            const row = await db.querySql('SELECT metadata,COALESCE(imported_order,0),visible FROM books WHERE id=?',[book.id]);
            let won=false; let visible=false;
            try { if (row.goToFirstRow() && row.getString(0)===JSON.stringify(fresh)) { won=true; fresh.importedOrder=row.getLong(1); visible=row.getLong(2)!==0; } } finally { row.close(); }
            if (won) { await Library.recordPortableMetadataInStore(db,fresh,visible); }
            db.commit();
          } catch (e) { db.rollBack(); throw e as Error; }
        } else { await db.executeSql('UPDATE books SET metadata=? WHERE id=? AND metadata=?', [JSON.stringify(fresh), book.id, raw]); }
      }
      const persistedRaw = await metadata(); if (!persistedRaw) { return; }
      const persisted = JSON.parse(persistedRaw) as Book;
      if (persisted.id === book.id && persisted.uri === uri && persisted.fingerprint === fingerprint &&
          persisted.format === book.format && persisted.cache === book.cache && Library.importIndexCurrent(persisted) && persisted.authorVersion >= version) {
        book.author = persisted.author; book.authorVersion = persisted.authorVersion;
      }
    } catch (_) { /* a failed optional metadata write must not discard an otherwise valid index */ }
  }
  /** Correct only an exact filename-generated comic title. Use full stored
   * metadata and compare-and-set; compact shelf projections never replace a
   * chapter index, progress, original URI or identity. No source IO. */
  private static async refreshComicFilenameMetadata(book:Book,correction?:ComicMetadataCorrection):Promise<void> {
    if(!book.uri||!isComicFormat(book.format)||!readingDataBookIdValid(book.id)){return;}
    try {
      const name=Library.fileName(book.uri);
      const choice=correction||comicMetadataCorrection(name,book.format,book.title,book.titleSource,book.author,book.authorSource,book.authorVersion);
      if(!choice.changed){return;}
      const db=Library.db();db.beginTransaction();let applied=false;
      try {
        const rows=await db.querySql('SELECT metadata,COALESCE(imported_order,0),visible FROM books WHERE id=?',[book.id]);
        let raw='';let order=0;let visible=false;
        try {if(rows.goToFirstRow()){raw=rows.getString(0);order=rows.getLong(1);visible=rows.getLong(2)!==0;}} finally {rows.close();}
        if(raw){
          const fresh=JSON.parse(raw) as Book;
          if(fresh.id===book.id&&fresh.format===book.format&&fresh.uri===book.uri&&fresh.fingerprint===book.fingerprint&&fresh.cache===book.cache&&
             fresh.title===book.title&&(fresh.titleSource||'')===(book.titleSource||'')&&(fresh.author||'')===(book.author||'')&&
             (fresh.authorSource||'')===(book.authorSource||'')&&(fresh.authorVersion||0)===(book.authorVersion||0)){
            fresh.title=choice.title;fresh.titleSource=choice.titleSource;fresh.author=choice.author;fresh.authorSource=choice.authorSource;fresh.authorVersion=choice.authorVersion;
            const next=JSON.stringify(fresh);
            await db.executeSql('UPDATE books SET metadata=? WHERE id=? AND metadata=?',[next,book.id,raw]);
            const verify=await db.querySql('SELECT metadata FROM books WHERE id=?',[book.id]);
            try{applied=verify.goToFirstRow()&&verify.getString(0)===next;}finally{verify.close();}
            if(applied){fresh.importedOrder=order;await Library.recordPortableMetadataInStore(db,fresh,visible);}
          }
        }
        db.commit();
      } catch(e){db.rollBack();throw e as Error;}
      if(applied){book.title=choice.title;book.titleSource=choice.titleSource;book.author=choice.author;book.authorSource=choice.authorSource;book.authorVersion=choice.authorVersion;}
    } catch(_){ /* optional legacy metadata repair must never block reading */ }
  }
  /** Clean only an unmistakably parser-generated legacy title. A stale cache,
   * unknown title or explicit/manual name is never guessed or overwritten. */
  private static async refreshWorkTitle(book: Book): Promise<void> {
    if(isComicFormat(book.format)){await Library.refreshComicFilenameMetadata(book);return;}
    if (typeof book.title !== 'string' || book.titleSource===BOOK_TITLE_MANUAL || book.titleSource===BOOK_TITLE_PRESERVED || cleanWorkTitle(book.title)===book.title || !book.uri) { return; }
    try {
      const name=Library.fileName(book.uri);
      const original=book.format==='epub' ? await BookTasks.epubTitle(book,Library.context.filesDir+'/epub') : undefined;
      const choice=legacyTitleChoice(book.title,book.titleSource,name,book.format,original);
      if (!choice.title || (choice.title===book.title && choice.source===(book.titleSource||''))) { return; }
      const db=Library.db();
      db.beginTransaction();
      let applied=false;
      try {
        const rows=await db.querySql('SELECT metadata,COALESCE(imported_order,0),visible FROM books WHERE id=?',[book.id]);
        let raw='';let order=0;let visible=false;
        try { if (rows.goToFirstRow()) { raw=rows.getString(0);order=rows.getLong(1);visible=rows.getLong(2)!==0; } } finally { rows.close(); }
        if (raw) {
          const fresh=JSON.parse(raw) as Book;
          if (fresh.id===book.id && fresh.uri===book.uri && fresh.cache===book.cache && fresh.fingerprint===book.fingerprint &&
              fresh.title===book.title && (fresh.titleSource||'')===(book.titleSource||'')) {
            fresh.title=choice.title;fresh.titleSource=choice.source;
            const next=JSON.stringify(fresh);
            await db.executeSql('UPDATE books SET metadata=? WHERE id=? AND metadata=?',[next,book.id,raw]);
            const verify=await db.querySql('SELECT metadata FROM books WHERE id=?',[book.id]);
            try { applied=verify.goToFirstRow() && verify.getString(0)===next; } finally { verify.close(); }
            if (applied && choice.title!==book.title && readingDataBookIdValid(book.id)) { fresh.importedOrder=order;await Library.recordPortableMetadataInStore(db,fresh,visible); }
          }
        }
        db.commit();
      } catch (e) { db.rollBack(); throw e as Error; }
      if (applied) { book.title=choice.title;book.titleSource=choice.source; }
    } catch (_) { /* title cleanup is optional; no re-index or source write */ }
  }
  // Only unchanged exact correction inputs are cached; no failed write or
  // stale title/author/source can suppress a later metadata repair.
  private static checkedComicTitles:Map<string,string>=new Map<string,string>();
  private static async refreshWorkTitles(books: Book[],active:()=>boolean=():boolean=>true): Promise<void> {
    const started=Date.now();let cached=0,checked=0,repairs=0;
    for (const book of books) {
      if(!active()){throw new Error('Shelf projection canceled');}
      if(isComicFormat(book.format)){
        if(!book.uri||!readingDataBookIdValid(book.id)){continue;}
        try{
        const identity=JSON.stringify([book.uri,book.format,book.title,book.titleSource,book.author,book.authorSource,book.authorVersion]);
        if(Library.checkedComicTitles.get(book.id)===identity){cached++;continue;}
        checked++;
        const choice=comicMetadataCorrection(Library.fileName(book.uri),book.format,book.title,book.titleSource,book.author,book.authorSource,book.authorVersion);
        if(choice.changed){Library.checkedComicTitles.delete(book.id);repairs++;await Library.refreshComicFilenameMetadata(book,choice);}
        else{
          if(Library.checkedComicTitles.size>=2048&&!Library.checkedComicTitles.has(book.id)){const oldest=Library.checkedComicTitles.keys().next();if(!oldest.done){Library.checkedComicTitles.delete(oldest.value);}}
          Library.checkedComicTitles.set(book.id,identity);
        }
        }catch(_){/* Optional metadata repair remains best effort. */}
        continue;
      }
      if (typeof book.title === 'string' && book.titleSource!==BOOK_TITLE_MANUAL && book.titleSource!==BOOK_TITLE_PRESERVED && cleanWorkTitle(book.title)!==book.title) {
        repairs++;await Library.refreshWorkTitle(book);
      }
    }
    if(books.length>64){console.info('R3SHELF stage=titleCheck rows='+books.length+' cached='+cached+' checked='+checked+' repairs='+repairs+' elapsedMs='+(Date.now()-started));}
  }

  private static async reuseImportedBook(book: Book, uri: string, fingerprint: string, rootUri: string, completeLocalValidation: boolean = false): Promise<Book> {
    await Library.progressQueue;
    // The identity has already been proved by the exact old source or a complete SHA.
    // Only the prior generated filename fallback follows a moved/renamed source.
    if(book.uri!==uri){book.title=movedFilenameTitle(Library.fileName(book.uri),Library.fileName(uri),book.format,book.title,book.titleSource);}
    book.uri = uri; book.fingerprint = fingerprint; book.sourceRoot = rootUri;
    const db = Library.db(); db.beginTransaction();
    try {
      // Only source metadata/visibility changes. Current progress, annotations,
      // import ordering and per-book role/voice/replacement preferences stay put.
      await db.executeSql('UPDATE books SET metadata=?,visible=1 WHERE id=?', [JSON.stringify(book), book.id]);
      await db.executeSql('INSERT OR REPLACE INTO sources(uri,book_id,fingerprint) VALUES(?,?,?)', [uri, book.id, fingerprint]);
      await PendingReadingBackup.attach(db, book, (id: string, parserVersion: number, ms: number): Promise<void> => Library.accountReadingImportedInStore(db,id,parserVersion,ms));
      if (readingDataBookIdValid(book.id)) {
        if (!completeLocalValidation) { await PendingReadingDataV2.attach(db,book,false,false,(id: string, parserVersion: number, incoming: ReadingDataProgress): Promise<void> => Library.accountReadingImportedInStore(db,id,parserVersion,incoming.readMs,incoming)); }
        await Library.recordPortableMetadataInStore(db,book,true);
      }
      db.commit();
    } catch (e) { db.rollBack(); throw e as Error; }
    // Native RDB queries may not observe source changes before commit.
    if (completeLocalValidation) { await Library.attachPortablePending(book,true,false,true); }
    await Library.refreshAuthor(book, uri, fingerprint);
    await Library.rememberPortableReset(book);
    return book;
  }
  private static anchor(chapter: number, paragraph: number, character: number): BookAnchor { const point = new BookAnchor(); point.chapter = chapter; point.paragraph = paragraph; point.character = character; return point; }
  private static async writeRebuilt(book: Book, old: Book | undefined, show: boolean, completeLocalValidation: boolean = false): Promise<void> {
    if (old) {
      if (old.titleSource===BOOK_TITLE_MANUAL || old.titleSource===BOOK_TITLE_PRESERVED) {
        book.title=old.title;book.titleSource=old.titleSource;
      } else if (!old.titleSource && old.title!==book.title && old.title!==bookTitleFromName(Library.fileName(old.uri))) {
        let proven=false;
        if (book.format==='epub') {
          try { proven=old.title===await BookTasks.epubTitle(book,Library.context.filesDir+'/epub'); } catch (_) {}
        }
        if (!proven) { book.title=old.title;book.titleSource=BOOK_TITLE_PRESERVED; }
      }
    }
    if(old&&isComicFormat(book.format)&&isComicFormat(old.format)){
      // A filename marker inherited from older sync code is not proof if the
      // title differs from both exact original and recognized work title.
      const originalName=Library.fileName(old.uri),oldByline=comicFilenameMetadata(originalName,old.format);
      if(old.titleSource===BOOK_TITLE_FILENAME&&old.title!==selectWorkTitle('',originalName).title&&(!oldByline.matched||old.title!==oldByline.title)){
        book.title=old.title;book.titleSource=BOOK_TITLE_PRESERVED;
      }
      if(old.author||old.authorSource===BOOK_TITLE_MANUAL||old.authorSource===BOOK_TITLE_PRESERVED){book.author=old.author;book.authorSource=old.authorSource||'';book.authorVersion=old.authorVersion;}
    }
    const marks = old ? await Library.marks(book.id) : []; const notes = old ? await Library.notes(book.id) : [];
    const points: BookAnchor[] = old ? [Library.anchor(old.chapter, old.paragraph, old.character)] : [];
    for (const item of marks.concat(notes)) { points.push(Library.anchor(item.chapter, item.paragraph, item.character)); }
    const mapped = old ? await BookTasks.remap(old, book, points) : [];
    if (old) { book.chapter = mapped[0].chapter; book.paragraph = mapped[0].paragraph; book.character = mapped[0].character; book.lastRead = old.lastRead; }
    const db = Library.db(); db.beginTransaction();
    let readMs = 0; let progressBp = 0; let previousOrder = 0;
    const oldStats = await db.querySql('SELECT read_ms,progress_bp,COALESCE(imported_order,0) FROM books WHERE id=?', [book.id]);
    try { if (oldStats.goToFirstRow()) { readMs = oldStats.getLong(0); progressBp = oldStats.getLong(1); previousOrder = oldStats.getLong(2); } } finally { oldStats.close(); }
    let importOrder = 0;
    if (show) {
      const maxOrder = await db.querySql('SELECT COALESCE(MAX(imported_order),0) FROM books');
      let highestOrder = 0;
      try { if (maxOrder.goToFirstRow()) { highestOrder = maxOrder.getLong(0); } } finally { maxOrder.close(); }
      importOrder = resolveImportOrder(previousOrder, highestOrder);
      book.importedOrder = importOrder;
    } else if (previousOrder > 0) {
      book.importedOrder = previousOrder;
    }
    try {
      if (show) { await db.executeSql('INSERT OR REPLACE INTO books(id,metadata,visible,chapter,paragraph,last_read,character,read_ms,progress_bp,imported_order) VALUES(?,?,1,?,?,?,?,?,?,?)', [book.id, JSON.stringify(book), book.chapter, book.paragraph, book.lastRead, book.character, readMs, progressBp, importOrder]); }
      else { await db.executeSql('UPDATE books SET metadata=?,chapter=?,paragraph=?,character=? WHERE id=?', [JSON.stringify(book), book.chapter, book.paragraph, book.character, book.id]); }
      for (let index = 0; index < marks.length; index++) { const point = mapped[index + 1]; await db.executeSql('UPDATE marks SET chapter=?,paragraph=?,character=? WHERE id=?', [point.chapter, point.paragraph, point.character, marks[index].id]); }
      for (let index = 0; index < notes.length; index++) { const point = mapped[index + 1 + marks.length]; await db.executeSql('UPDATE notes SET chapter=?,paragraph=?,character=? WHERE id=?', [point.chapter, point.paragraph, point.character, notes[index].id]); }
      await db.executeSql('INSERT OR REPLACE INTO sources(uri,book_id,fingerprint) VALUES(?,?,?)', [book.uri, book.id, book.fingerprint]);
      await PendingReadingBackup.attach(db, book, (id: string, parserVersion: number, ms: number): Promise<void> => Library.accountReadingImportedInStore(db,id,parserVersion,ms));
      if (readingDataBookIdValid(book.id)) {
        if (!completeLocalValidation) { await PendingReadingDataV2.attach(db,book,!old,false,(id: string, parserVersion: number, incoming: ReadingDataProgress): Promise<void> => Library.accountReadingImportedInStore(db,id,parserVersion,incoming.readMs,incoming)); }
        if (show) { await Library.recordPortableMetadataInStore(db,book,true); }
      }
      db.commit();
    } catch (e) { db.rollBack(); throw e as Error; }
    // The exact new source/index must be committed before a separate native
    // read can prove its identity and attach deferred portable annotations.
    if (completeLocalValidation) { await Library.attachPortablePending(book,true,!old,show); }
    // Keep character voices, but discard dialogue assignments tied to old chapter numbers.
    if (old && old.parserVersion !== book.parserVersion) {
      for (let chapter = 0; chapter < old.chapters.length; chapter++) { const key = 'turns:' + book.id + ':' + chapter; if (await Library.setting(key, '')) { await Library.setSetting(key, ''); } }
      await Library.setSetting('castChapters:' + book.id, '[]');
    }
  }
  // Read fresh metadata rather than a reused shelf cell's captured Book object.
  // Group views pass visibleOnly so books removed with their folder never leak back into the shelf.
  static async find(id: string, visibleOnly: boolean = false): Promise<Book | undefined> {
    const lease=readingSessionGate.begin(id);
    const rows = await Library.db().querySql('SELECT metadata,COALESCE(imported_order,0) FROM books WHERE id=?' + (visibleOnly ? ' AND visible=1' : ''), [id]);
    try { if (!rows.goToFirstRow()) { return undefined; } const book = JSON.parse(rows.getString(0)) as Book; book.importedOrder = rows.getLong(1); readingSessionGate.attach(book,lease); return book; } finally { rows.close(); }
  }
  // N148: resolve books that live in virtual shelf folders (old groups) in one batch.
  // Includes books that are also linked under a real connected folder: the folder view is a
  // root-shelf organization layer, so those books stay visible inside both views.
  static async visibleBooksByIds(ids: string[]): Promise<Book[]> {
    const unique: string[] = [];
    for (const raw of ids || []) {
      const id: string = String(raw ?? '').trim();
      if (id.length > 0 && !unique.includes(id)) { unique.push(id); }
    }
    if (unique.length === 0) { return []; }
    await Library.progressQueue.catch(() => {});
    const result: Book[] = [];
    for (let start = 0; start < unique.length; start += 200) {
      const chunk: string[] = unique.slice(start, start + 200);
      const rows = await Library.db().querySql('SELECT metadata,COALESCE(imported_order,0) FROM books WHERE visible=1 AND id IN (' + chunk.map((_id: string): string => '?').join(',') + ')', chunk);
      try {
        while (rows.goToNextRow()) {
          const book = JSON.parse(rows.getString(0)) as Book;
          book.importedOrder = rows.getLong(1);
          book.folderUri = '';
          book.folderPreview = [];
          book.bookCount = 0;
          result.push(book);
        }
      } finally { rows.close(); }
    }
    await Library.refreshWorkTitles(result);
    return result;
  }
  // One short-lived handoff only for a user-selected book. Preparation still
  // reads the latest anchor, activates permissions and validates the source.
  static beginReaderOpen(id: string): number {
    const now = Date.now();
    if (Library.readerOpenTask && Library.readerOpenId === id && now < Library.readerOpenExpires) {
      return Library.readerOpenSerial;
    }
    Library.clearReaderOpen();
    const token = ++Library.readerOpenSerial;
    const task = Library.prepare(id);
    // The reader receives the original promise, including errors; attaching
    // this handler also prevents a rejection before route creation from escaping.
    task.catch((_error: Error): void => {});
    Library.readerOpenId = id;
    Library.readerOpenTask = task;
    Library.readerOpenExpires = now + 8000;
    Library.readerOpenTimer = setTimeout((): void => { Library.cancelReaderOpen(token); }, 8000);
    return token;
  }
  static cancelReaderOpen(token: number): void {
    if (Library.readerOpenSerial === token) { Library.clearReaderOpen(); }
  }
  private static clearReaderOpen(): void {
    if (Library.readerOpenTimer >= 0) { clearTimeout(Library.readerOpenTimer); }
    Library.readerOpenTimer = -1; Library.readerOpenTask = undefined;
    Library.readerOpenId = ''; Library.readerOpenExpires = 0;
  }
  /** Timing only; never retains a selection beyond the original handoff. */
  static readerOpenStartedAt(id:string):number {
    return Library.readerOpenTask && Library.readerOpenId===id && Date.now()<Library.readerOpenExpires ? Library.readerOpenExpires-8000 : 0;
  }
  static consumeReaderOpen(id: string): Promise<Book> {
    const task = Library.readerOpenId === id && Date.now() < Library.readerOpenExpires ? Library.readerOpenTask : undefined;
    Library.clearReaderOpen();
    return task || Library.prepare(id);
  }
  static async prepare(id: string): Promise<Book> {
    if (Library.orphanHistoryRunning) { throw new Error('Orphan history cleanup is active'); }
    Library.bookAccessInFlight++;
    try {
    const lease=readingSessionGate.begin(id);
    const started = Date.now();
    await Library.resumeAccountReadingScope();
    await Library.progressQueue;
    const rows = await Library.db().querySql('SELECT metadata,chapter,paragraph,last_read,character,COALESCE(imported_order,0) FROM books WHERE id=?', [id]);
    let book: Book;
    try {
      if (!rows.goToFirstRow()) { throw new Error('书籍已移出书架'); }
      book = JSON.parse(rows.getString(0)) as Book;
      book.chapter = rows.getLong(1); book.paragraph = rows.getLong(2); book.lastRead = rows.getLong(3); book.character = rows.getDouble(4);
      book.importedOrder = rows.getLong(5);
    } finally { rows.close(); }
    let root = book.sourceRoot || '';
    // Modern records already include their authorized source root. Query the
    // legacy relationship only when it is absent.
    if (!root) {
      const roots = await Library.db().querySql('SELECT root_uri FROM folder_books WHERE book_id=?', [id]);
      try { if (roots.goToFirstRow()) { root = roots.getString(0); } } finally { roots.close(); }
    }
    if (root) { await Library.activate(root); }
    // authorizedSource is an identity operation unless the old record holds
    // an absolute path under a root. Do not enqueue an unnecessary taskpool job.
    const uri = root && book.uri.startsWith('/') ? await BookTasks.source(book.uri, root) : book.uri;
    await Library.activate(uri);
    const fingerprint = await BookTasks.info(uri);
    const tocMissing = book.format === 'epub' &&
      (book.tocVersion !== EPUB_TOC_VERSION || book.tocLayoutVersion !== EPUB_TOC_LAYOUT_VERSION || !Array.isArray(book.toc) || book.toc.length === 0);
    const parserStale = (fixedPageFormat(book.format)||isMobiFormat(book.format)) ? !Library.importIndexCurrent(book) : book.parserVersion !== (book.format === 'epub' ? EPUB_PARSER_VERSION : PARSER_VERSION);
    if (parserStale || uri !== book.uri || fingerprint !== book.fingerprint || tocMissing || !Array.isArray(book.chapters) || !book.chapters.length) {
      const rebuilt = await BookTasks.index(uri, Library.fileName(uri), Library.context.filesDir + '/epub', '', Library.context.cacheDir);
      if (rebuilt.id !== book.id) { throw new Error('原文件内容已更改，请重新导入更新后的书籍'); }
      rebuilt.lastRead = book.lastRead; rebuilt.sourceRoot = root; rebuilt.fingerprint = fingerprint;
      rebuilt.importedOrder = book.importedOrder;
      await Library.writeRebuilt(rebuilt, book, false);
      book = rebuilt;
    } else {
      await Library.refreshAuthor(book, uri, fingerprint);
      await Library.attachPortablePending(book);
    }
    await Library.rememberPortableReset(book);
    await Library.loadAccountReadingPosition(book);
    readingSessionGate.attach(book,lease);
    console.info('R3OPEN prepareMs=' + (Date.now() - started));
    return book;
    } finally { Library.bookAccessInFlight--; }
  }
  static async books(rootUri: string = '', includeFolderDetails: boolean = true): Promise<Book[]> {
    await Library.progressQueue.catch(() => {});
    const sql = rootUri ? 'SELECT b.metadata,b.chapter,b.paragraph,b.last_read,b.imported_order FROM books b JOIN folder_books f ON f.book_id=b.id WHERE b.visible=1 AND f.root_uri=? ORDER BY b.last_read DESC,b.rowid DESC' :
      'SELECT b.metadata,b.chapter,b.paragraph,b.last_read,b.imported_order FROM books b WHERE b.visible=1 AND NOT EXISTS(SELECT 1 FROM folder_books f WHERE f.book_id=b.id) ORDER BY b.last_read DESC,b.rowid DESC';
    const rows = await Library.db().querySql(sql, rootUri ? [rootUri] : []);
    const result: Book[] = [];
    try { while (rows.goToNextRow()) { const book = JSON.parse(rows.getString(0)) as Book; book.chapter = rows.getLong(1); book.paragraph = rows.getLong(2); book.lastRead = rows.getLong(3); book.importedOrder = rows.getLong(4); result.push(book); } }
    finally { rows.close(); }
    await Library.refreshWorkTitles(result);
    if (!rootUri) {
      const folders: Book[] = [];
      for (const uri of await Library.roots()) {
        const folder = new Book(); folder.id = 'folder:' + uri; folder.folderUri = uri;
        folder.title = folderDisplayTitle(Library.fileName(uri), await Library.folderTitle(uri));
        if (includeFolderDetails) {
          const count = await Library.db().querySql('SELECT COUNT(*) FROM folder_books f JOIN books b ON b.id=f.book_id WHERE f.root_uri=? AND b.visible=1', [uri]);
          try { if (count.goToFirstRow()) { folder.bookCount = count.getLong(0); } } finally { count.close(); }
          const previews = await Library.db().querySql('SELECT b.metadata FROM books b JOIN folder_books f ON f.book_id=b.id WHERE f.root_uri=? AND b.visible=1 ORDER BY b.last_read DESC,b.rowid DESC LIMIT 4', [uri]);
          try { while (previews.goToNextRow()) { folder.folderPreview.push(JSON.parse(previews.getString(0)) as Book); } } finally { previews.close(); }
        }
        folders.push(folder);
      }
      return result.concat(folders);
    }
    return result;
  }
  /** Shelf cards need source identity, cover, current progress and count,
   * not the actual chapter/TOC arrays. Project on the DB side before crossing
   * the RDB/ArkTS bridge. JSON functions are feature-detected, not assumed. */
  private static shelfProjectionTask?: Promise<boolean>;
  private static shelfProjectionAvailable(): Promise<boolean> {
    if (!Library.shelfProjectionTask) {
      Library.shelfProjectionTask = Library.probeShelfProjection();
    }
    return Library.shelfProjectionTask;
  }
  private static async probeShelfProjection(): Promise<boolean> {
    try {
      const fixture = '{"chapters":[1,2],"title":"probe"}';
      const rows = await Library.db().querySql("SELECT json_remove(?, '$.chapters'),json_array_length(?, '$.chapters')", [fixture, fixture]);
      try { return rows.goToFirstRow() && rows.getString(0) === '{"title":"probe"}' && rows.getLong(1) === 2; }
      finally { rows.close(); }
    } catch (_) { return false; }
  }
  private static shelfProjectionColumns(): string {
    return "b.id AS shelf_id,json_remove(b.metadata,'$.chapters','$.toc','$.folderPreview','$.pdfOutline') AS shelf_metadata,COALESCE(json_array_length(b.metadata,'$.chapters'),0) AS shelf_count," +
      "b.chapter AS shelf_chapter,b.paragraph AS shelf_paragraph,b.last_read AS shelf_last_read,b.character AS shelf_character,COALESCE(b.imported_order,0) AS shelf_imported_order";
  }
  private static shelfProjectionRow(rows: relationalStore.ResultSet, offset: number = 0): Book {
    const book = JSON.parse(rows.getString(offset + 1)) as Book;
    const count = rows.getLong(offset + 2);
    if (!book || book.id !== rows.getString(offset) || !Number.isSafeInteger(count) || count < 0) {
      throw new Error('Invalid shelf metadata projection');
    }
    book.shelfChapterCount = count; book.chapters = []; book.toc = [];
    book.chapter = rows.getLong(offset + 3); book.paragraph = rows.getLong(offset + 4);
    book.lastRead = rows.getLong(offset + 5); book.character = rows.getDouble(offset + 6);
    book.importedOrder = rows.getLong(offset + 7);
    book.folderUri = ''; book.folderPreview = []; book.bookCount = 0;
    return book;
  }
  private static shelfProjectionBucket(row:relationalStore.ValuesBucket):Book {
    const metadata=row['shelf_metadata'],id=row['shelf_id'],count=row['shelf_count'];
    if(typeof metadata!=='string'||typeof id!=='string'||typeof count!=='number'||!Number.isSafeInteger(count)||count<0){throw new Error('Invalid shelf metadata projection');}
    const book=JSON.parse(metadata) as Book;
    if(!book||book.id!==id){throw new Error('Invalid shelf metadata projection');}
    const chapter=row['shelf_chapter'],paragraph=row['shelf_paragraph'],lastRead=row['shelf_last_read'],character=row['shelf_character'],order=row['shelf_imported_order'];
    book.shelfChapterCount=count;book.chapters=[];book.toc=[];
    book.chapter=Library.shelfProjectionNumber(chapter);book.paragraph=Library.shelfProjectionNumber(paragraph);
    book.lastRead=Library.shelfProjectionNumber(lastRead);book.character=Library.shelfProjectionNumber(character);
    book.importedOrder=Library.shelfProjectionNumber(order);book.folderUri='';book.folderPreview=[];book.bookCount=0;
    return book;
  }
  private static shelfProjectionNumber(value:relationalStore.ValueType):number{
    if(value===null){return 0;}
    if(typeof value!=='number'||!Number.isFinite(value)){throw new Error('Invalid shelf numeric projection');}
    return value;
  }
  /** Official API18+ asynchronous ResultSet.getRows, single consumer.
   * Explicit offsets, bounded batches and cancellation between native calls. */
  private static async readShelfProjection(rows:relationalStore.ResultSet,folder:boolean,active:()=>boolean,
    accept:(book:Book,root:string)=>void):Promise<void>{
    if(typeof rows.getRows==='function'){
      let position=0,batches=0;const started=Date.now();
      while(active()){
        const batch=await rows.getRows(128,position);
        if(!active()){throw new Error('Shelf projection canceled');}
        for(const row of batch){
          const root=row['root_uri'];if(folder&&typeof root!=='string'){throw new Error('Invalid shelf folder projection');}
          accept(Library.shelfProjectionBucket(row),typeof root==='string'?root:'');
        }
        position+=batch.length;batches++;if(batch.length<128){if(position>64){console.info('R3SHELF stage=projectionBatch rows='+position+' batches='+batches+' elapsedMs='+(Date.now()-started));}return;}
      }
      throw new Error('Shelf projection canceled');
    }
    // Platform fallback remains bounded by the same cancellation predicate.
    while(active()&&rows.goToNextRow()){
      accept(Library.shelfProjectionRow(rows,folder?1:0),folder?rows.getString(0):'');
    }
    if(!active()){throw new Error('Shelf projection canceled');}
  }
  private static async projectedShelfRows(suffix: string, args: string[]): Promise<Book[]> {
    const rows = await Library.db().querySql('SELECT ' + Library.shelfProjectionColumns() + suffix, args);
    const result: Book[] = [];
    try { await Library.readShelfProjection(rows,false,():boolean=>true,(book:Book):void=>{result.push(book);}); }
    finally { rows.close(); }
    await Library.refreshWorkTitles(result);
    return result;
  }
  /** Fixed reader consumes title/order only; no chapters, covers, progress, or
   * metadata repair writes. Preserve the same proven legacy comic title rule. */
  private static fixedOrderRow(id:string,title:string,format:string,titleSource:string,uri:string):ComicBookOrderEntry {
    if(!id||!fixedPageFormat(format)){throw new Error('Invalid fixed catalogue metadata');}
    const row=new ComicBookOrderEntry();row.id=id;row.format=format;row.title=title;
    if(isComicFormat(format)&&titleSource===BOOK_TITLE_FILENAME&&uri&&/^[\[\uff3b\u3010]/.test(title)){
      row.title=comicMetadataCorrection(Library.fileName(uri),format,title,titleSource,'','',0).title;
    }
    return row;
  }
  private static async fixedOrderQuery(suffix:string,args:string[],format:string,active:()=>boolean):Promise<ComicBookOrderEntry[]>{
    if(!active())throw new Error('Fixed catalogue canceled');
    const f="json_extract(b.metadata,'$.format')";
    const filter=format==='pdf'?"="+ "'pdf'":" IN ('zip','cbz')";
    const rows=await Library.db().querySql("SELECT b.id AS fixed_id,json_extract(b.metadata,'$.title') AS fixed_title,"+f+
      " AS fixed_format,COALESCE(json_extract(b.metadata,'$.titleSource'),'') AS fixed_title_source,COALESCE(json_extract(b.metadata,'$.uri'),'') AS fixed_uri"+suffix+' AND '+f+filter,args);
    const result:ComicBookOrderEntry[]=[];
    try{
      if(typeof rows.getRows==='function'){
        let offset=0;
        while(active()){
          const batch=await rows.getRows(128,offset);if(!active())throw new Error('Fixed catalogue canceled');
          for(const row of batch){
            const id=row['fixed_id'],title=row['fixed_title'],kind=row['fixed_format'],source=row['fixed_title_source'],uri=row['fixed_uri'];
            if(typeof id!=='string'||typeof title!=='string'||typeof kind!=='string'||typeof source!=='string'||typeof uri!=='string'||!sameFixedBookKind(kind,format)){
              throw new Error('Invalid fixed catalogue metadata');
            }
            result.push(Library.fixedOrderRow(id,title,kind,source,uri));
          }
          offset+=batch.length;if(batch.length<128)return result;
        }
      }else{
        while(active()&&rows.goToNextRow()){result.push(Library.fixedOrderRow(rows.getString(0),rows.getString(1),rows.getString(2),rows.getString(3),rows.getString(4)));}
        if(active())return result;
      }
      throw new Error('Fixed catalogue canceled');
    }finally{rows.close();}
  }
  static async fixedNavigationRows(root:string,ids:string[],format:string,active:()=>boolean):Promise<ComicBookOrderEntry[]>{
    if(!fixedPageFormat(format)||!active()||(!root&&!ids.length))return [];
    try{
      if(root){return await Library.fixedOrderQuery(' FROM books b JOIN folder_books f ON f.book_id=b.id WHERE b.visible=1 AND f.root_uri=?',[root],format,active);}
      const unique=Array.from(new Set<string>(ids)),result:ComicBookOrderEntry[]=[];
      for(let i=0;i<unique.length;i+=200){
        if(!active())return [];
        const chunk=unique.slice(i,i+200);
        result.push(...await Library.fixedOrderQuery(' FROM books b WHERE b.visible=1 AND b.id IN ('+chunk.map((_id:string):string=>'?').join(',')+')',chunk,format,active));
      }
      return active()?result:[];
    }catch(_){
      // Older RDB without JSON scalar projection: retain authoritative membership
      // semantics, but do not attempt a fallback once the reader departed.
      if(!active())return [];
      const books=root?await Library.shelfBooks(root):await Library.shelfVisibleBooksByIds(ids);
      return active()?books.filter((book:Book):boolean=>sameFixedBookKind(book.format,format))
        .map((book:Book):ComicBookOrderEntry=>({id:book.id,title:book.title,format:book.format})):[];
    }
  }
  static readingRecordDisplayGeneration(): number { return Library.accountReadingGeneration; }
  static async shelfStamp():Promise<ShelfRevisionStamp>{
    await Library.progressQueue.catch(()=>{});await Library.settingsPreferenceQueue.catch(()=>{});
    const state=Library.activeAccountReading();const generation=Library.accountReadingGeneration;
    const stamp=await ShelfRevision.stamp(Library.db(),generation,state?.scope||'');
    if(generation!==Library.accountReadingGeneration||Library.activeAccountReading()!==state){throw new Error('Shelf account changed');}
    return stamp;
  }
  static async shelfDirtyIds(base:number):Promise<string[]>{return await ShelfRevision.dirtyIds(Library.db(),base);}
  /** Only for display. Library.prepare(id) still reads the full stored Book,
   * checks its actual source, parser, permissions and precise position. */
  static async shelfBooks(rootUri: string = ''): Promise<Book[]> {
    await Library.progressQueue.catch(() => {});
    if (!await Library.shelfProjectionAvailable()) { return Library.books(rootUri, false); }
    try {
      const suffix = rootUri ? ' FROM books b JOIN folder_books f ON f.book_id=b.id WHERE b.visible=1 AND f.root_uri=? ORDER BY b.last_read DESC,b.rowid DESC' :
        ' FROM books b WHERE b.visible=1 AND NOT EXISTS(SELECT 1 FROM folder_books f WHERE f.book_id=b.id) ORDER BY b.last_read DESC,b.rowid DESC';
      const result = await Library.projectedShelfRows(suffix, rootUri ? [rootUri] : []);
      if (!rootUri) {
        const roots=await Library.roots();
        // Preferences.get reads cached values; no RDB cursor or title repair
        // is shared between these four independent lookups. Retain root order.
        for(let offset=0;offset<roots.length;offset+=4){
          const chunk=roots.slice(offset,offset+4);
          const titles=await Promise.all(chunk.map((uri:string):Promise<string>=>Library.folderTitle(uri)));
          for(let i=0;i<chunk.length;i++){
            const uri=chunk[i],folder=new Book();folder.id='folder:'+uri;folder.folderUri=uri;
            folder.title=folderDisplayTitle(Library.fileName(uri),titles[i]);result.push(folder);
          }
        }
      }
      return result;
    } catch (_) { return Library.books(rootUri, false); }
  }
  /** Batch the actual visible membership across all displayed real folders.
   * A query failure lets the caller retry each folder separately, retaining
   * the legacy per-folder fallback rather than silently dropping members. */
  static async shelfFolderMembers(rootUris: string[], active: () => boolean = (): boolean => true): Promise<Map<string, Book[]>> {
    await Library.progressQueue.catch(() => {});
    if (!active()) { throw new Error('Shelf projection canceled'); }
    const roots: string[] = Array.from(new Set<string>(rootUris.filter((root: string): boolean => !!root)));
    const result: Map<string, Book[]> = new Map<string, Book[]>();
    for (const root of roots) { result.set(root, []); }
    if (!roots.length) { return result; }
    if (!await Library.shelfProjectionAvailable()) { throw new Error('Shelf projection unavailable'); }
    const distinct: Map<string, Book> = new Map<string, Book>();
    for (let start = 0; start < roots.length; start += 100) {
      if (!active()) { throw new Error('Shelf projection canceled'); }
      const chunk = roots.slice(start, start + 100);
      const rows = await Library.db().querySql('SELECT f.root_uri,' + Library.shelfProjectionColumns() +
        ' FROM folder_books f JOIN books b ON b.id=f.book_id WHERE b.visible=1 AND f.root_uri IN (' +
        chunk.map((_root: string): string => '?').join(',') + ') ORDER BY f.root_uri,b.last_read DESC,b.rowid DESC', chunk);
      try {
        if (!active()) { throw new Error('Shelf projection canceled'); }
        await Library.readShelfProjection(rows,true,active,(row:Book,root:string):void=>{
          const list=result.get(root);if(!list){return;}
          let book=distinct.get(row.id);if(!book){book=row;distinct.set(row.id,book);}
          list.push(book);
        });
      } finally { rows.close(); }
    }
    if (!active()) { throw new Error('Shelf projection canceled'); }
    await Library.refreshWorkTitles(Array.from(distinct.values()),active);
    if (!active()) { throw new Error('Shelf projection canceled'); }
    return result;
  }
  static async shelfRecent(): Promise<Book[]> {
    await Library.progressQueue.catch(() => {});
    if (!await Library.shelfProjectionAvailable()) { return Library.recent(); }
    try { return await Library.projectedShelfRows(' FROM books b WHERE b.visible=1 AND b.last_read>0 ORDER BY b.last_read DESC LIMIT 5', []); }
    catch (_) { return Library.recent(); }
  }
  static async shelfVisibleBooksByIds(ids: string[]): Promise<Book[]> {
    const unique: string[] = Array.from(new Set<string>(ids.map((id: string): string => String(id ?? '').trim()).filter((id: string): boolean => !!id)));
    if (!unique.length) { return []; }
    await Library.progressQueue.catch(() => {});
    if (!await Library.shelfProjectionAvailable()) { return Library.visibleBooksByIds(ids); }
    try {
      const result: Book[] = [];
      for (let start = 0; start < unique.length; start += 200) {
        const chunk = unique.slice(start, start + 200);
        const projected = await Library.projectedShelfRows(' FROM books b WHERE b.visible=1 AND b.id IN (' +
          chunk.map((_id: string): string => '?').join(',') + ')', chunk);
        result.push(...projected);
      }
      return result;
    } catch (_) { return Library.visibleBooksByIds(ids); }
  }
  /** Root shelf search may use compact cards; backup/migration keeps the
   * original shelfSearchBooks() full-metadata contract. */
  static async shelfSearchSummaries(): Promise<Book[]> {
    await Library.progressQueue.catch(() => {});
    if (!await Library.shelfProjectionAvailable()) { return Library.shelfSearchBooks(); }
    try { return await Library.projectedShelfRows(' FROM books b WHERE b.visible=1 ORDER BY b.last_read DESC,b.rowid DESC', []); }
    catch (_) { return Library.shelfSearchBooks(); }
  }


  /** All actual visible shelf books, independent of root/group membership.
   * Only loaded on demand for search; pending portable records are not books. */
  static async shelfSearchBooks(refreshTitles: boolean = true): Promise<Book[]> {
    await Library.progressQueue.catch(() => {});
    const rows = await Library.db().querySql('SELECT b.metadata,b.chapter,b.paragraph,b.last_read,b.imported_order FROM books b WHERE b.visible=1 ORDER BY b.last_read DESC,b.rowid DESC', []);
    const result: Book[] = [];
    try {
      while (rows.goToNextRow()) {
        const book = JSON.parse(rows.getString(0)) as Book;
        book.chapter = rows.getLong(1); book.paragraph = rows.getLong(2); book.lastRead = rows.getLong(3); book.importedOrder = rows.getLong(4);
        book.folderUri = ''; book.folderPreview = []; book.bookCount = 0;
        result.push(book);
      }
    } finally { rows.close(); }
    if (refreshTitles) { await Library.refreshWorkTitles(result); }
    return result;
  }
  static async folderTitle(uri: string): Promise<string> {
    if (!uri || !Library.pref) { return ''; }
    return String(await Library.pref.get(folderTitleKey(uri), '') || '');
  }
  static async setFolderTitle(uri: string, title: string): Promise<boolean> {
    if (!uri || !Library.pref) { return false; }
    ShelfRevision.markPresentation();
    try{await Library.pref.put(folderTitleKey(uri), title);await Library.pref.flush();}finally{ShelfRevision.markPresentation();}
    return true;
  }
  private static async attachPortablePending(book: Book, completeLocalValidation: boolean = false, newlyImported: boolean = false, recordMetadata: boolean = false): Promise<void> {
    if (!readingDataBookIdValid(book.id)) { return; }
    const db=Library.db(); let started=false;
    const chapter=book.chapter; const paragraph=book.paragraph; const character=book.character; const lastRead=book.lastRead;
    const title=book.title; const author=book.author; const importedOrder=book.importedOrder; const titleSource=book.titleSource; const authorSource=book.authorSource;
    try {
      if (!await PendingReadingDataV2.hasForBook(db,book.id,book.parserVersion)) { return; }
      await Library.progressQueue;
      db.beginTransaction(); started=true;
      await PendingReadingDataV2.attach(db,book,newlyImported,completeLocalValidation,(id: string, parserVersion: number, incoming: ReadingDataProgress): Promise<void> => Library.accountReadingImportedInStore(db,id,parserVersion,incoming.readMs,incoming));
      if (recordMetadata) { await Library.recordPortableMetadataInStore(db,book,true); }
      db.commit(); started=false;
    } catch (_) {
      if (started) { try { db.rollBack(); } catch (_) {} }
      // Optional deferred attachment must not break an otherwise valid source.
      book.chapter=chapter; book.paragraph=paragraph; book.character=character; book.lastRead=lastRead;
      book.title=title; book.author=author; book.importedOrder=importedOrder; book.titleSource=titleSource; book.authorSource=authorSource;
    }
  }
  private static async rememberPortableReset(book: Book): Promise<void> {
    if (!readingDataBookIdValid(book.id)) { return; }
    try {
      const value = await ReadingDataRevisionJournal.progressResetTime(Library.db(),book.id,book.parserVersion);
      const key = book.id+':'+book.parserVersion;
      Library.portableResetTimes.delete(key); Library.portableResetTimes.set(key,value);
      if (Library.portableResetTimes.size>16) { for (const prior of Library.portableResetTimes.keys()) { Library.portableResetTimes.delete(prior); break; } }
    } catch (_) { /* retain ability to read the real local source */ }
  }
  static clearAccountReadingScope(revokeOwners: boolean = false): void {
    Library.accountReadingGeneration++;
    if (revokeOwners) { Library.accountReadingOwnerEpoch++; }
    Library.accountReading = undefined;
  }
  static setAccountReadingRestore(restore?: () => Promise<void>): void { Library.accountReadingRestore = restore; }
  static accountReadingScopeActive(scope?: string): boolean {
    const state = Library.activeAccountReading();
    return !!state && (!scope || state.scope === scope);
  }
  static async resumeAccountReadingScope(): Promise<void> {
    if (Library.activeAccountReading()) { return; }
    const restore = Library.accountReadingRestore;
    if (restore) { try { await restore(); } catch (_) { /* local reader remains usable; never invent a scope */ } }
  }
  /** An admitted reading/listening session remains owned by its original scope
   * while the native account is temporarily suspended. Only local counters and
   * anchors can use this capability, never cloud synchronization. A real
   * revocation or account mismatch invalidates all previously issued owners. */
  private static localAccountScope(book?: Book): string {
    const state = Library.activeAccountReading();
    const owner = book ? Library.restoredAccountPositions.get(book) : undefined;
    if (owner) {
      return owner.ownerEpoch === Library.accountReadingOwnerEpoch && (!state || state.scope === owner.scope) ? owner.scope : '';
    }
    return book ? '' : state?.scope || '';
  }
  static copyAccountReadingOwner(source: Book, target: Book): void {
    if (source.id !== target.id || source.parserVersion !== target.parserVersion) { return; }
    readingSessionGate.copy(source,target);
    const owner = Library.restoredAccountPositions.get(source);
    if (owner) { Library.restoredAccountPositions.set(target, owner); }
  }
  static async bindAccountReadingSession(source: Book, target: Book): Promise<void> {
    Library.copyAccountReadingOwner(source, target);
    await Library.resumeAccountReadingScope();
    const prior = Library.restoredAccountPositions.get(target);
    const state = Library.activeAccountReading();
    if (prior || !state) { return; }
    const record = new ProgressSyncRecord(); record.id = target.id; record.parserVersion = target.parserVersion;
    record.chapter = target.chapter; record.paragraph = target.paragraph; record.character = target.character || 0;
    const owner = new RestoredAccountPosition(state.scope, record, Library.accountReadingOwnerEpoch);
    owner.shadowOnly = source === target; Library.restoredAccountPositions.set(target, owner);
  }
  private static activeAccountReading(): AccountReadingSession | undefined {
    const state = Library.accountReading;
    if (state && !state.identity()) { Library.clearAccountReadingScope(); return undefined; }
    return state;
  }
  static accountReadingLastSyncAt(scope: string): number {
    const state = Library.activeAccountReading();
    return state?.scope === scope ? state.lastSyncAt : 0;
  }
  static async activateAccountReading(scope: string, identity: () => boolean, guard: () => boolean = identity): Promise<void> {
    if (!progressSyncIdValid(scope) || !guard() || !identity()) { throw new Error('阅读同步账号未确认'); }
    const prior = Library.activeAccountReading();
    if (prior?.scope === scope) { return; }
    Library.clearAccountReadingScope(!!prior && prior.scope !== scope);
    const generation = Library.accountReadingGeneration;
    const active = (): boolean => generation === Library.accountReadingGeneration && guard() && identity();
    const task = Library.progressQueue.catch(() => {}).then(async (): Promise<void> => {
      if (!active()) { throw new Error('阅读同步已取消'); }
      const state = new AccountReadingSession(scope, identity);
      const local = await AccountReadingLocalStore.activate(Library.db(), scope, active);
      if (!active()) { throw new Error('阅读同步已取消'); }
      state.totalMs = local.totalMs; state.lastSyncAt = local.lastSyncAt;
      Library.accountReading = state;
    });
    Library.progressQueue = task;
    await task;
  }
  static async accountReadingSnapshot(scope: string, writer: string, guard: () => boolean): Promise<AccountReadingLocalSnapshot> {
    const state = Library.activeAccountReading();
    const active = (): boolean => state?.scope === scope && state === Library.activeAccountReading() && guard();
    await Library.progressQueue.catch(() => {});
    return AccountReadingLocalStore.snapshot(Library.db(), scope, writer, active);
  }
  static async applyAccountReading(scope: string, progress: ProgressSyncRecord[], totalMs: number,
    syncedLocalMs: number, localTimes: AccountReadingSettlement[], syncedAt: number, guard: () => boolean, bookTimes: AccountReadingBookTime[]): Promise<void> {
    const state = Library.activeAccountReading();
    if (!state || state.scope !== scope) { throw new Error('阅读同步账号已变化'); }
    const active = (): boolean => state === Library.activeAccountReading() && guard();
    const task = Library.progressQueue.catch(() => {}).then(async (): Promise<void> => {
      const total = await AccountReadingLocalStore.apply(Library.db(), scope, progress, totalMs, syncedLocalMs, localTimes, syncedAt, active, bookTimes);
      if (active()) { state.totalMs = total; state.lastSyncAt = syncedAt; }
    });
    Library.progressQueue = task;
    await task;
  }
  /** A copied backup is an unknown historical total, never fresh local time.
   * Explicitly imported, already validated anchors can belong to this account. */
  static async accountReadingImported(tx: relationalStore.Transaction, id: string, parserVersion: number,
    duration: number, imported?: ReadingDataProgress): Promise<void> {
    const state = Library.activeAccountReading();
    if (!state) { return; }
    await AccountReadingLocalStore.recordImport(tx, state.scope, id, duration);
    if (imported && imported.lastRead > 0) {
      const pos = Library.importedAccountPosition(id, parserVersion, imported);
      if (pos) { await AccountReadingLocalStore.writePosition(tx, state.scope, pos, false); }
    }
    if (state !== Library.activeAccountReading()) { throw new Error('阅读同步账号已变化'); }
  }
  private static async accountReadingImportedInStore(db: relationalStore.RdbStore, id: string, parserVersion: number,
    duration: number, imported?: ReadingDataProgress): Promise<void> {
    const state = Library.activeAccountReading();
    if (!state) { return; }
    await AccountReadingLocalStore.recordImportInStore(db, state.scope, id, duration);
    if (imported && imported.lastRead > 0) {
      const pos = Library.importedAccountPosition(id, parserVersion, imported);
      if (pos) { await AccountReadingLocalStore.writePositionInStore(db, state.scope, pos); }
    }
    if (state !== Library.activeAccountReading()) { throw new Error('阅读同步账号已变化'); }
  }
  private static importedAccountPosition(id: string, parserVersion: number, incoming: ReadingDataProgress): ProgressSyncRecord | undefined {
    const pos = new ProgressSyncRecord(); pos.id = id; pos.parserVersion = parserVersion;
    pos.chapter = incoming.chapter; pos.paragraph = incoming.paragraph; pos.character = incoming.character;
    pos.lastRead = incoming.lastRead; pos.progressBp = incoming.progressBp;
    try { return validateProgressSyncRecord(pos); } catch (_) { return undefined; }
  }
  private static async loadAccountReadingPosition(book: Book): Promise<void> {
    const state = Library.activeAccountReading();
    if (!state) { return; }
    const guard = (): boolean => state === Library.activeAccountReading();
    const reset = Library.portableResetTimes.get(book.id + ':' + book.parserVersion) || 0;
    let chosen = new ProgressSyncRecord(); chosen.id = book.id; chosen.parserVersion = book.parserVersion;
    try {
      const positions = await AccountReadingLocalStore.positions(Library.db(), state.scope, book.id, book.parserVersion);
      for (const incoming of positions) {
        if (!guard() || incoming.lastRead <= reset) { continue; }
        const portable = new ReadingDataBook();
        portable.id = book.id; portable.parserVersion = book.parserVersion;
        const position = new ReadingDataProgress();
        position.chapter = incoming.chapter; position.paragraph = incoming.paragraph; position.character = incoming.character;
        position.lastRead = incoming.lastRead; position.progressBp = incoming.progressBp;
        portable.progress = position;
        if (await PendingReadingDataV2.anchorsValid(book, portable, guard, true) && guard()) { chosen = incoming; break; }
      }
    } catch (_) { /* Unverified or absent account position is not inherited from another scope. */ }
    if (!guard()) { return; }
    // Ordinary books remain local and are not overwritten by a shadow load.
    // A differently scoped global books.last_read must never win this merge.
    book.chapter = chosen.chapter; book.paragraph = chosen.paragraph; book.character = chosen.character;
    book.lastRead = chosen.lastRead;
    Library.restoredAccountPositions.set(book, new RestoredAccountPosition(state.scope, chosen, Library.accountReadingOwnerEpoch));
  }
  static async progress(book: Book, progressBp: number = -1): Promise<void> {
    const id=book.id; const parserVersion=book.parserVersion; const format=book.format; const fingerprint=book.fingerprint;
    const lease=readingSessionGate.capture(book);
    if(!readingSessionGate.current(lease,id)){throw new Error('Reading progress owner changed');}
    const chapter=book.chapter; const paragraph=book.paragraph; const character=book.character || 0;
    // Real reads after a confirmed remote/local reset supersede its observed
    // clock even if the other device had a small forward clock skew.
    const reset=Library.portableResetTimes.get(id+':'+parserVersion)||0;
    const lastRead=book.lastRead>0 ? Math.max(book.lastRead,reset+1) : 0;
    if (lastRead>book.lastRead) { book.lastRead=lastRead; }
    const restored = Library.restoredAccountPositions.get(book);
    const recent=RecentReadFeed.capture(book,chapter,paragraph,character,lastRead);
    // Account-shadow positions are never optimistically exposed. Only the
    // ordinary real local read can update the retained shelf while writing.
    if(!restored){RecentReadFeed.send(recent,'pending');}
    let written=false;
    try{
    await Library.resumeAccountReadingScope();
    const scope = Library.localAccountScope(book);
    const ownerCurrent = (): boolean => !!scope && Library.restoredAccountPositions.get(book) === restored && Library.localAccountScope(book) === scope;
    // Opening and closing a restored position without moving must not copy
    // an account's shadow position into the ordinary local reading history.
    if (restored && (!scope ||
      (restored.shadowOnly && chapter === restored.record.chapter && paragraph === restored.record.paragraph && character === restored.record.character))) { return; }
    const basisPoints = progressBp < 0 ? 0 : Math.max(0, Math.min(10000, Math.round(progressBp)));
    const values: relationalStore.ValueType[] = progressBp >= 0 ?
      [chapter,paragraph,lastRead,character,basisPoints,id] : [chapter,paragraph,lastRead,character,id];
    const sql = progressBp >= 0 ?
      'UPDATE books SET chapter=?,paragraph=?,last_read=?,character=?,progress_bp=? WHERE id=? AND visible=1' :
      'UPDATE books SET chapter=?,paragraph=?,last_read=?,character=? WHERE id=? AND visible=1';
    let position: ProgressSyncRecord | undefined;
    if (scope && lastRead > 0) {
      const candidate = new ProgressSyncRecord();
      candidate.id = id; candidate.parserVersion = parserVersion;
      candidate.chapter = chapter; candidate.paragraph = paragraph; candidate.character = Math.floor(character);
      candidate.lastRead = lastRead; candidate.progressBp = basisPoints;
      try { position = validateProgressSyncRecord(candidate); } catch (_) {}
    }
    // Only the commit transaction can prove the tuple belongs to the visible
    // content and parser that produced it. A SHA-based id remains the same
    // when identical bytes are moved or reimported with a different mtime.
    // Legacy/non-SHA identifiers also require the original fingerprint.
    const ownerSql = "SELECT 1 FROM books WHERE id=? AND visible=1 AND json_extract(metadata,'$.id')=? AND json_extract(metadata,'$.parserVersion')=? AND json_extract(metadata,'$.format')=?" +
      (progressSyncIdValid(id) ? '' : " AND json_extract(metadata,'$.fingerprint')=?");
    const ownerValues: relationalStore.ValueType[] = [id,id,parserVersion,format];
    if (!progressSyncIdValid(id)) { ownerValues.push(fingerprint); }
    const write = async (account: boolean): Promise<void> => {
      const tx = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
      try {
        const rows = await tx.querySql(ownerSql,ownerValues);
        let current: boolean;
        try { current=rows.goToFirstRow(); } finally { rows.close(); }
        if (!current || !readingSessionGate.current(lease,id)) { throw new Error('Reading progress owner changed'); }
        if ((restored || account) && !ownerCurrent()) { throw new Error('Reading progress account owner changed'); }
        await tx.execute(sql,values);
        if (account && position && ownerCurrent()) {
          await AccountReadingLocalStore.writePosition(tx,scope,position,false);
        }
        if ((restored || account) && !ownerCurrent()) { throw new Error('Reading progress account owner changed'); }
        await tx.commit(); written=true;
        if (account && restored) { restored.shadowOnly=false; }
      } catch (error) { try { await tx.rollback(); } catch (_) {} throw error as Error; }
    };
    const queued = Library.progressQueue.catch(() => {}).then(async () => {
      if (!readingSessionGate.current(lease,id)) { throw new Error('Reading progress owner changed'); }
      if (restored && !ownerCurrent()) { return; }
      if (position && ownerCurrent()) {
        try { await write(true); return; }
        catch (error) { if (ownerCurrent()) { throw error as Error; } }
      }
      if (!restored || ownerCurrent()) { await write(false); }
    });
    // Rejections invalidate the originating reader save without poisoning
    // unrelated imports, reads, or deletes waiting on the serialization queue.
    Library.progressQueue=queued.catch(()=>{});
    await queued;
    }finally{if(written||!restored){RecentReadFeed.send(recent,written?'commit':'reject');}}
  }
  static async addReadingTime(id: string, ms: number, book?: Book): Promise<void> {
    const amount = Math.floor(ms);
    if (!id || !Number.isFinite(amount) || amount <= 0) { return; }
    const lease=book?readingSessionGate.capture(book):readingSessionGate.begin(id);
    if(!readingSessionGate.current(lease,id)){return;}
    const restored = book ? Library.restoredAccountPositions.get(book) : undefined;
    await Library.resumeAccountReadingScope();
    const scope = Library.localAccountScope(book);
    const ownerCurrent = (): boolean => !!scope && (!book || Library.restoredAccountPositions.get(book) === restored) && Library.localAccountScope(book) === scope;
    const sql = 'UPDATE books SET read_ms=COALESCE(read_ms,0)+? WHERE id=?';
    Library.progressQueue = Library.progressQueue.catch(() => {}).then(async () => {
      if(!readingSessionGate.current(lease,id)){return;}
      if (ownerCurrent() && progressSyncIdValid(id)) {
        const tx = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
        try {
          await tx.execute(sql, [amount, id]);
          const added = await AccountReadingLocalStore.addTime(tx, scope, id, amount);
          if (!ownerCurrent()) { throw new Error('阅读同步账号已变化'); }
          await tx.commit();
          const current = Library.activeAccountReading();
          if (current?.scope === scope) { current.totalMs += added; }
          return;
        } catch (error) { try { await tx.rollback(); } catch (_) {} if (ownerCurrent()) { throw error as Error; } }
      }
      await Library.db().executeSql(sql, [amount, id]);
    });
    await Library.progressQueue;
  }
  /** Lifetime reading milliseconds, including hidden books whose records remain.
   * No metadata, title, or content is read; both shelf/history use this same total. */
  static async totalReadingMs(): Promise<number> {
    await Library.resumeAccountReadingScope();
    await Library.progressQueue.catch(() => {});
    const account = Library.activeAccountReading();
    if (account) { return account.totalMs; }
    const rows = await Library.db().querySql('SELECT COALESCE(SUM(COALESCE(read_ms,0)),0) FROM books');
    try {
      if (!rows.goToFirstRow()) { return 0; }
      return Math.max(0, rows.getLong(0));
    } finally { rows.close(); }
  }
  /** Read-only record cards need identity and progress, not the parser arrays. */
  static async readingRecords(active:()=>boolean=():boolean=>true): Promise<ReadingRecord[]> {
    await Library.resumeAccountReadingScope();
    await Library.progressQueue.catch(() => {});
    const account=Library.activeAccountReading();
    const scopedActive=():boolean=>active() && account===Library.activeAccountReading();
    if(!scopedActive()){return [];}
    const duration=account?AccountReadingLocalStore.recordDurationSql():'COALESCE(b.read_ms,0)';
    const joins=account?AccountReadingLocalStore.recordDurationJoinSql():'';
    const args:relationalStore.ValueType[]=account?[account.scope,account.scope,account.scope]:[];
    if(await Library.shelfProjectionAvailable()&&scopedActive()){
      try {
        const suffix=' FROM books b'+joins+' WHERE b.visible=1 AND (b.last_read>0 OR ('+duration+')>0) ORDER BY b.last_read DESC,b.rowid DESC';
        const counts=','+duration+' AS record_read_ms,COALESCE(b.progress_bp,0) AS record_progress_bp,(SELECT COUNT(*) FROM marks m WHERE m.book_id=b.id) AS record_marks,(SELECT COUNT(*) FROM notes n WHERE n.book_id=b.id) AS record_notes';
        const rows=await Library.db().querySql('SELECT '+Library.shelfProjectionColumns()+counts+suffix,args);
        const result:ReadingRecord[]=[];
        try {
          if(typeof rows.getRows==='function'){
            let position=0;
            while(scopedActive()){
              const batch=await rows.getRows(64,position);if(!scopedActive()){return [];}
              for(const row of batch){
                const item=new ReadingRecord();item.book=Library.shelfProjectionBucket(row);
                item.readMs=Library.shelfProjectionNumber(row['record_read_ms']);item.progressBp=Library.shelfProjectionNumber(row['record_progress_bp']);
                item.marks=Library.shelfProjectionNumber(row['record_marks']);item.notes=Library.shelfProjectionNumber(row['record_notes']);result.push(item);
              }
              position+=batch.length;if(batch.length<64){return result;}
            }
            return [];
          }
          while(scopedActive()&&rows.goToNextRow()){
            const item=new ReadingRecord();item.book=Library.shelfProjectionRow(rows);item.readMs=rows.getLong(8);item.progressBp=rows.getLong(9);item.marks=rows.getLong(10);item.notes=rows.getLong(11);result.push(item);
          }
          return scopedActive()?result:[];
        }finally{rows.close();}
      }catch(_){if(!scopedActive()){return [];}}
    }
    return scopedActive()?Library.legacyReadingRecords(scopedActive,duration,joins,args):[];
  }
  private static async legacyReadingRecords(active:()=>boolean,duration:string,joins:string,args:relationalStore.ValueType[]): Promise<ReadingRecord[]> {
    await Library.progressQueue.catch(() => {});
    const rows = await Library.db().querySql('SELECT b.metadata,b.chapter,b.paragraph,b.last_read,b.character,'+duration+',COALESCE(b.progress_bp,0),(SELECT COUNT(*) FROM marks m WHERE m.book_id=b.id),(SELECT COUNT(*) FROM notes n WHERE n.book_id=b.id) FROM books b'+joins+' WHERE b.visible=1 AND (b.last_read>0 OR ('+duration+')>0) ORDER BY b.last_read DESC,b.rowid DESC',args);
    const result: ReadingRecord[] = [];
    try {
      while (active()&&rows.goToNextRow()) {
        const record = new ReadingRecord();
        record.book = JSON.parse(rows.getString(0)) as Book;
        record.book.chapter = rows.getLong(1); record.book.paragraph = rows.getLong(2); record.book.lastRead = rows.getLong(3); record.book.character = rows.getDouble(4);
        record.readMs = rows.getLong(5); record.progressBp = rows.getLong(6); record.marks = rows.getLong(7); record.notes = rows.getLong(8);
        result.push(record);
      }
    } finally { rows.close(); }
    return active()?result:[];
  }

  /** Empty history needs just one candidate, retaining root-first and then
   * original roots ordering; no title/preview or full catalog queries. */
  static async firstReadingBook(active:()=>boolean=():boolean=>true):Promise<Book|undefined>{
    await Library.progressQueue.catch(()=>{});if(!active()){return undefined;}
    const first=async(root:string):Promise<string>=>{
      const sql=root?'SELECT b.id FROM books b JOIN folder_books f ON f.book_id=b.id WHERE b.visible=1 AND f.root_uri=? ORDER BY b.last_read DESC,b.rowid DESC LIMIT 1':'SELECT b.id FROM books b WHERE b.visible=1 AND NOT EXISTS(SELECT 1 FROM folder_books f WHERE f.book_id=b.id) ORDER BY b.last_read DESC,b.rowid DESC LIMIT 1';
      const rows=await Library.db().querySql(sql,root?[root]:[]);try{return rows.goToFirstRow()?rows.getString(0):'';}finally{rows.close();}
    };
    let id=await first('');if(!active()){return undefined;}
    if(!id){for(const root of await Library.roots()){if(!active()){return undefined;}id=await first(root);if(id){break;}}}
    if(!id||!active()){return undefined;}const book=await Library.find(id,true);return active()?book:undefined;
  }
  // Explicitly authorized by the independent local-file checkbox. Never fall
  // back to a stale URI if source validation fails or the selected source was
  // replaced since the shelf row was rendered.
  static async deleteLocalBookFile(book: Book): Promise<boolean> {
    if (!book.id || !book.uri || book.folderUri) { return false; }
    try {
      const current = await Library.find(book.id, true);
      if (!current || current.uri !== book.uri || current.folderUri) { return false; }
      const fresh = await Library.prepare(book.id);
      if (!fresh.uri || fresh.uri !== current.uri || fresh.id !== book.id || fresh.folderUri || fresh.format !== book.format) { return false; }
      const target = fresh.uri;
      const source = new fileUri.FileUri(target);
      if (source.isRemoteUri() || !source.path.startsWith('/') || source.path.endsWith('/')) { return false; }
      // unlink accepts a sandbox path, not the picker URI. Use Core File Kit
      // conversion and verify its inode against the open, authorized URI.
      const path = source.path;
      let parent = '';
      try { parent = source.getFullDirectoryUri(); } catch (_) {}
      if (parent && parent !== target) {
        // Existing write permission for the immediate parent is sufficient for
        // deleting its children. Never persist DELETE or broaden an import grant.
        try {
          const policies: fileShare.PolicyInfo[] = [{ uri: parent, operationMode: fileShare.OperationMode.WRITE_MODE }];
          const allowed = await fileShare.checkPersistentPermission(policies);
          if (allowed.length === 1 && allowed[0]) { await fileShare.activatePermission(policies); }
        } catch (_) {}
      }
      const fingerprint = await BookTasks.info(target);
      const sameStat = (a: fs.Stat, b: fs.Stat): boolean =>
        a.isFile() && b.isFile() && !a.isSymbolicLink() && !b.isSymbolicLink() &&
        a.ino === b.ino && a.size === b.size && a.mtime === b.mtime && a.mtimeNs === b.mtimeNs;
      const attempt = async (): Promise<boolean> => {
        const latest = await Library.find(book.id, true);
        if (!latest || latest.uri !== target || latest.folderUri || latest.format !== fresh.format ||
          (latest.sourceRoot || '') !== (fresh.sourceRoot || '')) { return false; }
        const file = fs.openSync(target, fs.OpenMode.READ_ONLY | fs.OpenMode.NOFOLLOW);
        try {
          const initial = fs.statSync(file.fd);
          if (!sameStat(initial, fs.lstatSync(path))) { return false; }
          if (await BookTasks.identity(target, fresh.format) !== book.id || await BookTasks.info(target) !== fingerprint) { return false; }
          const after = await Library.find(book.id, true);
          if (!after || after.uri !== target || after.folderUri || after.format !== fresh.format ||
            (after.sourceRoot || '') !== (fresh.sourceRoot || '')) { return false; }
          if (!sameStat(initial, fs.statSync(file.fd)) || !sameStat(initial, fs.lstatSync(path))) { return false; }
          await fs.unlink(path);
          return true;
        } finally { try { fs.closeSync(file); } catch (_) {} }
      };
      return await attempt();
    } catch (_) { return false; }
  }
  private static async recordPortableMetadataInStore(db: relationalStore.RdbStore,book: Book,visible: boolean): Promise<void> {
    if (!readingDataBookIdValid(book.id)) { return; }
    const candidate = readingDataMetadataProjection(book.title,book.author,book.format,book.importedOrder,visible);
    const journal = await ReadingDataRevisionJournal.snapshotMetadataStore(db,book.id,book.parserVersion);
    const previous = journal.books.find((row: ReadingDataBook):boolean => row.parserVersion===book.parserVersion)?.metadata;
    if (previous) { candidate.revision=previous.revision; if (JSON.stringify(candidate)===JSON.stringify(previous)) { return; } }
    const draft=Library.readingDataBook(book); draft.metadata=candidate;
    await ReadingDataRevisionJournal.recordInStoreTransaction(db,Library.readingDataDraft(draft));
  }
  /** One revision for this bounded group of visibility changes. All changes
   * and physical shelf rows remain in the caller's same transaction. */
  private static async recordHiddenMetadataBatchInStore(db: relationalStore.RdbStore,books: Book[]): Promise<void> {
    const valid=books.filter((book:Book):boolean=>readingDataBookIdValid(book.id));
    if (!valid.length) { return; }
    const identities=valid.map((book:Book):ReadingDataBook=>Library.readingDataBook(book));
    const journal=await ReadingDataRevisionJournal.snapshotMetadataBatchStore(db,identities);
    const byKey=new Map<string,ReadingDataBook>();
    for (const row of journal.books) { byKey.set(row.id+':'+row.parserVersion,row); }
    const draft=new ReadingDataArchive();
    for (const book of valid) {
      const candidate=readingDataMetadataProjection(book.title,book.author,book.format,book.importedOrder,false);
      const previous=byKey.get(book.id+':'+book.parserVersion)?.metadata;
      if(previous){candidate.revision=previous.revision;if(JSON.stringify(candidate)===JSON.stringify(previous)){continue;}}
      const item=Library.readingDataBook(book);item.metadata=candidate;draft.books.push(item);
    }
    if(draft.books.length){await ReadingDataRevisionJournal.recordInStoreTransaction(db,draft);}
  }
  private static async clearPortableReadingData(db: relationalStore.RdbStore,book: Book,recordMetadata: boolean = true,minimumResetTime: number = 0): Promise<void> {
    if (!readingDataBookIdValid(book.id)) { return; }
    const journal = await ReadingDataRevisionJournal.snapshotBookStore(db,book.id);
    const pending = await PendingReadingDataV2.snapshotBookStore(db,book.id);
    const byVersion = new Map<number,ReadingDataBook>(); const markIds = new Set<string>(); const noteIds = new Set<string>();
    const cleared = (version: number): ReadingDataBook => {
      let b=byVersion.get(version);
      if (!b) { b=new ReadingDataBook(); b.id=book.id; b.parserVersion=version; b.progressReset=new ReadingDataRevision(); byVersion.set(version,b); }
      return b;
    };
    const add = (b: ReadingDataBook,id: string,isNote: boolean): void => {
      const items=isNote?b.notes:b.marks; const seen=isNote?noteIds:markIds; const key=String(b.parserVersion)+':'+id;
      if (!seen.has(key)) { const tomb=new ReadingDataAnnotation(); tomb.id=id; tomb.deleted=true; items.push(tomb); seen.add(key); }
    };
    for (const source of journal.books.concat(pending.books)) {
      const b=cleared(source.parserVersion);
      for (const m of source.marks) { add(b,m.id,false); } for (const n of source.notes) { add(b,n.id,true); }
    }
    const current=cleared(book.parserVersion); if (recordMetadata) { current.metadata=readingDataMetadataProjection(book.title,book.author,book.format,book.importedOrder,false); }
    const marks=await db.querySql('SELECT id FROM marks WHERE book_id=?',[book.id]);
    try { while (marks.goToNextRow()) { add(current,marks.getString(0),false); } } finally { marks.close(); }
    const notes=await db.querySql('SELECT id FROM notes WHERE book_id=?',[book.id]);
    try { while (notes.goToNextRow()) { add(current,notes.getString(0),true); } } finally { notes.close(); }
    const draft=new ReadingDataArchive(); byVersion.forEach((b: ReadingDataBook):void=>{draft.books.push(b);});
    await ReadingDataRevisionJournal.recordInStoreTransaction(db,draft,minimumResetTime);
    const account = Library.activeAccountReading();
    if (account) {
      for (const cleared of draft.books) {
        const zero = new ProgressSyncRecord(); zero.id = cleared.id; zero.parserVersion = cleared.parserVersion;
        zero.lastRead = await ReadingDataRevisionJournal.progressResetTime(db,cleared.id,cleared.parserVersion);
        if (zero.lastRead > 0) { await AccountReadingLocalStore.writePositionInStore(db,account.scope,validateProgressSyncRecord(zero)); }
      }
      if (account !== Library.activeAccountReading()) { throw new Error('阅读同步账号已变化'); }
    }
    await PendingReadingDataV2.clearReadingDataStore(db,book.id);
  }
  /** Return only exclusive visible members removed by this transaction.
   * Shared physical-root membership is never permission to delete reading data. */
  static async removeRealFolder(book: Book, clearReadingData: boolean = false): Promise<string[]> {
    if(!book.folderUri){throw new Error('Invalid real folder');}
    const task=Library.progressQueue.catch(()=>{}).then(async():Promise<string[]>=>{
      const db=Library.db();db.beginTransaction();
      const removedIds:string[]=[];
      try{
        // Rows are consumed in bounded pages, with no nested per-book metadata
        // query. Advance a stable primary-key cursor, not visibility of the
        // preceding uncommitted RDB writes; the caller's transaction still
        // rolls back all pages on any failure.
        const where=' FROM books WHERE visible=1 AND id IN (SELECT book_id FROM folder_books WHERE root_uri=?) AND NOT EXISTS(SELECT 1 FROM folder_books other WHERE other.book_id=books.id AND other.root_uri<>?)';
        const pageSize=clearReadingData?16:64;
        let compact=!clearReadingData;let lastId:string|undefined;
        while(true){
          const args:relationalStore.ValueType[]=[book.folderUri,book.folderUri];
          let pageWhere=where;
          if(lastId!==undefined){pageWhere+=' AND id>?';args.push(lastId);}
          pageWhere+=' ORDER BY id LIMIT ?';args.push(pageSize);
          let rows:relationalStore.ResultSet;
          if(compact){
            try{rows=await db.querySql("SELECT id,json_remove(metadata,'$.chapters','$.toc','$.folderPreview','$.pdfOutline'),COALESCE(imported_order,0)"+pageWhere,args);}
            catch(_){compact=false;rows=await db.querySql('SELECT id,metadata,COALESCE(imported_order,0)'+pageWhere,args);}
          }else{rows=await db.querySql('SELECT id,metadata,COALESCE(imported_order,0)'+pageWhere,args);}
          const members:Book[]=[];
          try{while(rows.goToNextRow()){
            const id=rows.getString(0);const item=JSON.parse(rows.getString(1)) as Book;item.importedOrder=rows.getLong(2);
            if(item.id!==id){throw new Error('Folder member identity changed');}
            members.push(item);
          }}finally{rows.close();}
          if(!members.length){break;}
          const nextId=members[members.length-1].id;
          if(nextId===lastId){throw new Error('Folder member cursor did not advance');}
          lastId=nextId;
          if(clearReadingData){
            for(const item of members){
              await Library.clearPortableReadingData(db,item);
              item.chapter=0;item.paragraph=0;item.character=0;item.lastRead=0;
              await db.executeSql('UPDATE books SET metadata=?,visible=0,chapter=0,paragraph=0,character=0,last_read=0,progress_bp=0 WHERE id=?',[JSON.stringify(item),item.id]);
              await db.executeSql('DELETE FROM marks WHERE book_id=?',[item.id]);
              await db.executeSql('DELETE FROM notes WHERE book_id=?',[item.id]);
              await db.executeSql('DELETE FROM pending_reading_backup WHERE book_id=?',[item.id]);
            }
          }else{
            await Library.recordHiddenMetadataBatchInStore(db,members);
            const ids=members.map((item:Book):string=>item.id);
            await db.executeSql('UPDATE books SET visible=0 WHERE visible=1 AND id IN ('+ids.map((_id:string):string=>'?').join(',')+')',ids);
          }
          for(const item of members){removedIds.push(item.id);}
          if(members.length<pageSize){break;}
        }
        await db.executeSql('DELETE FROM folder_books WHERE root_uri=?',[book.folderUri]);
        await db.executeSql('DELETE FROM roots WHERE uri=?',[book.folderUri]);db.commit();
        for(const id of removedIds){readingSessionGate.revoke(id);}
      }catch(e){db.rollBack();throw e as Error;}
      return removedIds;
    });
    Library.progressQueue=task.then(()=>{},()=>{});
    const ids=await task;
    for(const id of ids){RecentReadFeed.invalidate(id);}
    if(Library.readerOpenId&&ids.includes(Library.readerOpenId)){Library.clearReaderOpen();}
    if(clearReadingData&&Library.current&&ids.includes(Library.current.id)){Library.current=undefined;}
    if(Library.pref){try{await Library.pref.put(folderTitleKey(book.folderUri),'');await Library.pref.flush();}catch(_){}}
    return ids;
  }
  static async remove(book: Book, clearReadingData: boolean = false): Promise<void> {
    if (book.folderUri) {
      await Library.removeRealFolder(book,clearReadingData);
    } else {
      if (!book.id) { throw new Error('Missing book id'); }
      if (Library.readerOpenId === book.id) { Library.clearReaderOpen(); }
      // Serialize behind pending reading-position writes. Hidden rows retain
      // identity and progress by default. Only the explicit checkbox performs
      // logical annotation/progress tombstones; never infer deletion by source.
      const task = Library.progressQueue.catch(() => {}).then(async (): Promise<void> => {
        const db = Library.db(); db.beginTransaction();
        try {
          let row:relationalStore.ResultSet;
          if(!clearReadingData){
            try{row=await db.querySql("SELECT json_remove(metadata,'$.chapters','$.toc','$.folderPreview','$.pdfOutline') AS metadata,COALESCE(imported_order,0),visible FROM books WHERE id=?",[book.id]);}
            catch(_){row=await db.querySql('SELECT metadata,COALESCE(imported_order,0),visible FROM books WHERE id=?',[book.id]);}
          }else{row=await db.querySql('SELECT metadata,COALESCE(imported_order,0),visible FROM books WHERE id=?',[book.id]);}
          let metadata: Book; let visible=true;
          try {
            if (!row.goToFirstRow()) { throw new Error('Book missing'); }
            metadata = JSON.parse(row.getString(0)) as Book; metadata.importedOrder=row.getLong(1); visible=row.getLong(2)!==0;
            if(metadata.id!==book.id){throw new Error('Book identity changed');}
          } finally { row.close(); }
          if (!clearReadingData) {
            if (visible) { await Library.recordPortableMetadataInStore(db,metadata,false); await db.executeSql('UPDATE books SET visible=0 WHERE id=?', [book.id]); }
            db.commit(); readingSessionGate.revoke(book.id); return;
          }
          await Library.clearPortableReadingData(db,metadata);
          metadata.chapter=0; metadata.paragraph=0; metadata.character=0; metadata.lastRead=0;
          // Explicit checkbox names progress, marks and notes only. Lifetime
          // read_ms and independent listening/voice/replacement settings remain.
          await db.executeSql('UPDATE books SET metadata=?,visible=0,chapter=0,paragraph=0,character=0,last_read=0,progress_bp=0 WHERE id=?', [JSON.stringify(metadata), book.id]);
          await db.executeSql('DELETE FROM marks WHERE book_id=?', [book.id]);
          await db.executeSql('DELETE FROM notes WHERE book_id=?', [book.id]);
          await db.executeSql('DELETE FROM pending_reading_backup WHERE book_id=?', [book.id]);
          db.commit(); readingSessionGate.revoke(book.id);
        } catch (e) { db.rollBack(); throw e as Error; }
      });
      Library.progressQueue = task.catch(() => {});
      await task;RecentReadFeed.invalidate(book.id);
      if (clearReadingData && Library.current?.id === book.id) { Library.current = undefined; }
    }
  }
  private static readingDataBook(book: Book): ReadingDataBook {
    const result = new ReadingDataBook(); result.id = book.id; result.parserVersion = book.parserVersion; return result;
  }
  private static readingDataDraft(book: ReadingDataBook): ReadingDataArchive {
    const draft = new ReadingDataArchive(); draft.books = [book]; return draft;
  }
  private static async annotationOwner(tx: relationalStore.Transaction, id: string): Promise<Book | undefined> {
    const rows = await tx.querySql('SELECT metadata FROM books WHERE id=? AND visible=1',[id]);
    try { if (rows.goToFirstRow()) { return JSON.parse(rows.getString(0)) as Book; } return undefined; } finally { rows.close(); }
  }
  private static async annotationRow(tx: relationalStore.Transaction, id: string, isNote: boolean, bookId: string = ''): Promise<ReadingDataBook | undefined> {
    const sql = isNote ? 'SELECT a.book_id,a.chapter,a.paragraph,a.character,a.quote,a.text,b.metadata FROM notes a JOIN books b ON b.id=a.book_id WHERE a.id=?' :
      "SELECT a.book_id,a.chapter,a.paragraph,a.character,a.quote,'' AS text,b.metadata FROM marks a JOIN books b ON b.id=a.book_id WHERE a.id=?";
    const rows = await tx.querySql(sql + (bookId ? ' AND a.book_id=?' : ''),bookId ? [id,bookId] : [id]);
    try {
      if (!rows.goToFirstRow()) { return undefined; }
      const owner = JSON.parse(rows.getString(6)) as Book; if (owner.id !== rows.getString(0)) { throw new Error('Reading annotation owner changed'); }
      const result = Library.readingDataBook(owner); const item = new ReadingDataAnnotation(); item.id = id;
      item.chapter = rows.getLong(1); item.paragraph = rows.getLong(2); item.character = rows.getDouble(3); item.quote = rows.getString(4); item.text = rows.getString(5);
      if (isNote) { result.notes = [item]; } else { result.marks = [item]; } return result;
    } finally { rows.close(); }
  }
  static async mark(book: Book, quote: string): Promise<void> {
    const tx = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try {
      const owner = await Library.annotationOwner(tx,book.id);
      if (!owner || owner.id !== book.id || owner.parserVersion !== book.parserVersion) { throw new Error('Reading annotation owner changed'); }
      const id = book.id + ':' + book.chapter + ':' + book.paragraph + ':' + (book.character || 0);
      const clean = readingDataBoundedText(quote,100);
      const prior = await Library.annotationRow(tx,id,false,book.id);
      if (prior && prior.marks[0].quote === clean) { await tx.commit(); return; }
      await tx.execute('INSERT OR REPLACE INTO marks(id,book_id,chapter,paragraph,quote,character) VALUES(?,?,?,?,?,?)',[id,book.id,book.chapter,book.paragraph,clean,book.character || 0]);
      if (readingDataBookIdValid(owner.id)) {
        const draft = Library.readingDataBook(owner); const item = new ReadingDataAnnotation(); item.id = id; item.chapter = book.chapter;
        item.paragraph = book.paragraph; item.character = book.character || 0; item.quote = clean; draft.marks = [item];
        await ReadingDataRevisionJournal.recordInTransaction(tx,Library.readingDataDraft(draft));
      }
      await tx.commit();
    } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  // Reading-page bookmark flag needs only numeric anchors in the active chapter,
  // never all-book quotes, note bodies, or other chapters.
  static async markAnchors(id: string, chapter: number): Promise<Mark[]> {
    const rows = await Library.db().querySql('SELECT paragraph,character FROM marks WHERE book_id=? AND chapter=?', [id, chapter]);
    const result: Mark[] = [];
    try { while (rows.goToNextRow()) {
      const mark = new Mark(); mark.bookId = id; mark.chapter = chapter; mark.paragraph = rows.getLong(0); mark.character = rows.getDouble(1); result.push(mark);
    } } finally { rows.close(); }
    return result;
  }
  static async marks(id: string): Promise<Mark[]> {
    const rows = await Library.db().querySql('SELECT id,chapter,paragraph,quote,character FROM marks WHERE book_id=? ORDER BY chapter,paragraph,character', [id]); const result: Mark[] = [];
    try { while (rows.goToNextRow()) { const mark = new Mark(); mark.id = rows.getString(0); mark.bookId = id; mark.chapter = rows.getLong(1); mark.paragraph = rows.getLong(2); mark.quote = rows.getString(3); mark.character = rows.getDouble(4); result.push(mark); } }
    finally { rows.close(); } return result;
  }
  static async deleteMark(id: string): Promise<void> { await Library.deleteReadingAnnotation(id,false); }
  static async notes(id: string): Promise<Note[]> {
    const rows = await Library.db().querySql('SELECT id,chapter,paragraph,character,quote,text FROM notes WHERE book_id=? ORDER BY chapter,paragraph', [id]); const result: Note[] = [];
    try { while (rows.goToNextRow()) { const note = new Note(); note.id = rows.getString(0); note.bookId = id; note.chapter = rows.getLong(1); note.paragraph = rows.getLong(2); note.character = rows.getDouble(3); note.quote = rows.getString(4); note.text = rows.getString(5); result.push(note); } } finally { rows.close(); } return result;
  }
  static async note(book: Book, quote: string, text: string): Promise<void> {
    const tx = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try {
      const owner = await Library.annotationOwner(tx,book.id);
      if (!owner || owner.id !== book.id || owner.parserVersion !== book.parserVersion) { throw new Error('Reading annotation owner changed'); }
      const item = new ReadingDataAnnotation(); item.id = book.id + ':' + util.generateRandomUUID(true);
      item.chapter = book.chapter; item.paragraph = book.paragraph; item.character = book.character || 0;
      item.quote = readingDataBoundedText(quote,200); item.text = readingDataBoundedText(text,4000);
      await tx.execute('INSERT INTO notes(id,book_id,chapter,paragraph,character,quote,text) VALUES(?,?,?,?,?,?,?)',[item.id,book.id,item.chapter,item.paragraph,item.character,item.quote,item.text]);
      if (readingDataBookIdValid(owner.id)) { const draft = Library.readingDataBook(owner); draft.notes = [item]; await ReadingDataRevisionJournal.recordInTransaction(tx,Library.readingDataDraft(draft)); }
      await tx.commit();
    } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  static async updateNoteText(bookId: string, noteId: string, text: string): Promise<boolean> {
    if (!bookId || !noteId || !text.trim() || text.length > 4000) { return false; }
    const tx = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try {
      const record = await Library.annotationRow(tx,noteId,true,bookId);
      if (!record) { await tx.commit(); return false; }
      const content = readingDataBoundedText(text,4000);
      if (record.notes[0].text === content) { await tx.commit(); return true; }
      record.notes[0].text = content;
      await tx.execute('UPDATE notes SET text=? WHERE book_id=? AND id=?',[content,bookId,noteId]);
      if (readingDataBookIdValid(record.id)) { await ReadingDataRevisionJournal.recordInTransaction(tx,Library.readingDataDraft(record)); }
      await tx.commit(); return true;
    } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  private static async deleteReadingAnnotation(id: string,isNote: boolean): Promise<void> {
    const tx = await Library.db().createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try {
      const record = await Library.annotationRow(tx,id,isNote);
      if (!record) { await tx.commit(); return; }
      const item = new ReadingDataAnnotation(); item.id = id; item.deleted = true;
      const original = isNote ? record.notes[0] : record.marks[0];
      const remove: ReadingDataAnnotation[] = [item];
      if (readingDataBookIdValid(record.id)) {
        // Projected duplicate aliases that have no physical row belong to the
        // same visible logical bookmark/note. Tombstone these too, but never
        // erase a separate actual note row simply because its text matches.
        const journal = await ReadingDataRevisionJournal.snapshotBook(tx,record.id);
        const current = journal.books.find((b: ReadingDataBook): boolean => b.parserVersion === record.parserVersion);
        const aliases = current ? (isNote ? current.notes : current.marks) : [];
        for (const alias of aliases) {
          if (alias.deleted || alias.id === id || alias.chapter !== original.chapter || alias.paragraph !== original.paragraph || alias.character !== original.character ||
              (isNote && (alias.quote !== original.quote || alias.text !== original.text))) { continue; }
          if (!await Library.annotationRow(tx,alias.id,isNote,record.id)) { const tomb = new ReadingDataAnnotation(); tomb.id = alias.id; tomb.deleted = true; remove.push(tomb); }
        }
      }
      await tx.execute(isNote ? 'DELETE FROM notes WHERE id=? AND book_id=?' : 'DELETE FROM marks WHERE id=? AND book_id=?',[id,record.id]);
      if (readingDataBookIdValid(record.id)) {
        record.marks = isNote ? [] : remove; record.notes = isNote ? remove : [];
        await ReadingDataRevisionJournal.recordInTransaction(tx,Library.readingDataDraft(record));
      }
      await tx.commit();
    } catch (e) { try { await tx.rollback(); } catch (_) {} throw new Error((e as Error).message); }
  }
  static async deleteNote(id: string): Promise<void> { await Library.deleteReadingAnnotation(id,true); }
  static async setting(key: string, fallback: string): Promise<string> { return String(await Library.pref?.get(key, fallback) || fallback); }
  static async setSetting(key: string, value: string): Promise<void> { await Library.saveSettingsPreference(key,value); }
  /** Strict local preferences for explicit UI decisions and network consent. */
  static async readSettingsPreference(key: string, fallback: string): Promise<string> {
    await Library.settingsPreferenceQueue;
    const pref = Library.pref;
    if (!pref) { throw new Error('设置尚未就绪'); }
    return String(await pref.get(key, fallback));
  }

  static async saveSettingsPreference(key: string, value: string): Promise<void> {
    const relevant=key==='shelfType'||key==='bookGroups'||key==='readingDataOrganizationV2'||key.startsWith('shelfSort:')||key.startsWith('folderTitle:');if(relevant){ShelfRevision.markPresentation();}
    const task = Library.settingsPreferenceQueue.then(async (): Promise<void> => {
      const pref = Library.pref;
      if (!pref) { throw new Error('设置尚未就绪'); }
      if (READING_DATA_PREFERENCE_KEYS.includes(key) && key !== 'appAppearance') {
        await Library.commitPreferenceBatch(pref,[new PortablePreferenceWrite(key,value)]);
        return;
      }
      const hadValue = await pref.has(key);
      const previous = await pref.get(key, '');
      try {
        await pref.put(key, value);
        await pref.flush();
      } catch (_) {
        // Flush may fail after updating the local cache. Restore the old value
        // or remove the newly introduced key, without touching unrelated keys.
        try {
          if (hadValue) { await pref.put(key, previous); } else { await pref.delete(key); }
          await pref.flush();
        } catch (_) {}
        throw new Error('设置未保存，请重试');
      }
    });
    Library.settingsPreferenceQueue = task.catch((): void => {});
    try{await task;}finally{if(relevant){ShelfRevision.markPresentation();}}
  }

  /** V3 listening slot only: guard and compare-and-swap inside the shared
   * preferences queue; restore previous bytes if cancellation crosses flush. */
  static async saveListeningDataV3(value: string, expected: string, guard: () => boolean): Promise<void> {
    const key = 'latestListeningDataV3';
    const task = Library.settingsPreferenceQueue.then(async (): Promise<void> => {
      const pref = Library.pref;
      if (!pref || !guard()) { throw new Error('Listening data operation canceled'); }
      const had = await pref.has(key);
      const previous = await pref.get(key, '');
      if (String(previous) !== expected || !guard()) { throw new Error('Listening data changed; retry'); }
      try {
        await pref.put(key,value);
        if (!guard()) { throw new Error('Listening data operation canceled'); }
        await pref.flush();
        if (!guard()) { throw new Error('Listening data operation canceled'); }
      } catch (_) {
        try {
          if (had) { await pref.put(key,previous); } else { await pref.delete(key); }
          await pref.flush();
        } catch (_) { throw new Error('Listening data rollback not confirmed'); }
        throw new Error('Listening data not saved; previous value restored');
      }
    });
    Library.settingsPreferenceQueue = task.catch((): void => {});
    await task;
  }

  /** Atomically publish the organization journal and its legacy shelf projection.
   * No generic preference access, and guard/CAS are checked inside the shared queue. */
  static async saveOrganizationPreferences(journalKey: string, journal: string, groupText: string,
    guard: () => boolean, expectedJournal: string, expectedGroups: string): Promise<void> {
    if (journalKey !== 'readingDataOrganizationV2') { throw new Error('Invalid organization journal key'); }
    ShelfRevision.markPresentation();
    const task = Library.settingsPreferenceQueue.then(async (): Promise<void> => {
      const pref = Library.pref;
      if (!pref || !guard()) { throw new Error('Organization operation canceled'); }
      const hadJournal = await pref.has(journalKey); const hadGroups = await pref.has('bookGroups');
      const oldJournal = await pref.get(journalKey, ''); const oldGroups = await pref.get('bookGroups', '[]');
      if (String(oldJournal) !== expectedJournal || String(oldGroups) !== expectedGroups || !guard()) {
        throw new Error('Organization state changed; retry');
      }
      try {
        await pref.put(journalKey, journal); await pref.put('bookGroups', groupText);
        if (!guard()) { throw new Error('Organization operation canceled'); }
        await pref.flush();
      } catch (_) {
        try {
          if (hadJournal) { await pref.put(journalKey, oldJournal); } else { await pref.delete(journalKey); }
          if (hadGroups) { await pref.put('bookGroups', oldGroups); } else { await pref.delete('bookGroups'); }
          await pref.flush();
        } catch (_) {}
        throw new Error('Organization state was not saved');
      }
    });
    Library.settingsPreferenceQueue = task.catch((): void => {});
    try{await task;}finally{ShelfRevision.markPresentation();}
  }

  /** Dedicated local voice-profile journal and mixed-profile CAS. Source
   * profiles never leave local storage; only the V3 projection is exported. */
  static async saveSystemVoicePreferencesV3(profileText: string, orderText: string, journal: string,
    expectedProfiles: string, expectedOrder: string, expectedJournal: string, guard: () => boolean,
    catalogKey?: string, catalogText?: string, expectedCatalog?: string): Promise<void> {
    const task = Library.settingsPreferenceQueue.then(async (): Promise<void> => {
      const pref = Library.pref; if (!pref || !guard()) { throw new Error('Voice preference operation canceled'); }
      const keys: string[] = ['voiceProfiles','voiceOrder','readingDataSystemVoicesV3'];
      const expected: string[] = [expectedProfiles,expectedOrder,expectedJournal];
      const next: string[] = [profileText,orderText,journal];
      if (catalogKey !== undefined) {
        if ((catalogKey !== 'voices' && catalogKey !== 'plugins') || catalogText === undefined || expectedCatalog === undefined) {
          throw new Error('Invalid voice import preferences');
        }
        keys.push(catalogKey); expected.push(expectedCatalog); next.push(catalogText);
      }
      const previous: PortablePreferencePrevious[] = [];
      for (let i=0;i<keys.length;i++) {
        const raw = await pref.get(keys[i],i===2?'':'[]');
        if (String(raw)!==expected[i] || !guard()) { throw new Error('Voice preference state changed; retry'); }
        previous.push(new PortablePreferencePrevious(keys[i],await pref.has(keys[i]),raw));
      }
      try {
        for (let i=0;i<keys.length;i++) {
          if (!guard()) { throw new Error('Voice preference operation canceled'); }
          await pref.put(keys[i],next[i]);
        }
        if (!guard()) { throw new Error('Voice preference operation canceled'); }
        await pref.flush();
        if (!guard()) { throw new Error('Voice preference operation canceled'); }
      } catch (_) {
        try {
          for (const prior of previous) { if (prior.had) { await pref.put(prior.key,prior.value); } else { await pref.delete(prior.key); } }
          await pref.flush();
        } catch (_) { throw new Error('Voice preference rollback not confirmed'); }
        throw new Error('Voice preferences were not saved');
      }
    });
    Library.settingsPreferenceQueue = task.catch((): void => {});
    await task;
  }

  private static async portablePreferencesFrom(pref: preferences.Preferences, journal: ReadingDataArchive): Promise<ReadingDataArchive> {
    const archive = new ReadingDataArchive();
    for (const key of READING_DATA_PREFERENCE_KEYS) {
      if (key === 'appAppearance') { continue; }
      const raw = await pref.get(key, portablePreferenceDefault(key));
      if (typeof raw !== 'string' && typeof raw !== 'number' && typeof raw !== 'boolean') { continue; }
      const row = preferenceBaseline(key,localPortablePreference(key,raw),journal);
      if (row) { archive.preferences.push(row); }
    }
    return archive;
  }

  static async snapshotPortablePreferencesV2(): Promise<ReadingDataArchive> {
    let snapshot = new ReadingDataArchive();
    const task = Library.settingsPreferenceQueue.then(async (): Promise<void> => {
      const pref = Library.pref;
      if (!pref) { throw new Error('Preferences unavailable'); }
      snapshot = await Library.portablePreferencesFrom(pref,parsePreferenceJournal(String(await pref.get(READING_DATA_PREFERENCES_JOURNAL,''))));
    });
    Library.settingsPreferenceQueue = task.catch((): void => {});
    await task; return snapshot;
  }

  /** Shared queue, one prefs flush, compensating cache rollback. Only actual
   * value changes allocate a revision; unportable aliases are removed from the
   * journal and never appear in the exported archive. */
  private static async commitPreferenceBatch(pref: preferences.Preferences, writes: PortablePreferenceWrite[],
    guard: () => boolean = (): boolean => true, remote?: ReadingDataPreference[]): Promise<void> {
    if (!guard()) { throw new Error('Preference operation canceled'); }
    const journal = parsePreferenceJournal(String(await pref.get(READING_DATA_PREFERENCES_JOURNAL,'')));
    let journalChanged = false;
    if (remote) {
      for (const row of remote) {
        await ReadingDataRevisionJournal.observeRevision(Library.db(),row.revision);
        replacePreferenceRow(journal,row.key,row); journalChanged = true;
      }
    } else {
      const changed: PortablePreferenceWrite[] = [];
      for (const item of writes) {
        if (!READING_DATA_PREFERENCE_KEYS.includes(item.key) || item.key === 'appAppearance') { continue; }
        const raw = await pref.get(item.key,portablePreferenceDefault(item.key));
        if (typeof raw !== 'string' && typeof raw !== 'number' && typeof raw !== 'boolean') { continue; }
        if (typeof item.value !== 'string' && typeof item.value !== 'number' && typeof item.value !== 'boolean') { continue; }
        const before = localPortablePreference(item.key,raw); const after = localPortablePreference(item.key,item.value);
        if (before === after) { continue; }
        if (after === undefined) { replacePreferenceRow(journal,item.key); journalChanged = true; }
        else { changed.push(item); }
      }
      if (changed.length) {
        const revision = await ReadingDataRevisionJournal.reserveRevision(Library.db());
        for (const item of changed) {
          if (typeof item.value !== 'string' && typeof item.value !== 'number' && typeof item.value !== 'boolean') { continue; }
          const value = localPortablePreference(item.key,item.value);
          if (value !== undefined) { replacePreferenceRow(journal,item.key,preferenceRow(item.key,value,revision)); journalChanged = true; }
        }
      }
    }
    const relevant=writes.some((item:PortablePreferenceWrite):boolean=>item.key==='shelfType'||item.key==='bookGroups'||item.key==='readingDataOrganizationV2'||item.key.startsWith('shelfSort:')||item.key.startsWith('folderTitle:'));if(relevant){ShelfRevision.markPresentation();}
    const all = writes.slice();
    if (journalChanged) { all.push(new PortablePreferenceWrite(READING_DATA_PREFERENCES_JOURNAL,JSON.stringify(journal))); }
    const previous: PortablePreferencePrevious[] = [];
    for (const item of all) { previous.push(new PortablePreferencePrevious(item.key,await pref.has(item.key),await pref.get(item.key,''))); }
    try {
      for (const item of all) { if (!guard()) { throw new Error('Preference operation canceled'); } await pref.put(item.key,item.value); }
      if (!guard()) { throw new Error('Preference operation canceled'); }
      await pref.flush();
      if (!guard()) { throw new Error('Preference operation canceled'); }
    } catch (_) {
      try {
        for (const item of previous) { if (item.had) { await pref.put(item.key,item.value); } else { await pref.delete(item.key); } }
        await pref.flush();
      } catch (_) { throw new Error('Preference rollback not confirmed'); }
      throw new Error('Preferences not saved; previous values restored');
    }finally{if(relevant){ShelfRevision.markPresentation();}}
  }

  static async restorePortablePreferencesV2(candidate: ReadingDataArchive, guard: () => boolean, allowLegacyDefault: boolean = false, localReport?: ReadingDataDomainLocalResult): Promise<number> {
    const clean = parseReadingDataArchive(JSON.stringify(candidate));
    if (clean.books.length || clean.groups.length || clean.memberships.length || clean.rules.length || clean.globalRulesEnabled.length ||
        clean.preferences.some((row: ReadingDataPreference): boolean => row.key === 'appAppearance')) { throw new Error('Invalid preference scope'); }
    let count = 0;
    const task = Library.settingsPreferenceQueue.then(async (): Promise<void> => {
      const pref = Library.pref; if (!pref) { throw new Error('Preferences unavailable'); }
      if (!guard()) { throw new Error('Preference operation canceled'); }
      const journal = parsePreferenceJournal(String(await pref.get(READING_DATA_PREFERENCES_JOURNAL,'')));
      const local = await Library.portablePreferencesFrom(pref,journal);
      const plan = localReport ? localPreferenceUpdates(local,clean) : undefined;
      if (localReport && plan) { localReport.conflicts+=plan.conflicts; }
      const updates = plan ? plan.updates : preferenceUpdates(local,clean,allowLegacyDefault);
      // The explicit local policy has already proved a pristine default;
      // stamp only the resolved equal-zero conflict, within the serial queue.
      for (let i = 0; i < updates.length; i++) {
        const row = updates[i];
        const prior = local.preferences.find((item: ReadingDataPreference): boolean => item.key === row.key);
        if (allowLegacyDefault && prior && prior.revision.counter === 0 && row.revision.counter === 0 && prior.value !== row.value) {
          if (!guard()) { throw new Error('Preference operation canceled'); }
          updates[i] = preferenceRow(row.key,row.value,await ReadingDataRevisionJournal.reserveRevision(Library.db()));
        }
      }
      if (!updates.length) { return; }
      const writes = updates.map((row: ReadingDataPreference): PortablePreferenceWrite =>
        new PortablePreferenceWrite(row.key,storedPortablePreference(row.key,row.value)));
      if (updates.some((row: ReadingDataPreference): boolean => row.key === 'headerMargin' || row.key === 'footerMargin')) {
        writes.push(new PortablePreferenceWrite('readerEdgeLayoutRevision',READER_EDGE_LAYOUT_REVISION));
      }
      if (updates.some((row: ReadingDataPreference): boolean => row.key === 'bottomAlign')) {
        writes.push(new PortablePreferenceWrite('readerBottomAlignRevision',READER_BOTTOM_ALIGN_REVISION));
      }
      await Library.commitPreferenceBatch(pref,writes,guard,updates);
      const s = Library.style;
      for (const row of updates) {
        switch (row.key) {
          case 'animation': s.animation = String(row.value); break;
          case 'fontSize': s.fontSize = Number(row.value); break;
          case 'letterSpacing': s.letterSpacing = Number(row.value); break;
          case 'lineSpacing': s.lineSpacing = Number(row.value); break;
          case 'paragraphSpacing': s.paragraphSpacing = Number(row.value); break;
          case 'horizontalMargin': s.horizontalMargin = Number(row.value); break;
          case 'verticalMargin': s.verticalMargin = Number(row.value); break;
          case 'headerMargin': s.headerMargin = Number(row.value); break;
          case 'footerMargin': s.footerMargin = Number(row.value); break;
          case 'hideReadingStatusBar': s.hideReadingStatusBar = row.value === true; break;
          case 'traditional': s.traditional = row.value === true; break;
          case 'bottomAlign': s.bottomAlign = row.value === true; break;
          case 'theme': s.theme = String(row.value); break;
          case 'fontFamily': s.fontFamily = String(row.value); break;
        }
      }
      count = updates.length;
    });
    Library.settingsPreferenceQueue = task.catch((): void => {});
    await task; return count;
  }

  /** Snapshot only explicitly transferable preferences, never secrets, file
   * references, language/native appearance, plugin or network settings. */
  static async snapshotPortableSettings(): Promise<BackupPortableSettings> {
    await Library.settingsPreferenceQueue;
    const pref = Library.pref;
    if (!pref) { throw new Error('设置尚未就绪'); }
    const s = Library.style;
    const out = new BackupPortableSettings();
    out.shelfType = normalizeShelfMode(String(await pref.get('shelfType', 'classic')));
    out.mixAudio = String(await pref.get('mixAudio', 'false')) === 'true';
    out.volumePages = String(await pref.get('volumePages', 'false')) === 'true';
    out.screenTimeout = normalizeScreenTimeout(String(await pref.get('screenTimeout', '120')));
    out.animation = normalizePageMotion(s.animation);
    out.fontSize = s.fontSize; out.letterSpacing = s.letterSpacing; out.lineSpacing = s.lineSpacing;
    out.paragraphSpacing = s.paragraphSpacing; out.horizontalMargin = s.horizontalMargin; out.verticalMargin = s.verticalMargin;
    out.headerMargin = s.headerMargin; out.footerMargin = s.footerMargin;
    out.hideReadingStatusBar = s.hideReadingStatusBar; out.traditional = s.traditional;
    return parseBackupPortableSettings(out);
  }

  /** Confirmed portable settings are applied as one serialized preference batch.
   * Read-only snapshot and database restore are separate; no secret keys touched. */
  static async restorePortableSettings(candidate: BackupPortableSettings): Promise<void> {
    const value = parseBackupPortableSettings(candidate);
    const writes: PortablePreferenceWrite[] = [
      new PortablePreferenceWrite('shelfType', value.shelfType),
      new PortablePreferenceWrite('mixAudio', String(value.mixAudio)),
      new PortablePreferenceWrite('volumePages', String(value.volumePages)),
      new PortablePreferenceWrite('screenTimeout', String(value.screenTimeout)),
      new PortablePreferenceWrite('animation', value.animation),
      new PortablePreferenceWrite('fontSize', value.fontSize),
      new PortablePreferenceWrite('letterSpacing', value.letterSpacing),
      new PortablePreferenceWrite('lineSpacing', value.lineSpacing),
      new PortablePreferenceWrite('paragraphSpacing', value.paragraphSpacing),
      new PortablePreferenceWrite('horizontalMargin', value.horizontalMargin),
      new PortablePreferenceWrite('verticalMargin', value.verticalMargin),
      new PortablePreferenceWrite('headerMargin', value.headerMargin),
      new PortablePreferenceWrite('footerMargin', value.footerMargin),
      new PortablePreferenceWrite('hideReadingStatusBar', value.hideReadingStatusBar),
      new PortablePreferenceWrite('traditional', value.traditional),
      new PortablePreferenceWrite('readerEdgeLayoutRevision', READER_EDGE_LAYOUT_REVISION)
    ];
    const task = Library.settingsPreferenceQueue.then(async (): Promise<void> => {
      const pref = Library.pref;
      if (!pref) { throw new Error('设置尚未就绪'); }
      await Library.commitPreferenceBatch(pref,writes);
      // Publish only after preference flush succeeds; do not call styleSave
      // (would also write unrelated reading backgrounds/font files).
      const s = Library.style;
      s.animation = value.animation; s.fontSize = value.fontSize; s.letterSpacing = value.letterSpacing;
      s.lineSpacing = value.lineSpacing; s.paragraphSpacing = value.paragraphSpacing;
      s.horizontalMargin = value.horizontalMargin; s.verticalMargin = value.verticalMargin;
      s.headerMargin = value.headerMargin; s.footerMargin = value.footerMargin;
      s.hideReadingStatusBar = value.hideReadingStatusBar; s.traditional = value.traditional;
    });
    Library.settingsPreferenceQueue = task.catch((): void => {});
    await task;
  }
  private static async loadReadingStatusBar(): Promise<void> {
    // Older databases have no key. Only a persisted boolean false disables
    // default immersive reading; invalid or absent values leave it on.
    Library.style.hideReadingStatusBar = (await Library.pref?.get('hideReadingStatusBar', true)) !== false;
  }

  static async saveHideReadingStatusBar(value: boolean): Promise<void> {
    const task = Library.settingsPreferenceQueue.then(async (): Promise<void> => {
      const pref = Library.pref;
      if (!pref) { throw new Error('Preferences unavailable'); }
      if (value === Library.style.hideReadingStatusBar) { return; }
      await Library.commitPreferenceBatch(pref,[new PortablePreferenceWrite('hideReadingStatusBar',value)]);
      Library.style.hideReadingStatusBar = value;
    });
    Library.settingsPreferenceQueue = task.catch((): void => {});
    await task;
  }

  static async styleSave(): Promise<void> {
    const s = Library.style;
    const writes: PortablePreferenceWrite[] = [
      new PortablePreferenceWrite('fontSize',s.fontSize), new PortablePreferenceWrite('theme',s.theme),
      new PortablePreferenceWrite('letterSpacing',s.letterSpacing), new PortablePreferenceWrite('lineSpacing',s.lineSpacing),
      new PortablePreferenceWrite('paragraphSpacing',s.paragraphSpacing), new PortablePreferenceWrite('animation',s.animation),
      new PortablePreferenceWrite('horizontalMargin',s.horizontalMargin), new PortablePreferenceWrite('verticalMargin',s.verticalMargin),
      new PortablePreferenceWrite('headerMargin',s.headerMargin), new PortablePreferenceWrite('footerMargin',s.footerMargin),
      new PortablePreferenceWrite('traditional',s.traditional), new PortablePreferenceWrite('bottomAlign',s.bottomAlign),
      new PortablePreferenceWrite('readerBottomAlignRevision',READER_BOTTOM_ALIGN_REVISION),
      new PortablePreferenceWrite('fontFamily',s.fontFamily), new PortablePreferenceWrite('backgroundImage',s.backgroundImage)
    ];
    const task = Library.settingsPreferenceQueue.then(async (): Promise<void> => {
      const pref = Library.pref;
      if (!pref) { throw new Error('Preferences unavailable'); }
      // An initial viewport or reopen frequently repaginates with exactly
      // the already persisted style. Keep the queue/rollback path for every
      // real or missing value, but avoid needless puts and flush on a no-op.
      let unchanged = true;
      for (const item of writes) {
        if (!await pref.has(item.key) || await pref.get(item.key,'') !== item.value) { unchanged = false; break; }
      }
      if (!unchanged) { await Library.commitPreferenceBatch(pref,writes); }
    });
    Library.settingsPreferenceQueue = task.catch((): void => {});
    await task;
  }
  static async recent(): Promise<Book[]> {
    await Library.progressQueue.catch(() => {});
    const rows = await Library.db().querySql('SELECT metadata,chapter,paragraph,last_read,character FROM books WHERE visible=1 AND last_read>0 ORDER BY last_read DESC LIMIT 5'); const result: Book[] = [];
    try { while (rows.goToNextRow()) { const book = JSON.parse(rows.getString(0)) as Book; book.chapter = rows.getLong(1); book.paragraph = rows.getLong(2); book.lastRead = rows.getLong(3); book.character = rows.getDouble(4); result.push(book); } } finally { rows.close(); }
    await Library.refreshWorkTitles(result);
    return result;
  }
  static async root(uri: string): Promise<void> { await Library.db().executeSql('INSERT OR REPLACE INTO roots(uri) VALUES(?)', [uri]); }
  static async link(rootUri: string, bookId: string): Promise<void> {
    await Library.db().executeSql('INSERT OR IGNORE INTO folder_books(root_uri,book_id) VALUES(?,?)', [rootUri, bookId]);
  }
  static async groupExistingFolders(): Promise<boolean> {
    if (!Library.pref || await Library.pref.get('folderGroupingV1', false)) { return false; }
    const roots = await Library.roots();
    if (!roots.length) {
      await Library.pref.put('folderGroupingV1', true); await Library.pref.flush();
      return false;
    }
    const rows = await Library.db().querySql('SELECT id,metadata FROM books');
    const known: Map<string, string> = new Map();
    try { while (rows.goToNextRow()) { const book = JSON.parse(rows.getString(1)) as Book; known.set(book.uri, rows.getString(0)); } }
    finally { rows.close(); }
    let completed = true; let changed = false;
    for (const uri of roots) {
      try {
        await Library.activate(uri);
        for (const path of await BookTasks.folder(uri)) { const id = known.get(path); if (id) { await Library.link(uri, id); changed = true; } }
      } catch (_) { completed = false; }
    }
    if (completed) { await Library.pref.put('folderGroupingV1', true); await Library.pref.flush(); }
    return changed;
  }
  static async roots(): Promise<string[]> {
    const rows = await Library.db().querySql('SELECT uri FROM roots'); const result: string[] = [];
    try { while (rows.goToNextRow()) { result.push(rows.getString(0)); } } finally { rows.close(); } return result;
  }
  /** Guard only the content-entry paths which could make a selected orphan
   * visible while its history is being reset. No file deletion or sync switch. */
  static async withOrphanHistoryMaintenance<T>(operation: () => Promise<T>): Promise<T> {
    if (Library.orphanHistoryRunning || Library.bookAccessInFlight > 0 || Library.readerOpenId) { throw new Error('Book operation active'); }
    Library.orphanHistoryRunning = true;
    try { return await operation(); } finally { Library.orphanHistoryRunning = false; }
  }
  static async orphanHistoryEligible(id: string): Promise<boolean> {
    if (!Library.orphanHistoryRunning || !readingDataBookIdValid(id) || Library.readerOpenId===id) { return false; }
    const rows=await Library.db().querySql(ORPHAN_HISTORY_PROTECTION_SQL,[id,id,id,id,id]);
    try { return !rows.goToFirstRow(); } finally { rows.close(); }
  }
  /** The known reading/annotation tombstones are written before removing
   * live rows; the lifetime-duration column and all non-reading domains stay. */
  static async clearOrphanReadingHistory(active: () => boolean): Promise<number> {
    if (!Library.orphanHistoryRunning) { throw new Error('Cleanup admission missing'); }
    const task=Library.progressQueue.catch(()=>{}).then(async(): Promise<string[]> => {
      const check=():void=>{if(!active()){throw new Error('Cleanup canceled');}};
      const db=Library.db();check();db.beginTransaction();
      const removed:string[]=[];
      try {
        const candidates=await db.querySql(ORPHAN_HISTORY_CANDIDATE_SQL,[ORPHAN_HISTORY_MAX_IDS+1]);const ids:string[]=[];
        try { while(candidates.goToNextRow()){check();const id=candidates.getString(0);if(!readingDataBookIdValid(id)){continue;}ids.push(id);if(ids.length>ORPHAN_HISTORY_MAX_IDS){throw new Error('Too many history identities');}} }
        finally{candidates.close();}
        for(const id of ids){
          check();if(!(await Library.orphanHistoryEligible(id))){continue;}
          const row=await db.querySql("SELECT metadata,chapter,paragraph,character,last_read,progress_bp FROM books WHERE id=? AND visible=0",[id]);
          let book:Book|undefined;let position=false;let minimumTime=0;
          try{if(row.goToFirstRow()){book=JSON.parse(row.getString(0)) as Book;if(book.id!==id||!Number.isSafeInteger(book.parserVersion)||book.parserVersion<0){throw new Error('Invalid hidden identity');}minimumTime=row.getLong(4);position=minimumTime>0||row.getLong(1)>0||row.getLong(2)>0||row.getDouble(3)>0||row.getLong(5)>0;}}
          finally{row.close();}
          const journal=await ReadingDataRevisionJournal.snapshotBookStore(db,id);const pending=await PendingReadingDataV2.snapshotBookStore(db,id);
          const all=journal.books.concat(pending.books);let live=position;
          for(const item of all){if(item.progress){minimumTime=Math.max(minimumTime,item.progress.lastRead);live=live||item.progress.lastRead>0||item.progress.chapter>0||item.progress.paragraph>0||item.progress.character>0||item.progress.progressBp>0;}if(item.marks.some(m=>!m.deleted)||item.notes.some(n=>!n.deleted)){live=true;}}
          const local=await db.querySql('SELECT 1 FROM marks WHERE book_id=? UNION ALL SELECT 1 FROM notes WHERE book_id=? LIMIT 1',[id,id]);
          try{live=live||local.goToFirstRow();}finally{local.close();}
          if(!live){continue;}
          const known=!!book;if(!book){if(!all.length){continue;}book=new Book();book.id=id;book.parserVersion=all[0].parserVersion;}
          check();if(!(await Library.orphanHistoryEligible(id))){continue;}
          await Library.clearPortableReadingData(db,book,known,minimumTime);
          if(known){book.chapter=0;book.paragraph=0;book.character=0;book.lastRead=0;
            await db.executeSql('UPDATE books SET metadata=?,chapter=0,paragraph=0,character=0,last_read=0,progress_bp=0 WHERE id=? AND visible=0',[JSON.stringify(book),id]);}
          await db.executeSql('DELETE FROM marks WHERE book_id=?',[id]);await db.executeSql('DELETE FROM notes WHERE book_id=?',[id]);
          await db.executeSql('DELETE FROM pending_reading_backup WHERE book_id=?',[id]);removed.push(id);
          check();
        }
        check();db.commit();
      }catch(e){db.rollBack();throw e as Error;}
      for(const id of removed){readingSessionGate.revoke(id);if(Library.current?.id===id){Library.current=undefined;}RecentReadFeed.invalidate(id);}
      return removed;
    });
    Library.progressQueue=task.then(()=>{},()=>{});return (await task).length;
  }

}

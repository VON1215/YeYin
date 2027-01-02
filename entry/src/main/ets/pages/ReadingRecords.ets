import { appUiText } from '../service/AppUiText';
import { nativeDialogBackground, nativeDialogBlur } from '../service/NativeDialogAppearance';
import { FolderCoverImage } from '../components/FolderCoverImage';
import { BookmarkPreviewLoader } from '../service/BookmarkPreviewLoader';
import { bookmarkPreviewKey, bookmarkNeedsContext, rememberBookmarkPreview, formatBookmarkPreviewText, BOOKMARK_PAGE_SENTENCE_KEY } from '../model/BookmarkPreview';
import { AppRoutePort, AppRouteName, AppRouteParams, BoundAppRoute, unboundAppRoute } from '../navigation/AppRoutePort';
import { ReadingRecord } from '../model/ReadingRecord';
import { Book, ListSource } from '../model/Books';
import { Mark, Note } from '../model/Books';
import { Library } from '../service/Library';
import { ReadingRecordsWarm, readingRecordSnapshotsEqual } from '../service/ReadingRecordsWarm';
import { WindowStyle } from '../service/WindowStyle';
import { readingDateLabel, readingDuration, readingPercent, readingStatus } from '../service/ReadingTime';
import { ANNOTATION_ACTION_GAP, ANNOTATION_ROW_TRAILING, ANNOTATION_RECORD_SHEET_TRAILING, ANNOTATION_RECORD_HEADER_COMPENSATION } from '../model/AnnotationRowLayout';
import { PageHeader } from '../components/PageHeader';
import { AppIcon } from '../components/AppIcon';
import { TxtCover } from '../components/TxtCover';
import { isDefaultTxtCover } from '../model/TxtCovers';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';
import { READER_FLOATING_SHEET_SIDE, READER_FLOATING_SHEET_TOP, READER_FLOATING_SHEET_BOTTOM, READER_FLOATING_SHEET_RADIUS } from '../model/ReaderPanelLayout';

class RecordAnnotation {
  id: string = '';
  bookId: string = '';
  chapter: number = 0;
  paragraph: number = 0;
  character: number = 0;
  quote: string = '';
  text: string = '';
  revision: number = 0;
}

@Component
export struct ReadingRecordsBody {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  route: AppRoutePort = unboundAppRoute();
  @Prop @Watch('onHostVisibleChanged') hostVisible: boolean = true;
  @Prop params: AppRouteParams = {};
  @Prop @Watch('onNavigationShownChanged') navigationShown: boolean = true;
  @State records: ReadingRecord[] = [];
  private recordSource: ListSource<ReadingRecord> = new ListSource<ReadingRecord>();
  private initialLoadStarted: boolean = false;
  @State loading: boolean = true;
  @State error: string = '';
  @State canStartReading: boolean = false;
  @State showAnnotationSheet: boolean = false;
  @State detailRecord: ReadingRecord = new ReadingRecord();
  @State detailIndex: number = -1;
  @State expandedBookId: string = '';
  @State expandedKind: string = '';
  @State expandedItems: RecordAnnotation[] = [];
  @State private bookmarkPageSentence: boolean = true;
  @State private bookmarkPreviewQuotes: Map<string,string> = new Map<string,string>();
  private bookmarkPreviewLoader: BookmarkPreviewLoader = new BookmarkPreviewLoader();
  private visibleBookmarkPreviewKeys: Set<string> = new Set<string>();
  private detailPreviewBookKey:string='';
  private detailPreviewBookTask:Promise<Book|undefined>|undefined=undefined;
  @State detailLoading: boolean = false;
  @State detailError: string = '';
  @State detailDeleting: boolean = false;
  @State editBookId: string = '';
  @State editNoteId: string = '';
  @State editDraft: string = '';
  @State editError: string = '';
  @State editSaving: boolean = false;
  @State historyTotalMs: number = 0;
  @State historyTotalKnown: boolean = false;
  private detailGeneration: number = 0;
  private detailScroller: Scroller = new Scroller();
  private detailScrollViewportHeight: number = 0;
  private detailScrollClamp: boolean = false;
  @StorageProp('appUiResolvedThemeKey') @Watch('uiThemeChanged') themeKey: string = APP_UI_THEME_KEY;
  private startBook: Book | undefined = undefined;
  private now: number = Date.now();
  private pageShown: boolean = false;
  private recordLoadGeneration: number = 0;
  private openingReader: boolean = false;
  @State navigationInset: number = -1;
  private updateNavigationInset(): void { const inset = WindowStyle.cachedStatusBottomInset(); if (inset >= 0) { this.navigationInset = this.getUIContext().px2vp(inset); } }
  private uiThemeChanged(): void { if (this.pageShown) { const t: AppThemeTokens = this.tv(); WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg); } }
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  private annotationPanelSurface(): string { return this.themeKey === APP_UI_THEME_KEY ? this.tv().bg : this.tv().surface; }
  aboutToAppear(): void {
    const preview = ReadingRecordsWarm.take();
    if (preview) {
      this.records = preview.records; this.recordSource.replace(preview.records);
      this.historyTotalMs = preview.total; this.historyTotalKnown = preview.total >= 0;
    }
    this.updateNavigationInset(); this.route.setBackHandler((): boolean => this.consumeBack()); this.onHostVisibleChanged();
  }
  aboutToDisappear(): void { this.hidePage(); this.route.setBackHandler(undefined); }
  private onHostVisibleChanged(): void {
    if (this.hostVisible && !this.pageShown) { this.showPage(); }
    else if (!this.hostVisible && this.pageShown) { this.hidePage(); }
  }
  private showPage(): void { this.pageShown = true; this.openingReader = false;
    this.updateNavigationInset(); WindowStyle.statusTopInset().then((): void => { if (this.pageShown) { this.updateNavigationInset(); } });
    const t: AppThemeTokens = this.tv(); WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg);
    this.now = Date.now();
    this.closeDetails(); this.onNavigationShownChanged();
  }
  // Window colors and route ownership still activate in onWillShow. Defer only
  // this destination's database reads until the native layout is shown.
  private onNavigationShownChanged(): void {
    if (!this.pageShown || !this.navigationShown || this.initialLoadStarted) { return; }
    this.initialLoadStarted = true;
    this.load();
  }
  private hidePage(): void { if (!this.pageShown) { return; } this.pageShown = false; this.initialLoadStarted = false; this.recordLoadGeneration++; this.closeDetails(); }
  private consumeBack(): boolean { if (this.showAnnotationSheet) { this.requestCloseDetails(); return true; } return false; }
  private async load(): Promise<void> {
    const generation = ++this.recordLoadGeneration;
    const current = (): boolean => this.pageShown && generation === this.recordLoadGeneration;
    this.loading = true; this.error = '';
    try {
      let total = -1;
      const history = Library.totalReadingMs().then((value: number): void => {
        if (current()) { total = value; }
      }).catch(() => {});
      const records = await Library.readingRecords(current);
      await history;
      if (!current()) { return; }
      if (!readingRecordSnapshotsEqual(this.records, records)) { this.records = records; this.recordSource.replace(records); }
      this.historyTotalMs = Math.max(0, total); this.historyTotalKnown = total >= 0;
      if (!this.records.length) {
        const startBook = await this.firstAvailableBook(current);
        if (!current()) { return; }
        this.startBook = startBook;
        this.canStartReading = !!this.startBook;
      } else {
        this.startBook = undefined;
        this.canStartReading = false;
      }
    } catch (_) {
      if (!current()) { return; }
      this.records = []; this.recordSource.replace([]); this.historyTotalKnown = false;
      this.error = '阅读记录暂时无法读取，请稍后重试';
      this.startBook = undefined;
      this.canStartReading = false;
    }
    finally { if (current()) { this.loading = false; } }
  }
  private async firstAvailableBook(current:()=>boolean):Promise<Book|undefined>{
    try{return await Library.firstReadingBook(current);}catch(_){return undefined;}
  }
  private goShelf(): void {
    this.route.back();
  }
  private startReading(): void {
    const book = this.startBook;
    if (!book) { return; }
    this.openReaderBook(book);
  }
  private totalReadMs(): number { return this.historyTotalKnown ? this.historyTotalMs : this.records.reduce((sum: number, record: ReadingRecord) => sum + record.readMs, 0); }
  private statusLabel(record: ReadingRecord): string {
    const state = readingStatus(record.progressBp, record.book.lastRead, record.readMs);
    if (state === 'finished') { return '已读完'; }
    if (state === 'reading') { return '阅读中'; }
    return record.book.lastRead > 0 || record.readMs > 0 ? '已读过' : '未开始';
  }
  private open(record: ReadingRecord): void {
    if (this.loading || !this.pageShown) { return; }
    if (this.editNoteId || this.editSaving) { this.getUIContext().getPromptAction().showToast({ message: appUiText('请先保存或取消当前笔记', this.appUiLanguage) }); return; }
    this.openReaderBook(record.book);
  }
  private openReaderBook(book: Book): void {
    if (this.loading || !this.pageShown || !this.route.active() || this.openingReader) { return; }
    this.openingReader = true; const previous = Library.current; Library.current = book;
    this.route.push('Reader').catch((): void => {
      if (Library.current === book) { Library.current = previous; }
      this.openingReader = false;
      if (this.pageShown) { this.getUIContext().getPromptAction().showToast({ message: appUiText('暂时无法打开书籍，请重试', this.appUiLanguage) }); }
    });
  }
  private closeDetails(): void {
    this.bookmarkPreviewLoader?.cancel(); this.visibleBookmarkPreviewKeys?.clear();this.detailPreviewBookKey='';this.detailPreviewBookTask=undefined;
    this.showAnnotationSheet = false; this.detailGeneration++; this.expandedBookId = ''; this.expandedKind = '';
    this.expandedItems = []; this.detailLoading = false; this.detailError = ''; this.detailScrollClamp = false;
    this.editBookId = ''; this.editNoteId = ''; this.editDraft = ''; this.editError = '';
  }
  private requestCloseDetails(): boolean {
    if (this.editNoteId || this.editSaving) {
      this.getUIContext().getPromptAction().showToast({ message: appUiText('请先保存或取消当前笔记', this.appUiLanguage) }); return false;
    }
    if (this.detailDeleting) { return false; }
    this.closeDetails(); return true;
  }
  private fullPreviewBook(summary:Book):Promise<Book|undefined>{
    if(summary.chapters.length){return Promise.resolve(summary);}
    const key=summary.id+':'+summary.fingerprint+':'+summary.parserVersion;
    if(this.detailPreviewBookKey!==key||!this.detailPreviewBookTask){
      this.detailPreviewBookKey=key;
      this.detailPreviewBookTask=Library.find(summary.id,true).then((book:Book|undefined):Book|undefined=>
        book&&book.id===summary.id&&book.fingerprint===summary.fingerprint&&book.parserVersion===summary.parserVersion&&book.chapters.length?book:undefined).catch(()=>undefined);
    }
    return this.detailPreviewBookTask;
  }
  private requestBookmarkPreview(record: ReadingRecord, item: RecordAnnotation, visible: boolean): void {
    if (this.expandedKind !== 'marks'||!bookmarkNeedsContext(item)) { return; }
    const book=record.book, generation=this.detailGeneration;
    const key=bookmarkPreviewKey(book.id,book.fingerprint,book.parserVersion,item);
    if(!visible){this.visibleBookmarkPreviewKeys.delete(key);return;}
    this.visibleBookmarkPreviewKeys.add(key);
    if(this.bookmarkPreviewQuotes.has(key)){return;}
    const active=():boolean=>this.pageShown&&this.showAnnotationSheet&&this.detailGeneration===generation&&this.expandedBookId===book.id&&this.expandedKind==='marks'&&this.visibleBookmarkPreviewKeys.has(key);
    if(!active()){return;}
    // Projected records keep identity only. Lazily share one verified full
    // metadata read across visible previews, then the existing worker checks source.
    this.fullPreviewBook(book).then((full:Book|undefined):void=>{
      if(!active()||!full){return;}
      this.bookmarkPreviewLoader.request(full,item,active,
        (id:string,quote:string):void=>{this.bookmarkPreviewQuotes=rememberBookmarkPreview(this.bookmarkPreviewQuotes,id,quote);});
    });
  }
  private async readDetails(bookId: string, kind: string): Promise<RecordAnnotation[]> {
    const rows: Mark[] = kind === 'marks' ? await Library.marks(bookId) : await Library.notes(bookId);
    const items: RecordAnnotation[] = [];
    for (const row of rows) {
      if (row.bookId !== bookId || !row.id) { continue; }
      const item = new RecordAnnotation();
      item.id = row.id; item.bookId = row.bookId; item.chapter = row.chapter; item.paragraph = row.paragraph; item.character = row.character; item.quote = row.quote;
      if (kind === 'notes') { item.text = (row as Note).text; }
      items.push(item);
    }
    return items;
  }
  private async toggleDetails(record: ReadingRecord, kind: string): Promise<void> {
    if (this.loading || !this.pageShown) { return; }
    if (this.editNoteId || this.editSaving) { this.getUIContext().getPromptAction().showToast({ message: appUiText('请先保存或取消当前笔记', this.appUiLanguage) }); return; }
    if (kind !== 'marks' && kind !== 'notes' || !record.book.id) { return; }
    const bookId = record.book.id;
    if (this.expandedBookId === bookId && this.expandedKind === kind && !this.detailError) { this.closeDetails(); return; }
    const generation = ++this.detailGeneration;
    this.bookmarkPreviewLoader?.cancel();this.visibleBookmarkPreviewKeys?.clear();this.detailPreviewBookKey='';this.detailPreviewBookTask=undefined;
    this.detailRecord = record; this.detailIndex = this.records.findIndex((candidate: ReadingRecord) => candidate.book.id === bookId);
    this.expandedBookId = bookId; this.expandedKind = kind; this.expandedItems = []; this.detailLoading = true; this.detailError = '';
    this.showAnnotationSheet = true;
    try {
      const bookmarkMode = kind === 'marks' ? Library.setting(BOOKMARK_PAGE_SENTENCE_KEY, 'true').catch(():string=>'true') : Promise.resolve('true');
      const items = await this.readDetails(bookId, kind);
      const sentenceMode = await bookmarkMode;
      if (generation !== this.detailGeneration) { return; }
      if (kind === 'marks') { this.bookmarkPageSentence = sentenceMode === 'true'; }
      this.expandedItems = items;
      this.updateAnnotationCount(bookId, kind, items.length);
    } catch (_) {
      if (generation === this.detailGeneration) { this.detailError = '暂时无法读取，请点击重试'; }
    } finally {
      if (generation === this.detailGeneration) { this.detailLoading = false; }
    }
  }
  private updateAnnotationCount(bookId: string, kind: string, count: number): void {
    this.records = this.records.map((record: ReadingRecord): ReadingRecord => {
      if (record.book.id !== bookId) { return record; }
      const next = new ReadingRecord(); next.book = record.book; next.readMs = record.readMs; next.progressBp = record.progressBp;
      next.marks = kind === 'marks' ? count : record.marks; next.notes = kind === 'notes' ? count : record.notes;
      return next;
    });
    this.recordSource.replace(this.records);
  }
  private clampDetailScroll(contentHeight: number): void {
    if (!this.detailScrollClamp || !Number.isFinite(contentHeight) || contentHeight < 0 ||
      !Number.isFinite(this.detailScrollViewportHeight) || this.detailScrollViewportHeight <= 0) { return; }
    try {
      const offset = Number(this.detailScroller.currentOffset().yOffset);
      const max = Math.max(0, contentHeight - this.detailScrollViewportHeight);
      const clamped = Math.max(0, Math.min(offset, max));
      if (Number.isFinite(offset) && Math.abs(clamped - offset) > 0.5) {
        this.detailScroller.scrollTo({ xOffset: 0, yOffset: clamped });
      }
    } catch (_) {}
    this.detailScrollClamp = false;
  }
  private async deleteAnnotation(record: ReadingRecord, kind: string, item: RecordAnnotation): Promise<void> {
    const bookId = record.book.id; const generation = this.detailGeneration;
    if (this.editNoteId || this.editSaving || this.detailDeleting || this.detailLoading || item.bookId !== bookId || this.expandedBookId !== bookId ||
      this.expandedKind !== kind || !this.expandedItems.some((candidate: RecordAnnotation) => candidate.id === item.id)) { return; }
    const id = item.id; const name = kind === 'marks' ? '书签' : '笔记';
    this.detailDeleting = true;
    let confirmed = false;
    try {
      const result = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText(name === '书签' ? '删除书签？' : '删除笔记？', this.appUiLanguage), message: appUiText(name === '书签' ? '仅删除这条书签，不会更改阅读进度。' : '仅删除这条笔记，不会更改阅读进度。', this.appUiLanguage),
        buttons: [{ text: appUiText('取消', this.appUiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('删除', this.appUiLanguage), color: $r('app.color.app_dialog_danger') }]
      });
      if (result.index !== 1 || generation !== this.detailGeneration) { return; }
      confirmed = true;
      const remaining = this.expandedItems.filter((candidate: RecordAnnotation) => candidate.id !== id);
      if (kind === 'marks') { await Library.deleteMark(id); }
      else if (kind === 'notes') { await Library.deleteNote(id); }
      else { return; }
      // Commit succeeded: compact the current list now, without waiting for an
      // additional query. A reopened same-scope panel must not get stale rows.
      const currentScope = this.expandedBookId === bookId && this.expandedKind === kind;
      const compact = currentScope && !this.detailLoading ?
        this.expandedItems.filter((candidate: RecordAnnotation) => candidate.id !== id) : remaining;
      this.updateAnnotationCount(bookId, kind, compact.length);
      if (currentScope) {
        this.detailGeneration++; this.expandedItems = compact; this.detailLoading = false; this.detailError = '';
        this.detailScrollClamp = compact.length > 0;
      }
      // Reconcile authoritative data but avoid rebuilding equivalent rows,
      // retaining edited revisions and the settled scroll position.
      let items = compact;
      try { items = (await this.readDetails(bookId, kind)).filter((candidate: RecordAnnotation) => candidate.id !== id); } catch (_) {}
      if (items.length !== compact.length) { this.updateAnnotationCount(bookId, kind, items.length); }
      if (this.expandedBookId === bookId && this.expandedKind === kind) {
        const same = !this.detailLoading && items.length === this.expandedItems.length && items.every((candidate: RecordAnnotation, position: number): boolean => {
          const current = this.expandedItems[position];
          return candidate.id === current.id && candidate.bookId === current.bookId && candidate.chapter === current.chapter &&
            candidate.quote === current.quote && candidate.text === current.text;
        });
        this.detailGeneration++;
        if (!same) { this.expandedItems = items; this.detailScrollClamp = items.length > 0; }
        this.detailLoading = false; this.detailError = '';
      }
      this.getUIContext().getPromptAction().showToast({ message: appUiText('已删除', this.appUiLanguage) + name });
    } catch (_) {
      if (confirmed) { this.getUIContext().getPromptAction().showToast({ message: appUiText('删除失败，请重试', this.appUiLanguage) }); }
    } finally { this.detailDeleting = false; }
  }
  private beginNoteEdit(record: ReadingRecord, item: RecordAnnotation): void {
    if (this.editNoteId || this.editSaving || this.detailDeleting || this.detailLoading || this.expandedKind !== 'notes' ||
      this.expandedBookId !== record.book.id || item.bookId !== record.book.id ||
      !this.expandedItems.some((candidate: RecordAnnotation) => candidate.id === item.id)) { return; }
    this.editBookId = item.bookId; this.editNoteId = item.id; this.editDraft = item.text; this.editError = '';
  }
  private cancelNoteEdit(): void {
    if (this.editSaving) { return; }
    this.editBookId = ''; this.editNoteId = ''; this.editDraft = ''; this.editError = '';
  }
  private async saveNoteEdit(record: ReadingRecord, item: RecordAnnotation): Promise<void> {
    const bookId = record.book.id; const id = item.id; const generation = this.detailGeneration; const draft = this.editDraft;
    if (this.editSaving || this.detailDeleting || this.expandedKind !== 'notes' || this.expandedBookId !== bookId ||
      this.editBookId !== bookId || this.editNoteId !== id || item.bookId !== bookId ||
      !this.expandedItems.some((candidate: RecordAnnotation) => candidate.id === id) || !draft.trim() || draft.length > 4000) { return; }
    this.editSaving = true; this.editError = '';
    try {
      if (!await Library.updateNoteText(bookId, id, draft)) { throw new Error('Note not updated'); }
      if (generation !== this.detailGeneration || this.editBookId !== bookId || this.editNoteId !== id) { return; }
      this.expandedItems = this.expandedItems.map((candidate: RecordAnnotation): RecordAnnotation => {
        if (candidate.id !== id || candidate.bookId !== bookId) { return candidate; }
        const updated = new RecordAnnotation(); updated.id = candidate.id; updated.bookId = candidate.bookId;
        updated.chapter = candidate.chapter; updated.quote = candidate.quote; updated.text = draft; updated.revision = candidate.revision + 1; return updated;
      });
      this.editBookId = ''; this.editNoteId = ''; this.editDraft = '';
      this.getUIContext().getPromptAction().showToast({ message: appUiText('笔记已保存', this.appUiLanguage) });
    } catch (_) {
      if (generation === this.detailGeneration && this.editBookId === bookId && this.editNoteId === id) {
        this.editError = '保存失败，草稿已保留，请重试';
      }
    } finally { this.editSaving = false; }
  }
  private recordAccessibility(record: ReadingRecord): string {
    const title: string = record.book.title || '未命名书籍';
    const author: string = record.book.author || '未知作者';
    return title + '，' + author + '，' + this.statusLabel(record) + '，阅读进度 ' + readingPercent(record.progressBp) + '%，累计阅读 ' + readingDuration(record.readMs, (label: string): string => appUiText(label, this.appUiLanguage)) + '，书签 ' + record.marks + ' 个，笔记 ' + record.notes + ' 条，最近阅读 ' + readingDateLabel(record.book.lastRead, this.now, (label: string): string => appUiText(label, this.appUiLanguage));
  }
  @Builder recordCard(record: ReadingRecord, index: number) {
    Column({ space: 8 }) {
      Row({ space: 8 }) {
        Stack() {
          if (record.book.cover) {
            Stack(){FolderCoverImage({book:record.book,coverBackground:this.tv().accentSoft,mini:true,allowUpgrade:false})}.width('100%').height('100%').borderRadius(5).clip(true)
          } else if (isDefaultTxtCover(record.book.format, record.book.cover, record.book.folderUri)) {
            TxtCover({ title: record.book.title || '', bookId: record.book.id, compact: true })
          } else {
            Column() { AppIcon({ name: 'book-open', iconSize: 20 }) }.width('100%').height('100%').justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
          }
        }.width(40).height(56).backgroundColor(this.tv().accentSoft).borderRadius(6).clip(true).hitTestBehavior(HitTestMode.None)
        Column({ space: 4 }) {
          Text(record.book.title || appUiText('未命名书籍', this.appUiLanguage)).id('readingRecordTitle_' + index).fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.tv().text).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
          Text(record.book.author || appUiText('未知作者', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        Text(appUiText(this.statusLabel(record), this.appUiLanguage)).fontSize(12).fontColor(this.tv().accent).padding({ left: 8, right: 8, top: 4, bottom: 4 }).backgroundColor(readingStatus(record.progressBp, record.book.lastRead, record.readMs) === 'finished' ? this.tv().accentSoft : this.tv().surfaceAlt).borderRadius(10)
      }.width('100%').alignItems(VerticalAlign.Center)
      Column({ space: 6 }) {
        Row() {
          Text(appUiText('阅读进度', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted)
          Text(readingPercent(record.progressBp) + '%').id('readingRecordProgress_' + index).fontSize(12).fontColor(this.tv().accent).fontWeight(FontWeight.Medium).layoutWeight(1).textAlign(TextAlign.End)
        }.width('100%')
        Progress({ value: record.progressBp, total: 10000, type: ProgressType.Linear }).color(this.tv().accent).backgroundColor(this.tv().border).height(5).width('100%')
      }.width('100%')
      Row({ space: 8 }) {
        Button({ type: ButtonType.Normal }) {
          Row({ space: 4 }) {
            AppIcon({ name: 'bookmark', iconSize: 14, tone: this.expandedBookId === record.book.id && this.expandedKind === 'marks' ? 'accent' : 'normal' })
            Text(appUiText('书签 ', this.appUiLanguage) + record.marks).id('readingRecordMarks_' + index).fontSize(12).fontColor(this.expandedBookId === record.book.id && this.expandedKind === 'marks' ? this.tv().accent : this.tv().muted)
          }.justifyContent(FlexAlign.Center)
        }.id('readingRecordMarksAction_' + index).height(44).layoutWeight(1).padding(0).borderRadius(8).backgroundColor(this.expandedBookId === record.book.id && this.expandedKind === 'marks' ? this.tv().accentSoft : Color.Transparent).accessibilityRole(AccessibilityRoleType.BUTTON).accessibilityText(appUiText('书签 ', this.appUiLanguage) + record.marks).onClick(() => this.toggleDetails(record, 'marks'))
        Button({ type: ButtonType.Normal }) {
          Row({ space: 4 }) {
            AppIcon({ name: 'notebook-pen', iconSize: 14, tone: this.expandedBookId === record.book.id && this.expandedKind === 'notes' ? 'accent' : 'normal' })
            Text(appUiText('笔记 ', this.appUiLanguage) + record.notes).id('readingRecordNotes_' + index).fontSize(12).fontColor(this.expandedBookId === record.book.id && this.expandedKind === 'notes' ? this.tv().accent : this.tv().muted)
          }.justifyContent(FlexAlign.Center)
        }.id('readingRecordNotesAction_' + index).height(44).layoutWeight(1).padding(0).borderRadius(8).backgroundColor(this.expandedBookId === record.book.id && this.expandedKind === 'notes' ? this.tv().accentSoft : Color.Transparent).accessibilityRole(AccessibilityRoleType.BUTTON).accessibilityText(appUiText('笔记 ', this.appUiLanguage) + record.notes).onClick(() => this.toggleDetails(record, 'notes'))
        Button(appUiText('继续阅读', this.appUiLanguage)).id('readingRecordContinue_' + index).fontSize(12).fontColor(this.tv().accent).fontWeight(FontWeight.Medium).height(44).layoutWeight(1).padding(0).backgroundColor(Color.Transparent).accessibilityRole(AccessibilityRoleType.BUTTON).onClick(() => this.open(record))
      }.width('100%').alignItems(VerticalAlign.Center)
      Row({ space: 6 }) {
        Text(appUiText('累计阅读 ', this.appUiLanguage) + readingDuration(record.readMs, (label: string): string => appUiText(label, this.appUiLanguage))).id('readingRecordTime_' + index).fontSize(12).fontColor(this.tv().muted).layoutWeight(1).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(readingDateLabel(record.book.lastRead, this.now, (label: string): string => appUiText(label, this.appUiLanguage))).fontSize(12).fontColor(this.tv().muted).maxLines(1).flexShrink(0)
      }.width('100%').alignItems(VerticalAlign.Center)
    }.id('readingRecord_' + index).width('100%').padding(12).backgroundColor(this.tv().surface).border({ width: 1, color: this.tv().border }).borderRadius(14).accessibilityText(this.recordAccessibility(record))
  }
  @Builder annotationDetails(record: ReadingRecord, index: number) {
    Column() {
    Column({ space: 8 }) {
      Row({ space: 8 }) {
        Column({ space: 4 }) {
          Text(this.expandedKind === 'marks' ? appUiText('书签', this.appUiLanguage) : appUiText('笔记', this.appUiLanguage)).fontSize(20).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
          Text(record.book.title || appUiText('未命名书籍', this.appUiLanguage)).fontSize(13).fontColor(this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        Button({ type: ButtonType.Circle }) { AppIcon({ name: 'x', iconSize: 18 }) }.id('readingRecordDetailsClose')
          .width(44).height(44).backgroundColor(Color.Transparent).accessibilityText(appUiText('关闭弹窗', this.appUiLanguage)).onClick(() => this.requestCloseDetails())
      }.width('100%').padding({ right: ANNOTATION_RECORD_HEADER_COMPENSATION })
      if (!this.detailLoading && !this.detailError && !this.expandedItems.length) {
        Column() {
          Text(this.expandedKind === 'marks' ? appUiText('暂无书签', this.appUiLanguage) : appUiText('暂无笔记', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).width('100%').textAlign(TextAlign.Center)
        }.id('readingRecordDetailEmpty').width('100%').padding({ right: ANNOTATION_RECORD_HEADER_COMPENSATION }).layoutWeight(1).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
      } else {
      Scroll(this.detailScroller) {
      Column({ space: 8 }) {
      if (this.detailLoading) {
        Row({ space: 8 }) { LoadingProgress().width(18).height(18).color(this.tv().accent); Text(appUiText('正在读取', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted) }.width('100%')
      } else if (this.detailError) {
        Row({ space: 8 }) {
          Text(appUiText(this.detailError, this.appUiLanguage)).fontSize(12).fontColor(this.tv().dangerText).layoutWeight(1)
          Button(appUiText('重试', this.appUiLanguage)).height(44).fontSize(12).backgroundColor(Color.Transparent).fontColor(this.tv().accent).onClick(() => this.toggleDetails(record, this.expandedKind))
        }.width('100%')
      } else {
        ForEach(this.expandedItems, (item: RecordAnnotation, itemIndex: number) => {
          Row({ space: ANNOTATION_ACTION_GAP }) {
            Column({ space: 4 }) {
              Text(appUiText('第 ', this.appUiLanguage) + (item.chapter + 1) + appUiText(' 章', this.appUiLanguage)).fontSize(11).fontColor(this.tv().muted)
              if (item.quote) {
                if (this.expandedKind === 'marks') { Text(formatBookmarkPreviewText(this.bookmarkPreviewQuotes.get(bookmarkPreviewKey(record.book.id,record.book.fingerprint,record.book.parserVersion,item)) ?? item.quote, this.bookmarkPageSentence, item.character === 0)).fontSize(13).fontColor(this.tv().text).width('100%').maxLines(4).textOverflow({ overflow: TextOverflow.Ellipsis }) }
                else { Text(item.quote).fontSize(13).fontColor(this.tv().text).width('100%') }
              }
              if (this.expandedKind === 'notes') {
                if (this.editBookId === item.bookId && this.editNoteId === item.id) {
                  TextArea({ text: this.editDraft, placeholder: appUiText('编辑笔记', this.appUiLanguage) }).id('readingRecordEditInput_' + index + '_' + itemIndex)
                    .width('100%').height(112).maxLength(4000).fontSize(13).fontColor(this.tv().text).placeholderColor(this.tv().muted).backgroundColor(this.tv().field)
                    .enabled(!this.editSaving).onChange((value: string) => this.editDraft = value)
                  if (this.editError) { Text(appUiText(this.editError, this.appUiLanguage)).fontSize(12).fontColor(this.tv().dangerText) }
                  Row({ space: 8 }) {
                    Button(appUiText('取消', this.appUiLanguage)).id('readingRecordEditCancel_' + index + '_' + itemIndex).height(44).layoutWeight(1).fontSize(12).fontColor(this.tv().text).backgroundColor(Color.Transparent)
                      .enabled(!this.editSaving).onClick(() => this.cancelNoteEdit())
                    Button(this.editSaving ? appUiText('保存中', this.appUiLanguage) : appUiText('保存', this.appUiLanguage)).id('readingRecordEditSave_' + index + '_' + itemIndex).height(44).layoutWeight(1)
                      .fontSize(12).fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary)
                      .enabled(!this.editSaving && this.editDraft.trim().length > 0).onClick(() => this.saveNoteEdit(record, item))
                  }.width('100%')
                } else if (item.text) { Text(item.text).fontSize(13).fontColor(this.tv().text).width('100%') }
              }
            }.layoutWeight(1).alignItems(HorizontalAlign.Start)
            Column({ space: 4 }) {
            if (this.expandedKind === 'notes') {
              Button({ type: ButtonType.Circle }) { AppIcon({ name: 'square-pen', iconSize: 18 }) }
                .id('readingRecordEdit_' + index + '_' + itemIndex).width(44).height(44).backgroundColor(Color.Transparent)
                .accessibilityText(appUiText('编辑笔记', this.appUiLanguage)).enabled(!this.detailDeleting && !this.editSaving && !this.editNoteId)
                .onClick(() => this.beginNoteEdit(record, item))
            }
            Button({ type: ButtonType.Circle }) { AppIcon({ name: 'trash-2', iconSize: 16, tone: this.themeKey === APP_UI_THEME_KEY ? 'normal' : 'danger' }) }
              .id('readingRecordDelete_' + index + '_' + itemIndex).width(44).height(44).backgroundColor(this.themeKey === APP_UI_THEME_KEY ? this.tv().surface : Color.Transparent).border({ width: this.themeKey === APP_UI_THEME_KEY ? 0.5 : 0, color: this.tv().border })
              .accessibilityText(this.expandedKind === 'marks' ? appUiText('删除书签', this.appUiLanguage) : appUiText('删除笔记', this.appUiLanguage)).enabled(!this.detailDeleting && !this.editSaving && !this.editNoteId)
              .onClick(() => this.deleteAnnotation(record, this.expandedKind, item))
            }.alignItems(HorizontalAlign.Center)
          }.id('readingRecordAnnotationRow_' + index + '_' + itemIndex).width('100%').alignItems(VerticalAlign.Center).padding({ left: 8, right: ANNOTATION_ROW_TRAILING, top: 4, bottom: 4 }).backgroundColor(this.tv().surface).borderRadius(8)
            .onVisibleAreaChange([0.01], (visible: boolean, ratio: number): void => this.requestBookmarkPreview(record,item,visible&&ratio>0))
        }, (item: RecordAnnotation, itemIndex: number) => item.id + ':' + item.revision + ':' + itemIndex)
      }
      }.width('100%').alignItems(HorizontalAlign.Start).padding({ bottom: 8 }).onAreaChange((_, area) => this.clampDetailScroll(Number(area.height)))
      }.id('readingRecordDetailScroll').layoutWeight(1).width('100%').scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring).align(Alignment.TopStart)
        .onAreaChange((_, area) => { this.detailScrollViewportHeight = Number(area.height); })
      }
    }.id('readingRecordDetails_' + index).width('100%').height('100%').padding({ left: 12, right: ANNOTATION_RECORD_SHEET_TRAILING, top: 8, bottom: 8 }).backgroundColor(this.annotationPanelSurface())
      .border({ width: 0.5, color: this.tv().border }).borderRadius(READER_FLOATING_SHEET_RADIUS).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).clip(true)
    }.width('100%').height('100%').padding({ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE,
      top: READER_FLOATING_SHEET_TOP, bottom: READER_FLOATING_SHEET_BOTTOM })
  }
  @Builder emptyView() {
    Column({ space: 8 }) {
      Stack() { AppIcon({ name: 'book-open', iconSize: 26 }) }.width(56).height(56).backgroundColor(Color.Transparent)
      Text(appUiText('还没有阅读记录', this.appUiLanguage)).fontSize(18).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
      Text(appUiText('打开一本书开始阅读，时长、进度、书签和笔记会保存在这里', this.appUiLanguage)).fontSize(13).fontColor(this.tv().muted).textAlign(TextAlign.Center).lineHeight(21).width('86%')
      Row({ space: 8 }) {
        if (this.canStartReading) {
          Button(appUiText('开始阅读', this.appUiLanguage)).id('readingRecordsStartReading').layoutWeight(1).height(48).fontSize(15).fontWeight(FontWeight.Medium).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).onClick(() => this.startReading())
        }
        Button(appUiText('返回书架', this.appUiLanguage)).id('readingRecordsGoShelf').layoutWeight(1).height(48).fontSize(15).fontWeight(FontWeight.Medium).backgroundColor(this.canStartReading ? Color.Transparent : this.tv().primary).fontColor(this.canStartReading ? this.tv().text : this.tv().onPrimary).onClick(() => this.goShelf())
      }.width('100%').padding({ top: 8 })
    }.id('readingRecordsEmpty').width('100%').layoutWeight(1).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
  }

  build() {
    Stack() {
    Column() {
      PageHeader({ title: appUiText('阅读记录', this.appUiLanguage), onBack: (): void => { this.route.back(); } })
      if (this.loading || (!this.error && this.records.length > 0)) {
        Row({ space: 8 }) {
          Column({ space: 4 }) {
            Text(this.loading && !this.records.length ? appUiText('累计阅读', this.appUiLanguage) : this.historyTotalKnown ? appUiText('累计阅读（全部记录）', this.appUiLanguage) : appUiText('累计阅读（可见书籍）', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted)
            Text(this.loading && !this.records.length ? '—' : readingDuration(this.totalReadMs(), (label: string): string => appUiText(label, this.appUiLanguage))).id('readingRecordsTotalTime').fontSize(24).minFontSize(16).maxFontSize(24).heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST).fontWeight(FontWeight.Bold).fontColor(this.tv().text).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
          }.layoutWeight(1).alignItems(HorizontalAlign.Start)
          Column({ space: 4 }) {
            Text(appUiText('读过', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted)
            Text(this.loading && !this.records.length ? '—' : this.records.length + appUiText(' 本', this.appUiLanguage, this.records.length)).id('readingRecordsCount').fontSize(24).minFontSize(16).maxFontSize(24).heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST).fontWeight(FontWeight.Bold).fontColor(this.tv().text).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
          }.alignItems(HorizontalAlign.End)
        }.id('readingRecordsSummary').width('100%').padding(12).backgroundColor(this.tv().surface).borderRadius(16)
      }
      Stack() {
        List({ space: 8 }) {
          LazyForEach(this.recordSource, (record: ReadingRecord, index: number) => { ListItem() { this.recordCard(record, index) } }, (record: ReadingRecord, index: number) => record.book.id + ':' + index + ':' + record.readMs + ':' + record.progressBp + ':' + record.book.lastRead + ':' + record.marks + ':' + record.notes)
        }.cachedCount(2).id('readingRecordsList').height('100%').width('100%').padding({ top: 8 }).contentEndOffset(Math.max(0, this.navigationInset)).scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
        if (this.loading && !this.records.length) {
          Column({ space: 8 }) { LoadingProgress().width(28).height(28).color(this.tv().accent); Text(appUiText('正在读取历史记录', this.appUiLanguage)).fontSize(13).fontColor(this.tv().muted) }.width('100%').height('100%').justifyContent(FlexAlign.Center)
        } else if (this.error) {
          Column({ space: 8 }) {
            Text(appUiText(this.error, this.appUiLanguage)).id('readingRecordsError').fontSize(14).fontColor(this.tv().dangerText).textAlign(TextAlign.Center)
            Button(appUiText('重新读取', this.appUiLanguage)).id('readingRecordsRetry').height(44).fontColor(this.tv().onPrimary).fontSize(14).backgroundColor(this.tv().primary).onClick(() => this.load())
          }.width('100%').height('100%').justifyContent(FlexAlign.Center)
        } else if (!this.records.length) {
          this.emptyView()
        }
      }.width('100%').layoutWeight(1)
    }.id('readingRecordsPage').width('100%').height('100%').padding({ left: 16, right: 16, top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0) }).backgroundColor(this.tv().bg)
      .bindSheet($$this.showAnnotationSheet, this.annotationDetails(this.detailRecord, this.detailIndex), {
        height: '80%', showClose: false, keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE,
        maskColor: Color.Transparent, backgroundColor: Color.Transparent, mode: SheetMode.EMBEDDED,
        onWillDismiss: (action: DismissSheetAction): void => { if (this.requestCloseDetails()) { action.dismiss(); } },
        onDisappear: (): void => { if (!this.showAnnotationSheet && this.expandedBookId) { this.closeDetails(); } }
      })
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.navigationInset >= 0 ? LayoutPolicy.matchParent : '100%')).backgroundColor(this.tv().bg)
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : [])
      .background(this.tv().bg, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
  }
}

@Entry
@Component
struct ReadingRecords {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @State private pageVisible: boolean = false;
  @StorageProp('readingAppActive') private appActive: boolean = true;
  private route: AppRoutePort = new BoundAppRoute({
    active: (): boolean => this.pageVisible && this.appActive,
    push: async (name: AppRouteName, params: AppRouteParams): Promise<void> => {
      await this.getUIContext().getRouter().pushUrl({ url: 'pages/' + name, params: params });
    },
    pop: (): void => this.getUIContext().getRouter().back(),
    popToIndex: (): void => this.getUIContext().getRouter().back({ url: 'pages/Index' })
  });
  onPageShow(): void { this.pageVisible = true; }
  onPageHide(): void { this.pageVisible = false; }
  aboutToDisappear(): void { this.pageVisible = false; this.route.setBackHandler(undefined); }
  onBackPress(): boolean { this.route.back(); return true; }
  build() { Stack() { ReadingRecordsBody({ route: this.route, hostVisible: this.pageVisible && this.appActive, params: {} }) }.width('100%').height('100%') }
}

import { Book } from '../model/Books';
import { AppRouteName, AppRouteParams, AppRoutePort, BoundAppRoute } from '../navigation/AppRoutePort';
import { Library } from '../service/Library';
import { BookTasks } from '../service/BookTasks';
import { Speech } from '../service/Speech';
import { requestGenerationLogin } from '../components/GenerationLoginAction';
import { PunctuationModifier } from '../service/PunctuationModifier';
import { SpeechSegment, speechSegments } from '../service/SpeechSegments';
import { ReplacementStore } from '../service/ReplacementStore';
import { replaceText } from '../service/Replacements';
import { PlayerSentence, PlayerParagraph, playerParagraphRenderKey, toPlayerSentences, playerSentenceIndex, adjacentPlayerSentence, playerStatusLabel, playerProgressLabel, playerBlockFontSize, playerBlockLineHeight, playerTextIndent, playerParagraphGap, playerListGutter, playerTextInset } from '../service/PlayerView';
import { PlayerParagraphSource } from '../service/PlayerParagraphSource';
import { readingSessionGate } from '../service/ReadingSessionGate';
import { playerChapterCache, playerChapterCacheKey, pickPlayerBook, parsePlayerSpeechAnchor, PlayerSpeechAnchor } from '../service/PlayerLoad';
import { PlayerFollowScroll, PLAYER_FOLLOW_RESUME_MS } from '../service/PlayerFollowScroll';
import { PlayerChapterNavigation } from '../service/PlayerChapterNavigation';
import { chapterHeading } from '../service/Pagination';
import { ChineseText } from '../service/ChineseText';
import { SystemFontCatalog } from '../service/FontCatalog';
import { WindowStyle } from '../service/WindowStyle';
import { ReaderSpeechAnchor, captureReaderSpeechAnchor } from '../service/ReaderSpeechReturn';
import { settingsBackdropTransition } from '../components/SettingsMotion';
import { PageHeader } from '../components/PageHeader';
import { AppIcon } from '../components/AppIcon';
import { ListeningPanel } from '../components/ListeningPanel';
import { listeningPanelHeight } from '../model/ListeningPanelLayout';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';
import { speechHighlightBackground, speechHighlightInk } from '../model/ColorContrast';


const PLAYER_EDGE_FADE: number = 26;
const PLAYER_CHAPTER_ICON_SIZE: number = 24;
const PLAYER_SENTENCE_ICON_SIZE: number = 20;
const PLAYER_ROUND_CONTROL_SIZE: number = 46;
const PLAYER_ROUND_CONTENT_SIZE: number = 36;

@Component
export struct PlayerBody {
  @Prop @Watch('onHostVisibleChanged') hostVisible: boolean = true;
  @Prop params: AppRouteParams = {};
  route: AppRoutePort = new BoundAppRoute({
    active: (): boolean => false, push: async (_: AppRouteName, __: AppRouteParams): Promise<void> => { throw new Error('Player route not bound'); },
    pop: (): void => {}, popToIndex: (): void => {}
  });
  @State book: Book = new Book();
  @State sentences: PlayerSentence[] = [];
  @State chapter: number = 0;
  @State @Watch('activeSentenceChanged') activeIndex: number = -1;
  @State playing: boolean = false;
  @State sessionActive: boolean = false;
  @State liveStatus: string = '';
  @State loading: boolean = true;
  @State loadingChapter: number = -1;
  @State error: string = '';
  @State notice: string = '';
  @State noBook: boolean = false;
  @State readerFontSize: number = 22;
  @State navigationInset: number = -1;
  @State floatingControlsHeight: number = 60;
  @State readerLineSpacing: number = 10;
  @State readerLetterSpacing: number = 0;
  @State readerParagraphSpacing: number = 14;
  @State readerHorizontalMargin: number = 24;
  @State readerTraditional: boolean = false;
  @State readerFontFamily: string = '';
  @State showListening: boolean = false;
  @State listeningColorOpen: boolean = false;
  @State highlightColor: string = '#dce6c9';
  private highlightRevision: number = 0;
  @StorageProp('appUiResolvedThemeKey') @Watch('applyAppearanceWindow') themeKey: string = APP_UI_THEME_KEY;
  private appAppearanceVisible: boolean = false;
  private scroller: Scroller = new Scroller();
  private paragraphSource: PlayerParagraphSource = new PlayerParagraphSource();
  private textList: string[] = [];
  private stateOff: (() => void) | undefined = undefined;
  private positionOff: (() => void) | undefined = undefined;
  private loadGeneration: number = 0;
  private pendingStartIndex: number = -1;
  private routeRetryPending: boolean = false;
  private generationLoginPending: boolean = false;
  private chapterNavigation: PlayerChapterNavigation = new PlayerChapterNavigation();
  private scrollTimer: number = -1;
  private resumeFollowTimer: number = -1;
  private followScroll: PlayerFollowScroll = new PlayerFollowScroll();
  private boundBookId: string = '';
  private retryLoad: (() => void) | undefined = undefined;
  private pageReady: boolean = false;
  private showPrewarm: boolean = false;
  private listeningBackHandler: (() => boolean) | undefined = undefined;
  private speechAnchor: PlayerSpeechAnchor | undefined = undefined;
  private fromShelfListening: boolean = false;
  private returningToReader: boolean = false;
  private allowRoutePop: boolean = false;

  aboutToAppear(): void {
    this.route.setBackHandler((): boolean => this.consumeBack());
    this.readSpeechAnchor();
    this.attachSpeech();
    this.syncReaderTypography();
    this.showPrewarm = true;
    this.initialize();
    this.onHostVisibleChanged();
  }
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  private applyAppearanceWindow(): void {
    if (!this.appAppearanceVisible) { return; }
    const t: AppThemeTokens = this.tv();
    WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg);
  }
  private syncReaderTypography(): void {
    const s = Library.style;
    this.readerFontSize = s.fontSize > 0 ? s.fontSize : 22;
    this.readerLineSpacing = s.lineSpacing;
    this.readerLetterSpacing = s.letterSpacing;
    this.readerParagraphSpacing = s.paragraphSpacing;
    this.readerHorizontalMargin = s.horizontalMargin;
    this.readerTraditional = s.traditional;
    this.readerFontFamily = s.fontFamily;
  }
  private readerFont(): string { return SystemFontCatalog.renderFamily(this.readerFontFamily); }
  private sentenceFontSize(sentence: PlayerSentence): number {
    return playerBlockFontSize(this.readerFontSize, sentence.heading);
  }
  private sentenceLineHeight(sentence: PlayerSentence): number {
    return playerBlockLineHeight(this.readerFontSize, this.readerLineSpacing, sentence.heading);
  }
  private sentenceTextIndent(sentence: PlayerSentence): number {
    return playerTextIndent(this.readerFontSize, this.readerLetterSpacing, sentence.heading, sentence.start === 0);
  }
  private sentenceGapBefore(index: number): number {
    if (index <= 0 || index >= this.sentences.length) { return 0; }
    return playerParagraphGap(this.readerParagraphSpacing, this.sentences[index - 1].paragraph, this.sentences[index].paragraph);
  }
  private sentenceGutter(): number { return playerListGutter(this.readerHorizontalMargin); }
  private sentenceInset(): number { return playerTextInset(this.readerHorizontalMargin); }
  @State private playerViewportHeight:number=0;
  private bottomInset(): number { return Math.max(0, this.navigationInset); }
  private listeningScrimHeight():Length{return this.playerViewportHeight>0?Math.max(0,this.playerViewportHeight-this.bottomInset()):'100%';}
  private bottomFadeHeight(): number { return PLAYER_EDGE_FADE + this.bottomInset(); }
  private updateNavigationInset(): void {
    const inset = WindowStyle.cachedStatusBottomInset();
    if (inset >= 0) { this.navigationInset = this.getUIContext().px2vp(inset); }
  }
  private transcriptEndOffset(): number {
    return this.bottomInset() + Math.max(PLAYER_EDGE_FADE, this.floatingControlsHeight) + 4;
  }
  private activeSentenceChanged(): void { this.paragraphSource.setActive(this.activeIndex); }
  private setHighlightColor(value:string):void {
    this.highlightRevision++;
    const color=speechHighlightBackground(value);
    if(this.highlightColor===color){return;}
    this.highlightColor=color;this.paragraphSource.invalidateActive(this.activeIndex);
  }
  private paragraphGapBefore(paragraph: PlayerParagraph): number { return paragraph.index > 0 ? Math.max(0, this.readerParagraphSpacing) : 0; }
  private onHostVisibleChanged(): void {
    if (this.appAppearanceVisible === this.hostVisible) { return; }
    if (this.hostVisible) { this.showPage(); } else { this.hidePage(); }
  }
  private showPage(): void {
    this.appAppearanceVisible = true; this.updateNavigationInset(); this.applyAppearanceWindow();
    if (this.returningToReader) { this.returningToReader = false; }
    this.attachSpeech();
    WindowStyle.statusTopInset().then((): void => { if (this.appAppearanceVisible) { this.updateNavigationInset(); } });
    this.pageReady = true;
    this.syncReaderTypography();
    const highlightRequest=++this.highlightRevision;
    Library.setting('speechHighlight', '#dce6c9').then((v: string): void => {
      if(this.appAppearanceVisible && highlightRequest===this.highlightRevision){this.setHighlightColor(v);}
    }).catch(()=>{});
    if (this.showPrewarm) {
      this.showPrewarm = false;
      if (this.sentences.length && this.activeIndex >= 0) { this.scrollToActive(true); }
      return;
    }
    this.initialize();
  }
  private hidePage(): void {
    if(!this.appAppearanceVisible){return;}
    this.appAppearanceVisible = false;
    // Native OUT retains this page's last sealed text; stop only its UI
    // subscriber and obsolete chapter/scroll work, never the live audio.
    this.pageReady=false;this.loadGeneration++;
    if(this.scrollTimer>=0){clearTimeout(this.scrollTimer);this.scrollTimer=-1;}
    if(this.resumeFollowTimer>=0){clearTimeout(this.resumeFollowTimer);this.resumeFollowTimer=-1;}
    this.followScroll.reset();this.detachSpeech();
  }
  private consumeBack(): boolean {
    if (this.allowRoutePop) { return false; }
    if (this.showListening) {
      if (this.listeningBackHandler && this.listeningBackHandler()) { return true; }
      this.showListening = false;
      return true;
    }
    if (this.fromShelfListening) { this.returnFromPlayer(); return true; }
    return false;
  }
  aboutToDisappear(): void {
    this.route.setBackHandler(undefined);
    this.appAppearanceVisible = false;
    this.pageReady = false;
    this.loadGeneration++;
    if (this.scrollTimer >= 0) { clearTimeout(this.scrollTimer); this.scrollTimer = -1; }
    if (this.resumeFollowTimer >= 0) { clearTimeout(this.resumeFollowTimer); this.resumeFollowTimer = -1; }
    this.followScroll.reset();
    this.detachSpeech();
  }
  private attachSpeech(): void {
    if (this.stateOff) { return; }
    this.stateOff = Speech.subscribeState((status: string, playing: boolean): void => { this.onSpeechState(status, playing); });
    this.positionOff = Speech.subscribePosition((chapter: number, paragraph: number, character: number): void => { this.onSpeechPosition(chapter, paragraph, character); });
  }
  private detachSpeech(): void {
    if (this.stateOff) { this.stateOff(); this.stateOff = undefined; }
    if (this.positionOff) { this.positionOff(); this.positionOff = undefined; }
  }
  private isSameBook(): boolean { return !!this.book.id && Speech.activeBookId === this.book.id; }
  private statusView(): string {
    if (this.playing && (this.liveStatus.indexOf('正在朗读') === 0 || !this.liveStatus)) { return 'AI生成·朗读'; }
    if (this.loading && this.loadingChapter >= 0) { return '正在加载'; }
    if (this.playing) { return this.liveStatus; }
    if (this.sessionActive) { return '已暂停'; }
    return playerStatusLabel(false, false);
  }
  private chapterTitleAt(chapter: number): string {
    if (chapter >= 0 && chapter < this.book.chapters.length) {
      const title = this.book.chapters[chapter].title;
      if (title) { return this.readerTraditional ? ChineseText.display(title) : title; }
    }
    return this.book.chapters.length ? '第 ' + (chapter + 1) + ' 节' : '';
  }
  private chapterTitle(): string { return this.chapterTitleAt(this.chapter); }
  private fadeColor(opaque: boolean): string {
    const raw: string = this.tv().bg.replace('#', '');
    const rgb: string = raw.length === 8 ? raw.substring(2) : raw;
    return '#' + (opaque ? 'ff' : '00') + rgb;
  }
  private headerBookTitle(): string { return this.book.title || (this.loading ? '正在打开书…' : '暂无正在阅读'); }
  private headerChapterTitle(): string {
    if (this.noBook) { return ''; }
    if (this.loading && this.loadingChapter >= 0) { return '正在加载：' + this.chapterTitleAt(this.loadingChapter); }
    return this.chapterTitle();
  }
  private headerSentenceProgress(): string {
    if (this.noBook || (this.loading && this.loadingChapter >= 0)) { return ''; }
    return playerProgressLabel(this.activeIndex, this.sentences.length);
  }
  private canPrevious(): boolean { return this.activeIndex > 0 || this.chapter > 0; }
  private canNext(): boolean {
    if (this.activeIndex < 0) { return false; }
    return this.activeIndex < this.sentences.length - 1 || this.chapter < this.book.chapters.length - 1;
  }
  private canPreviousChapter(): boolean { return this.chapter > 0; }
  private canNextChapter(): boolean { return this.chapter < this.book.chapters.length - 1; }
  private openVoiceRoles(): void {
    if (!this.book.id) { return; }
    this.notice = '';
    this.listeningColorOpen = false;
    this.showListening = true;
  }
  // Do not change the native detent while its exit animation is running.
  private finishListeningDismiss(): void { if (!this.showListening) { this.listeningColorOpen = false; } }
  private readSpeechAnchor(): void {
    this.speechAnchor = undefined; this.fromShelfListening = false;
    try {
      const params = this.params;
      this.fromShelfListening = params?.fromShelfListening === true;
      const raw: string = params && typeof params.playerSpeechAnchor === 'string' ? params.playerSpeechAnchor : '';
      this.speechAnchor = parsePlayerSpeechAnchor(raw);
    } catch (_) {
      this.speechAnchor = undefined;
    }
  }
  private popPlayerRoute(noReader: boolean = false): void {
    this.allowRoutePop = true;
    try {
      if (noReader && this.route.returnToReader) { this.route.backToIndex(); }
      else { this.route.back(); }
    } finally { this.allowRoutePop = false; }
  }
  private returnFromPlayer(): void {
    if (!this.fromShelfListening) { this.popPlayerRoute(); return; }
    if (this.returningToReader) { return; }
    const id=this.boundBookId || this.speechAnchor?.book.id || this.book.id;
    const matchedSession=Speech.activeBookId===id ? Speech.sessionBook() : undefined;
    const source:Book|undefined=matchedSession?.id===id ? matchedSession : (this.book.id===id ? this.book : undefined);
    if(!source || !id || !source.chapters.length){this.popPlayerRoute(true);return;}
    const sessionId=matchedSession?.id===id ? Speech.sessionId() : -1;
    const live=matchedSession?.id===id && Speech.playing && Speech.status.startsWith('正在朗读') && Speech.position.bookId===id;
    const sentence=this.book.id===id && this.activeIndex>=0 && this.activeIndex<this.sentences.length ? this.sentences[this.activeIndex] : undefined;
    const chapter=live ? Speech.position.chapter : (matchedSession?.id===id ? matchedSession.chapter : (sentence ? this.chapter : source.chapter));
    const paragraph=live ? Speech.position.paragraph : (matchedSession?.id===id ? matchedSession.paragraph : (sentence ? sentence.paragraph : source.paragraph));
    const character=live ? Speech.position.character : (matchedSession?.id===id ? matchedSession.character : (sentence ? sentence.start : source.character));
    const anchor:ReaderSpeechAnchor|undefined=captureReaderSpeechAnchor(id,source.fingerprint,source.parserVersion,source.chapters.length,sessionId,chapter,paragraph,character);
    if(!anchor || (sessionId>=0&&(Speech.activeBookId!==id||Speech.sessionId()!==sessionId))){this.popPlayerRoute(true);return;}
    this.returningToReader=true;
    // Only the selected identity/preview crosses the native back gate. Reader
    // consumes the strict prepared Book and the captured speech anchor separately;
    // never serialize the entire indexed source on this animation frame or
    // share its mutable chapter/TOC arrays with the incoming destination.
    const selected=new Book();
    selected.id=id;selected.title=source.title;selected.format=source.format;
    selected.fingerprint=source.fingerprint;selected.parserVersion=source.parserVersion;
    const previous=Library.current;Library.current=selected;
    const token=Library.beginReaderOpen(id);
    const failed=():void=>{
      Library.cancelReaderOpen(token);if(Library.current===selected){Library.current=previous;}
      this.returningToReader=false;this.notice='暂时无法打开阅读页，请重试。';
    };
    try{
      const raw=JSON.stringify(anchor);
      if(this.route.returnToReader){if(!this.route.returnToReader(raw)){failed();}}
      else {this.route.push('Reader', { readerSpeechAnchor: raw, fromShelfPlayerReturn: true }).catch(()=>failed());}
    }
    catch(_){failed();}
  }
  private initialBook(bookId: string): Book | undefined {
    const session = Speech.activeBookId === bookId ? Speech.sessionBook() : undefined;
    const current = this.book.id === bookId && this.book.chapters.length > 0 ? this.book : Library.current;
    return pickPlayerBook(bookId, session, current);
  }
  private chapterCacheKey(book: Book, chapter: number, traditional: boolean): string {
    const info = book.chapters[chapter];
    return playerChapterCacheKey(book.id, book.fingerprint, book.parserVersion, chapter, info ? info.start : -1, info ? info.end : -1, info ? info.title : '', traditional);
  }
  @Builder listeningPanel() {
    ListeningPanel({
      book: this.book,
      onClose: (): void => { this.showListening = false; },
      onOpenSettings: (): void => {
        this.showListening = false;
        this.route.push('Settings').catch((): void => {});
      },
      onHighlightColor: (color: string): void => { this.setHighlightColor(color); },
      onColorPanel: (open: boolean): void => { if (this.showListening) { this.listeningColorOpen = open; } },
      onBackHandler: (handler: () => boolean): void => { this.listeningBackHandler = handler; },
      onClearBackHandler: (): void => { this.listeningBackHandler = undefined; }
    })
  }
  private async initialize(): Promise<void> {
    const generation = ++this.loadGeneration;
    this.loading = true; this.loadingChapter = -1; this.error = ''; this.notice = ''; this.pendingStartIndex = -1; this.noBook = false;
    this.retryLoad = undefined;
    try {
      const anchor: PlayerSpeechAnchor | undefined = this.speechAnchor;
      // A Player visit has exactly one owner. Stop/start/pause transitions may
      // temporarily leave Speech.activeBookId empty; that does not grant recent
      // reading or a stale Library.current permission to replace this page.
      const bookId = this.boundBookId || anchor?.book.id || this.book.id || Speech.activeBookId || Library.current?.id || '';
      if (!bookId) {
        this.loading = false; this.noBook = true; return;
      }
      this.boundBookId = bookId;
      const anchored = anchor !== undefined && anchor.book.id === bookId;
      const wasDisplayed = this.book.id === bookId && this.sentences.length > 0;
      const previousChapter = this.chapter;
      const previousSentence = wasDisplayed && this.activeIndex >= 0 && this.activeIndex < this.sentences.length ? this.sentences[this.activeIndex] : undefined;
      const session = Speech.activeBookId === bookId ? Speech.sessionBook() : undefined;
      let selected: Book | undefined = undefined;
      let anchorBook: Book | undefined = undefined;
      if (anchored && anchor) {
        anchorBook = JSON.parse(JSON.stringify(anchor.book)) as Book;
        if (!this.book.id && anchorBook.chapters.length) { this.book = anchorBook; }
        selected = anchorBook.chapters.length ? anchorBook : this.initialBook(bookId);
      } else { selected = this.initialBook(bookId); }
      if (!selected) { try { selected = await Library.find(bookId); } catch (_) {} }
      if (generation !== this.loadGeneration || this.boundBookId !== bookId) { return; }
      // Even a corrupted lookup is not a reason to select a different book.
      if (!selected || selected.id !== bookId || !selected.chapters.length) {
        this.loading = false; this.error = '当前书籍暂时无法读取，请重试'; return;
      }
      if (anchorBook && !anchorBook.chapters.length && ((anchorBook.fingerprint && anchorBook.fingerprint !== selected.fingerprint) ||
        (typeof anchorBook.parserVersion === 'number' && anchorBook.parserVersion !== selected.parserVersion))) {
        this.loading = false; this.error = '当前书籍版本已变化，请重新打开听书'; return;
      }
      let chapter = selected.chapter;
      let paragraph = selected.paragraph;
      let character = selected.character;
      if (anchored && anchor) {
        chapter = anchor.chapter; paragraph = anchor.paragraph; character = anchor.character;
        this.speechAnchor = undefined;
      } else if ((!session || session.id !== bookId) && wasDisplayed) {
        // On returning from settings or a completed session, preserve the
        // displayed chapter/anchor instead of the old opening metadata.
        chapter = previousChapter;
        paragraph = previousSentence ? previousSentence.paragraph : this.book.paragraph;
        character = previousSentence ? previousSentence.start : this.book.character;
      } else if ((!session || session.id !== bookId) && Speech.activeBookId === bookId && Speech.position.bookId === bookId) {
        chapter = Speech.position.chapter; paragraph = Speech.position.paragraph; character = Speech.position.character;
      }
      chapter = Math.min(selected.chapters.length - 1, Math.max(0, Number.isFinite(chapter) ? Math.floor(chapter) : 0));
      this.book = JSON.parse(JSON.stringify(selected)) as Book;
      readingSessionGate.copy(selected,this.book);
      if (!wasDisplayed) { this.chapter = chapter; this.activeIndex = -1; }
      this.playing = Speech.playing && this.isSameBook();
      this.sessionActive = this.isSameBook();
      this.liveStatus = this.playing ? Speech.status : '';
      await this.loadChapter(chapter, paragraph, character);
    } catch (_) {
      if (generation === this.loadGeneration) { this.loading = false; this.loadingChapter = -1; this.error = '当前书籍正文暂时无法读取，请重试'; }
    } finally {
      if (generation === this.loadGeneration) { this.loading = false; this.loadingChapter = -1; }
    }
  }
  private async readSentences(book: Book, chapter: number, traditional: boolean,active:()=>boolean=():boolean=>true): Promise<PlayerSentence[]> {
    if(!active()){return [];}
    // Capture all book-specific inputs from the same caller. In particular a
    // replacement-version cache miss after an await must not read this.book
    // again or it could put a different book underneath the original key.
    const cacheKey = this.chapterCacheKey(book, chapter, traditional);
    let chapterTask: Promise<string[]> | undefined = undefined;
    if (!playerChapterCache.has(cacheKey)) {
      chapterTask = BookTasks.chapter(book, chapter);
      chapterTask.catch((): void => {});
    }
    const snapshot = await ReplacementStore.snapshot(book.id);
    if(!active()){return [];}
    const cached = playerChapterCache.get(cacheKey, snapshot.version);
    if (cached) { return cached; }
    if (!chapterTask) {
      chapterTask = BookTasks.chapter(book, chapter);
      chapterTask.catch((): void => {});
    }
    if (traditional) { await ChineseText.ensure(); }
    if(!active()){return [];}
    const paragraphs: string[] = await chapterTask;
    if(!active()){return [];}
    const segments: SpeechSegment[] = speechSegments(paragraphs);
    const headingParagraph = chapterHeading(paragraphs, book.chapters[chapter] ? book.chapters[chapter].title : '');
    let displays: string[] = segments.map((segment: SpeechSegment): string => replaceText(segment.text, snapshot.rules).text);
    if (traditional) { displays = displays.map((text: string): string => ChineseText.display(text)); }
    const list: PlayerSentence[] = toPlayerSentences(segments, displays, headingParagraph);
    if (list.length) { playerChapterCache.put(cacheKey, snapshot.version, list); }
    return list;
  }
  private async loadChapter(chapter: number, paragraph: number, character: number, targetIndex: number = -1, skipEmptyDirection: number = 0): Promise<boolean> {
    const book: Book = this.book;
    const traditional = this.readerTraditional;
    if (!book.id || (this.boundBookId && this.boundBookId !== book.id) || chapter < 0 || chapter >= book.chapters.length) {
      this.loading = false; this.loadingChapter = -1; this.error = '当前书籍的目标章节不可读取'; return false;
    }
    const generation = ++this.loadGeneration;
    this.loading = true; this.loadingChapter = chapter; this.error = '';
    this.retryLoad = (): void => { this.loadChapter(chapter, paragraph, character, targetIndex, skipEmptyDirection); };
    try {
      let candidate = chapter; let list: PlayerSentence[] = [];
      const skipEmpty = skipEmptyDirection === -1 || skipEmptyDirection === 1;
      while (candidate >= 0 && candidate < book.chapters.length) {
        this.loadingChapter = candidate;
        list = await this.readSentences(book, candidate, traditional,():boolean=>generation===this.loadGeneration&&book.id===this.book.id);
        if (generation !== this.loadGeneration || book.id !== this.book.id || book.id !== this.boundBookId || book.fingerprint !== this.book.fingerprint || traditional !== this.readerTraditional) { return false; }
        if (list.length) { break; }
        // Only a relative manual movement may skip a successfully loaded
        // chapter with no readable sentences. Explicit chapter/anchor loads
        // keep their truthful empty-state message, and I/O failures still fail.
        if (!skipEmpty) {
          this.loading = false; this.loadingChapter = -1;
          this.error = '目标章节没有可朗读内容'; return false;
        }
        candidate += skipEmptyDirection;
      }
      if (!list.length) {
        this.loading = false; this.loadingChapter = -1;
        this.retryLoad = undefined;
        this.notice = skipEmptyDirection < 0 ? '没有更早可朗读的章节' : '没有更多可朗读的章节';
        return false;
      }
      const nextIndex = targetIndex >= 0 ? Math.min(targetIndex, list.length - 1) :
        playerSentenceIndex(list, candidate === chapter ? paragraph : 0, candidate === chapter ? character : 0);
      this.sentences = list; this.chapter = candidate;
      this.followScroll.resetVisibility();
      this.paragraphSource.replace(list, nextIndex);
      this.activeIndex = nextIndex;
      this.retryLoad = undefined;
      this.loading = false; this.loadingChapter = -1;
      this.scrollToActive();
      return true;
    } catch (_) {
      if (generation === this.loadGeneration && book.id === this.book.id) {
        this.loading = false; this.loadingChapter = -1; this.error = '目标章节加载失败，已保留当前正文';
      }
      return false;
    }
  }
  private retryChapter(): void {
    if (this.loading) { return; }
    if (this.retryLoad) { this.retryLoad(); }
    else { this.initialize(); }
  }
  private scrollToActive(reveal: boolean = false): void {
    if(!this.appAppearanceVisible||!this.pageReady||this.returningToReader){return;}
    if (this.activeIndex < 0 || !this.sentences.length) { return; }
    if (reveal) { this.releaseFollowPause(); }
    if (this.scrollTimer >= 0) { clearTimeout(this.scrollTimer); this.scrollTimer = -1; }
    // N149: never fight a manual scroll. New speech positions still call this
    // method while paused, but it must not arm a scroll or reset the idle timer.
    if (this.followScroll.isPaused()) { return; }
    const target = this.activeIndex;
    this.scrollTimer = setTimeout((): void => {
      this.scrollTimer = -1;
      if (!this.pageReady || target !== this.activeIndex) { return; }
      if (this.followScroll.isPaused()) { return; }
      const row = this.paragraphSource.rowOf(target);
      if (row >= 0) { try { this.scroller.scrollToIndex(row, true, ScrollAlign.CENTER); } catch (_) {} }
    }, 140);
  }
  // N149: onScrollStart/onScrollStop also fire for our own smooth
  // scrollToIndex animation, so neither may start a manual pause. Only
  // onWillScroll exposes ScrollSource: ignore Scroller animations (and the
  // edge spring that an animated scroll can cause); every other source is a
  // user action. Drag/fling/scrollbar end through onScrollStop; wheel/keyboard
  // use the idle timer alone.
  private onSentenceListWillScroll(scrollSource: ScrollSource): void {
    if (scrollSource === ScrollSource.SCROLLER || scrollSource === ScrollSource.SCROLLER_ANIMATION || scrollSource === ScrollSource.EDGE_EFFECT) { return; }
    const gesture: boolean = scrollSource === ScrollSource.DRAG || scrollSource === ScrollSource.FLING || scrollSource === ScrollSource.SCROLL_BAR || scrollSource === ScrollSource.SCROLL_BAR_FLING;
    this.followScroll.onUserScroll(gesture);
    if (this.scrollTimer >= 0) { clearTimeout(this.scrollTimer); this.scrollTimer = -1; }
    if (gesture) {
      // A drag/fling owns onScrollStop; a new timer for each pixel would only
      // expire while the gesture is active and do nothing.
      if (this.resumeFollowTimer >= 0) { clearTimeout(this.resumeFollowTimer); this.resumeFollowTimer = -1; }
    } else { this.armFollowResume(); }
  }
  private onSentenceListScrollStop(): void {
    // A stop with no active user gesture belongs to a programmatic animation.
    if (this.followScroll.onUserScrollStop()) { this.armFollowResume(); }
  }
  private armFollowResume(): void {
    if (this.resumeFollowTimer >= 0) { clearTimeout(this.resumeFollowTimer); }
    this.resumeFollowTimer = setTimeout((): void => {
      this.resumeFollowTimer = -1;
      this.resumeFollowAfterScroll();
    }, PLAYER_FOLLOW_RESUME_MS);
  }
  private resumeFollowAfterScroll(): void {
    if (!this.followScroll.onResumeTimer()) { return; }
    if (!this.pageReady || this.loading) { return; }
    if (!this.playing) { return; }
    const active = this.activeIndex;
    if (active < 0 || !this.sentences.length) { return; }
    // The listener may already have scrolled the active sentence into view.
    if (this.followScroll.isActiveVisible(active)) { return; }
    this.scrollToActive();
  }
  private releaseFollowPause(): void {
    this.followScroll.clearPause();
    if (this.resumeFollowTimer >= 0) { clearTimeout(this.resumeFollowTimer); this.resumeFollowTimer = -1; }
  }
  private onSpeechState(status: string, playing: boolean): void {
    if (!this.book.id) { return; }
    const same = Speech.activeBookId === this.book.id;
    this.sessionActive = same;
    this.playing = playing && same;
    this.liveStatus = same ? status : '';
    // A stop, completion or transient idle notification changes only playback
    // state. The book chosen for this visit and its last displayed text remain.
  }  private onSpeechPosition(chapter: number, paragraph: number, character: number): void {
    if(!this.appAppearanceVisible||!this.pageReady||this.returningToReader){return;}
    // Reading the destination is asynchronous. Positions from the old chapter
    // must not launch a competing load and undo the user's chapter button.
    if (this.chapterNavigation.pending()) { return; }
    if (!this.book.id || !this.isSameBook() || Speech.position.bookId !== this.book.id) { return; }
    if (chapter !== this.chapter) {
      if (this.pendingStartIndex < 0) { this.loadChapter(chapter, paragraph, character); }
      return;
    }
    const index = playerSentenceIndex(this.sentences, paragraph, character);
    if (index < 0) { return; }
    if (this.pendingStartIndex >= 0) {
      if (index !== this.pendingStartIndex) { return; }
      this.pendingStartIndex = -1;
    }
    if (index !== this.activeIndex) { this.activeIndex = index; this.scrollToActive(); }
  }
  private async playerGenerationLogin(active: () => boolean): Promise<boolean> {
    if (this.generationLoginPending || !active()) { return false; }
    this.generationLoginPending = true;
    try { return await requestGenerationLogin(this.getUIContext(), active, (message: string): void => { this.notice = message; }); }
    catch (_) { return false; }
    finally { this.generationLoginPending = false; }
  }
  private async playSentence(index: number, fromChapterStart: boolean = false): Promise<void> {
    if (this.loading || index < 0 || index >= this.sentences.length || this.routeRetryPending) { return; }
    const sentence = this.sentences[index];
    const id = this.book.id; const chapter = this.chapter; const generation = this.loadGeneration;
    const active = (): boolean => this.appAppearanceVisible && this.pageReady && !this.loading && !this.returningToReader &&
      this.book.id === id && this.chapter === chapter && this.loadGeneration === generation && this.sentences[index] === sentence;
    if (!await this.playerGenerationLogin(active)) { return; }
    const target = JSON.parse(JSON.stringify(this.book)) as Book;
    Library.copyAccountReadingOwner(this.book, target);
    target.chapter = this.chapter; target.paragraph = fromChapterStart ? 0 : sentence.paragraph; target.character = fromChapterStart ? 0 : sentence.start; target.lastRead = Date.now();
    this.notice = ''; this.pendingStartIndex = index; this.activeIndex = index; this.scrollToActive(true);
    Speech.start(target,true).catch((error: Error): void => {
      this.pendingStartIndex = -1;
      this.notice = '无法开始朗读：' + (error.message || '请稍后重试');
    });
  }
  private startFromSentence(index: number): void {
    if (this.loading || index < 0 || index >= this.sentences.length) { return; }
    if (index === this.activeIndex) {
      if (this.playing && this.isSameBook()) { return; }
      if (this.sessionActive && this.isSameBook()) { this.togglePlayback(); return; }
    }
    this.playSentence(index);
  }
  private moveToSentence(index: number): void {
    if (index < 0 || index >= this.sentences.length) { return; }
    if (!this.playing && this.sessionActive && this.isSameBook()) {
      this.notice = '';
      this.pendingStartIndex = -1;
      this.activeIndex = index;
      const sentence = this.sentences[index];
      Speech.movePausedPosition(this.book.id, this.chapter, sentence.paragraph, sentence.start);
      this.scrollToActive(true);
      return;
    }
    this.startFromSentence(index);
  }
  private async retryBlockedPluginVoice(): Promise<void> {
    if (this.routeRetryPending || !this.appAppearanceVisible || !this.pageReady) { return; }
    this.routeRetryPending = true;
    const id = this.book.id; const generation = this.loadGeneration;
    const active = (): boolean => this.appAppearanceVisible && this.pageReady && !this.returningToReader && this.book.id === id && this.loadGeneration === generation;
    try {
      if (!await this.playerGenerationLogin(active)) { return; }
      const target = await Speech.requestBlockedVoiceConsent(id, async (message: string): Promise<boolean> => {
        if (!active()) { return false; }
        const result = await this.getUIContext().getPromptAction().showDialog({
          title: '确认朗读服务地址', message,
          buttons: [{ text: '取消', color: $r('app.color.app_dialog_cancel') }, { text: '允许并继续', color: $r('app.color.app_dialog_positive') }]
        });
        return result.index === 1 && active();
      });
      if (!target || !active()) { return; }
      this.notice = ''; this.pendingStartIndex = -1;
      Speech.start(target).catch((error: Error): void => {
        if (active()) { this.notice = error.message || '请稍后重试'; }
      });
    } catch (_) { if (active()) { this.notice = '暂时无法确认朗读服务地址，请重试'; } }
    finally { this.routeRetryPending = false; }
  }
  private async togglePlayback(): Promise<void> {
    if (this.loading || !this.sentences.length) { return; }
    if (this.routeRetryPending) { return; }
    if (Speech.blockedVoiceRetryAvailable(this.book.id)) { await this.retryBlockedPluginVoice(); return; }
    this.notice = '';
    try {
      if (this.playing && this.isSameBook()) { await Speech.pause(); return; }
      if (this.sessionActive && this.isSameBook()) {
        if (this.pendingStartIndex >= 0) { this.playSentence(this.pendingStartIndex); return; }
        const id = this.book.id; const generation = this.loadGeneration; const chapter = this.chapter;
        const active = (): boolean => this.appAppearanceVisible && this.pageReady && !this.loading && !this.returningToReader &&
          this.book.id === id && this.chapter === chapter && this.loadGeneration === generation && this.sessionActive && this.isSameBook();
        if (!await this.playerGenerationLogin(active)) { return; }
        await Speech.toggle(this.book); return;
      }
      this.playSentence(this.activeIndex >= 0 ? this.activeIndex : 0);
    } catch (error) {
      this.notice = '朗读暂时无法继续：' + ((error as Error).message || '请稍后重试');
    }
  }
  private async moveSentence(direction: number): Promise<void> {
    if (this.loading || !this.sentences.length) { return; }
    this.notice = '';
    const target = adjacentPlayerSentence(this.activeIndex, this.sentences.length, direction);
    if (target >= 0) { this.moveToSentence(target); return; }
    const targetChapter = this.chapterNavigation.begin(this.chapter, this.book.chapters.length, direction);
    if (!targetChapter) { return; }
    try {
      const loaded = await this.loadChapter(targetChapter.chapter, 0, 0, -1, direction);
      if (!loaded || !this.sentences.length) {
        if (this.error) { this.retryLoad = (): void => { this.moveSentence(direction); }; }
        return;
      }
      const index = direction > 0 ? 0 : this.sentences.length - 1;
      if (this.playing) { this.activeIndex = -1; }
      this.moveToSentence(index);
    } finally { this.chapterNavigation.finish(targetChapter); }
  }
  private async moveChapter(direction: number): Promise<void> {
    if (this.loading) { return; }
    const target = this.chapterNavigation.begin(this.chapter, this.book.chapters.length, direction);
    if (!target) { return; }
    try {
      this.notice = '';
      const loaded = await this.loadChapter(target.chapter, target.paragraph, target.character, 0, direction);
      if (!loaded || !this.sentences.length) {
        if (this.error) { this.retryLoad = (): void => { this.moveChapter(direction); }; }
        return;
      }
      if (!this.playing && this.sessionActive && this.isSameBook()) {
        this.pendingStartIndex = -1; this.activeIndex = 0;
        Speech.movePausedPosition(this.book.id, this.chapter, 0, 0);
        this.scrollToActive(true);
      } else { this.playSentence(0, true); }
    } finally { this.chapterNavigation.finish(target); }
  }
  @Builder voiceTrailing() {
    if (this.book.id) {
      Button({ type: ButtonType.Circle }) {
        Stack({ alignContent: Alignment.Center }) { AppIcon({ themeKey: this.themeKey, name: 'audio-lines', iconSize: PLAYER_SENTENCE_ICON_SIZE }) }.width(PLAYER_ROUND_CONTENT_SIZE).height(PLAYER_ROUND_CONTENT_SIZE)
      }.id('playerVoiceRoles').width(PLAYER_ROUND_CONTROL_SIZE).height(PLAYER_ROUND_CONTROL_SIZE).padding(0).backgroundColor(this.tv().surface).accessibilityText('修改人物分配音色').onClick(() => { this.openVoiceRoles(); })
    }
  }
  @Builder controls() {
    Row() {
      Button() {
        Stack({ alignContent: Alignment.Center }) { AppIcon({ themeKey: this.themeKey, name: 'player-chapter-previous', iconSize: PLAYER_CHAPTER_ICON_SIZE }) }.height(PLAYER_ROUND_CONTENT_SIZE).width(PLAYER_ROUND_CONTENT_SIZE)
      }.id('playerPreviousChapter').type(ButtonType.Circle).height(PLAYER_ROUND_CONTROL_SIZE).width(PLAYER_ROUND_CONTROL_SIZE).padding(0).backgroundColor(this.tv().surface).enabled(this.canPreviousChapter() && !this.loading).opacity(this.canPreviousChapter() ? 1 : 0.38).accessibilityText('上一章').onClick(() => { this.moveChapter(-1); })
      Button() {
        Stack({ alignContent: Alignment.Center }) { AppIcon({ themeKey: this.themeKey, name: 'chevron-left', iconSize: PLAYER_SENTENCE_ICON_SIZE, centeredChevron: true }) }.height(PLAYER_ROUND_CONTENT_SIZE).width(PLAYER_ROUND_CONTENT_SIZE)
      }.id('playerPrevious').type(ButtonType.Circle).height(PLAYER_ROUND_CONTROL_SIZE).width(PLAYER_ROUND_CONTROL_SIZE).padding(0).backgroundColor(this.tv().surface).enabled(this.canPrevious() && !this.loading).opacity(this.canPrevious() ? 1 : 0.38).accessibilityText('上一句').onClick(() => { this.moveSentence(-1); })
      Button() {
        Stack({ alignContent: Alignment.Center }) { AppIcon({ themeKey: this.themeKey, name: this.playing ? 'pause' : 'play', iconSize: 24, tone: this.playing ? 'accent' : 'normal' }) }.height(36).width(56)
      }.id('playerToggle').type(ButtonType.Capsule).height(48).width(72).padding(0).backgroundColor(this.tv().surface).enabled(!this.loading).opacity(this.loading ? 0.38 : 1).accessibilityText(this.playing ? '暂停朗读' : (this.sessionActive ? '继续朗读' : '开始朗读')).onClick(() => { this.togglePlayback(); })
      Button() {
        Stack({ alignContent: Alignment.Center }) { AppIcon({ themeKey: this.themeKey, name: 'chevron-right', iconSize: PLAYER_SENTENCE_ICON_SIZE, centeredChevron: true }) }.height(PLAYER_ROUND_CONTENT_SIZE).width(PLAYER_ROUND_CONTENT_SIZE)
      }.id('playerNext').type(ButtonType.Circle).height(PLAYER_ROUND_CONTROL_SIZE).width(PLAYER_ROUND_CONTROL_SIZE).padding(0).backgroundColor(this.tv().surface).enabled(this.canNext() && !this.loading).opacity(this.canNext() ? 1 : 0.38).accessibilityText('下一句').onClick(() => { this.moveSentence(1); })
      Button() {
        Stack({ alignContent: Alignment.Center }) { AppIcon({ themeKey: this.themeKey, name: 'player-chapter-next', iconSize: PLAYER_CHAPTER_ICON_SIZE }) }.height(PLAYER_ROUND_CONTENT_SIZE).width(PLAYER_ROUND_CONTENT_SIZE)
      }.id('playerNextChapter').type(ButtonType.Circle).height(PLAYER_ROUND_CONTROL_SIZE).width(PLAYER_ROUND_CONTROL_SIZE).padding(0).backgroundColor(this.tv().surface).enabled(this.canNextChapter() && !this.loading).opacity(this.canNextChapter() ? 1 : 0.38).accessibilityText('下一章').onClick(() => { this.moveChapter(1); })
    }.id('playerControls').width('100%').height(48).justifyContent(FlexAlign.SpaceBetween).alignItems(VerticalAlign.Center).hitTestBehavior(HitTestMode.Transparent)
  }
  build() {
    Stack() {
    Column() {
      PageHeader({ themeKey: this.themeKey, backSurface: true, backSurfaceSize: PLAYER_ROUND_CONTROL_SIZE, backSurfaceContentSize: PLAYER_ROUND_CONTENT_SIZE, bookInfo: true, title: this.headerBookTitle(), subtitle: this.headerChapterTitle(), progress: this.headerSentenceProgress(), statusLabel: this.noBook ? '' : this.statusView(), statusActive: this.playing, backIconSize: PLAYER_SENTENCE_ICON_SIZE, trailing: (): void => { this.voiceTrailing(); }, onBack: (): void => { this.route.back(); } })
      if (this.noBook) {
        Column({ space: 14 }) {
          Stack() { AppIcon({ themeKey: this.themeKey, name: 'headphones', iconSize: 28 }) }.width(56).height(56)
          Text('还没有可以朗读的书籍').id('playerEmptyTitle').fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
          Text('去书架打开一本书，再回来开始听书。').id('playerEmptyHint').fontSize(14).fontColor(this.tv().muted).textAlign(TextAlign.Center).lineHeight(22).width('82%')
          Button('去书架').id('playerGoShelf').height(44).fontSize(14).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).onClick(() => { this.popPlayerRoute(this.fromShelfListening); })
        }.width('100%').layoutWeight(1).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
      } else if (this.error && !this.sentences.length) {
        Column({ space: 14 }) {
          Stack() { AppIcon({ themeKey: this.themeKey, name: 'headphones', iconSize: 28 }) }.width(56).height(56)
          Text(this.error).id('playerError').fontSize(14).fontColor(this.tv().muted).textAlign(TextAlign.Center).lineHeight(22).width('82%')
          Button('重新加载').id('playerRetry').height(44).fontSize(14).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).onClick(() => { this.retryChapter(); })
        }.width('100%').layoutWeight(1).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
      } else {
        Stack({ alignContent: Alignment.Bottom }) {
          Column() {
            if (this.loading && !this.sentences.length) {
              Text('正在准备朗读正文…').id('playerPreparing').fontSize(13).fontColor(this.tv().muted).width('100%').textAlign(TextAlign.Center).padding({ top: 24 })
            }
            if (this.error) {
              Row({ space: 8 }) {
                Text(this.error).fontSize(12).fontColor(this.tv().dangerText).layoutWeight(1)
                Button('重试').id('playerInlineRetry').height(44).fontSize(13).backgroundColor(this.tv().field).fontColor(this.tv().text).onClick(() => { this.retryChapter(); })
              }.width('100%').padding({ left: 20, right: 20, bottom: 6 })
            }
            Column() {
              Stack({ alignContent: Alignment.TopStart }) {
                List({ space: 0, scroller: this.scroller }) {
                  LazyForEach(this.paragraphSource, (paragraph: PlayerParagraph) => {
                    ListItem() {
                      Column() {
                        Text() {
                          ForEach(paragraph.sentences, (sentence: PlayerSentence) => {
                            if (sentence.leadingText) { Span(sentence.leadingText) }
                            Span(sentence.text).id(sentence.index === paragraph.activeSentence ? 'playerSentence_' + sentence.index + '_active' : 'playerSentence_' + sentence.index)
                              .fontColor(sentence.index === paragraph.activeSentence ? speechHighlightInk(this.highlightColor) : this.tv().text)
                              .textBackgroundStyle({ color: sentence.index === paragraph.activeSentence ? speechHighlightBackground(this.highlightColor) : Color.Transparent, radius: 3 })
                              .onClick(() => { this.startFromSentence(sentence.index); })
                            if (sentence.trailingText) { Span(sentence.trailingText) }
                          }, (sentence: PlayerSentence) => String(sentence.index))
                        }.id('playerParagraph_' + paragraph.paragraph)
                          .fontSize(playerBlockFontSize(this.readerFontSize, paragraph.heading) + 'vp')
                          .fontFamily(this.readerFont())
                          .fontWeight(paragraph.heading ? FontWeight.Medium : FontWeight.Normal)
                          .fontColor(this.tv().text)
                          .lineHeight(playerBlockLineHeight(this.readerFontSize, this.readerLineSpacing, paragraph.heading))
                          .letterSpacing(this.readerLetterSpacing)
                          .textIndent(playerTextIndent(this.readerFontSize, this.readerLetterSpacing, paragraph.heading, true))
                          .textAlign(paragraph.heading ? TextAlign.Start : TextAlign.JUSTIFY)
                          .wordBreak(WordBreak.NORMAL)
                          .attributeModifier(new PunctuationModifier())
                          .width('100%')
                          .padding({ left: this.sentenceInset(), right: this.sentenceInset() })
                        if (paragraph.heading) {
                          Row().id('playerHeadingDivider').width('100%').height(1).backgroundColor(this.tv().border).margin({ top: 16, bottom: 20 })
                        }
                      }.width('100%').margin({ top: this.paragraphGapBefore(paragraph) })
                        .responseRegion([{ x: 0, y: 0, width: '100%', height: '100%' }, { x: 0, y: -6, width: '100%', height: 44 }])
                    }
                  }, (paragraph: PlayerParagraph) => this.book.id + ':' + this.chapter + ':' + playerParagraphRenderKey(paragraph) + (paragraph.activeSentence >= 0 ? ':' + this.highlightColor : ''))
                }.id('playerSentenceList').width('100%').height('100%').padding({ left: this.sentenceGutter(), right: this.sentenceGutter(), top: 8 }).contentEndOffset(this.transcriptEndOffset()).cachedCount(2).scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring).onScrollIndex((start: number, end: number, center: number): void => { this.followScroll.onVisibleRange(this.paragraphSource.firstSentence(start), this.paragraphSource.lastSentence(end)); }).onScrollStop((): void => { this.onSentenceListScrollStop(); }).onWillScroll((scrollOffset: number, scrollState: ScrollState, scrollSource: ScrollSource): void => { this.onSentenceListWillScroll(scrollSource); })
                Row().id('playerTopFade').width('100%').height(PLAYER_EDGE_FADE).linearGradient({ angle: 180, colors: [[this.fadeColor(true), 0], [this.fadeColor(false), 1]] }).hitTestBehavior(HitTestMode.None).enabled(false).accessibilityLevel('no-hide-descendants')
                Column() {
                  Row().id('playerBottomFade').width('100%').height(this.bottomFadeHeight())
                    .linearGradient({ angle: 180, colors: [[this.fadeColor(false), 0],
                      [this.fadeColor(true), PLAYER_EDGE_FADE / this.bottomFadeHeight()], [this.fadeColor(true), 1]] })
                }.width('100%').height('100%').justifyContent(FlexAlign.End)
                  .hitTestBehavior(HitTestMode.None).accessibilityLevel('no-hide-descendants')
              }.id('playerScrollArea').width('100%').height('100%')
            }.width('100%').layoutWeight(1)
          }.width('100%').height('100%')
          Column() {
            if (this.notice) { Text(this.notice).id('playerNotice').fontSize(12).fontColor(this.tv().dangerText).width('100%').textAlign(TextAlign.Center).padding({ left: 20, right: 20, bottom: 6 }).maxLines(2) }
            Column() { this.controls() }.width('100%').padding({ left: 20, right: 20, bottom: 12 }).hitTestBehavior(HitTestMode.Transparent)
          }.id('playerFloatingControls').width('100%').alignItems(HorizontalAlign.Center).hitTestBehavior(HitTestMode.Transparent)
            .margin({ bottom: this.bottomInset() })
            .onAreaChange((_old:Area, area:Area):void=>{
              const height=Number(area.height);
              if(Number.isFinite(height)&&height>0&&Math.abs(this.floatingControlsHeight-height)>1){this.floatingControlsHeight=height;}
            })
        }.width('100%').layoutWeight(1)
      }
    }.id('playerPage').width('100%').height('100%').padding({ top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0) }).backgroundColor(this.tv().bg)
      if (this.showListening) {
        Row().id('playerListeningScrim').width('100%').height(this.listeningScrimHeight()).position({x:0,y:0})
          .background(this.tv().scrim, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP] })
          .hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
          .transition(settingsBackdropTransition())
      }
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.navigationInset >= 0 ? LayoutPolicy.matchParent : '100%'))
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : [])
      .background(this.tv().bg, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
      .onAreaChange((_:Area,area:Area):void=>{const height=Number(area.height);if(Number.isFinite(height)&&height>0&&Math.abs(height-this.playerViewportHeight)>0.5){this.playerViewportHeight=height;}})
      .bindSheet($$this.showListening, this.listeningPanel(), { height: listeningPanelHeight(this.listeningColorOpen), showClose: false, keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE, maskColor: Color.Transparent, backgroundColor: this.tv().bg, mode: SheetMode.EMBEDDED, onDisappear: (): void => this.finishListeningDismiss() })
  }
}

@Entry
@Component
struct Player {
  @State visible: boolean = false;
  @State params: AppRouteParams = {};
  private markedReturn: boolean = false;
  private route: AppRoutePort = new BoundAppRoute({
    active: (): boolean => this.visible,
    push: async (name: AppRouteName, params: AppRouteParams): Promise<void> => {
      const marked = name === 'Reader' && params.fromShelfPlayerReturn === true;
      if (marked) { this.markedReturn = true; }
      try { await this.getUIContext().getRouter().pushUrl({ url: 'pages/' + name, params: params }); }
      catch (_) { if (marked) { this.markedReturn = false; } throw new Error('Player route unavailable'); }
    },
    pop: (): void => { this.getUIContext().getRouter().back(); },
    popToIndex: (): void => { this.getUIContext().getRouter().back({ url: 'pages/Index' }); }
  });
  aboutToAppear(): void {
    try { const params = this.getUIContext().getRouter().getParams() as AppRouteParams; this.params = { playerSpeechAnchor: params?.playerSpeechAnchor || '', fromShelfListening: params?.fromShelfListening === true }; }
    catch (_) { this.params = {}; }
  }
  onPageShow(): void { this.markedReturn = false; this.visible = true; }
  onPageHide(): void { this.visible = false; }
  onBackPress(): boolean { this.route.back(); return true; }
  // Preserve the historical marked shelf-player return for direct Router entry only.
  pageTransition() {
    if (this.markedReturn) {
      PageTransitionExit({ type: RouteType.Push, duration: 220, curve: Curve.FastOutSlowIn }).slide(SlideEffect.Right)
    }
  }
  build() {
    Stack() { PlayerBody({ hostVisible: this.visible, route: this.route, params: this.params }) }.width('100%').height('100%')
  }
}

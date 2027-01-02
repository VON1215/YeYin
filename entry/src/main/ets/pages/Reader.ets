import { appUiText } from '../service/AppUiText';
import { ReaderSelectionIntent, ReaderSelectionPlacement, readerSelectionPlacement, readerNativeSelectionRange } from '../model/ReaderSelectionIntent';
import { text as graphicsText } from '@kit.ArkGraphics2D';
import { nativeDialogBackground, nativeDialogBlur } from '../service/NativeDialogAppearance';
import { ImageLocalSave, ImageSaveSource } from '../service/ImageLocalSave';
import { InlineImagePreview } from '../components/InlineImagePreview';
import { BookmarkPreviewLoader } from '../service/BookmarkPreviewLoader';
import { bookmarkPreviewKey, rememberBookmarkPreview, BOOKMARK_PAGE_SENTENCE_KEY, bookmarkPageSentencePreview, formatBookmarkPreviewText } from '../model/BookmarkPreview';
import { Book, Chapter, Mark, Note, ListSource } from '../model/Books';
import { fixedPageFormat, richTextBookFormat } from '../model/BookFormats';
import { FixedReaderBody } from './FixedReader';
import { EpubTocEntry, decodeCollapsedToc, flatTocEntries, serializeCollapsedToc, tocPageStarts, tocEntryContainsChapter, toggleCollapsedToc, visibleEpubToc } from '../model/EpubToc';
import { READER_EDGE_DEFAULT_MARGIN, READER_FOOTER_BASE_HEIGHT, READER_HEADER_BASE_HEIGHT } from '../model/ReaderEdgeLayout';
import { Library } from '../service/Library';
import { AppAppearance } from '../service/AppAppearance';
import { ReaderScrollPage, ReaderScrollSource } from '../service/ReaderScrollSource';
import { ReaderSpeechAnchor, captureReaderSpeechAnchor, parseReaderSpeechAnchor, readerSpeechAnchorMatches } from '../service/ReaderSpeechReturn';
import { ReadingDataTocV3 } from '../service/ReadingDataTocV3';
import { BookTasks, BookSearchRequest } from '../service/BookTasks';
import { RichOpenMemory } from '../service/RichOpenMemory';
import { SearchHit, searchChapterTitles } from '../service/BookSearch';
import { DirectoryScrollPosition, directoryPositionIndex } from '../service/DirectoryScrollState';
import { ANNOTATION_ACTION_GAP, ANNOTATION_ROW_TRAILING } from '../model/AnnotationRowLayout';
import { WindowStyle } from '../service/WindowStyle';
import { PunctuationModifier } from '../service/PunctuationModifier';
import { AppIcon } from '../components/AppIcon';
import { ListeningPanel } from '../components/ListeningPanel';
import { ReaderPageCurl } from '../components/ReaderPageCurl';
import { image } from '@kit.ImageKit';
import { AnimatorResult, FrameCallback, LengthMetrics, KeyboardAvoidMode as PageKeyboardAvoidMode } from '@kit.ArkUI';
import { pasteboard, deviceInfo } from '@kit.BasicServicesKit';
import { common } from '@kit.AbilityKit';
import { fileIo as fs, picker } from '@kit.CoreFileKit';
import { CloudSelectionDictionary } from '../service/CloudSelectionDictionary';
import { CLOUD_SELECTION_DEBOUNCE_MS, CLOUD_SELECTION_MAX, CloudSelectionEntry, cloudSelectionInput } from '../model/CloudSelectionDictionary';
import { i18n } from '@kit.LocalizationKit';
import { localizeText, normalizeUiLanguage } from '../service/AppLanguage';
import { manualReplacement, replaceText, ReplacementRule } from '../service/Replacements';
import { convertWithAnchors } from '../service/ChineseConversion';
import { ChineseText } from '../service/ChineseText';
import { ReplacementStore } from '../service/ReplacementStore';
import { paginate, pageAt, sourceAnchorOnPage, globalPageTarget, restorePageCounts, encodeTxtPageGeometry, chapterHeading, bottomAlignmentGap, BlockMeasurement, ReadingPage, PageBlock, PageTextRun } from '../service/Pagination';
import { Speech, ListeningRecord } from '../service/Speech';
import { TxtPaginationStore } from '../service/TxtPaginationStore';
import { VolumeKeys } from '../service/VolumeKeys';
import { BlockTextLayout, measureBlock, RichBlockLayout, RichTextSpanLayout, measureRichBlock } from '../service/TextLayout';
import { EpubPaintSpan, EpubRichChapter, EpubRichMeasureResult, EpubRichPage, EpubRichPageBlock, EpubRichParagraph, EpubRichRun, buildEpubRichSpans, epubRichFontSize, epubReaderIndentEm, paginateEpubRich, remapEpubRichRuns } from '../model/EpubRichText';
import { ReaderFontOption, SystemFontCatalog } from '../service/FontCatalog';
import { ReaderFontStore } from '../service/ReaderFontStore';
import { DOWNLOADED_READER_FONT_DIR, IMPORTED_READER_FONT_DIR, downloadFontForKey, downloadFontFileName } from '../model/ReaderTypography';
import { ReadingTimeMeter } from '../service/ReadingTime';
import { READER_STYLE_FONT_ROW_GAP, READER_STYLE_FONT_ROW_HEIGHT, READER_FONT_ACTION_GAP, readerFontPreviewSlotWidth, readerFontDisplayLabel, readerFontDisplayDetail, readerStyleFieldTextSize, readerStyleActionTextSize, READER_STYLE_GAP, READER_STYLE_PRIMARY_TEXT_Y, READER_STYLE_LABEL_WIDTH, READER_STYLE_GRID_GUTTER, READER_STYLE_PRESET_LINE_HEIGHT, readerPresetIconLineSpace, READER_STYLE_PRESET_LINE_WIDTH, READER_STYLE_PRESET_LINES, READER_STYLE_PRESET_SIZE, readerPresetSelected, readerStyleButtonWidth, readerPrimaryStyleColumns, readerPrimaryFontPickerSize, readerPrimaryFontPickerPadding, readerStyleSwatchLabelWidth, READER_STYLE_BACKGROUND_GUTTER, READER_FONT_PREVIEW_SAMPLE, READER_FONT_PREVIEW_READY_SIZE, READER_FONT_PREVIEW_STILL_WIDTH, READER_FONT_PREVIEW_STILL_HEIGHT, READER_FONT_PREVIEW_SLOT_WIDTH } from '../model/ReaderTypography';
import { READER_TOOLBAR_HEIGHT, readerHeaderOpacity } from '../model/ReaderChromeLayout';
import { READER_PRIMARY_PANEL_SCRIM, READER_DIRECTORY_HEIGHT_PERCENT, READER_FLOATING_SHEET_BOTTOM, READER_FLOATING_SHEET_CHROME, READER_FLOATING_SHEET_RADIUS, READER_FLOATING_SHEET_SIDE, READER_FLOATING_SHEET_TOP, READER_FOOTER_ACTION_HEIGHT, READER_FOOTER_CARD_PAD, READER_FOOTER_CARD_GAP, READER_FOOTER_BOTTOM_INSET, ReaderPrimaryPanel, readerFooterCardHeight, READER_MORE_PANEL_HEIGHT, readerStylePanelHeight } from '../model/ReaderPanelLayout';
import { READER_OVERLAY_BOTTOM, READER_OVERLAY_CARD_PADDING, READER_OVERLAY_CARD_RADIUS, READER_OVERLAY_FORM_GAP, READER_OVERLAY_GUTTER, READER_OVERLAY_SECTION_GAP, READER_OVERLAY_TOP, READER_OVERLAY_TOUCH, READER_OVERLAY_ACTION_VISUAL, READER_OVERLAY_ICON_VISUAL, readerTouchInset } from '../model/ReaderOverlayLayout';
import { searchSuggestionTerms } from '../service/SearchSuggestions';
import { PageTurnState, pageTurnEnd, pageTurnShadowEnd, pageTurnShadowStart, pageTurnFrame, pageTurnMotionPlan, pageTurnIncomingOnTop, pageTurnDragDirection, pageTurnProgress } from '../model/PageTurn';
import { listeningPanelHeight } from '../model/ListeningPanelLayout';
import { SCREEN_TIMEOUT_DEFAULT, normalizeScreenTimeout } from '../model/ScreenTimeout';
import { READER_IMAGE_DIRECTORY, READER_IMAGE_INK, READER_IMAGE_MAX_BYTES, READER_IMAGE_SCRIM, READER_IMAGE_WINDOW_BG, READER_PURE_THEMES, READER_TEXTURE_THEMES, readerBackgroundAbsolutePath, readerBackgroundFileName, readerBackgroundStoredPath, readerThemeColor, readerPreferredPaper, readerThemeForAppearance, readerThemeIsCustom, readerThemeIsDark, readerThemePalette, readerThemeTransitionDuration, readerTextureIsFullPage, readerTextureKey } from '../model/ReaderTheme';
import { normalizeReaderHex } from '../model/HsvColorLayout';
import { contrastRatio, speechHighlightBackground, speechHighlightInk } from '../model/ColorContrast';
import { APP_THEME_DEFAULT, APP_UI_THEME_KEY, AppThemeTokens, appThemeFor, ensureThemeContrast, scrimOver, iconTintMatrix } from '../model/AppTheme';
import { HsvColorPicker } from '../components/HsvColorPicker';
import { settingsAccordionTransition, menuRevealTransition, menuBackdropTransition, popupSpringCurve, toolbarRiseTransition } from '../components/SettingsMotion';
import { DIRECTORY_MENU_MS, READER_TOOLBAR_MS, READER_TOOLBAR_OFFSET, READER_TOP_TOOLBAR_OFFSET, SETTINGS_ACCORDION_MS, ReaderMoreHandoff } from '../service/SettingsMotion';

import { EpubVisualResume, epubVisualResumeKey, captureEpubVisualResume, parseEpubVisualResume, findEpubVisualResumePage } from '../model/EpubVisualResume';
import { AppRouteName, AppRouteParams, AppRoutePort, BoundAppRoute, validateAppRoute } from '../navigation/AppRoutePort';
class ChapterPages { paragraphs: string[] = []; anchors: number[][] = []; pages: ReadingPage[] = []; diskRestored: boolean = false; memoryRestored: boolean = false; cacheDependencies: string[] = []; geometryKey: string = ''; headingParagraph: number = -1; measureCalls: number = 0; }
const richOpenMemory = new RichOpenMemory<ChapterPages>();
class ReaderSelectionCleanupFrame extends FrameCallback {
  private run: () => void;
  constructor(run: () => void) { super(); this.run = run; }
  onFrame(_frameTimeInNano: number): void { this.run(); }
}
@Component
export struct ReaderBody {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  route: AppRoutePort = new BoundAppRoute({
    active: (): boolean => false,
    push: async (_name: AppRouteName, _params: AppRouteParams): Promise<void> => { throw new Error('Reader route unavailable'); },
    pop: (): void => {}, popToIndex: (): void => {}
  });
  @Prop params: AppRouteParams = {};
  @Prop @Watch('onHostVisibleChanged') hostVisible: boolean = true;
  @Prop @Watch('onReaderNavigationHidden') navigationHidden: boolean = false;
  private readerSpeechChangeHandler: ((status: string, playing: boolean) => void) | undefined = undefined;
  private readerSpeechPositionHandler: ((chapter: number, paragraph: number, character: number) => void) | undefined = undefined;
  @State book: Book = new Book();
  @State loading: boolean = true;
  @State error: string = '';
  @State @Watch('onControlsChanged') controls: boolean = false;
  @State hideReadingStatusBar: boolean = true;
  // Reader-only fixed top safe-area budget: revealing native time/battery
  // never adds rows or changes the page geometry. Bottom avoidance is untouched.
  @State readerStatusInset: number = 0;
  @State readerNavigationInset: number = 0;
  @State readerNativeWindowHeight: number = 0;
  @State readerKeyboardInset: number = 0;
  @State searchNativeKeyboardResize: boolean = false;
  @State searchHeldContentHeight: number = 0;
  @State searchHeldContentWidth: number = 0;
  private readerNativeWindowWidth: number = 0;
  private readerViewportToken: number = 0;
  private readerViewportUnsubscribe: (() => void) | undefined = undefined;
  private statusGeometryToken: number = 0;
  private statusGeometryTimer: number = -1;
  private statusGeometryHolding: boolean = false;
  private searchGeometryHolding: boolean = false;
  private searchGeometryToken: number = 0;
  private searchGeometryTimer: number = -1;
  private searchPreviousKeyboardMode: PageKeyboardAvoidMode | undefined = undefined;
  private readerStatusLayoutReady: boolean = false;
  private readerStatusInsetLoading: boolean = false;
  private readerInsetResizeTimer: number = -1;
  private pendingReaderInsets: number[] = [];
  private statusInsetNeedsRefresh: boolean = false;
  @State @Watch('onReaderOverlayChanged') drawer: boolean = false;
  @State drawerTab: number = 0;
  @State @Watch('onReaderOverlayChanged') showStyle: boolean = false;
  @State styleSection: number = 0;
  @State @Watch('onReaderOverlayChanged') showMore: boolean = false;
  @State @Watch('onReaderOverlayChanged') showListening: boolean = false;
  @State listeningColorOpen: boolean = false;
  @State @Watch('onSearchVisibilityChanged') showSearch: boolean = false;
  @State searchQuery: string = '';
  @State searchStatus: string = '';
  @State searchSubmittedQuery: string = '';
  @State searchRunning: boolean = false;
  @State searchCount: number = 0;
  @State searchSuggestions: string[] = [];
  @State @Watch('onReaderOverlayChanged') showNote: boolean = false;
  @State noteText: string = '';
  @State noteSaving: boolean = false;
  private editorClosePrompt: boolean = false;
  @State selectedText: string = '';
  @State selectionCloudEntry: CloudSelectionEntry | undefined = undefined;
  @State selectionCloudApprovalTicket: string = '';
  @State selectionCloudOrigin: string = '';
  @State selectionStatus: string = '';
  @State selectionLanguage: string = 'zh-Hans';
  @State @Watch('onReaderOverlayChanged') showReplace: boolean = false;
  @State replacementText: string = '';
  @State replacementSourceInput: string = '';
  @State creatingReplacement: boolean = false;
  @State replacementSaving: boolean = false;
  @State replacements: ReplacementRule[] = [];
  private replacementSource: ListSource<ReplacementRule> = new ListSource();
  @State useGlobalReplacements: boolean = false;
  private effectiveReplacements: ReplacementRule[] = [];
  @State manageReplacements: boolean = false;
  @State marks: Mark[] = [];
  @State private bookmarkPageSentence: boolean = true;
  @State private bookmarkPreviewQuotes: Map<string,string> = new Map<string,string>();
  private bookmarkPreviewLoader: BookmarkPreviewLoader = new BookmarkPreviewLoader();
  private visibleBookmarkPreviewKeys: Set<string> = new Set<string>();
  @State notes: Note[] = [];
  @State marked: boolean = false;
  @State fontSize: number = 22;
  // The settings value is immediate; the visible page keeps its measured font
  // until a new page from the current layout generation is installed.
  @State pageFontSize: number = 22;
  @State pageLayoutGeneration: number = 0;
  @State traditional: boolean = false;
  @State fontFamily: string = '';
  @State fontOptions: ReaderFontOption[] = [SystemFontCatalog.systemOption()];
  @State fontDownloadKey: string = '';
  @State stylePanelWidth: number = 276;
  @State letterSpacing: number = 0;
  @State lineSpacing: number = 10;
  @State paragraphSpacing: number = 14;
  @State bottomAlign: boolean = true;
  @State bottomGap: number = 0;
  @State previousGap: number = 0;
  @State horizontalMargin: number = 24;
  @State verticalMargin: number = 12;
  @State headerMargin: number = READER_EDGE_DEFAULT_MARGIN;
  @State footerMargin: number = READER_EDGE_DEFAULT_MARGIN;
  @State pullOffset: number = 0;
  @State pageShift: number = 0;
  @State pageY: number = 0;
  @State speaking: boolean = false;
  @State speakingChapter: number = -1;
  @State speakingParagraph: number = -1;
  @State speakingStart: number = 0;
  @State speakingEnd: number = 0;
  @State listenMs: number = 0;
  @State listenAt: number = 0;
  @State listenChapter: number = -1;
  @State listenTick: number = 0;
  @State sessionActive: boolean = false;
  @State sessionPlaying: boolean = false;
  @State listenPulse: boolean = false;
  @State sessionTitle: string = '';
  @State openingPlayer: boolean = false;
  @State highlightColor: string = '#dce6c9';
  private highlightRevision: number = 0;
  @State selectionEpoch: number = 0;
  @State @Watch('onPageAnimationChanged') pageAnimation: string = 'none';
  @State theme: string = 'paper';
  @State customBgColor: string = '#f4f2ec';
  // Kept distinct from CustomComponent.backgroundImage (the ArkUI attribute).
  @State backgroundImageFile: string = '';
  @State themeKey: string = APP_THEME_DEFAULT;
  // The fourth background swatch and Settings own one application dark switch;
  // this.theme is only the persisted paper revealed again in light mode.
  @StorageProp('appUiResolvedThemeKey') @Watch('refreshReaderAppearance') appUiThemeKey: string = APP_UI_THEME_KEY;
  @StorageProp('appUiAppearanceMode') appAppearanceMode: string = 'system';
  private appearanceRequestTarget: string = '';
  private appearanceRequestId: number = 0;
  private appearanceSwitchTail: Promise<void> = Promise.resolve();
  @StorageLink('readingAppActive') @Watch('onAppActivityChanged') appActive: boolean = true;
  @State page: number = 0;
  @State wholePage: number = 0;
  @State progressSeekDraft: number = 0;
  @State progressSeekInFlight: boolean = false;
  @State wholeTotal: number = 0;
  @State countedChapters: number = 0;
  @State countFailed: boolean = false;
  @State blocks: PageBlock[] = [];
  @State pageOpacity: number = 1;
  @State previousBlocks: PageBlock[] = [];
  @State previousShift: number = 0;
  @State previousY: number = 0;
  @State previousAngle: number = 0;
  @State previousOpacity: number = 1;
  @State previousCenterX: string = '0%';
  @State previousHingeOnRight: boolean = false;
  @State previousShade: number = 0;
  @State curlGutterShade: number = 0;
  @State turningFromDirection: number = 1;
  @State curlProgress: number = 0;
  @State curlSnapshot: image.PixelMap | undefined = undefined;
  @State dragBlocks: PageBlock[] = [];
  @State dragGap: number = 0;
  @State dragDirection: number = 0;
  @State dragFraction: number = 0;
  private gestureAxis: number = 0;
  private turnDragFraction: number = 0;
  private curlAnimator: AnimatorResult | undefined = undefined;
  private curlAnimationSequence: number = 0;
  @State tocCollapsed: string[] = [];
  private tocPersistGeneration: number = 0;
  private tocSource: ListSource<EpubTocEntry> = new ListSource();
  private tocEntries: EpubTocEntry[] = [];
  private tocVisible: EpubTocEntry[] = [];
  private tocDirty: boolean = true;
  private tocPagePrefix: number[] = [];
  private searchSource: ListSource<SearchHit> = new ListSource();
  private searchInputController: TextInputController = new TextInputController();
  private searchGeneration: number = 0;
  private searchDebounceTimer: number = -1;
  private searchRequest: BookSearchRequest | undefined = undefined;
  private searchFocusTimer: number = -1;
  private searchFocusRequestedFor: number = -1;
  private cache: Map<number, ChapterPages> = new Map();
  private inflight: Map<string, Promise<ChapterPages>> = new Map();
  private chapterWake: Map<string, Set<() => void>> = new Map();
  @State requestedChapter: number = -1;
  private lastInteraction: number = 0;
  private countKey: string = '';
  private layoutStarting: boolean = false;
  private countSavedAt: number = 0;
  private countSnapshot: string = '';
  private countPersistedVector: number[] | undefined = undefined;
  private countPersistedRevision: number = -1;
  private countPersistedKey: string = '';
  private countRunningLayout: number = -1;
  private countWorkIndex: number = -1;
  private replacementVersion: string = '0';
  private counts: number[] = [];
  private countsRevision: number = 0;
  private counterRevision: number = -1;
  private counterCounts?: number[];
  private counterKnown: number = 0;
  private counterTotal: number = 0;
  private counterBefore: number = 0;
  private counterChapter: number = -1;
  private counterDeltaVector?: number[];
  private counterDeltaRevision: number = -1;
  private counterDeltaIndex: number = -1;
  private counterDeltaOldCount: number = 0;
  private currentPages: ReadingPage[] = [];
  @State private continuousReady: boolean = false;
  private continuousList = new Scroller();
  private continuousPages = new ReaderScrollSource();
  private continuousLayout: number = -1;
  private continuousIndex: number = 0;
  private continuousMounted: boolean = false;
  private continuousDragging: boolean = false;
  private continuousCommit: boolean = false;
  private continuousCenter: ReaderScrollPage | undefined = undefined;
  private currentEntry: ChapterPages | undefined = undefined;
  private partialEntries: Map<string, ChapterPages> = new Map();
  private partialToken: number = -1;
  private partialTargetParagraph: number = 0;
  private partialTargetCharacter: number = 0;
  private partialTargetPage: number = -1;
  private partialLast: boolean = false;
  private partialShown: boolean = false;
  private queuedForwardPage: number = -1;
  private generation: number = 0;
  private layoutGeneration: number = 0;
  private bodyWidth: number = 0;
  private bodyHeight: number = 0;
  private prepared: boolean = false;
  @State pageVisible: boolean = false;
  @State inlineZoomUri:string='';
  @State inlineZoomAlt:string='';
  @State inlineZoomRatio:number=1;
  @State inlineImageSaving:boolean=false;
  private inlineTapUntil:number=0;
  private inlineTapX:number=-1000;
  private inlineTapY:number=-1000;
  private resizeTimer: number = -1;
  private chapterGeometryTimer: number = -1;
  private dictionaryTimer: number = -1;
  private selectionLookupInFlight: number = -1;
  private selectionGeneration: number = 0;
  private progressSeekDragging: boolean = false;
  private progressSeekTimer: number = -1;
  private progressSeekTicket: number = 0;
  private progressSeekLoadTicket: number = 0;
  private progressSeekTarget: number = 0;
  private visualResumeHint: EpubVisualResume | undefined = undefined;
  private visualResumeSaved: string | undefined = undefined;
  private savedProgressKey: string = '';
  private savedProgressTask: Promise<void> | undefined = undefined;
  private readerPreferenceEpoch: number = 0;
  private readerPreferencesLoadedEpoch: number = -1;
  private reflowParagraph: number = -1;
  private reflowCharacter: number = 0;
  @State selectionActive: boolean = false;
  private hasSelection: boolean = false;
  private selectedParagraph: number = 0;
  private selectedCharacter: number = 0;
  private textControllers: Map<string, TextController> = new Map();
  private activeTextController?: TextController;
  private selectionIntent: ReaderSelectionIntent = new ReaderSelectionIntent();
  private selectionRejectSerial: number = 0;
  private selectionPendingRejects: Map<string, number> = new Map();
  private selectionTouchWindowY: number = -1;
  private selectionRangeKey: string = '';
  private selectionRangeStart: number = -1;
  private selectionRangeEnd: number = -1;
  @State selectionPlacement: ReaderSelectionPlacement = new ReaderSelectionPlacement(true, 6, 260, false);
  private tabs: SwiperController = new SwiperController();
  // Independent List controllers and stable row positions survive the floating
  // directory being destroyed by navigation; they never affect reading geometry.
  private directoryScrollers: Scroller[] = [new Scroller(), new Scroller(), new Scroller()];
  private directoryPositions: DirectoryScrollPosition[] = [new DirectoryScrollPosition(), new DirectoryScrollPosition(), new DirectoryScrollPosition()];
  private directoryVisibleIndices: number[] = [-1, -1, -1];
  private directoryRestorePending: boolean[] = [false, false, false];
  private directoryDeleteBusy: boolean = false;
  private touchX: number = 0;
  private touchY: number = 0;
  private suppressTapUntil: number = 0;
  private epubLinkRequest: number = 0;
  private turnDirection: number = 0;
  // Active native turn sequence (-1 when idle), not a wall-clock timer.
  private animationTimer: number = -1;
  private animationSequence: number = 0;
  private listeningTimer: number = -1;
  private listenPulseTimer: number = -1;
  private listenGeneration: number = 0;
  private awakeTimer: number = -1;
  private volumePages: boolean = false;
  private screenTimeout: number = SCREEN_TIMEOUT_DEFAULT;
  private followingSpeech: boolean = true;
  private speechFollowWriteHold: ReaderSpeechAnchor | undefined = undefined;
  private readerSpeechAnchor: ReaderSpeechAnchor | undefined = undefined;
  private fromShelfPlayerReturn: boolean = false;
  private volumeKeys: VolumeKeys = new VolumeKeys();
  private readingMeter: ReadingTimeMeter = new ReadingTimeMeter();
  private readingFlushTimer: number = -1;
  private readingPendingMs: number = 0;
  private readingWriting: boolean = false;
  private listeningBackHandler: (() => boolean) | undefined = undefined;
  private speechOpening: boolean = false;
  // N144: while a paused/live speech session is being reopened, keep the
  // authoritative session position across the toggleSpeech() start window.
  private pendingPlayerAnchor: Book | undefined = undefined;
  private pendingListen: boolean = false;
  private exitingReaderRoute: boolean = false;
  // Native replacement remains modal until the actual disappearance event.
  private replacementSheetFlow: boolean = false;
  private replacementToolbarFlow: boolean = false;
  private listeningPanelGeneration: number = 0;
  private moreHandoff: ReaderMoreHandoff = new ReaderMoreHandoff();
  private bookSettingsNavigationPending: boolean = false;
  private fontImporting: boolean = false;
  private fontNeedsRepaginate: boolean = false;
  private backgroundImporting: boolean = false;
  private themeSaveTail: Promise<void> = Promise.resolve();
  private readStartedAt: number = 0;
  private shelfOpenStartedAt: number = 0;
  private readPageReadyAt: number = 0;
  private firstBodyLayoutRecorded: boolean = false;
  private sourceAndFontsMs: number = 0;
  private readRulesMs: number = 0;
  private readReadyRecorded: boolean = false;
  private readerDisposed: boolean = false;
  @State detailsReady: boolean[] = [false, false, false];
  @State detailsLoading: boolean[] = [false, false, false];
  @State detailsError: string[] = ['', '', ''];
  private detailsTasks: Map<number, Promise<boolean>> = new Map();
  private markFlagsEnabled: boolean = false;
  private markSource: ListSource<Mark> = new ListSource();
  private noteSource: ListSource<Note> = new ListSource();
  private listenRecordLoadedId: string = '';
  private listenRecordTaskId: string = '';
  private listenRecordTask: Promise<void> | undefined = undefined;
  private markAnchorCache: Map<number, Mark[]> = new Map();
  private markAnchorPending: Map<number, Promise<Mark[]>> = new Map();
  private bookmarkBusy: boolean = false;
  @State fontCatalogReady: boolean = false;
  @State fontCatalogLoading: boolean = false;
  @State fontCatalogError: string = '';
  private fontChoiceGeneration: number = 0;
  aboutToAppear(): void {
    this.readStartedAt = Date.now(); this.readerDisposed = false;
    // Real selected-book title on the ordinary reading canvas; chapter/body
    // remain empty until source validation and a sealed page succeed.
    const preview = Library.current;
    if (preview) { this.book.id = preview.id; this.book.title = preview.title; this.shelfOpenStartedAt = Library.readerOpenStartedAt(preview.id); }
    const routeParams=this.params;
    this.pendingListen = (routeParams?.openListening || '') === '1';
    this.readerSpeechAnchor = parseReaderSpeechAnchor(routeParams?.readerSpeechAnchor || '');
    this.fromShelfPlayerReturn = routeParams?.fromShelfPlayerReturn === true && this.readerSpeechAnchor !== undefined;
    const s = Library.style; this.hideReadingStatusBar = s.hideReadingStatusBar;
    // The shelf/ordinary page has already measured the visible system inset.
    // Use it before the initial Reader layout without adding a startup await.
    {
      const inset = this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset());
      const bottomInset = this.getUIContext().px2vp(WindowStyle.cachedStatusBottomInset());
      if (inset > 0 && WindowStyle.cachedStatusBottomInset() >= 0) { this.readerStatusInset = inset; this.readerNavigationInset = bottomInset; this.readerStatusLayoutReady = true; }
    }
    this.updateReaderNativeViewport(WindowStyle.cachedWindowWidthPx(), WindowStyle.cachedWindowHeightPx(), 0);
    this.fontSize = s.fontSize; this.traditional = s.traditional; this.fontFamily = s.fontFamily; this.theme = readerPreferredPaper(s.theme); this.themeKey = readerThemeForAppearance(s.theme, this.tv().dark); this.customBgColor = readerThemeColor(this.theme); this.letterSpacing = s.letterSpacing;
    this.lineSpacing = s.lineSpacing; this.paragraphSpacing = s.paragraphSpacing; this.bottomAlign = true; this.horizontalMargin = s.horizontalMargin; this.verticalMargin = s.verticalMargin; this.headerMargin = s.headerMargin; this.footerMargin = s.footerMargin; this.pageAnimation = s.animation; this.restoreImageBackground(); this.prepare();
    this.route.setBackHandler((): boolean => this.consumeReaderBack());
    this.onHostVisibleChanged();
  }
  private async prepareReaderFonts(): Promise<void> {
    // The system face is already available; avoid acquiring a native font
    // manager solely to rediscover it on every first frame.
    if (!this.fontFamily) { return; }
    const uiFont = this.getUIContext().getFont();
    const filesDir = this.context().filesDir;
    // Only the selected actual face is necessary for the first measured page.
    this.fontOptions = await ReaderFontStore.restoreSelected(uiFont, filesDir, this.fontFamily);
  }

  private async prepareFontCatalog(): Promise<void> {
    if (this.fontCatalogReady || this.fontCatalogLoading || this.readerDisposed) { return; }
    this.fontCatalogLoading = true; this.fontCatalogError = '';
    try {
      const options = await ReaderFontStore.listOptions(this.context().filesDir);
      if (this.readerDisposed) { return; }
      // Metadata only: no registration or geometry changes for unused faces.
      this.fontOptions = options; this.fontCatalogReady = true;
    } catch (_) { if (!this.readerDisposed) { this.fontCatalogError = '字体读取失败，请重试'; } }
    finally { this.fontCatalogLoading = false; }
  }
  private ensureReaderDetails(tab: number): Promise<boolean> {
    if (tab < 0 || tab > 2 || this.readerDisposed || !this.prepared || !this.book.id) { return Promise.resolve(false); }
    if (this.detailsReady[tab]) { return Promise.resolve(true); }
    const pending = this.detailsTasks.get(tab); if (pending) { return pending; }
    this.detailsLoading = this.detailsLoading.map((value: boolean, index: number) => index === tab ? true : value);
    this.detailsError = this.detailsError.map((value: string, index: number) => index === tab ? '' : value);
    const task = this.loadReaderDetails(this.book.id, tab); this.detailsTasks.set(tab, task); return task;
  }
  private async loadReaderDetails(bookId: string, tab: number): Promise<boolean> {
    const active=():boolean=>!this.readerDisposed&&!this.exitingReaderRoute&&this.pageVisible!==false&&this.book.id===bookId;
    try {
      if (tab === 0) {
        const parser = this.book.parserVersion; const tocVersion = this.book.tocVersion;
        const collapsed = await Library.setting('tocCollapsed:' + bookId, '');
        if (!active() || this.book.parserVersion !== parser || this.book.tocVersion !== tocVersion) { return false; }
        const legacy = decodeCollapsedToc(collapsed, this.currentTocEntries());
        const restored = await ReadingDataTocV3.load(bookId,parser,tocVersion,legacy);
        if (!active() || this.book.parserVersion !== parser || this.book.tocVersion !== tocVersion) { return false; }
        this.tocCollapsed = restored; this.refreshToc();
      } else if (tab === 1) {
        const marks = await Library.marks(bookId);
        if (!active()) { return false; }
        this.publishMarks(marks);
      } else {
        const notes = await Library.notes(bookId);
        if (!active()) { return false; }
        this.publishNotes(notes);
      }
      this.detailsReady = this.detailsReady.map((value: boolean, index: number) => index === tab ? true : value);
      if (tab === 1) { this.updateMarked(); }
      return true;
    } catch (_) {
      if (!this.readerDisposed && this.book.id === bookId) {
        this.detailsError = this.detailsError.map((value: string, index: number) => index === tab ? '读取失败，请重试' : value);
      }
      return false;
    } finally {
      this.detailsLoading = this.detailsLoading.map((value: boolean, index: number) => index === tab ? false : value);
      this.detailsTasks.delete(tab);
    }
  }
  private publishMarks(marks: Mark[]): void { this.marks = marks; this.markSource.replace(marks); }
  private publishNotes(notes: Note[]): void { this.notes = notes; this.noteSource.replace(notes); }
  private markReadReady(): void {
    if (this.readReadyRecorded || !this.readStartedAt || !this.blocks.length || this.readerDisposed) { return; }
    this.readReadyRecorded = true; this.readPageReadyAt = Date.now();
    const entry = this.currentEntry;
    console.info('R3READREADY elapsedMs=' + (Date.now() - this.readStartedAt) + ' sourceAndFontsMs=' + this.sourceAndFontsMs +
      ' rulesMs=' + this.readRulesMs + ' format=' + this.book.format + ' cacheHit=' + ((entry?.diskRestored || entry?.memoryRestored) ? 1 : 0) + ' measureCalls=' + (this.book.format === 'txt' ? (entry?.measureCalls ?? 0) : -1) +
      ' selectedPage=' + (this.page + 1) + ' resume=' + (this.partialTargetParagraph > 0 || this.partialTargetCharacter > 0 || this.partialTargetPage > 0 ? 1 : 0));
    this.openPendingListen();
    const bookId = this.book.id;
    // Publish the real first page before issuing optional metadata work.
    setTimeout((): void => {
      if (this.readerDisposed || !this.pageVisible || this.exitingReaderRoute || this.book.id !== bookId) { return; }
      this.loadReaderPreferences(); this.markFlagsEnabled = true; this.updateMarked();
      // Directory tabs, font catalog and inactive listening history are loaded
      // only when actually requested. The visible page needs chapter anchors.
      if (this.sessionActive || this.showListening) { this.loadListeningRecord().catch(() => {}); }
    }, 32);
  }
  private async prepare(): Promise<void> {
    const prepareGeneration = this.generation;
    try {
      if (!Library.current) { throw new Error('请从书架打开书籍'); }
      const started = Date.now(); const bookId = Library.current.id;
      // Font registration and source/index validation have no dependency. Both
      // must settle before measuring any page, but neither gates the other's I/O.
      const bookTask = Library.consumeReaderOpen(bookId);
      await Promise.all([bookTask.then((): void => {}), this.prepareReaderFonts()]);
      if (this.readerDisposed || prepareGeneration !== this.generation || Library.current?.id !== bookId) { return; }
      this.book = await bookTask; Library.current = this.book;
      const indexedAt = Date.now(); this.sourceAndFontsMs = indexedAt - started; this.syncSpeechState(); this.tocDirty = true;
      // Only replacements are required to produce accurate page geometry/source anchors.
      await this.loadReplacements(); this.readRulesMs = Date.now() - indexedAt;
      if (this.readerDisposed || prepareGeneration !== this.generation || Library.current?.id !== bookId) { return; }
      console.info('R3OPEN sourceAndFontsMs=' + (indexedAt - started) + ' metadataMs=' + (Date.now() - indexedAt) + ' readyMs=' + (Date.now() - started));

      // Visual-only ordinal is local and never overrides a supplied speech return.
      if (richTextBookFormat(this.book.format) && !this.readerSpeechAnchor) {
        try {
          const raw = await Library.readSettingsPreference(epubVisualResumeKey(bookId), '');
          if (this.readerDisposed || prepareGeneration !== this.generation || Library.current?.id !== bookId) { return; }
          this.visualResumeSaved = raw;
          this.visualResumeHint = parseEpubVisualResume(raw, this.book);
        } catch (_) {}
      }
      if (this.readerDisposed || prepareGeneration !== this.generation || Library.current?.id !== bookId) { return; }
      this.applyReaderSpeechReturn();
      this.counts = this.book.chapters.map(() => 0); this.prepared = true; this.syncReadingClock();
      if (this.bodyHeight > 0) { if (this.resizeTimer >= 0) { clearTimeout(this.resizeTimer); this.resizeTimer = -1; } await this.repaginate(); }
      this.openPendingListen();
    } catch (e) { if (prepareGeneration !== this.generation) { return; } this.pendingListen = false; this.loading = false; this.error = (e as Error).message + '。请重新连接原文件夹后重试；阅读记录会保留。'; }
  }
  private applyReaderSpeechReturn(): void {
    const captured=this.readerSpeechAnchor;this.readerSpeechAnchor=undefined;
    if(!captured){return;}
    const b=this.book;
    if(!readerSpeechAnchorMatches(captured,b.id,b.fingerprint,b.parserVersion,b.chapters.length)) { this.followingSpeech=false; return; }
    let anchor:ReaderSpeechAnchor=captured;
    const same=captured.sessionId>=0 && Speech.activeBookId===b.id && Speech.sessionId()===captured.sessionId;
    const session=same ? Speech.sessionBook() : undefined;
    const exact=!!session && session.id===b.id && session.fingerprint===b.fingerprint && session.parserVersion===b.parserVersion;
    this.followingSpeech=exact;
    if(session&&exact){
      const live=Speech.playing && Speech.status.startsWith('正在朗读') && Speech.position.bookId===b.id;
      const latest=captureReaderSpeechAnchor(b.id,b.fingerprint,b.parserVersion,b.chapters.length,captured.sessionId,
        live ? Speech.position.chapter : session.chapter,live ? Speech.position.paragraph : session.paragraph,live ? Speech.position.character : session.character);
      if(latest){anchor=latest;}else{this.followingSpeech=false;}
    }
    // Geometry has not been measured yet. The ordinary initial open resolves
    // this source anchor; no direct progress/position write or speech restart.
    b.chapter=anchor.chapter;b.paragraph=anchor.paragraph;b.character=anchor.character;
  }
  private openPendingListen(): void {
    if (!this.pendingListen || !this.prepared || !this.readReadyRecorded || this.error || !this.pageVisible) { return; }
    this.pendingListen = false;
    this.switchReaderPrimaryPanel('listening');
  }
  private requestBookSettings(): void {
    if (!this.pageVisible || !this.showMore || this.replacementSheetFlow || this.bookSettingsNavigationPending || !this.moreHandoff.request('settings')) { return; }
    // The native route hides Reader and saves the anchor via hideReaderPage.
    this.dismissReaderMoreForAction();
  }
  private requestBookReplacement(): void {
    if (!this.pageVisible || !this.showMore || this.replacementSheetFlow || this.bookSettingsNavigationPending || !this.moreHandoff.request('replacement')) { return; }
    this.beginReplacementSheetFlow(true);
    this.dismissReaderMoreForAction();
  }
  private dismissReaderMoreForAction(): void {
    this.openPendingMoreAction();
  }
  private openPendingMoreAction(): void {
    const action = this.moreHandoff.take(this.pageVisible);
    if (action === 'settings') {
      // More, its scrim and toolbars are part of the outgoing reader surface.
      // Retain them during native Navigation rather than starting five local
      // close animations in the same frame. Clear only after native onHidden.
      this.bookSettingsNavigationPending = true;
      this.route.push('Settings', { section: 'reader' }).catch((): void => {
        this.bookSettingsNavigationPending = false;
        if (this.pageVisible) { this.toast(appUiText('无法打开书籍设置', this.appUiLanguage)); }
      });
    } else if (action === 'replacement') {
      this.clearReaderPrimaryFlags(); this.controls = false; this.applyWindowStyle();
      this.manageReplacements = true; this.creatingReplacement = false; this.replacementSourceInput = ''; this.replacementText = ''; this.showReplace = true;
    }
  }
  private onReaderNavigationHidden(): void {
    if (this.navigationHidden) { this.finishSettingsNavigation(); }
  }
  private finishSettingsNavigation(): void {
    if (!this.bookSettingsNavigationPending) { return; }
    this.bookSettingsNavigationPending = false;
    this.clearReaderPrimaryFlags(); this.controls = false;
  }
  private readerSafeAreaBackground(): string {
    return this.readerStatusAreaBackground();
  }
  private readerStatusAreaBackground(): string {
    // The one search scrim also shades the status strip, without shifting its safe area.
    if (this.showSearch) { return scrimOver(this.pageTopColor(), '#66000000'); }
    return this.drawer || this.showStyle || this.showListening || this.showMore
      ? scrimOver(this.pageTopColor(), READER_PRIMARY_PANEL_SCRIM) : this.pageTopColor();
  }
  private pageTopColor(): string { return this.hasImageBackground() ? READER_IMAGE_WINDOW_BG : this.bg(); }
  private pageTopInk(top: string): string {
    return this.hasImageBackground() ? READER_IMAGE_INK : ensureThemeContrast(this.readingTv().text, top, 4.5);
  }
  private applyWindowStyle(): void {
    if (!this.pageVisible || this.appActive === false || this.exitingReaderRoute) { return; }
    const pageTop: string = this.pageTopColor();
    const statusVisible: boolean = this.hideReadingStatusBar !== true || this.controls || this.showSearch || this.drawer || this.showStyle || this.showListening || this.showMore || this.replacementToolbarFlow || !this.readerStatusLayoutReady;
    const top: string = this.readerStatusAreaBackground();
    const statusInk: string = this.pageTopInk(top);
    const navigationInk: string = this.showSearch ? this.pageTopInk(pageTop) : statusInk;
    const fixedSafeArea: boolean = this.readerStatusInset > 0 && this.readerStatusLayoutReady;
    // Measured root owns the entire window surface and the animated scrim.
    // System bars contribute only contrasting icons, never a separate tint.
    // Keep the navigation surface transparent during route handoff, including
    // the first frame before native insets have been measured.
    const statusColor: string = fixedSafeArea ? '#00000000' : top;
    WindowStyle.apply(statusColor, statusInk, '#00000000', navigationInk, statusVisible, pageTop);
  }
  private onHostVisibleChanged(): void {
    if (this.readerDisposed) { return; }
    if (this.hostVisible && !this.pageVisible) { this.showReaderPage(); }
    else if (!this.hostVisible && this.pageVisible) { this.hideReaderPage(); }
  }
  private showReaderPage(): void {
    // Legacy router / missed onHidden fallback: settle before this page is rendered again.
    this.finishSettingsNavigation();
    this.exitingReaderRoute = false; this.savedProgressKey = ''; this.savedProgressTask = undefined;
    this.readerPreferenceEpoch++;
    if (this.fontNeedsRepaginate && this.prepared) { this.fontNeedsRepaginate = false; this.repaginate(); }
    this.openingPlayer = false;
    this.pageVisible = true; this.hideReadingStatusBar = Library.style.hideReadingStatusBar;
    if (this.readerStatusInset <= 0) {
      const inset = this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset());
      const bottomInset = this.getUIContext().px2vp(WindowStyle.cachedStatusBottomInset());
      if (inset > 0 && WindowStyle.cachedStatusBottomInset() >= 0) { this.readerStatusInset = inset; this.readerNavigationInset = bottomInset; this.readerStatusLayoutReady = true; }
      else { this.refreshReaderStatusInset(); }
    }
    this.startReaderViewportObserver();
    this.restoreImageBackground(); this.themeKey = readerThemeForAppearance(Library.style.theme, this.tv().dark); this.theme = readerPreferredPaper(Library.style.theme); this.customBgColor = readerThemeColor(this.theme); this.applyWindowStyle(); this.pageAnimation = Library.style.animation;
    this.syncReadingClock();
    this.readerSpeechChangeHandler = (): void => { if (this.pageVisible) { this.syncSpeechState(); } }; Speech.onChange = this.readerSpeechChangeHandler;
    this.readerSpeechPositionHandler = (chapter: number, paragraph: number, character: number): void => {
      if (!this.pageVisible) { return; }
      if (!this.sameSpeechSource(Speech.sessionBook()) || Speech.position.bookId !== this.book.id) { return; }
      this.holdFollowProgress(Speech.sessionBook());
      this.speakingChapter = chapter; this.speakingParagraph = paragraph; this.speakingStart = character; this.speakingEnd = character + Speech.position.length;
      if (this.followingSpeech && !this.inlineZoomUri && !this.loading && !this.controls && !this.drawer && !this.showStyle && !this.showMore && !this.showListening && !this.showSearch && !this.showNote && !this.showReplace && !this.replacementSheetFlow && !this.hasSelection && (chapter !== this.book.chapter || !this.blocks.some((b: PageBlock) => !!b.text && b.paragraph === paragraph && character >= (b.sourceStart >= 0 ? b.sourceStart : b.start) && character < (b.sourceEnd >= 0 ? b.sourceEnd : b.end)))) { this.open(chapter, paragraph, character, false, false, -1, true); }
    };
    Speech.onPosition = this.readerSpeechPositionHandler;
    this.listenRecordLoadedId = '';
    this.syncSpeechState();
    this.openPendingListen();
    this.speakingChapter = Speech.position.chapter; this.speakingParagraph = Speech.position.paragraph; this.speakingStart = Speech.position.character; this.speakingEnd = this.speakingStart + Speech.position.length;
    if (this.prepared) { this.refreshReplacements().catch((e: Error) => this.toast(e.message)); }
    if (this.readReadyRecorded) {
      if(!this.markFlagsEnabled){this.markFlagsEnabled=true;this.updateMarked();}
      const epoch=this.readerPreferenceEpoch; setTimeout(():void=>{if(epoch===this.readerPreferenceEpoch){this.loadReaderPreferences();}},16);
    }
  }
  private loadReaderPreferences(): void {
    if (!this.pageVisible || this.readerDisposed || this.exitingReaderRoute) { return; }
    const epoch=this.readerPreferenceEpoch;
    if(this.readerPreferencesLoadedEpoch===epoch){return;}this.readerPreferencesLoadedEpoch=epoch;
    const active=():boolean=>this.pageVisible&&!this.readerDisposed&&!this.exitingReaderRoute&&epoch===this.readerPreferenceEpoch;
    Library.setting('volumePages','false').then((v:string):void=>{if(active()){this.volumePages=v==='true';this.syncVolumeKeys();}}).catch(()=>{});
    Library.setting('screenTimeout',String(SCREEN_TIMEOUT_DEFAULT)).then((v:string):void=>{
      if(active()){this.screenTimeout=normalizeScreenTimeout(v);this.keepAwake();}
    }).catch(()=>{if(active()){this.screenTimeout=SCREEN_TIMEOUT_DEFAULT;this.keepAwake();}});
    Library.setting(BOOKMARK_PAGE_SENTENCE_KEY, 'true').then((v:string):void=>{if(active()){this.bookmarkPageSentence=v==='true';}}).catch(()=>{});
    const highlightRequest=++this.highlightRevision;
    Library.setting('speechHighlight','#dce6c9').then((v:string):void=>{
      if(active()&&highlightRequest===this.highlightRevision){this.setHighlightColor(v);}
    }).catch(()=>{});
  }
  private async loadReplacements(): Promise<void> {
    const snapshot = await ReplacementStore.snapshot(this.book.id);
    if (JSON.stringify(this.replacements) !== JSON.stringify(snapshot.local)) { this.replacements = snapshot.local; this.replacementSource.replace(snapshot.local); }
    if (this.useGlobalReplacements !== snapshot.enabled) { this.useGlobalReplacements = snapshot.enabled; }
    if (JSON.stringify(this.effectiveReplacements) !== JSON.stringify(snapshot.rules)) { this.effectiveReplacements = snapshot.rules; }
    this.replacementVersion = snapshot.version;
  }
  private async refreshReplacements(): Promise<void> {
    const previous = this.replacementVersion; await this.loadReplacements();
    // No-op resume must not reopen the already displayed chapter, resetting
    // navigation generation or selecting an adjacent source page.
    if (previous !== this.replacementVersion || this.countKey !== this.paginationLayoutKey()) { await this.repaginate(); }
  }
  private async toggleGlobalReplacements(value: boolean): Promise<void> {
    if (this.replacementSaving || this.useGlobalReplacements === value) { return; } this.replacementSaving = true;
    try {
      const previous = this.replacementVersion;
      await ReplacementStore.enable(this.book.id, value); await this.loadReplacements();
      if (previous !== this.replacementVersion) { await this.repaginate(); Speech.refreshReplacements(this.book.id); }
    }
    catch (e) { this.toast((e as Error).message); } finally { this.replacementSaving = false; }
  }
  private hideReaderPage(): void { this.inlineZoomUri=''; this.pageVisible = false; this.stopReaderViewportObserver(); if (this.chapterGeometryTimer >= 0) { clearTimeout(this.chapterGeometryTimer); this.chapterGeometryTimer = -1; } this.readerPreferenceEpoch++; this.bookmarkPreviewLoader?.cancel(); this.visibleBookmarkPreviewKeys?.clear(); this.cancelProgressSeek(); this.cancelSearchGeometryHold(); this.selectionIntent.reset(); this.selectionPendingRejects.clear(); this.selectionTouchWindowY = -1; this.selectionActive = false; this.hasSelection = false; this.selectionCloudEntry = undefined; this.selectionCloudApprovalTicket = ''; this.selectionCloudOrigin = ''; this.selectionGeneration++; if (this.dictionaryTimer >= 0) { clearTimeout(this.dictionaryTimer); this.dictionaryTimer = -1; } this.cancelStatusGeometryHold(); this.moreHandoff.cancel(); this.replacementSheetFlow = false; this.replacementToolbarFlow = false; this.pageVisible = false; this.pauseReadingTime(); this.persistCounts(true); this.cancelSearch(); this.volumeKeys.disable(); this.save(); this.clearListeningTimer(); this.clearListenPulse(); this.animationSequence++; this.animationTimer = -1; this.previousBlocks = []; this.previousShade = 0; this.curlGutterShade = 0; this.releasePageCurl(); this.dragBlocks = []; this.dragDirection = 0; this.dragFraction = 0; this.releaseReaderSpeechCallbacks(); if (this.awakeTimer >= 0) { clearTimeout(this.awakeTimer); } WindowStyle.awake(false); }
  private releaseReaderSpeechCallbacks(): void { if (Speech.onChange === this.readerSpeechChangeHandler) { Speech.onChange = undefined; } if (Speech.onPosition === this.readerSpeechPositionHandler) { Speech.onPosition = undefined; } this.readerSpeechChangeHandler = undefined; this.readerSpeechPositionHandler = undefined; }
  aboutToDisappear(): void { this.inlineZoomUri=''; this.bookmarkPreviewLoader?.cancel(); this.visibleBookmarkPreviewKeys?.clear(); const wasVisible = this.pageVisible; this.route.setBackHandler(undefined); this.releaseReaderSpeechCallbacks(); this.pageVisible = false; this.stopReaderViewportObserver(); if (this.chapterGeometryTimer >= 0) { clearTimeout(this.chapterGeometryTimer); this.chapterGeometryTimer = -1; } this.cancelProgressSeek(); this.cancelSearch(); this.cancelSearchGeometryHold(); this.cancelStatusGeometryHold(); this.readerDisposed = true; this.pendingListen = false; this.moreHandoff.cancel(); this.replacementSheetFlow = false; this.replacementToolbarFlow = false; this.pageVisible = false; this.pauseReadingTime(); this.persistCounts(true); this.volumeKeys.disable(); this.generation++; this.layoutGeneration++; this.selectionIntent.reset(); this.selectionPendingRejects.clear(); this.selectionTouchWindowY = -1; this.selectionActive = false; this.hasSelection = false; this.selectionCloudEntry = undefined; this.selectionCloudApprovalTicket = ''; this.selectionCloudOrigin = ''; this.selectionGeneration++; this.save(); this.clearListeningTimer(); this.clearListenPulse(); this.animationSequence++; this.animationTimer = -1; this.previousBlocks = []; this.previousShade = 0; this.curlGutterShade = 0; this.releasePageCurl(); this.dragBlocks = []; this.dragDirection = 0; this.dragFraction = 0; if (this.resizeTimer >= 0) { clearTimeout(this.resizeTimer); } if (this.dictionaryTimer >= 0) { clearTimeout(this.dictionaryTimer); } if (this.awakeTimer >= 0) { clearTimeout(this.awakeTimer); }  if (this.searchFocusTimer >= 0) { clearTimeout(this.searchFocusTimer); this.searchFocusTimer = -1; } if (wasVisible) { WindowStyle.awake(false); } }
  private consumeReaderBack(): boolean {
    if (this.exitingReaderRoute) { return true; }
    if(this.inlineZoomUri){this.closeInlineZoom();return true;}
    if (this.selectionActive) { this.clearSelection(); return true; }
    if (this.showSearch) { this.readerSearchBack(); return true; }
    if (this.moreHandoff.hasPending()) { this.moreHandoff.cancel(); if (this.replacementToolbarFlow) { this.controls = true; this.finishReplacementSheetFlow(); } return true; }
    if (this.showNote) { this.requestCloseNote(); return true; }
    if (this.showReplace) { this.requestCloseReplacement(true); return true; }
    if (this.replacementSheetFlow) { return true; }
    if (this.showStyle && this.styleSection > 0) { this.backReaderStyle(); return true; }
    if (this.readerPrimaryPanelActive()) {
      if (this.showListening && this.listeningBackHandler && this.listeningBackHandler()) { return true; }
      this.closeReaderPrimaryPanel(); return true;
    }
    // Route host owns the exit transition. The next visible page alone sets the
    // native palette and status visibility; reject delayed reader callbacks.

    this.exitingReaderRoute = true; if (this.chapterGeometryTimer >= 0) { clearTimeout(this.chapterGeometryTimer); this.chapterGeometryTimer = -1; } WindowStyle.relinquishPendingColors(); this.save(); return false;
  }
  private leaveReaderRoute(): void {
    if (this.exitingReaderRoute || !this.pageVisible || !this.route.active()) { return; }
    // The bound port invokes the same overlay/exit gate exactly once.
    try {
      if (this.fromShelfPlayerReturn) { this.route.backToIndex(); }
      else { this.route.back(); }
    }
    catch (_) { this.exitingReaderRoute = false; this.applyWindowStyle(); }
  }
  private themeColor(theme: string): string { return readerThemeColor(theme); }
  private tv(): AppThemeTokens { return appThemeFor(this.appUiThemeKey); }
  private readingTv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  private pageIconThemeKey(): string { return this.hasImageBackground() ? 'night' : this.themeKey; }
  private bg(): string { return this.themeColor(this.themeKey); }
  private refreshReaderAppearance(): void {
    // The persisted palette and page geometry remain untouched; update the
    // effective ink/background together before applying the native bars.
    this.themeKey = readerThemeForAppearance(this.theme, this.tv().dark);
    this.applyWindowStyle();
  }
  private dark(): boolean { return this.readingTv().dark; }
  private hasTexture(): boolean { return readerTextureKey(this.themeKey).length > 0; }
  private hasImageBackground(): boolean { return this.backgroundImageFile.length > 0 && !this.tv().dark; }
  private backgroundImagePath(): string { return readerBackgroundAbsolutePath(this.context().filesDir, this.backgroundImageFile); }
  private backgroundImageUri(): string { const path: string = this.backgroundImagePath(); return path ? 'file://' + path : ''; }
  private themeSelected(theme: string): boolean { return this.themeKey === theme && !this.hasImageBackground(); }
  private customThemeSelected(): boolean { return !this.hasImageBackground() && readerThemeIsCustom(this.themeKey); }
  private contentBg(): string { return this.hasTexture() || this.hasImageBackground() ? '#00000000' : this.bg(); }
  private validTheme(theme: string): boolean { return READER_PURE_THEMES.indexOf(theme) >= 0 || READER_TEXTURE_THEMES.indexOf(theme) >= 0 || readerThemeIsCustom(theme); }
  private saveThemePreference(): void {
    // Serialize rapid taps; the last chosen theme is the final persisted state.
    this.themeSaveTail = this.themeSaveTail.catch(() => {}).then(() => Library.styleSave()).catch(() => {});
  }
  private paintTheme(next: string, hadImage: boolean): void {
    const effective: string = readerThemeForAppearance(next, this.tv().dark);
    const duration: number = readerThemeTransitionDuration(this.themeKey, effective, hadImage);
    const paint = (): void => {
      this.theme = next;
      this.themeKey = readerThemeForAppearance(next, this.tv().dark);
      this.customBgColor = readerThemeColor(next);
    };
    // One closure updates the reading backdrop and its contrast-dependent ink. Do not start
    // asynchronous system-bar changes from a Watch while these disagree.
    if (duration > 0) { this.getUIContext().animateTo({ duration: duration, curve: Curve.FastOutSlowIn }, paint); }
    else { this.getUIContext().animateTo({ duration: 0, curve: Curve.Linear }, paint); }
    Library.style.theme = next;
    this.saveThemePreference();
    this.applyWindowStyle();
  }
  private chooseTheme(theme: string): void {
    const next = this.validTheme(theme) ? theme : 'paper';
    if (next === 'night') {
      // Explicit fourth swatch toggles the same app-wide dark state, without
      // writing night over the previous paper. On return to light it restores.
      // A photo is a saved light-mode setting too: temporarily hide it,
      // never remove it as a side effect of the global dark switch.
      this.requestReaderAppearance('dark');
      return;
    }
    const hadImage = this.clearImageBackground();
    if (next !== this.theme || hadImage) { this.paintTheme(next, hadImage); }
    this.requestReaderAppearance('light');
  }
  private requestReaderAppearance(mode: string): void {
    // Selecting another paper switches off dark; when already effectively
    // light, do not replace a user's follow-system preference.
    if (this.appearanceRequestTarget === mode) { return; }
    if (mode === 'dark' && this.appAppearanceMode === 'dark' && this.appearanceRequestTarget !== 'light') { return; }
    if (mode === 'light' && !this.tv().dark && this.appearanceRequestTarget !== 'dark') { return; }
    this.appearanceRequestTarget = mode;
    const request = ++this.appearanceRequestId;
    const context = this.context(), paperSaved = this.themeSaveTail;
    // Preserve ordering across rapid swatches and wait for the selected paper
    // to be saved before changing the canonical appearance preference.
    const task = this.appearanceSwitchTail.catch(() => {}).then(async (): Promise<void> => {
      await paperSaved; await AppAppearance.setMode(context, mode);
    });
    this.appearanceSwitchTail = task.catch(() => {});
    task.catch((): void => {
      if (!this.readerDisposed && this.appearanceRequestId === request) { this.toast(appUiText('主题偏好未保存，请重试', this.appUiLanguage)); }
    }).finally((): void => {
      if (this.appearanceRequestId === request) { this.appearanceRequestTarget = ''; }
    });
  }
  // N128: entering the custom-background picker must keep the current named
  // reading theme (blue/rose/night/paper) intact. Only an actual color change
  // below may switch the reading theme to custom:<hex>.
  private openCustomBackground(): void { this.customBgColor = readerThemeColor(this.theme); this.styleSection = 4; }
  private applyCustomBackground(color: string): void {
    const hex = normalizeReaderHex(color); if (!hex) { return; }
    const hadImage: boolean = this.clearImageBackground();
    if (!hadImage && !readerThemeIsCustom(this.theme) && hex.toLowerCase() === readerThemeColor(this.theme).toLowerCase()) { this.customBgColor = hex; this.requestReaderAppearance('light'); return; }
    const theme = 'custom:' + hex;
    if (theme === this.theme && !hadImage) { this.customBgColor = hex; this.requestReaderAppearance('light'); return; }
    this.paintTheme(theme, hadImage); this.requestReaderAppearance('light');
  }
  private backReaderStyle(): void { if (this.styleSection === 4) { this.closeCustomBackground(); } else { this.styleSection = 0; } }
  private closeCustomBackground(): void { this.customBgColor = readerThemeColor(readerPreferredPaper(Library.style.theme)); this.styleSection = 2; }
  private saveCustomBackground(): void { const hex = normalizeReaderHex(this.customBgColor); if (!hex) { return; } this.applyCustomBackground(hex); this.styleSection = 0; this.closeReaderPrimaryPanel(); }
  private customBgPreviewInk(): string { const theme = 'custom:' + this.customBgColor; const preferred = appThemeFor(theme).dark ? '#f1f4eb' : '#29382f'; return ensureThemeContrast(preferred, this.customBgColor, 4.5); }
  private customBgPreviewContrast(): string { return contrastRatio(this.customBgPreviewInk(), this.customBgColor).toFixed(1) + ':1'; }
  private customBgPreviewFontSize(): number { return Math.min(16, Math.max(12, this.fontSize)); }
  private layoutPreset(index: number): void { this.lineSpacing = [4, 10, 16][index]; this.paragraphSpacing = [6, 14, 22][index]; this.repaginate(); }
  // Reading ink follows the selected reading palette; chrome below uses the app palette.
  private bodyFg(): string { if (this.hasImageBackground()) { return READER_IMAGE_INK; } if (readerThemeIsCustom(this.themeKey)) { return ensureThemeContrast(this.readingTv().dark ? '#f1f4eb' : '#29382f', this.bg(), 4.5); } return readerThemePalette(this.themeKey).fg; }
  private pageDark(): boolean { return this.hasImageBackground() || readerThemeIsDark(this.themeKey); }
  private fg(): string { return this.tv().text; }
  private surface(): string { return this.tv().surface; }
  private buttonBg(): string { return this.tv().field; }
  private searchSurfaceColor(): string { return this.tv().surface; }
  private searchFieldColor(): string { return this.tv().field; }
  private searchInkColor(): string { return this.tv().text; }
  private searchMutedColor(): string { return this.tv().muted; }
  private searchGoldColor(): string { return this.tv().accent; }
  private searchGoldDisabledColor(): string { return this.tv().muted; }
  @Builder panelHeader(title: string, close: () => void) {
    Row() {
      Text(appUiText(title, this.appUiLanguage)).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.fg()).layoutWeight(1)
      Button({ type: ButtonType.Circle }) { AppIcon({ name: 'x', iconSize: 16 }) }.width(READER_OVERLAY_ICON_VISUAL).height(READER_OVERLAY_ICON_VISUAL).backgroundColor(Color.Transparent).responseRegion({ x: -readerTouchInset(READER_OVERLAY_ICON_VISUAL), y: -readerTouchInset(READER_OVERLAY_ICON_VISUAL), width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).accessibilityText(appUiText('关闭', this.appUiLanguage) + appUiText(title, this.appUiLanguage)).onClick(close)
    }.width('100%').height(40)
  }
  private updateReaderNativeViewport(widthPx: number, heightPx: number, keyboardPx: number): void {
    const ui = this.getUIContext();
    const width = ui.px2vp(widthPx); const height = ui.px2vp(heightPx);
    const keyboard = ui.px2vp(Math.max(0, keyboardPx));
    this.readerKeyboardInset = keyboard;
    if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) { return; }
    // Keyboard height is an avoidance area, not a new full reading viewport.
    // In a same-width window preserve the previous physical height while IME
    // is open. Real orientation/window width changes still take effect.
    if (this.searchGeometryHolding && (this.readerNativeWindowHeight > 0 || this.searchHeldContentHeight > 0)) { return; }
    if (keyboard > 0 && this.readerNativeWindowHeight > 0 && Math.abs(width - this.readerNativeWindowWidth) < 1) { return; }
    if (this.readerNativeWindowWidth > 0 && Math.abs(width - this.readerNativeWindowWidth) >= 1) { this.statusInsetNeedsRefresh = true; }
    this.readerNativeWindowWidth = width; this.readerNativeWindowHeight = height;
  }
  private startReaderViewportObserver(): void {
    this.stopReaderViewportObserver(); const token = ++this.readerViewportToken;
    let sizeChanged = false;
    WindowStyle.observeReaderViewport((width: number, height: number, keyboard: number): void => {
      if (token === this.readerViewportToken && this.pageVisible && !this.readerDisposed) {
        const oldWidth=this.readerNativeWindowWidth,oldHeight=this.readerNativeWindowHeight;
        this.updateReaderNativeViewport(width, height, keyboard);
        sizeChanged=oldWidth!==this.readerNativeWindowWidth||oldHeight!==this.readerNativeWindowHeight;
      }
    }, (top: number, bottom: number): void => {
      if (token !== this.readerViewportToken || !this.pageVisible || this.readerDisposed) { return; }
      if (this.searchGeometryHolding) { this.pendingReaderInsets=[top,bottom]; return; }
      const oldTop=this.readerStatusInset,oldBottom=this.readerNavigationInset;
      const ui = this.getUIContext();
      if (top > 0) { this.readerStatusInset = ui.px2vp(top); this.readerStatusLayoutReady = true; }
      if (this.readerStatusInset > 0 && bottom >= 0) { this.readerNavigationInset = ui.px2vp(bottom); }
      this.statusInsetNeedsRefresh = this.readerStatusInset <= 0;
      if(sizeChanged||oldTop!==this.readerStatusInset||oldBottom!==this.readerNavigationInset){
        if(this.readerInsetResizeTimer>=0)clearTimeout(this.readerInsetResizeTimer);
        this.readerInsetResizeTimer=setTimeout(()=>{
          this.readerInsetResizeTimer=-1;
          if(token!==this.readerViewportToken||!this.pageVisible||this.readerDisposed||this.searchGeometryHolding)return;
          try{
            const size=ui.getComponentUtils().getRectangleById('readerTapSurface').size;
            this.resize(ui.px2vp(size.width),ui.px2vp(size.height));
          }catch(_){}
        },48);
      }
    }).then((unsubscribe: () => void): void => {
      if (token !== this.readerViewportToken || !this.pageVisible || this.readerDisposed) { unsubscribe(); }
      else { this.readerViewportUnsubscribe = unsubscribe; }
    }).catch(() => {});
  }
  private stopReaderViewportObserver(): void {
    if(this.readerInsetResizeTimer>=0){clearTimeout(this.readerInsetResizeTimer);this.readerInsetResizeTimer=-1;}this.pendingReaderInsets=[];
    this.readerViewportToken++; if (this.readerViewportUnsubscribe) { this.readerViewportUnsubscribe(); this.readerViewportUnsubscribe = undefined; }
    this.readerKeyboardInset = 0;
  }
  private readerStableContentHeight(): number | string {
    if (this.searchHeldContentHeight > 0) { return this.searchHeldContentHeight; }
    const height = this.readerNativeWindowHeight - this.readerStatusInset - this.readerNavigationInset;
    return this.readerStatusInset > 0 && height > 0 ? height : '100%';
  }
  private readerStableContentWidth(): number | string {
    return this.searchHeldContentWidth > 0 ? this.searchHeldContentWidth : '100%';
  }
  private readerSearchContentHeight(): number | string {
    // In native RESIZE mode the outer page is already the available IME area.
    // Only the explicit NONE fallback subtracts native keyboard overlap.
    if (this.searchNativeKeyboardResize) { return '100%'; }
    const full = this.readerStableContentHeight();
    if (typeof full !== 'number') { return '100%'; }
    // Keyboard covers the bottom of the physical screen including the native
    // navigation inset. Only this search-layer height changes, never its mask
    // or the underlying measured page, footer or controls.
    const overlap = Math.max(0, this.readerKeyboardInset - this.readerNavigationInset);
    return Math.max(0, full - overlap);
  }
  private readerChromeBottomInset(): number {
    // The resized page ends at the visible keyboard top; the system navigation
    // band is underneath that keyboard, not another avoid area to subtract.
    return this.showSearch && this.searchNativeKeyboardResize && this.readerKeyboardInset > 0 ? 0 : this.readerNavigationInset;
  }
  private readerPaperFrameHeight(): number | string {
    if (this.searchNativeKeyboardResize && this.searchHeldContentHeight > 0) {
      return this.searchHeldContentHeight + this.readerStatusInset + this.readerNavigationInset;
    }
    return '100%';
  }
  private readerControlsContentHeight(): number | string {
    // Only an actual IME in an editable primary panel uses the native keyboard
    // available area. Ordinary status visibility never changes either card.
    return this.readerPrimaryPanelActive() && this.readerKeyboardInset > 0 ? '100%' : this.readerStableContentHeight();
  }
  private async refreshReaderStatusInset(): Promise<void> {
    if (this.readerStatusInsetLoading || !this.pageVisible || this.readerDisposed || this.searchGeometryHolding) { return; }
    this.readerStatusInsetLoading = true;
    try {
      const px = await WindowStyle.statusTopInset();
      if (!this.pageVisible || this.readerDisposed || this.searchGeometryHolding) { return; }
      const inset = this.getUIContext().px2vp(px);
      const bottomInset = this.getUIContext().px2vp(WindowStyle.cachedStatusBottomInset());
      if (inset <= 0 || WindowStyle.cachedStatusBottomInset() < 0) { return; }
      this.readerStatusInset = inset; this.readerNavigationInset = bottomInset; this.statusInsetNeedsRefresh = false;
      this.updateReaderNativeViewport(WindowStyle.cachedWindowWidthPx(), WindowStyle.cachedWindowHeightPx(), 0);
      // Give the initial fixed safe-area layout one UI turn before the native
      // status bar is first hidden; nothing in the reading layout changes on
      // subsequent visibility toggles.
      setTimeout((): void => { if (this.pageVisible && !this.readerDisposed) { this.readerStatusLayoutReady = true; this.applyWindowStyle(); } }, 16);
    } finally { this.readerStatusInsetLoading = false; }
  }
  private onControlsChanged(): void {
    if (!this.controls) { this.cancelProgressSeek(); }
    this.pauseBackground();
    if (this.hideReadingStatusBar && this.readerStatusLayoutReady && this.pageVisible) {
      const token = this.beginStatusGeometryHold(300); this.applyWindowStyle();
      WindowStyle.settled().then((): void => this.settleStatusGeometryHold(token, 80));
    } else { this.applyWindowStyle(); }
    if (this.controls && (this.statusInsetNeedsRefresh || this.readerStatusInset <= 0)) {
      setTimeout((): void => { if (this.controls && this.pageVisible) { this.refreshReaderStatusInset(); } }, 48);
    }
  }
  private readerOverlayActive(): boolean {
    return !!this.inlineZoomUri || this.drawer || this.showStyle || this.showMore || this.showListening || this.showSearch || this.showNote || this.showReplace || this.replacementSheetFlow === true;
  }
  private onReaderOverlayChanged(): void {
    if (this.readerOverlayActive()) { this.cancelProgressSeek(); }
    this.pauseBackground();
    if (this.showReplace || this.showNote || this.replacementSheetFlow) {
      if (!this.searchGeometryHolding || this.searchGeometryTimer >= 0) { this.beginSearchGeometryHold(); }
    } else if (!this.showSearch && this.searchGeometryHolding) { this.scheduleSearchGeometryRelease(this.searchGeometryToken); }
    if (this.pageVisible && this.bodyHeight > 0) { this.beginStatusGeometryHold(320); }
  }
  private beginStatusGeometryHold(timeout: number): number {
    const token = ++this.statusGeometryToken;
    if (this.statusGeometryTimer >= 0) { clearTimeout(this.statusGeometryTimer); }
    this.statusGeometryHolding = true;
    this.statusGeometryTimer = setTimeout((): void => this.finishStatusGeometryHold(token), timeout);
    return token;
  }
  private settleStatusGeometryHold(token: number, timeout: number): void {
    if (token !== this.statusGeometryToken || !this.statusGeometryHolding) { return; }
    if (this.statusGeometryTimer >= 0) { clearTimeout(this.statusGeometryTimer); }
    this.statusGeometryTimer = setTimeout((): void => this.finishStatusGeometryHold(token), timeout);
  }
  private cancelStatusGeometryHold(): void {
    this.statusGeometryToken++; if (this.statusGeometryTimer >= 0) { clearTimeout(this.statusGeometryTimer); }
    this.statusGeometryTimer = -1; this.statusGeometryHolding = false;
  }
  private finishStatusGeometryHold(token: number): void {
    if (token !== this.statusGeometryToken) { return; }
    // Do not replay the last height from a system/IME transition: even its
    // last callback before this timer may not be the settled reading viewport.
    // A fresh non-modal onAreaChange can still apply a true resize.
    this.cancelStatusGeometryHold();
  }
  private deferStatusGeometry(w: number): boolean {
    if (this.searchGeometryHolding && this.bodyHeight > 0) { return true; }
    if (this.bodyWidth <= 0 || Math.abs(w - this.bodyWidth) >= 1) {
      if (this.statusGeometryHolding) { this.cancelStatusGeometryHold(); } return false;
    }
    // Embedded sheets and IME can temporarily shrink the root height. They
    // are overlays, not a new reading viewport; do not repaginate underneath.
    if (this.readerOverlayActive()) { return true; }
    return this.statusGeometryHolding;
  }
  private pauseBackground(): void { this.lastInteraction = Date.now(); this.keepAwake(); this.syncVolumeKeys(); }
  private syncVolumeKeys(): void { this.volumeKeys.enable(this.pageVisible && this.volumePages && !this.inlineZoomUri && !this.drawer && !this.showStyle && !this.showMore && !this.showListening && !this.showSearch && !this.showNote && !this.showReplace && !this.replacementSheetFlow && !this.hasSelection, (direction: number): void => this.turn(direction)); }
  private keepAwake(): void {
    if (!this.pageVisible) { return; }
    if (this.awakeTimer >= 0) { clearTimeout(this.awakeTimer); this.awakeTimer = -1; }
    WindowStyle.awake(true);
    console.info('JYSCREEN hold timeout=' + this.screenTimeout);
    if (this.screenTimeout > 0) {
      this.awakeTimer = setTimeout(() => {
        this.awakeTimer = -1;
        WindowStyle.awake(false);
        console.info('JYSCREEN expired timeout=' + this.screenTimeout);
      }, this.screenTimeout * 1000);
    }
  }
  private async toggleSpeech(): Promise<void> {
    // Stopping/pausing an existing session must always remain possible.
    if (!this.pageVisible || this.readerDisposed || this.exitingReaderRoute) { return; }
    await this.toggleAuthorizedSpeech();
  }
  private async toggleAuthorizedSpeech(): Promise<void> {
    this.save();
    const activeId = Speech.activeBookId; const sameBook = !!activeId && activeId === this.book.id;
    const epoch = this.readerPreferenceEpoch;
    if (activeId && !sameBook) { this.followingSpeech = false; } else if (!this.speaking) { this.followingSpeech = true; }
    let target = JSON.parse(JSON.stringify(this.book)) as Book;
    Library.copyAccountReadingOwner(this.book, target);
    if (activeId && !sameBook) {
      // N127: one live session belongs to the book that started it. Opening another
      // book must not replace it; the card operates that session until X stops it.
      let session: Book | undefined = Speech.sessionBook();
      if (!session) { try { session = await Library.find(activeId); } catch (_) {} }
      if (!this.pageVisible || this.readerDisposed || epoch !== this.readerPreferenceEpoch || Speech.activeBookId !== activeId) { return; }
      if (!session) { this.toast(appUiText('听书会话暂不可用，请先停止', this.appUiLanguage)); return; }
      target = JSON.parse(JSON.stringify(session)) as Book;
    }
    try { await Speech.toggle(target); } catch (e) { this.toast((e as Error).message); }
  }
  // N134: the compact circular entry starts narration from the current page and
  // opens the player immediately. Do not await Speech.start to completion: it
  // resolves only when the whole narration ends.
  private async startSpeechAndOpenPlayer(): Promise<void> {
    if (this.speechOpening || this.openingPlayer || Speech.pausing) { return; }
    if (!this.pageVisible || this.readerDisposed || this.exitingReaderRoute) { return; }
    if (!this.pageVisible || this.readerDisposed || this.speechOpening || this.openingPlayer || Speech.pausing) { return; }
    // N144: the single circular entry always returns to Player. A playing session
    // is left untouched; a paused session is resumed first so the click both enters
    // the player and continues the live book (including a session from another book).
    // Do not await toggleSpeech here: Speech.start resolves only when narration ends.
    if (Speech.activeBookId) {
      this.speechOpening = true; this.openingPlayer = true;
      const session: Book | undefined = Speech.sessionBook();
      this.pendingPlayerAnchor = session ? JSON.parse(JSON.stringify(session)) as Book : undefined;
      if (!Speech.playing) { this.toggleAuthorizedSpeech().catch((): void => {}); }
      try { await this.openPlayerFromFloating(); } catch (_) { this.toast(appUiText('暂时无法打开听书界面，请稍后重试', this.appUiLanguage)); }
      this.speechOpening = false; this.openingPlayer = false;
      return;
    }
    this.pendingPlayerAnchor = undefined;
    this.speechFollowWriteHold = undefined;
    this.save();
    this.speechOpening = true; this.openingPlayer = true; this.followingSpeech = true;
    let startError = '';
    const target = JSON.parse(JSON.stringify(this.book)) as Book;
    Library.copyAccountReadingOwner(this.book, target);
    Speech.start(target,true).catch((error: Error): void => {
      startError = (error as Error).message || '请稍后重试';
      this.toast(appUiText('无法开始朗读：', this.appUiLanguage) + startError);
    });
    for (let attempt = 0; attempt < 80 && !Speech.activeBookId && !startError && this.pageVisible; attempt++) {
      await new Promise<void>((resolve: () => void): void => { setTimeout(resolve, 50); });
    }
    if (!this.pageVisible) {
      this.speechOpening = false; this.openingPlayer = false; this.followingSpeech = false;
      if (Speech.activeBookId === this.book.id) { Speech.stop('reader-hidden').catch(() => {}); }
      return;
    }
    if (Speech.activeBookId !== this.book.id) {
      this.speechOpening = false; this.openingPlayer = false;
      if (!startError) { this.toast(appUiText('无法开始朗读，请稍后重试', this.appUiLanguage)); }
      return;
    }
    try {
      await this.openPlayerFromFloating();
    } catch (_) {
      this.toast(appUiText('暂时无法打开听书界面，请稍后重试', this.appUiLanguage));
      this.openingPlayer = false;
    }
    this.speechOpening = false;
  }
  private async stopSpeechFromFloating(): Promise<void> {
    if (!Speech.activeBookId) { return; }
    const session=Speech.sessionBook();
    this.holdFollowProgress(session);
    const hold=this.speechFollowWriteHold;
    const anchor=this.followingSpeech && this.sameSpeechSource(session) && Speech.playing && Speech.status.startsWith('正在朗读') && Speech.position.bookId===this.book.id
      ? captureReaderSpeechAnchor(this.book.id,this.book.fingerprint,this.book.parserVersion,this.book.chapters.length,Speech.sessionId(),Speech.position.chapter,Speech.position.paragraph,Speech.position.character) : undefined;
    this.followingSpeech = false;
    try {
      const stopped=await Speech.stop('reader-stop');
      this.speaking = false;
      this.syncSpeechState();
      if(anchor && hold && this.speechFollowWriteHold===hold && this.pageVisible && !this.readerDisposed && !this.exitingReaderRoute && Speech.sessionId()===stopped && !Speech.activeBookId && this.heldFollowProgress()){
        if(anchor.chapter!==this.book.chapter || anchor.paragraph!==this.book.paragraph || anchor.character!==(this.book.character||0)){
          await this.open(anchor.chapter,anchor.paragraph,anchor.character,false,false,-1,true);
        }
      }
    } catch (e) {
      this.toast(appUiText('停止朗读失败：', this.appUiLanguage) + ((e as Error).message || '请稍后重试'));
    }
  }
  private async handleFloatingListen(): Promise<void> {
    // N144: the circular listen entry always opens Player (resuming a paused live
    // session there). The independent X at the opposite corner remains the only
    // control that ends the session.
    if (this.speechOpening || this.openingPlayer || Speech.pausing) { return; }
    await this.startSpeechAndOpenPlayer();
  }
  private clearListeningTimer(): void { if (this.listeningTimer >= 0) { clearTimeout(this.listeningTimer); this.listeningTimer = -1; } }
  private clearListenPulse(): void {
    if (this.listenPulseTimer >= 0) { clearTimeout(this.listenPulseTimer); this.listenPulseTimer = -1; }
    if (this.listenPulse) { this.listenPulse = false; }
  }
  private scheduleListenPulse(): void {
    if (this.listenPulseTimer >= 0) { return; }
    this.listenPulseTimer = setTimeout((): void => {
      this.listenPulseTimer = -1;
      if (!this.pageVisible || !this.sessionPlaying) { this.listenPulse = false; return; }
      this.listenPulse = !this.listenPulse;
      this.scheduleListenPulse();
    }, 760);
  }
  private syncListenPulse(): void {
    if (!this.pageVisible || !this.sessionPlaying) { this.clearListenPulse(); return; }
    if (this.listenPulseTimer >= 0) { return; }
    this.listenPulse = true;
    this.scheduleListenPulse();
  }
  private syncListeningClock(): void {
    if (!this.pageVisible || !this.book.id || Speech.liveListeningMs(Speech.activeBookId || this.book.id) <= 0) { this.clearListeningTimer(); return; }
    if (this.listeningTimer >= 0) { return; }
    this.listeningTimer = setTimeout((): void => { this.listeningTimer = -1; if (!this.pageVisible) { return; } this.listenTick = Date.now(); this.syncListeningClock(); }, 1000);
  }
  private async loadListeningRecord(): Promise<void> {
    if (!this.book.id || this.readerDisposed) { return; }
    const currentBook = this.book.id; const targetId = Speech.activeBookId || currentBook;
    if (this.listenRecordLoadedId === targetId && !this.sessionActive) { return; }
    if (this.listenRecordTaskId === targetId && this.listenRecordTask) { return this.listenRecordTask; }
    const generation = ++this.listenGeneration;
    const task = Speech.listeningRecord(targetId).then((record: ListeningRecord): void => {
      if (this.readerDisposed || generation !== this.listenGeneration || this.book.id !== currentBook) { return; }
      if (record.ms > 0) { this.listenMs = record.ms; this.listenAt = record.lastAt; this.listenChapter = record.chapter; }
      else { this.listenMs = 0; this.listenAt = 0; this.listenChapter = -1; }
      this.listenRecordLoadedId = targetId;
    });
    this.listenRecordTaskId = targetId; this.listenRecordTask = task;
    try { await task; } finally { if (this.listenRecordTask === task) { this.listenRecordTask = undefined; this.listenRecordTaskId = ''; } }
  }
  private isSpeechSession(): boolean { return Speech.activeBookId.length > 0; }
  private listeningTotalMs(): number { if (this.listenTick < 0) { return this.listenMs; } return this.listenMs + Speech.liveListeningMs(this.isSpeechSession() ? Speech.activeBookId : this.book.id); }
  private listeningStatusLabel(): string {
    if (this.sessionPlaying) { return '正在朗读'; }
    if (this.isSpeechSession()) { return '已暂停'; }
    if (this.listenMs > 0) { return '上次听书'; }
    return '尚未开始听书';
  }
  private listeningChapterIndex(): number {
    const session = this.isSpeechSession() ? Speech.sessionBook() : undefined;
    const chapters = session?.chapters.length || this.book.chapters.length; if (!chapters) { return 0; }
    if (session) {
      const chapter = Speech.position.bookId === session.id ? Speech.position.chapter : (session.chapter || 0);
      return Math.max(0, Math.min(chapters - 1, chapter));
    }
    if (this.listenMs > 0 && this.listenChapter >= 0 && this.listenChapter < chapters) { return this.listenChapter; }
    return Math.max(0, Math.min(chapters - 1, this.book.chapter));
  }
  private listeningProgressLabel(): string {
    const session = this.isSpeechSession() ? Speech.sessionBook() : undefined;
    const chapters = session?.chapters.length || this.book.chapters.length; if (!chapters) { return '暂无可听章节'; }
    return appUiText('第 {index} / {total} 章', this.appUiLanguage).replace('{index}', String(this.listeningChapterIndex() + 1)).replace('{total}', String(chapters));
  }
  private listeningDurationLabel(ms: number): string {
    const seconds = Math.max(0, Math.floor(ms / 1000)); if (seconds < 1) { return ''; }
    if (seconds < 60) { return seconds + appUiText(' 秒', this.appUiLanguage); }
    const minutes = Math.floor(seconds / 60); if (minutes < 60) { return minutes + appUiText(' 分钟', this.appUiLanguage); }
    const hours = Math.floor(minutes / 60); const rest = minutes % 60;
    return rest > 0 ? hours + appUiText(' 小时 ', this.appUiLanguage) + rest + appUiText(' 分钟', this.appUiLanguage) : hours + appUiText(' 小时', this.appUiLanguage);
  }
  private listeningMeta(): string {
    const parts: string[] = [this.listeningProgressLabel()];
    const total = this.listeningTotalMs();
    if (total >= 1000) { parts.push(appUiText('已听 ', this.appUiLanguage) + this.listeningDurationLabel(total)); }
    return parts.join(' · ');
  }
  private floatingTitle(): string { if (this.isSpeechSession()) { return this.sessionTitle || (Speech.activeBookId === this.book.id ? this.book.title : '') || appUiText('听书会话', this.appUiLanguage); } return this.book.title || appUiText('当前书籍', this.appUiLanguage); }
  private floatingToggleLabel(): string { return this.sessionPlaying ? '暂停' : this.isSpeechSession() ? '继续' : '开始'; }
  private async openPlayerFromFloating(): Promise<void> {
    const pending: Book | undefined = this.pendingPlayerAnchor;
    this.pendingPlayerAnchor = undefined;
    if (this.loading || this.error || !this.prepared || !this.book.id || !this.pageVisible) { return; }
    // Capture the explicit listening target before any await. The live speech
    // service can briefly clear activeBookId during a chapter or session swap.
    const live: Book | undefined = Speech.activeBookId ? Speech.sessionBook() : undefined;
    const source: Book = pending && pending.id ? pending : (live && live.id === Speech.activeBookId ? live : this.book);
    const anchor: string = JSON.stringify({ id: source.id, fingerprint: source.fingerprint, parserVersion: source.parserVersion, chapter: source.chapter, paragraph: source.paragraph, character: source.character });
    this.holdFollowProgress(live);
    this.save();
    if (!this.heldFollowProgress()) {
      this.book.lastRead = Date.now();
      try { await Library.progress(this.book, this.progressBasisPoints()); } catch (_) {}
    }
    if (!this.pageVisible) { return; }
    await this.route.push('Player', { playerSpeechAnchor: anchor });
  }
  private async skipFloatingSentence(direction: number): Promise<void> {
    // A paused seek only moves the anchor. Playing seek regenerates speech.
    if (this.exitingReaderRoute) { return; }
    if (!this.pageVisible || this.readerDisposed) { return; }
    const session = this.isSpeechSession() ? Speech.sessionBook() : undefined;
    const source = session && session.id !== this.book.id ? session : this.book;
    Speech.skipSentence(JSON.parse(JSON.stringify(source)) as Book, direction).catch((error: Error): void => { this.toast(appUiText('切换句子失败：', this.appUiLanguage) + (error.message || '请稍后重试')); });
  }
  private sameSpeechSource(session: Book | undefined): boolean {
    return !!session && Speech.activeBookId===this.book.id && session.id===this.book.id &&
      session.fingerprint===this.book.fingerprint && session.parserVersion===this.book.parserVersion;
  }
  private holdFollowProgress(session: Book | undefined): void {
    if(!this.followingSpeech || !session || !this.sameSpeechSource(session)) { return; }
    // The narration owner publishes source progress on each ready segment. A
    // passive viewport, including a suspended Player's original page, must
    // not write an older anchor when hidden, stopped, or disposed.
    const b=this.book;
    const hold=captureReaderSpeechAnchor(b.id,b.fingerprint,b.parserVersion,b.chapters.length,Speech.sessionId(),session.chapter,session.paragraph,session.character);
    if(hold){this.speechFollowWriteHold=hold;}
  }
  private heldFollowProgress(): boolean {
    const h=this.speechFollowWriteHold,b=this.book;
    return !!h && readerSpeechAnchorMatches(h,b.id,b.fingerprint,b.parserVersion,b.chapters.length);
  }
  private syncSpeechState(): void {
    const session = this.isSpeechSession() ? Speech.sessionBook() : undefined;
    this.holdFollowProgress(session);
    this.sessionActive = this.isSpeechSession();
    this.sessionPlaying = Speech.playing && this.sessionActive;
    this.sessionTitle = session?.title || (this.sessionActive && Speech.activeBookId === this.book.id ? this.book.title : '');
    this.speaking = this.sessionPlaying && Speech.activeBookId === this.book.id;
    this.syncListeningClock(); if (this.readReadyRecorded && (this.sessionActive || this.showListening)) { this.loadListeningRecord().catch(() => {}); } this.syncListenPulse();
  }
  private speechOnPage(): boolean { return this.speakingChapter === this.book.chapter && this.blocks.some((block: PageBlock) => !!block.text && block.paragraph === this.speakingParagraph && this.speakingStart >= (block.sourceStart >= 0 ? block.sourceStart : block.start) && this.speakingStart < (block.sourceEnd >= 0 ? block.sourceEnd : block.end)); }
  private async returnToSpeech(): Promise<void> {
    if (!this.sameSpeechSource(Speech.sessionBook())) { return; } this.followingSpeech = true; this.holdFollowProgress(Speech.sessionBook()); this.controls = false;
    await this.open(Speech.position.chapter, Speech.position.paragraph, Speech.position.character, false, false, -1, true);
  }
  private async listenFromPage(): Promise<void> {
    if (!this.pageVisible || this.readerDisposed || this.exitingReaderRoute) { return; }
    this.speechFollowWriteHold=undefined;
    const source = JSON.parse(JSON.stringify(this.book)) as Book; Library.copyAccountReadingOwner(this.book, source); this.followingSpeech = true; this.controls = false;
    try { await Speech.start(source,true); } catch (e) { this.toast((e as Error).message); }
  }
  private setHighlightColor(value:string):void { this.highlightRevision++;this.highlightColor=speechHighlightBackground(value); }
  private highlightInk(): string { return speechHighlightInk(this.highlightColor); }
  private highlight(block: PageBlock): boolean { return !!block.text && this.speaking && this.speakingChapter === this.book.chapter && this.speakingParagraph === block.paragraph && this.speakingEnd > (block.sourceStart >= 0 ? block.sourceStart : block.start) && this.speakingStart < (block.sourceEnd >= 0 ? block.sourceEnd : block.end); }
  private highlightBegin(block: PageBlock): number { const anchors = this.currentEntry?.anchors[block.paragraph]; if (!anchors) { return Math.max(0, this.speakingStart - block.start); } const found = anchors.findIndex((n: number) => n >= this.speakingStart); return Math.max(0, found - block.start); }
  private highlightEnd(block: PageBlock): number { const anchors = this.currentEntry?.anchors[block.paragraph]; if (!anchors) { return Math.min(block.text.length, this.speakingEnd - block.start); } const found = anchors.findIndex((n: number) => n >= this.speakingEnd); return Math.min(block.text.length, (found < 0 ? block.end : found) - block.start); }
  private richOpenKey(index:number):string {
    const c=this.book.chapters[index];
    if (!this.countKey || !c || !richTextBookFormat(this.book.format)) { return ''; }
    return JSON.stringify([this.countKey,index,this.book.uri,this.book.cache,c.path,c.start,c.end,c.title]);
  }
  private async readRichOpen(index:number,layout:number,loaded?:EpubRichChapter):Promise<ChapterPages> {
    const key=this.richOpenKey(index);
    const row=key ? richOpenMemory.peek(key) : undefined;
    if (row) {
      const chapter=this.book.chapters[index];
      const proof=await BookTasks.richOpenProof(this.book.uri,this.book.fingerprint,this.book.cache,
        this.book.format==='epub' ? chapter.path : '',row.paths).catch(():string=>'');
      if (layout!==this.layoutGeneration || key!==this.richOpenKey(index)) { throw new Error('Layout changed'); }
      if (proof && proof===row.proof) {
        // Sealed rich pages are read-only after build. Create a reader-local
        // wrapper; selection, progress and current page are resolved normally.
        const entry=new ChapterPages();
        entry.paragraphs=row.value.paragraphs;entry.anchors=row.value.anchors;entry.pages=row.value.pages;
        entry.memoryRestored=true;entry.cacheDependencies=row.value.cacheDependencies;
        if (this.counts[index]!==entry.pages.length) { this.counts[index]=entry.pages.length; this.countsRevision++; }
        this.cache.set(index,entry);
        console.info('R3RICHMEM format='+this.book.format+' result=hit reason=verified pages='+entry.pages.length);
        Array.from(this.cache.keys()).forEach((prior:number):void=>{if(Math.abs(prior-index)>1){this.cache.delete(prior);}});
        return entry;
      }
      richOpenMemory.reject(key,row);
      console.info('R3RICHMEM format='+this.book.format+' result=reject reason='+(proof?'proof_changed':'proof_unavailable'));
    } else if (key) {
      console.info('R3RICHMEM format='+this.book.format+' result=miss reason=not_admitted');
    }
    return this.buildChapter(index,layout,false,loaded);
  }
  private rememberRichOpen(index:number,entry:ChapterPages):void {
    const key=this.richOpenKey(index); const chapter=this.book.chapters[index];
    if (!key || !chapter || entry.memoryRestored || richOpenMemory.peek(key)) { return; }
    const format=this.book.format;
    const report=(result:string,reason:string,cost:number=0,deps:number=0):void=>{
      console.info('R3RICHMEM format='+format+' result='+result+' reason='+reason+' pages='+entry.pages.length+
        ' paragraphs='+entry.paragraphs.length+' estimatedBytes='+cost+' dependencies='+deps);
    };
    if (!entry.pages.length) { report('skip','empty'); return; }
    // Page objects are already charged against the same byte budget below.
    // 160 rejected many otherwise affordable chapters with 500 short
    // paragraphs; permit typical phone pagination while retaining a hard
    // 512-page guard and the existing 2 MiB/4 MiB entry/global budgets.
    if (entry.pages.length>512) { report('skip','page_limit'); return; }
    if (entry.paragraphs.length>4096) { report('skip','paragraph_limit'); return; }
    let cost=0; const paths:string[]=(entry.cacheDependencies||[]).slice();
    if(paths.length>32){report('skip','dependency_limit',cost,paths.length);return;}
    for (const text of entry.paragraphs) {
      cost+=text.length*2+64; if(cost>2*1024*1024){report('skip','text_budget',cost,paths.length);return;}
    }
    for (const anchors of entry.anchors) {
      cost+=anchors.length*8+64; if(cost>2*1024*1024){report('skip','anchor_budget',cost,paths.length);return;}
    }
    for (const page of entry.pages) {
      cost+=128;
      for (const block of page.blocks) {
        if (!block.rich) {report('skip','plain_fallback',cost,paths.length);return;}
        cost+=512+block.text.length*2+block.runs.length*256+block.imageSrc.length*2+block.imageAlt.length*2;
        for(const run of block.runs){cost+=(run.href.length+run.color.length+run.background.length)*2;if(cost>2*1024*1024){report('skip','run_budget',cost,paths.length);return;}}
        if (cost>2*1024*1024) {report('skip','page_budget',cost,paths.length);return;}
        if (block.richKind==='image') {
          if (!block.imageSrc.startsWith('file://')) {report('skip','image_path',cost,paths.length);return;}
          const path=block.imageSrc.substring(7);
          if (!paths.includes(path)) {paths.push(path);if(paths.length>32){report('skip','dependency_limit',cost,paths.length);return;}}
        }
      }
    }
    if (cost<=0) {report('skip','empty_budget',cost,paths.length);return;}
    if (!richOpenMemory.begin(key)) {report('skip','admission_busy',cost,paths.length);return;}
    const uri=this.book.uri,fingerprint=this.book.fingerprint,cache=this.book.cache;
    const chapterPath=this.book.format==='epub'?chapter.path:'';
    // The first paint is never blocked by memory-cache admission.
    setTimeout(():void=>{
      BookTasks.richOpenProof(uri,fingerprint,cache,chapterPath,paths).then((proof:string):void=>{
        if(proof){richOpenMemory.remember(key,entry,proof,paths,cost);report('stored','verified',cost,paths.length);}
        else {report('skip','proof_unavailable',cost,paths.length);}
      }).catch(()=>{report('skip','proof_failed',cost,paths.length);}).finally(()=>richOpenMemory.finish(key));
    },32);
  }
  private async chapterPages(index: number, layout: number, background: boolean = false, loaded?: EpubRichChapter): Promise<ChapterPages> {
    if (layout !== this.layoutGeneration) { throw new Error('排版任务已更新'); }
    const hit = this.cache.get(index); if (hit) { this.cache.delete(index); this.cache.set(index, hit); return hit; }
    const key = layout + ':' + index; const pending = this.inflight.get(key); if (pending) { return pending; }
    const task = !background && this.countKey && richTextBookFormat(this.book.format) ? this.readRichOpen(index,layout,loaded) : this.buildChapter(index, layout, background, loaded); this.inflight.set(key, task);
    try { return await task; } finally { this.inflight.delete(key); this.partialEntries?.delete(key); }
  }
  private wakeChapter(index: number, layout: number): void {
    this.chapterWake.get(layout + ':' + index)?.forEach((wake: () => void) => wake());
  }
  private async yieldChapter(index: number, layout: number, background: boolean): Promise<void> {
    // Both foreground and lookahead yield between bounded pagination slices.
    // A full-book count can share a lookahead task. Keep giving the UI time
    // during scrolling, but do not indefinitely park that chapter behind a menu.
    const counting = this.countRunningLayout === layout && this.countWorkIndex === index;
    const delay = counting && index !== this.requestedChapter
      ? (this.drawer || this.showMore || this.showListening ? 12 : Date.now() - this.lastInteraction < 700 ? 4 : 0) : 0;
    await new Promise<void>((done) => setTimeout(done, delay));
    while ((!this.pageVisible || this.exitingReaderRoute || (background || this.book.format === 'txt' || this.progressSeekDragging) &&
      (this.progressSeekDragging || index !== this.requestedChapter &&
        this.backgroundPaused(index, this.countRunningLayout === layout && this.countWorkIndex === index))) &&
      layout === this.layoutGeneration) {
      const key = layout + ':' + index;
      await new Promise<void>((resolve): void => {
        let timer = -1;
        const done = (): void => { clearTimeout(timer); this.chapterWake.get(key)?.delete(done); if (!this.chapterWake.get(key)?.size) { this.chapterWake.delete(key); } resolve(); };
        let listeners = this.chapterWake.get(key);
        if (!listeners) { listeners = new Set(); this.chapterWake.set(key, listeners); }
        listeners.add(done); timer = setTimeout(done, 40);
      });
    }
    if (layout !== this.layoutGeneration) { throw new Error('排版任务已更新'); }
  }
  // N115: EPUB chapters first try the rich pipeline (styles, illustrations and
  // rules).  The plain-text chapter remains the fallback whenever the rich
  // projection does not match extractEpubText() byte for byte, so offsets used
  // by progress, search, speech and replacements stay untouched.
  private async buildRichChapter(index: number, layout: number, background: boolean, loaded?: EpubRichChapter): Promise<ChapterPages | null> {
    let rich: EpubRichChapter | null = loaded || null;
    try { if (!rich) { rich = await BookTasks.chapterRich(this.book, index); } } catch (_) { return null; }
    if (layout !== this.layoutGeneration) { throw new Error('排版任务已更新'); }
    if (!rich || !rich.valid || (!rich.paragraphs.length && !rich.extras.length) || rich.items.length !== rich.paragraphs.length) { return null; }
    const entry = new ChapterPages();
    entry.cacheDependencies=rich.cacheDependencies||[];
    const rules = this.effectiveReplacements;
    const conversion = this.traditional ? await ChineseText.ensure() : undefined;
    await this.yieldChapter(index, layout, background);
    const items: EpubRichParagraph[] = []; let mapSlice=Date.now();
    for (let i = 0; i < rich.items.length; i++) {
      const source = rich.items[i];
      const replaced = replaceText(source.text, rules);
      let text = replaced.text;
      let anchors = replaced.anchors;
      if (conversion) {
        const converted = convertWithAnchors(replaced.text, replaced.anchors, conversion);
        text = converted.text; anchors = converted.anchors;
      }
      entry.anchors.push(anchors); entry.paragraphs.push(text);
      const item = new EpubRichParagraph();
      item.paragraph = i; item.text = text; item.runs = remapEpubRichRuns(source.runs, anchors, text.length);
      item.color = source.color; item.fontScale = source.fontScale; item.bold = source.bold; item.italic = source.italic;
      item.underline = source.underline; item.strike = source.strike; item.align = source.align; item.indentEm = source.indentEm;
      item.insetLeft = source.insetLeft; item.headingLevel = source.headingLevel; item.quote = source.quote;
      items.push(item);
      if(Date.now()-mapSlice>=8){await this.yieldChapter(index,layout,background);mapSlice=Date.now();}
    }
    const w = this.bodyWidth; const size = this.fontSize; const letters = this.letterSpacing;
    const chapter = new EpubRichChapter();
    chapter.valid = true; chapter.paragraphs = entry.paragraphs; chapter.items = items; chapter.extras = rich.extras;
    const maxImageHeight = Math.max(120, Math.floor((this.bodyHeight - 2) * 0.72));
    let richPages: EpubRichPage[] = [];
    try {
      richPages = await paginateEpubRich(chapter, w, this.bodyHeight - 2, this.paragraphSpacing,
        (item: EpubRichParagraph, text: string, start: number, room?: number): EpubRichMeasureResult => {
          const ui = this.getUIContext();
          const baseVp = epubRichFontSize(size, item.fontScale);
          const heading = item.headingLevel > 0;
          const blockEnd = start + text.length;
          let largest = baseVp;
          const spans: RichTextSpanLayout[] = [];
          for (const run of item.runs) {
            if (run.end <= start || run.start >= blockEnd) { continue; }
            const runSize = run.fontScale > 0 ? epubRichFontSize(size, run.fontScale) : baseVp;
            if (runSize > largest) { largest = runSize; }
            const span = new RichTextSpanLayout();
            span.start = run.start; span.end = run.end; span.fontSize = ui.vp2px(runSize);
            span.weight = (run.bold || item.bold) ? 700 : 400;
            span.italic = run.italic || item.italic;
            spans.push(span);
          }
          const lay = new RichBlockLayout();
          lay.fontSize = ui.vp2px(baseVp);
          lay.lineHeight = ui.vp2px(largest + this.lineSpacing);
          lay.letterSpacing = ui.vp2px(letters);
          const indentVp = start === 0 && !heading ? epubReaderIndentEm(item) * baseVp : 0;
          lay.indent = ui.vp2px(indentVp);
          lay.width = ui.vp2px(Math.max(1, w - item.insetLeft));
          lay.weight = item.bold ? 700 : 400;
          lay.italic = item.italic;
          lay.justify = !heading;
          lay.align = item.align;
          lay.fontFamily = this.renderFontFamily();
          lay.spans = spans;
          const measured = measureRichBlock(text, lay, start, typeof room === 'number' ? ui.vp2px(room) : undefined);
          return { height: ui.px2vp(measured.height), lineCount: measured.lineCount, fitHint: measured.fitHint };
        }, async (): Promise<void> => {
          await this.yieldChapter(index, layout, background);
        }, maxImageHeight);
    } catch (e) {
      if ((e as Error).message === '排版任务已更新') { throw new Error('排版任务已更新'); }
      return null;
    }
    await this.yieldChapter(index,layout,background);
    let extraIndex: number = 0; let sealSlice=Date.now();
    for (const richPage of richPages) {
      const page = new ReadingPage(); page.height = richPage.height;
      for (const rb of richPage.blocks) {
        const block = new PageBlock(); block.rich = true;
        if (rb.kind === 'text') {
          const item = items[rb.paragraph];
          if (!item) { continue; }
          block.richKind = 'text'; block.text = rb.text; block.paragraph = rb.paragraph; block.start = rb.start; block.end = rb.end;
          block.indent = rb.indent; block.heading = rb.heading; block.endsHeading = false;
          block.height = rb.height; block.lineCount = rb.lineCount; block.lineHeight = rb.lineHeight; block.continues = rb.continues;
          block.runs = this.copyRichRuns(rb.runs);
          block.richColor = rb.color; block.richFontScale = rb.fontScale; block.richBold = rb.bold; block.richItalic = rb.italic;
          block.richUnderline = rb.underline; block.richStrike = rb.strike; block.richAlign = rb.align; block.richIndentEm = rb.indentEm;
          block.richInsetLeft = rb.insetLeft; block.richHeadingLevel = rb.headingLevel; block.richQuote = rb.quote;
          block.sourceStart = entry.anchors[rb.paragraph][rb.start]; block.sourceEnd = entry.anchors[rb.paragraph][rb.end];
        } else if (rb.kind === 'image') {
          block.richKind = 'image'; block.paragraph = rb.paragraph; block.richExtraIndex = extraIndex++;
          block.imageSrc = rb.imagePath ? 'file://' + rb.imagePath : ''; block.imageAlt = rb.imageAlt;
          block.imageWidth = rb.imageWidth; block.imageHeight = rb.imageHeight; block.height = rb.height; block.lineCount = 1;
          this.anchorRichExtra(block);
        } else {
          block.richKind = 'hr'; block.paragraph = rb.paragraph; block.richExtraIndex = extraIndex++;
          block.height = rb.height; block.lineCount = 1; block.ruleStyle = rb.ruleStyle; block.ruleColor = rb.ruleColor;
          this.anchorRichExtra(block);
        }
        page.blocks.push(block);
      }
      entry.pages.push(page);
      if(Date.now()-sealSlice>=8){await this.yieldChapter(index,layout,background);sealSlice=Date.now();}
    }
    if (layout === this.layoutGeneration) {
      if (this.counts[index] !== entry.pages.length) { this.counts[index] = entry.pages.length; this.countsRevision++; }
      const center = this.requestedChapter >= 0 ? this.requestedChapter : this.book.chapter;
      if (Math.abs(index - center) <= 1) { this.cache.set(index, entry); }
      Array.from(this.cache.keys()).forEach((key: number) => { if (Math.abs(key - center) > 1) { this.cache.delete(key); } });
    }
    return entry;
  }
  private copyRichRuns(runs: EpubRichRun[]): PageTextRun[] {
    const result: PageTextRun[] = [];
    for (const run of runs) {
      const copy = new PageTextRun();
      copy.start = run.start; copy.end = run.end; copy.color = run.color; copy.background = run.background;
      copy.bold = run.bold; copy.italic = run.italic; copy.underline = run.underline; copy.strike = run.strike; copy.fontScale = run.fontScale; copy.href = run.href;
      result.push(copy);
    }
    return result;
  }
  private richRunViews(runs: PageTextRun[]): EpubRichRun[] {
    const result: EpubRichRun[] = [];
    for (const run of runs) {
      const copy = new EpubRichRun();
      copy.start = run.start; copy.end = run.end; copy.color = run.color; copy.background = run.background;
      copy.bold = run.bold; copy.italic = run.italic; copy.underline = run.underline; copy.strike = run.strike; copy.fontScale = run.fontScale; copy.href = run.href;
      result.push(copy);
    }
    return result;
  }
  private anchorRichExtra(block: PageBlock): void {
    // Visual extras have no source characters. Preserve the real structural
    // paragraph location without fabricating a text span.
    block.sourceStart = 0; block.sourceEnd = 0;
  }
  private async buildChapter(index: number, layout: number, background: boolean, loaded?: EpubRichChapter): Promise<ChapterPages> {
    const started = Date.now();
    let canonical: string[] | undefined;
    if (richTextBookFormat(this.book.format)) {
      let source: EpubRichChapter | undefined = loaded;
      try { if (!source) { source = await BookTasks.chapterRich(this.book, index); } } catch (_) { /* try the ordinary source read */ }
      if (layout !== this.layoutGeneration) { throw new Error('Layout changed'); }
      if (source) {
        const rich = await this.buildRichChapter(index, layout, background, source);
        if (rich) { return rich; }
        // A validated rich projection is byte-identical to the canonical plain chapter.
        // Invalid rich projections may carry only the worker's canonical plain fallback.
        canonical = source.valid ? source.paragraphs : source.plainFallback;
      }
    }
    const entry = new ChapterPages(); entry.paragraphs = canonical || await BookTasks.chapter(this.book, index);
    if (layout !== this.layoutGeneration) { throw new Error('排版任务已更新'); }
    await this.yieldChapter(index,layout,background);
    const heading = chapterHeading(entry.paragraphs, this.book.chapters[index].title); entry.headingParagraph = heading;
    const chapter = this.book.chapters[index];
    entry.geometryKey = this.book.format === 'txt' && this.countKey && chapter.end - chapter.start <= 8 * 1024 * 1024 ? this.countKey + ':' + index + ':' + chapter.start + ':' + chapter.end : '';
    const rules = this.effectiveReplacements;
    const conversion = this.traditional ? await ChineseText.ensure() : undefined;
    // Unchanged TXT uses identity source positions. Do not allocate a JS
    // number for every source character in an otherwise unchanged large book.
    // Replacement and conversion still build the full precise mapped anchors.
    if (this.book.format !== 'txt' || rules.length || conversion) {
      const mapped:string[]=[];let mapSlice=Date.now();
      await this.yieldChapter(index,layout,background);
      for(const paragraph of entry.paragraphs){
        const replaced=replaceText(paragraph,rules);
        if(!conversion){entry.anchors.push(replaced.anchors);mapped.push(replaced.text);}
        else{const converted=convertWithAnchors(replaced.text,replaced.anchors,conversion);entry.anchors.push(converted.anchors);mapped.push(converted.text);}
        if(Date.now()-mapSlice>=8){await this.yieldChapter(index,layout,background);mapSlice=Date.now();}
      }
      entry.paragraphs=mapped;
    }
    const w = this.bodyWidth; const size = this.fontSize; const letters = this.letterSpacing;
    if (layout !== this.layoutGeneration) { throw new Error('排版任务已更新'); }
    const transformedAt = Date.now(); let measureCalls = 0;
    const restored = entry.geometryKey ? await TxtPaginationStore.read(this.context().cacheDir, this.book.id, index, entry.geometryKey,
      entry.paragraphs, this.bodyHeight - 2, this.paragraphSpacing, heading, 37) : null;
    if (layout !== this.layoutGeneration) { throw new Error('排版任务已更新'); }
    const cacheAt = Date.now();
    if (restored) { entry.pages = restored; entry.diskRestored = true; }
    else {
      const progressive = this.book.format === 'txt' && this.partialEntries !== undefined;
      if (progressive) { this.partialEntries.set(layout + ':' + index, entry); }
      // Immutable native inputs for this layout generation are calculated once.
      const ui = this.getUIContext();
      const family = this.renderFontFamily();
      const createMeasureLayout = (indent: boolean, title: boolean): BlockTextLayout => {
        const titleSize = title ? Math.round(size * 1.45) : size;
        const measuredLayout = new BlockTextLayout();
        measuredLayout.fontSize = ui.vp2px(titleSize); measuredLayout.lineHeight = ui.vp2px(titleSize + this.lineSpacing);
        measuredLayout.letterSpacing = ui.vp2px(letters); measuredLayout.indent = ui.vp2px(indent ? (size + letters) * 2 : 0); measuredLayout.width = ui.vp2px(w);
        measuredLayout.weight = title ? 500 : 400; measuredLayout.justify = !title;
        measuredLayout.fontFamily = family;
        return measuredLayout;
      };
      const headingLayout = createMeasureLayout(false, true);
      const indentedLayout = createMeasureLayout(true, false);
      const plainLayout = createMeasureLayout(false, false);
      entry.pages = await paginate(entry.paragraphs, this.bodyHeight - 2, this.paragraphSpacing, (text: string, indent: boolean, title: boolean, room?: number): BlockMeasurement => {
      measureCalls++;
      const measured = measureBlock(text, title ? headingLayout : indent ? indentedLayout : plainLayout,
        typeof room === 'number' ? ui.vp2px(room) : undefined);
      return { height: ui.px2vp(measured.height), lineCount: measured.lineCount, fitHint: measured.fitHint };
    }, async (): Promise<void> => {
      await this.yieldChapter(index, layout, background);
    }, heading, 37, progressive ? async (page: ReadingPage): Promise<void> => {
      if (layout !== this.layoutGeneration) { throw new Error('Layout changed'); }
      for (const block of page.blocks) { block.sourceStart = entry.anchors[block.paragraph]?.[block.start] ?? block.start; block.sourceEnd = entry.anchors[block.paragraph]?.[block.end] ?? block.end; }
      entry.pages.push(page); entry.measureCalls = measureCalls;
      const first = !this.partialShown;
      if (this.publishPartial(index, entry, layout)) {
        if (first) { console.info('R3FIRSTPAGE sealed=' + entry.pages.length + ' measureCalls=' + measureCalls + ' elapsedMs=' + (Date.now() - started)); }
        await this.yieldChapter(index, layout, background);
      }
    } : undefined); }
    for (const page of entry.pages) { for (const block of page.blocks) { block.sourceStart = entry.anchors[block.paragraph]?.[block.start] ?? block.start; block.sourceEnd = entry.anchors[block.paragraph]?.[block.end] ?? block.end; } }
    if (layout === this.layoutGeneration) {
      if (this.counts[index] !== entry.pages.length) { this.counts[index] = entry.pages.length; this.countsRevision++; }
      const center = this.requestedChapter >= 0 ? this.requestedChapter : this.book.chapter;
      if (Math.abs(index - center) <= 1) { this.cache.set(index, entry); }
      Array.from(this.cache.keys()).forEach((key: number) => { if (Math.abs(key - center) > 1) { this.cache.delete(key); } });
    }
    if (this.book.format === 'txt' && !background) {
      console.info('R3LAYOUT cacheHit=' + (entry.diskRestored ? 1 : 0) + ' sourceTransformMs=' + (transformedAt - started) +
        ' restoreMs=' + (cacheAt - transformedAt) + ' measureCalls=' + measureCalls + ' pages=' + entry.pages.length + ' elapsedMs=' + (Date.now() - started));
    }
    return entry;
  }

  private publishPartial(index: number, entry: ChapterPages, layout: number): boolean {
    // Only sealed pages with an exact source anchor can become visible.
    if (this.exitingReaderRoute || this.readerDisposed || this.pageAnimation === 'scroll' || layout !== this.layoutGeneration || this.partialToken !== this.generation || index !== this.requestedChapter || this.partialLast || !this.pageVisible) { return false; }
    if (!this.partialShown) {
      const matches = (page: ReadingPage): boolean => page.blocks.some((b: PageBlock) => b.paragraph > this.partialTargetParagraph ||
        b.paragraph === this.partialTargetParagraph && b.sourceEnd > this.partialTargetCharacter);
      if (!entry.pages.length) { return false; }
      if (this.partialTargetPage >= 0 && this.partialTargetPage >= entry.pages.length) { return false; }
      if (this.partialTargetPage < 0 && !matches(entry.pages[entry.pages.length - 1])) { return false; }
      const target = this.partialTargetPage >= 0 ? this.partialTargetPage : entry.pages.findIndex(matches);
      if (target < 0) { return false; }
      this.partialShown = true; this.currentEntry = entry; this.book.chapter = index; this.currentPages = entry.pages; this.loading = false;
      this.selectPage(target, this.partialTargetPage < 0 ? this.partialTargetParagraph : -1, this.partialTargetCharacter); this.openPendingListen();
      return true;
    }
    if (this.currentEntry === entry && this.queuedForwardPage >= 0 && this.queuedForwardPage === this.page + 1 && this.queuedForwardPage < entry.pages.length) {
      const target = this.queuedForwardPage; this.queuedForwardPage = -1; this.turnDirection = 1; this.selectPage(target); return true;
    }
    return false;
  }
  private async open(index: number, paragraph: number = 0, character: number = 0, last: boolean = false, reflow: boolean = false, localPage: number = -1, preferText: boolean = false): Promise<void> {
    if (this.exitingReaderRoute || this.readerDisposed || index < 0 || index >= this.book.chapters.length || !this.bodyHeight) { return; }
    if (!reflow) { this.reflowParagraph = -1; this.visualResumeHint = undefined; }
    const started = Date.now(); const token = ++this.generation; const layout = this.layoutGeneration; this.requestedChapter = index; this.wakeChapter(index, layout); this.lastInteraction = Date.now(); this.error = '';
    this.partialToken = token; this.partialTargetParagraph = paragraph; this.partialTargetCharacter = character; this.partialTargetPage = localPage; this.partialLast = last;
    this.partialShown = false; this.queuedForwardPage = -1;
    const cached = this.cache.get(index);
    if (cached) { this.displayChapter(index, cached, paragraph, character, last, localPage, preferText); console.info('JYPERF chapter-open index=' + index + ' cached=1 elapsedMs=' + (Date.now() - started)); return; }
    this.loading = true; this.clearSelection();
    try {
      // An in-flight lookahead has already opened this chapter. Join it directly
      // instead of serializing an extra permission activation in front of it.
      const pending = this.inflight.has(layout + ':' + index);
      if (!pending) { await Library.activate(this.book.sourceRoot || this.book.uri); }
      if (this.exitingReaderRoute || this.readerDisposed || token !== this.generation || layout !== this.layoutGeneration) { return; }
      const preparedAt = Date.now();
      const partial = this.partialEntries?.get(layout + ':' + index);
      if (partial && this.publishPartial(index, partial, layout)) { console.info('R3FIRSTPAGE sealed=' + partial.pages.length + ' measureCalls=' + partial.measureCalls + ' elapsedMs=' + (Date.now() - started)); }
      const entry = await this.chapterPages(index, layout);
      if (this.exitingReaderRoute || this.readerDisposed || token !== this.generation || layout !== this.layoutGeneration) { return; }
      if (this.partialShown && this.currentEntry === entry) {
        this.currentPages = entry.pages;
        const queued = this.queuedForwardPage; this.queuedForwardPage = -1; this.partialShown = false;
        this.updateCounter(); this.persistCounts(); this.save();
        this.persistChapterGeometry(index, entry);
        if (queued === this.page + 1) { this.turn(1); }
      } else { this.displayChapter(index, entry, paragraph, character, last, localPage, preferText); }
      console.info('JYPERF chapter-open index=' + index + ' cached=0 inflight=' + (pending ? 1 : 0) + ' permissionMs=' + (preparedAt - started) + ' layoutWaitMs=' + (Date.now() - preparedAt) + ' elapsedMs=' + (Date.now() - started));
    } catch (e) { if (this.exitingReaderRoute || this.readerDisposed || token !== this.generation || layout !== this.layoutGeneration) { return; } this.loading = false; this.error = (e as Error).message + '。请重新连接原文件夹后重试；阅读记录会保留。'; }
  }
  private navigateChapter(index: number, paragraph: number = 0, character: number = 0): void { this.followingSpeech = false; this.speechFollowWriteHold=undefined; this.open(index, paragraph, character); }
  private progressControlsActive(): boolean {
    // Opacity and hit-test flags on an overlay wrapper do not authorize its
    // children's queued input callbacks. The seek control stays mounted for
    // smooth transitions, but only visible, current controls may navigate.
    return this.pageVisible && this.appActive !== false && this.controls && !this.loading && !this.error &&
      !this.readerOverlayActive() && !this.moreHandoff.hasPending();
  }
  private chapterProgressControlsActive(): boolean {
    // Read reactive inputs even before non-reactive viewport preparation is
    // complete. Otherwise ArkUI initially short-circuits and never subscribes
    // the mounted chapter controls to the first actual chapter/toolbar state.
    const controls = this.controls; const visible = this.pageVisible; const active = this.appActive;
    const loading = this.loading; const total = this.wholeTotal; const error = this.error;
    const requested = this.requestedChapter; const count = this.book.chapters.length;
    const overlay = this.readerOverlayActive();
    return controls && visible && active !== false && !error && !overlay &&
      this.prepared && this.bodyHeight > 0 && requested >= 0 && count > 0 &&
      !this.moreHandoff.hasPending() && (!loading || total === 0);
  }
  private chapterProgressIndex(): number {
    // requestedChapter is reactive and authoritative after open(), including
    // cached chapter completion where loading may already have been false.
    const requested = this.requestedChapter; const count = this.book.chapters.length;
    return requested >= 0 && requested < count ? requested : this.book.chapter;
  }
  private chapterProgressAvailable(direction: number): boolean {
    const target = this.chapterProgressIndex() + direction;
    const count = this.book.chapters.length;
    const active = this.chapterProgressControlsActive();
    return active && (direction === -1 || direction === 1) && target >= 0 && target < count;
  }
  private changeProgressChapter(direction: number): void {
    if (!this.chapterProgressAvailable(direction)) { return; }
    const target = this.chapterProgressIndex() + direction;
    if (target < 0 || target >= this.book.chapters.length) { return; }
    this.cancelProgressSeek(); this.followingSpeech = false; this.speechFollowWriteHold=undefined;
    // Explicit localPage zero also opens an EPUB's leading standalone visual page.
    this.open(target, 0, 0, false, false, 0);
  }
  private progressSeekActive(): boolean {
    if (this.progressControlsActive()) { return true; }
    // Only an explicit seek can be superseded while its target is loading;
    // ordinary loading, unknown page totals and hidden panels cannot seek.
    return this.progressSeekInFlight && this.pageVisible && this.appActive !== false && this.controls && !this.error &&
      !this.readerOverlayActive() && !this.moreHandoff.hasPending();
  }
  private progressSliderValue(): number {
    return this.progressSeekDraft > 0 ? this.progressSeekDraft : this.wholePage;
  }
  private cancelProgressSeek(): void {
    this.progressSeekTicket++; this.progressSeekDragging = false; this.progressSeekDraft = 0; this.progressSeekTarget = 0;
    if (this.progressSeekTimer >= 0) { clearTimeout(this.progressSeekTimer); this.progressSeekTimer = -1; }
    // Do not cancel an already authorized navigation just because the controls
    // close. Its normal open-generation guard still governs the actual page.
  }
  private onProgressSeek(value: number, mode: SliderChangeMode): void {
    if (!this.progressSeekActive() || this.wholeTotal <= 1 || !Number.isFinite(value)) { this.cancelProgressSeek(); return; }
    const page = Math.max(1, Math.min(this.wholeTotal, Math.round(value)));
    this.lastInteraction = Date.now();
    if (mode === SliderChangeMode.Begin || mode === SliderChangeMode.Moving) {
      this.progressSeekDragging = true; this.progressSeekDraft = page;
      if (this.progressSeekTimer >= 0) { clearTimeout(this.progressSeekTimer); this.progressSeekTimer = -1; this.progressSeekTicket++; this.progressSeekTarget = 0; }
      return;
    }
    if (mode !== SliderChangeMode.End && mode !== SliderChangeMode.Click) { return; }
    this.progressSeekDragging = false; this.progressSeekDraft = page;
    if (page === this.progressSeekTarget && (this.progressSeekTimer >= 0 || this.progressSeekInFlight)) { return; }
    this.progressSeekTarget = page;
    if (this.progressSeekTimer >= 0) { clearTimeout(this.progressSeekTimer); }
    const ticket = ++this.progressSeekTicket;
    const layout = this.layoutGeneration; const navigation = this.generation; const bookId = this.book.id;
    // Publish the thumb's new value first; don't perform a synchronous cached
    // page rebuild in the native slider's input callback. Coalesce Click/End.
    this.progressSeekTimer = setTimeout((): void => {
      this.progressSeekTimer = -1;
      if (ticket !== this.progressSeekTicket) { return; }
      if (!this.progressSeekActive() || this.layoutGeneration !== layout || this.generation !== navigation || this.book.id !== bookId) {
        this.cancelProgressSeek(); return;
      }
      this.progressSeekInFlight = true; this.progressSeekLoadTicket = ticket;
      const started = Date.now();
      this.navigatePage(page).finally((): void => {
        if (this.progressSeekLoadTicket === ticket) { this.progressSeekInFlight = false; }
        if (this.progressSeekTicket === ticket && !this.progressSeekDragging) { this.progressSeekDraft = 0; this.progressSeekTarget = 0; }
        console.info('R3SEEK completeMs=' + (Date.now() - started));
      }).catch(() => {});
    }, 16);
  }
  private navigatePage(value: number): Promise<void> {
    if (!this.wholeTotal) { return Promise.resolve(); }
    const target = globalPageTarget(this.counts, Math.round(value));
    if (!target) { return Promise.resolve(); }
    this.followingSpeech = false; this.speechFollowWriteHold=undefined; this.reflowParagraph = -1; this.turnDirection = 0;
    if (target.chapter === this.book.chapter && !this.loading && !this.partialShown && target.page < this.currentPages.length) {
      if (target.page !== this.page) { this.selectPage(target.page); }
      return Promise.resolve();
    }
    return this.open(target.chapter, 0, 0, false, false, target.page);
  }
  private async followEpubLink(href: string): Promise<void> {
    if (!href) { return; }
    this.suppressTapUntil = Date.now() + 400;
    if (this.selectionActive || this.hasSelection) { this.clearSelection(); return; }
    if (this.loading || this.error) { return; }
    const request = ++this.epubLinkRequest; const generation = this.generation;
    const chapter = this.book.chapter; const bookId = this.book.id;
    try {
      const target = await BookTasks.link(this.book, chapter, href);
      if (request !== this.epubLinkRequest || generation !== this.generation || !this.pageVisible || bookId !== this.book.id) { return; }
      if (!target) { this.toast(appUiText('本书未收录这个目录目标', this.appUiLanguage)); return; }
      this.pauseBackground(); this.controls = false; this.navigateChapter(target.chapter, target.paragraph, target.character);
    } catch (_) {
      if (request === this.epubLinkRequest && generation === this.generation && this.pageVisible) { this.toast(appUiText('目录跳转暂时失败，请重试', this.appUiLanguage)); }
    }
  }
  private displayChapter(index: number, entry: ChapterPages, paragraph: number, character: number, last: boolean, localPage: number = -1, preferText: boolean = false): void {
    this.currentEntry = entry; this.partialShown = false; this.book.chapter = index; this.currentPages = entry.pages; this.loading = false;
    const hint = this.visualResumeHint; this.visualResumeHint = undefined;
    const visualPage = richTextBookFormat(this.book.format) && localPage < 0 && !last && !preferText
      ? findEpubVisualResumePage(hint, this.book, entry.pages, paragraph, character) : -1;
    this.selectPage(localPage >= 0 ? localPage : last ? entry.pages.length - 1 : visualPage >= 0 ? visualPage : pageAt(entry.pages, paragraph, character, preferText),
      localPage < 0 && !last ? paragraph : -1, character);
    this.persistChapterGeometry(index, entry);
    if (richTextBookFormat(this.book.format)) { this.rememberRichOpen(index,entry); }
  }
  private persistChapterGeometry(index: number, entry: ChapterPages): void {
    if (this.book.format === 'txt' && entry.geometryKey && !entry.diskRestored && this.pageVisible && !this.readerDisposed && !this.exitingReaderRoute) {
      const id = this.book.id; const generation = this.layoutGeneration; const directory = this.context().cacheDir;
      // Disposable geometry may be regenerated on the next open. Never spend
      // the native exit frame hashing a large chapter or validating its pages.
      if (this.chapterGeometryTimer >= 0) { clearTimeout(this.chapterGeometryTimer); }
      const timer: number = setTimeout((): void => {
        if (timer !== this.chapterGeometryTimer) { return; }
        this.chapterGeometryTimer = -1;
        if (!this.pageVisible || this.readerDisposed || this.exitingReaderRoute || generation !== this.layoutGeneration ||
          this.book.id !== id || this.book.chapter !== index || this.progressSeekDragging || this.progressSeekInFlight || this.progressSeekTimer >= 0) { return; }
        const raw = encodeTxtPageGeometry(entry.geometryKey, entry.paragraphs, entry.pages,
          this.bodyHeight - 2, this.paragraphSpacing, entry.headingParagraph, 37);
        if (raw) { TxtPaginationStore.write(directory, id, index, raw).catch(() => {}); }
      }, 350);
      this.chapterGeometryTimer = timer;
    }
  }
  private async cacheCountedGeometry(index: number, entry: ChapterPages, layout: number): Promise<void> {
    if (this.book.format !== 'txt' || !entry.geometryKey || entry.diskRestored || !entry.pages.length ||
        entry.pages.length !== this.counts[index] || entry.pages.length > 160 || index === this.book.chapter) { return; }
    // The existing disk store is limited to 16 files / 16 MiB. Sample at most
    // 12-13 completed chapters per sweep; don't write thousands of disposable
    // chapters or compete with the active slider/page input.
    const stride = Math.max(1, Math.ceil(this.book.chapters.length / 12));
    if (index % stride !== 0 && index !== this.book.chapters.length - 1) { return; }
    const id = this.book.id;
    await new Promise<void>((done) => setTimeout(done, 0));
    if (layout !== this.layoutGeneration || this.book.id !== id || this.backgroundPaused() ||
        this.progressSeekDragging || this.progressSeekInFlight || this.progressSeekTimer >= 0) { return; }
    const raw = encodeTxtPageGeometry(entry.geometryKey, entry.paragraphs, entry.pages,
      this.bodyHeight - 2, this.paragraphSpacing, entry.headingParagraph, 37);
    if (raw) { await TxtPaginationStore.write(this.context().cacheDir, id, index, raw).catch(() => {}); }
  }
  private async countAll(layout: number): Promise<void> {
    if (this.exitingReaderRoute || this.readerDisposed || layout !== this.layoutGeneration || this.countRunningLayout === layout) { return; }
    this.countRunningLayout = layout; this.countWorkIndex = -1; this.countFailed = false;
    const ready = new Map<number,EpubRichChapter>();
    try {
    for (let index = 0; index < this.book.chapters.length && !this.exitingReaderRoute && !this.readerDisposed && layout === this.layoutGeneration; index++) {
      if (this.counts[index]) { ready.delete(index); continue; }
      await new Promise<void>((done) => setTimeout(done, 0));
      while (this.backgroundPaused(-1, true) && !this.exitingReaderRoute && !this.readerDisposed && layout === this.layoutGeneration) { await new Promise<void>((done) => setTimeout(done, 80)); }
      if (layout !== this.layoutGeneration || this.exitingReaderRoute || this.readerDisposed) { return; }
      if (this.counts[index]) { ready.delete(index); this.updateCounter(); continue; }
      if ((this.book.format === 'mobi' || this.book.format === 'azw3') && !ready.has(index) && !this.inflight.has(layout+':'+index)) {
        let end=index;let bytes=0;
        while(end<this.book.chapters.length&&end<index+4&&!this.counts[end]&&!this.inflight.has(layout+':'+end)) {
          const chapter=this.book.chapters[end];const size=chapter.end-chapter.start;
          if(!Number.isSafeInteger(size)||size<=0||bytes+size>2*1024*1024){break;}
          bytes+=size;end++;
        }
        if(end-index>1){
          try {
            const batch=await BookTasks.mobiRichBatch(this.book,index,end);
            if(layout!==this.layoutGeneration||this.exitingReaderRoute||this.readerDisposed){return;}
            if(batch.length===end-index){for(let i=0;i<batch.length;i++){ready.set(index+i,batch[i]);}}
          } catch (_) { /* ordinary one-chapter read remains the fallback */ }
        }
      }
      // Respect interaction arriving while a background worker was running.
      while (this.backgroundPaused(-1, true) && !this.exitingReaderRoute && !this.readerDisposed && layout === this.layoutGeneration) { await new Promise<void>((done)=>setTimeout(done,80)); }
      if(layout!==this.layoutGeneration||this.exitingReaderRoute||this.readerDisposed){return;}
      if(this.counts[index]){ready.delete(index);this.updateCounter();continue;}
      const loaded=ready.get(index);ready.delete(index);
      let entry: ChapterPages;
      // Only one verified mutation extends the cached summary. Concurrent
      // foreground changes and replacement layouts retain the exact scan.
      const vector=this.counts, revision=this.countsRevision, oldCount=this.counts[index];
      try {
        // A batch may wait while the reader is hidden. Recheck source identity
        // before using the retained chapter; never trust an obsolete payload.
        if(loaded&&await BookTasks.info(this.book.uri)!==this.book.fingerprint){throw new Error('MOBI chapter source changed');}
        if(layout!==this.layoutGeneration||this.exitingReaderRoute||this.readerDisposed){return;}
        this.countWorkIndex = index;
        if (this.inflight?.has(layout + ':' + index)) { this.wakeChapter(index, layout); }
        entry = await this.chapterPages(index, layout, true, loaded);
      } catch (_) { if (!this.exitingReaderRoute && !this.readerDisposed && layout === this.layoutGeneration) { this.countFailed = true; } return; }
      if (!this.exitingReaderRoute && !this.readerDisposed && layout === this.layoutGeneration) {
        this.counterDeltaVector=vector;this.counterDeltaRevision=revision;
        this.counterDeltaIndex=index;this.counterDeltaOldCount=oldCount;
        this.updateCounter(); this.persistCounts();
        // Disposable cache failure never changes the accurate counted total.
        if (entry && this.book.format === 'txt') { try { await this.cacheCountedGeometry(index, entry, layout); } catch (_) {} }
      }
    }
    if (!this.exitingReaderRoute && !this.readerDisposed && layout === this.layoutGeneration) {
      this.updateCounter(); this.persistCounts(true);
      if (this.counts.every((count: number) => count > 0)) { this.save(); } else { this.countFailed = true; }
    }
    } finally { if (this.countRunningLayout === layout) { this.countRunningLayout = -1; this.countWorkIndex = -1; } }
  }
  private persistCounts(force: boolean = false): void {
    if (!this.countKey || !force && Date.now() - this.countSavedAt < 750) { return; }
    if(this.countPersistedKey===this.countKey&&this.countPersistedVector===this.counts&&this.countPersistedRevision===this.countsRevision){return;}
    if(!this.counts.some((count:number)=>count>0)){return;}
    this.countPersistedKey=this.countKey;this.countPersistedVector=this.counts;this.countPersistedRevision=this.countsRevision;
    const snapshot = JSON.stringify(this.counts); if (snapshot === this.countSnapshot) { return; }
    this.countSnapshot = snapshot; this.countSavedAt = Date.now(); const key=this.countKey; Library.setSetting(key, snapshot).catch(() => { if(this.countKey===key&&this.countSnapshot===snapshot){this.countSnapshot='';this.countPersistedRevision=-1;} });
  }
  private readerFooterPageReady(): boolean {
    // updateCounter publishes zero until all chapter counts are complete.
    // Read both reactive values unconditionally; transient private loading
    // flags and auxiliary progress views must not suppress a valid pair.
    const page: number = this.wholePage;
    const total: number = this.wholeTotal;
    return Number.isSafeInteger(page) && Number.isSafeInteger(total) && total > 0 && page >= 1 && page <= total;
  }
  private readerFooterPageText(): string {
    return this.readerFooterPageReady() ? this.wholePage + ' / ' + this.wholeTotal : '';
  }
  private updateCounter(): void {
    // Complete layout prefix remains exact and free on repeated page turns.
    if (Number.isInteger(this.countsRevision) && this.counterCounts===this.counts && this.counterRevision===this.countsRevision && this.wholeTotal>0) {
      this.wholePage=(this.book.chapter<this.tocPagePrefix.length?this.tocPagePrefix[this.book.chapter]:this.wholeTotal)+this.page+1;
      this.counterDeltaIndex=-1;this.counterDeltaVector=undefined;return;
    }
    const same=this.counterCounts===this.counts && this.counterChapter===this.book.chapter && Number.isInteger(this.countsRevision);
    const unchanged=same && this.counterRevision===this.countsRevision;
    const index=this.counterDeltaIndex;
    const delta=same && this.counterDeltaVector===this.counts && index>=0 && index<this.counts.length &&
      this.counterRevision===this.counterDeltaRevision && this.countsRevision===this.counterDeltaRevision+1;
    let known=0,total=0,before=0;
    if(unchanged){
      known=this.counterKnown;total=this.counterTotal;before=this.counterBefore;
    }else if(delta && this.counts[index]!==this.counterDeltaOldCount){
      const old=this.counterDeltaOldCount,next=this.counts[index];
      known=this.counterKnown+(next>0?1:0)-(old>0?1:0);
      total=this.counterTotal+next-old;
      before=this.counterBefore+(index<this.book.chapter?next-old:0);
    }else{
      for(let i=0;i<this.counts.length;i++){
        const count=this.counts[i];if(count>0){known++;}
        total+=count;if(i<this.book.chapter){before+=count;}
      }
    }
    this.counterDeltaIndex=-1;this.counterDeltaVector=undefined;
    this.countedChapters=known;
    this.wholeTotal=this.counts.length&&known===this.counts.length?total:0;
    this.wholePage=before+this.page+1;
    // The TOC consumes the prefix only after all chapters have true counts.
    if(this.wholeTotal>0){this.tocPagePrefix=tocPageStarts(this.counts);}else{this.tocPagePrefix=[];}
    this.counterCounts=this.counts;this.counterRevision=this.countsRevision;
    this.counterKnown=known;this.counterTotal=total;this.counterBefore=before;this.counterChapter=this.book.chapter;
  }
  private scrollPages(chapter: number, pages: ReadingPage[]): ReaderScrollPage[] {
    return pages.map((page: ReadingPage, index: number) =>
      new ReaderScrollPage(chapter, index, page, this.layoutGeneration + ':' + chapter + ':' + index));
  }
  private onPageAnimationChanged(): void {
    if (this.pageAnimation !== 'scroll') {
      this.continuousReady = false;
      return;
    }
    if (!this.loading && !this.partialShown && this.currentPages.length) {
      this.scrollToSelectedPage(false);
      const chapter = this.book.chapter;
      this.preloadScrollChapter(chapter - 1, chapter, this.layoutGeneration).catch(() => {});
      this.preloadScrollChapter(chapter + 1, chapter, this.layoutGeneration).catch(() => {});
    }
  }
  private scrollToSelectedPage(animate: boolean): void {
    if (this.pageAnimation !== 'scroll') { this.continuousReady = false; return; }
    const chapter = this.book.chapter;
    const layout = this.layoutGeneration;
    let index = this.continuousLayout === layout ? this.continuousPages.position(chapter, this.page) : -1;
    if (index < 0) {
      this.continuousLayout = layout;
      this.continuousPages.reset(this.scrollPages(chapter, this.currentPages));
      index = this.page;
      animate = false;
    }
    this.continuousIndex = index;
    this.continuousReady = true;
    if (!this.continuousCommit && this.continuousMounted) {
      this.continuousDragging = false;
      this.continuousCenter = undefined;
      this.continuousList.scrollToIndex(index, animate, ScrollAlign.START);
    }
  }
  private async preloadScrollChapter(chapter: number, around: number, layout: number): Promise<void> {
    if (this.exitingReaderRoute || this.readerDisposed || chapter < 0 || chapter >= this.book.chapters.length || this.continuousPages.position(chapter, 0) >= 0) { return; }
    const entry = await this.chapterPages(chapter, layout, true);
    if (this.pageAnimation === 'scroll' && this.continuousLayout === layout && this.layoutGeneration === layout &&
      this.book.chapter === around && !this.readerDisposed && !this.exitingReaderRoute) {
      this.continuousPages.addChapter(chapter, this.scrollPages(chapter, entry.pages), around);
      this.continuousIndex = this.continuousPages.position(around, this.page);
    }
  }
  private finishContinuousScroll(): void {
    if (!this.continuousDragging) { return; }
    this.continuousDragging = false;
    const target = this.continuousCenter;
    if (!target || !this.pageVisible || this.loading || this.selectionActive || this.readerOverlayActive() ||
      (target.chapter === this.book.chapter && target.index === this.page)) { return; }
    this.continuousCommit = true;
    try {
      if (target.chapter === this.book.chapter) { this.selectPage(target.index); }
      else { this.open(target.chapter, 0, 0, false, false, target.index); }
    } finally { this.continuousCommit = false; }
  }
  private selectPage(index: number, anchorParagraph: number = -1, anchorCharacter: number = -1): void {
    if (!this.currentPages.length) { return; }
    const interrupted = this.animationTimer >= 0;
    const motion = pageTurnMotionPlan(this.pageAnimation, interrupted);
    const animate = this.pageAnimation !== 'scroll' && motion.durationMs > 0 && this.turnDirection !== 0 && this.blocks.length > 0 && this.pageFontSize === this.fontSize;
    const oldGap = this.bottomGap;
    if (interrupted) { this.animationTimer = -1; }
    const dragProgress = this.turnDragFraction;
    this.turnDragFraction = 0;
    if (this.pageAnimation === 'curl' && animate) { this.capturePageCurl(); }
    else if (this.curlSnapshot) { this.releasePageCurl(); }
    const animationSequence = ++this.animationSequence;
    this.previousBlocks = animate ? this.blocks : [];
    this.page = Math.max(0, Math.min(index, this.currentPages.length - 1));
    const selected = this.currentPages[this.page];
    this.clearSelection(); this.textControllers.clear();
    this.pageFontSize = this.fontSize; this.pageLayoutGeneration = this.layoutGeneration;
    this.blocks = selected.blocks;
    this.previousGap = animate ? oldGap : 0;
    this.bottomGap = bottomAlignmentGap(selected, this.bodyHeight - 2, this.bottomAlign, 37);
    // Rendering a page that contains an exact migrated/resume/annotation anchor
    // is not a manual page turn. Do not replace that anchor with the first
    // visible block simply because the current layout starts earlier.
    const a = this.blocks[0];
    if (sourceAnchorOnPage(selected, anchorParagraph, anchorCharacter)) {
      this.book.paragraph = anchorParagraph; this.book.character = anchorCharacter;
    } else {
      this.book.paragraph = a.paragraph; this.book.character = a.sourceStart >= 0 ? a.sourceStart : a.start;
    }
    this.book.lastRead = Date.now();
    const firstReaderPage=this.readReadyRecorded===false;
    this.markReadReady(); this.updateCounter(); this.persistCounts(); this.updateMarked(); this.save();
    if (this.pageAnimation === 'scroll') { this.scrollToSelectedPage(this.turnDirection !== 0); }
    const preload = (): void => {
      if (this.pageAnimation === 'scroll') {
        const chapter = this.book.chapter;
        this.preloadScrollChapter(chapter - 1, chapter, this.layoutGeneration).catch(() => {});
        this.preloadScrollChapter(chapter + 1, chapter, this.layoutGeneration).catch(() => {});
        return;
      }
      if (this.book.chapter + 1 < this.book.chapters.length) { this.chapterPages(this.book.chapter + 1, this.layoutGeneration, true).catch(() => {}); }
      if (this.page < 2 && this.book.chapter > 0) { this.chapterPages(this.book.chapter - 1, this.layoutGeneration, true).catch(() => {}); }
    };
    if (this.partialShown || firstReaderPage) {
      const generation = this.generation; const layout = this.layoutGeneration;
      // Let the first real body reach native layout before speculative neighbors.
      setTimeout((): void => { if (generation === this.generation && layout === this.layoutGeneration && this.pageVisible) { preload(); } }, firstReaderPage ? 32 : 16);
    } else { preload(); }
    if (animate) {
      const direction = this.turnDirection;
      const width = this.bodyWidth + this.horizontalMargin * 2;
      const height = this.bodyHeight + this.verticalMargin * 2;
      const start = pageTurnFrame(this.pageAnimation, direction, width, height, dragProgress);
      const end = pageTurnEnd(this.pageAnimation, direction, width, height);
      const shadeStart = pageTurnShadowStart(this.pageAnimation, direction);
      const shadeEnd = pageTurnShadowEnd(this.pageAnimation, direction);
      this.pageOpacity = start.pageOpacity;
      this.pageShift = start.pageShift;
      this.pageY = start.pageY;
      this.previousShift = start.previousShift; this.previousY = start.previousY; this.previousAngle = start.previousAngle; this.previousOpacity = start.previousOpacity;
      this.previousCenterX = start.previousOriginX; this.previousHingeOnRight = shadeStart.hingeOnTrailingEdge;
      this.previousShade = shadeStart.previousShade; this.curlGutterShade = shadeStart.gutterShade;
      this.turningFromDirection = direction;
      this.animationTimer = animationSequence;
      let propertyFinished: boolean = false;
      let curlFinished: boolean = !this.curlSnapshot;
      const completeTurn = (): void => {
        if (!propertyFinished || !curlFinished || animationSequence !== this.animationSequence || this.animationTimer !== animationSequence) { return; }
        this.animationTimer = -1;
        this.previousBlocks = []; this.previousShade = 0; this.curlGutterShade = 0;
        if (this.curlSnapshot) { this.releasePageCurl(); }
      };
      if (this.curlSnapshot) {
        this.animatePageCurl(dragProgress, 1, motion.durationMs, () => { curlFinished = true; completeTurn(); });
      }
      this.getUIContext().animateTo({ duration: motion.durationMs, curve: motion.curve === 'easeOut' ? Curve.EaseOut : Curve.FastOutSlowIn,
        finishCallbackType: FinishCallbackType.REMOVED, onFinish: () => { propertyFinished = true; completeTurn(); } }, () => {
        this.pageOpacity = end.pageOpacity; this.pageShift = end.pageShift;
        this.pageY = end.pageY;
        this.previousShift = end.previousShift;
        this.previousY = end.previousY;
        this.previousAngle = end.previousAngle;
        this.previousOpacity = end.previousOpacity;
        this.previousShade = shadeEnd.previousShade; this.curlGutterShade = shadeEnd.gutterShade;
      });

    } else {
      const resetMotion = (): void => {
        this.pageOpacity = 1; this.previousOpacity = 1;
        this.pageShift = 0; this.previousShift = 0; this.previousAngle = 0;
        this.previousShade = 0; this.curlGutterShade = 0;
        this.pageY = 0; this.previousY = 0;
      };
      if (interrupted) { this.getUIContext().animateTo({ duration: 0, curve: Curve.Linear }, resetMotion); }
      else { resetMotion(); }
    }
    this.turnDirection = 0;
  }
  private capturePageCurl(): void {
    if (this.curlSnapshot) { return; }
    try {
      this.curlSnapshot = this.getUIContext().getComponentSnapshot().getSync('readerContent', { scale: 0.75 });
    } catch (_) {}
  }
  private animatePageCurl(from: number, to: number, duration: number, finished?: () => void): void {
    this.stopPageCurlAnimator();
    const sequence: number = ++this.curlAnimationSequence;
    this.curlProgress = from;
    try {
      const animation: AnimatorResult = this.getUIContext().createAnimator({
        duration: duration, easing: 'linear', delay: 0, fill: 'forwards',
        direction: 'normal', iterations: 1, begin: 0, end: 1
      });
      this.curlAnimator = animation;
      animation.onFrame = (progress: number): void => {
        if (sequence !== this.curlAnimationSequence || this.curlAnimator !== animation) { return; }
        const elapsed: number = Math.max(0, Math.min(1, progress));
        this.curlProgress = from + (to - from) * (1 - (1 - elapsed) * (1 - elapsed));
      };
      const settle = (): void => {
        if (sequence !== this.curlAnimationSequence || this.curlAnimator !== animation) { return; }
        this.curlAnimationSequence++;
        this.curlAnimator = undefined;
        this.detachPageCurlAnimator(animation);
        this.curlProgress = to;
        finished?.();
      };
      animation.onFinish = settle;
      animation.onCancel = settle;
      animation.play();
    } catch (_) {
      // Rendering still completes if the platform cannot create/start a frame animation.
      if (sequence !== this.curlAnimationSequence) { return; }
      this.stopPageCurlAnimator();
      this.curlProgress = to;
      finished?.();
    }
  }
  private detachPageCurlAnimator(animation: AnimatorResult): void {
    animation.onFrame = (_progress: number): void => {};
    animation.onFinish = (): void => {};
    animation.onCancel = (): void => {};
  }
  private stopPageCurlAnimator(): void {
    this.curlAnimationSequence++;
    const animation = this.curlAnimator;
    this.curlAnimator = undefined;
    if (!animation) { return; }
    // finish() may issue a terminal frame; disconnect callbacks before it can touch a new snapshot.
    this.detachPageCurlAnimator(animation);
    try { animation.finish(); } catch (_) {}
  }
  private releasePageCurl(): void {
    this.stopPageCurlAnimator();
    const snapshot = this.curlSnapshot;
    this.curlSnapshot = undefined;
    snapshot?.release().catch((): void => {});
  }
  private turn(direction: number): void {
    if (this.inlineZoomUri || this.loading || this.error) { return; } this.lastInteraction = Date.now(); const started = Date.now(); this.controls = false;
    this.reflowParagraph = -1; this.followingSpeech = false; this.speechFollowWriteHold=undefined; this.keepAwake();
    if (direction < 0) { this.queuedForwardPage = -1; }
    if (direction > 0 && this.partialShown && this.page + 1 >= this.currentPages.length) {
      this.queuedForwardPage = this.page + 1; return;
    }
    this.queuedForwardPage = -1;
    this.turnDirection = direction;
    if (this.page + direction >= 0 && this.page + direction < this.currentPages.length) { this.selectPage(this.page + direction); }
    else if (this.book.chapter + direction >= 0 && this.book.chapter + direction < this.book.chapters.length) { this.open(this.book.chapter + direction, 0, 0, direction < 0); }
    else { this.turnDirection = 0; this.turnDragFraction = 0; this.toast(direction > 0 ? '已读到全书结尾' : '已经是全书开头'); }
    console.info('JYPERF turn dispatchMs=' + (Date.now() - started));
  }
  private pageDragFrame(): PageTurnState {
    return pageTurnFrame(this.pageAnimation, this.dragDirection, this.bodyWidth + this.horizontalMargin * 2,
      this.bodyHeight + this.verticalMargin * 2, this.dragFraction);
  }
  private pagePanStart(): void {
    if (!this.pageVisible) { return; }
    if (this.animationTimer < 0) {
      if (this.curlSnapshot) { this.releasePageCurl(); }
      this.dragBlocks = []; this.dragDirection = 0; this.dragFraction = 0;
    }
    this.gestureAxis = 0;
    this.suppressTapUntil = Date.now() + 500;
  }
  private pagePanUpdate(event: GestureEvent): void {
    if (!this.pageVisible || this.selectionActive || this.hasSelection || this.readerOverlayActive() || this.loading || this.animationTimer >= 0) { return; }
    if (!this.gestureAxis) { this.gestureAxis = Math.abs(event.offsetX) > Math.abs(event.offsetY) ? 1 : 2; }
    if (this.pageAnimation === 'scroll') { return; }
    this.controls = false;
    if (this.gestureAxis === 2) {
      this.pullOffset = Math.min(88, Math.max(0, event.offsetY * 0.35));
      return;
    }
    const direction = pageTurnDragDirection(this.pageAnimation, event.offsetX, event.offsetY);
    if (!direction) {
      this.dragFraction = 0;
      if (this.curlSnapshot) { this.curlProgress = 0; }
      return;
    }
    const position = this.page + direction;
    const neighbor = this.cache.get(this.book.chapter + direction);
    const next = this.currentPages[position] || (direction > 0 ? neighbor?.pages[0] : neighbor?.pages[neighbor.pages.length - 1]);
    if (direction !== this.dragDirection) {
      this.dragBlocks = next && this.pageAnimation !== 'none' ? next.blocks : [];
      this.dragGap = next ? bottomAlignmentGap(next, this.bodyHeight - 2, this.bottomAlign, 37) : 0;
      if (this.dragBlocks.length && this.pageAnimation === 'curl') { this.capturePageCurl(); }
    }
    this.dragDirection = direction;
    this.dragFraction = pageTurnProgress(this.pageAnimation, event.offsetX, event.offsetY,
      this.bodyWidth + this.horizontalMargin * 2, this.bodyHeight + this.verticalMargin * 2);
    if (this.curlSnapshot) { this.curlProgress = this.dragFraction; }
  }
  private pagePanFinish(event?: GestureEvent): void {
    this.suppressTapUntil = Date.now() + 400;
    const axis = this.gestureAxis;
    this.gestureAxis = 0;
    if (axis === 2 && this.pageAnimation !== 'scroll') {
      if (event && !this.selectionActive && !this.hasSelection && !this.readerOverlayActive() && event.offsetY > 70) { this.bookmark(); }
      this.getUIContext().animateTo({ duration: READER_TOOLBAR_MS, curve: Curve.EaseOut }, () => this.pullOffset = 0);
      return;
    }
    const distance = event ? Math.abs(event.offsetX) : 0;
    const velocity = event ? Math.abs(event.velocityX) : 0;
    const direction = this.dragDirection;
    if (this.pageVisible && !this.selectionActive && !this.hasSelection && !this.readerOverlayActive() && direction && event &&
      direction === pageTurnDragDirection(this.pageAnimation, event.offsetX, event.offsetY) &&
      (this.dragFraction >= 0.20 || (distance >= 22 && velocity >= 420))) {
      this.turnDragFraction = this.dragBlocks.length ? this.dragFraction : 0;
      this.dragDirection = 0; this.dragBlocks = []; this.dragFraction = 0;
      this.pauseBackground(); this.turn(direction);
      if (this.loading || this.animationTimer < 0) { this.releasePageCurl(); this.turnDragFraction = 0; }
      return;
    }
    if (!this.dragBlocks.length) {
      if (this.curlSnapshot && this.animationTimer < 0) { this.releasePageCurl(); }
      this.dragDirection = 0; this.dragFraction = 0; return;
    }
    if (this.curlSnapshot && this.animationTimer < 0) {
      this.animatePageCurl(this.curlProgress, 0, 160, () => {
        this.dragBlocks = []; this.dragDirection = 0; this.dragFraction = 0; this.releasePageCurl();
      });
      return;
    }
    this.getUIContext().animateTo({ duration: 160, curve: Curve.EaseOut, onFinish: () => {
      if (!this.gestureAxis && this.dragFraction === 0) { this.dragBlocks = []; this.dragDirection = 0; }
    } }, () => this.dragFraction = 0);
  }
  private tap(x: number,y:number=-1000,fromImage:boolean=false): void {
    const third = (this.bodyWidth + this.horizontalMargin * 2) / 3;
    if(!fromImage&&x>=third&&x<third*2&&Date.now()<this.inlineTapUntil&&Math.abs(x-this.inlineTapX)<20&&Math.abs(y-this.inlineTapY)<20)return;
    if (!this.pageVisible || this.moreHandoff.hasPending() || this.readerOverlayActive() || Date.now() < this.suppressTapUntil) { return; }
    if (this.selectionActive || this.hasSelection) { this.clearSelection(); return; }
    if (this.loading || this.error) { return; }
    this.pauseBackground();
    if (x < third) { this.turn(-1); } else if (x >= third * 2) { this.turn(1); } else { this.controls = !this.controls; }
  }
  private onAppActivityChanged(): void {
    this.savedProgressKey='';this.savedProgressTask=undefined;
    if (!this.appActive) { this.cancelProgressSeek(); this.syncReadingClock(); return; }
    // A prior grant is restored independently of bookshelf visibility. Resume
    // the existing reader's timer only after its verified local owner is ready.
    const target = this.book;
    Library.bindAccountReadingSession(target, target).finally((): void => {
      if (this.appActive && this.book === target && !this.readerDisposed) { this.syncReadingClock(); }
    }).catch(() => {});
    // Home/background is not a change to the reader's immersion preference.
    // Do not force a visible status bar only to hide it again on foreground.
    this.applyWindowStyle();
  }
  private syncReadingClock(): void {
    if (this.prepared && this.pageVisible && this.appActive && !this.error) {
      this.readingMeter.start(Date.now());
      if (this.readingFlushTimer < 0) { this.readingFlushTimer = setTimeout(() => { this.readingFlushTimer = -1; this.flushReadingTime(); if (this.readingMeter.running) { this.syncReadingClock(); } }, 5000); }
    } else { this.pauseReadingTime(); }
  }
  private pauseReadingTime(): void {
    if (this.readingFlushTimer >= 0) { clearTimeout(this.readingFlushTimer); this.readingFlushTimer = -1; }
    const elapsed = this.readingMeter.pause(Date.now()); if (elapsed > 0) { this.readingPendingMs += elapsed; }
    this.flushReadingTime();
  }
  private flushReadingTime(): void {
    const elapsed = this.readingMeter.drain(Date.now()); if (elapsed > 0) { this.readingPendingMs += elapsed; }
    if (this.readingWriting || this.readingPendingMs < 1 || !this.book.id || !this.prepared) { return; }
    const amount = Math.floor(this.readingPendingMs); if (amount < 1) { return; }
    const id = this.book.id; this.readingPendingMs -= amount; this.readingWriting = true;
    Library.addReadingTime(id, amount, this.book).catch(() => { if (this.book.id === id) { this.readingPendingMs += amount; } }).finally(() => {
      this.readingWriting = false;
      if (this.readingPendingMs >= 1 && !this.readingMeter.running && this.book.id === id) { this.flushReadingTime(); }
    });
  }
  private progressBasisPoints(): number {
    const chapters = this.book.chapters.length; if (!chapters) { return 0; }
    if (this.wholeTotal > 0) { return Math.max(0, Math.min(10000, Math.round(this.wholePage * 10000 / this.wholeTotal))); }
    const within = this.partialShown && this.currentEntry ?
      Math.max(0, Math.min(1, (this.book.paragraph + 0.5) / Math.max(1, this.currentEntry.paragraphs.length))) :
      Math.max(0, Math.min(1, (this.page + 1) / Math.max(1, this.currentPages.length)));
    return Math.max(0, Math.min(10000, Math.round((this.book.chapter + within) * 10000 / chapters)));
  }
  private progressWriteKey(basisPoints:number):string {
    const book=this.book;
    return JSON.stringify([book.id,book.fingerprint,book.parserVersion,book.chapter,book.paragraph,book.character||0,book.lastRead,basisPoints]);
  }
  private save(): void {
    if (this.prepared && !this.loading && !this.error) {
      if(this.speechFollowWriteHold && this.heldFollowProgress()){this.flushReadingTime();return;}
      const basis=this.progressBasisPoints();
      let progress=this.savedProgressTask;
      if(!progress||this.savedProgressKey!==this.progressWriteKey(basis)){
        // A real page turn still captures exact source anchor synchronously.
        // Back, hide and disposal of the same page must not each publish a
        // new recent-shelf event and enqueue the identical durable write.
        progress=Library.progress(this.book,basis);
        this.savedProgressKey=this.progressWriteKey(basis);this.savedProgressTask=progress;
        const write=progress;
        write.catch(()=>{if(this.savedProgressTask===write){this.savedProgressTask=undefined;this.savedProgressKey='';}});
      }
      if (richTextBookFormat(this.book.format)) {
        const hint = captureEpubVisualResume(this.book, this.blocks);
        const encoded = hint ? JSON.stringify(hint) : '';
        if (encoded !== this.visualResumeSaved) {
          const key = epubVisualResumeKey(this.book.id); this.visualResumeSaved = encoded;
          progress.then((): Promise<void> => Library.saveSettingsPreference(key, encoded)).catch((): void => {
            if (this.visualResumeSaved === encoded) { this.visualResumeSaved = undefined; }
          });
        }
      }
      this.flushReadingTime();
    }
  }
  private toast(message: string): void { this.getUIContext().getPromptAction().showToast({ message: message }); }
  private hasAnchor(mark: Mark): boolean {
    if (mark.chapter !== this.book.chapter) { return false; }
    return this.blocks.some((block: PageBlock): boolean => {
      if (block.paragraph !== mark.paragraph) { return false; }
      const character = mark.character || 0;
      const start = block.sourceStart >= 0 ? block.sourceStart : block.start;
      const end = block.sourceEnd >= 0 ? block.sourceEnd : block.end;
      return character >= start && character < end || block.rich && block.richKind !== 'text' && start === end && character === start;
    });
  }
  private updateMarked(): void {
    if (this.detailsReady[1]) { this.marked = this.marks.some((mark: Mark) => this.hasAnchor(mark)); return; }
    const chapter = this.book.chapter; const hit = this.markAnchorCache.get(chapter);
    if (hit) { this.marked = hit.some((mark: Mark) => this.hasAnchor(mark)); return; }
    this.marked = false;
    if (!this.markFlagsEnabled || this.readerDisposed || !this.book.id || this.markAnchorPending.has(chapter)) { return; }
    const bookId = this.book.id; const task = Library.markAnchors(bookId, chapter);
    this.markAnchorPending.set(chapter, task);
    task.then((anchors: Mark[]): void => {
      if (this.readerDisposed || this.book.id !== bookId || this.detailsReady[1]) { return; }
      this.markAnchorCache.set(chapter, anchors);
      for (const index of Array.from(this.markAnchorCache.keys())) { if (Math.abs(index - this.book.chapter) > 1) { this.markAnchorCache.delete(index); } }
      if (this.book.chapter === chapter) { this.marked = anchors.some((mark: Mark) => this.hasAnchor(mark)); }
    }).catch(() => {}).finally(() => { this.markAnchorPending.delete(chapter); });
  }
  private requestBookmarkPreview(mark: Mark, visible: boolean): void {
    const book = this.book;
    const key = bookmarkPreviewKey(book.id,book.fingerprint,book.parserVersion,mark);
    if (!visible) { this.visibleBookmarkPreviewKeys.delete(key); return; }
    this.visibleBookmarkPreviewKeys.add(key);
    if (this.bookmarkPreviewQuotes.has(key)) { return; }
    this.bookmarkPreviewLoader.request(book,mark,():boolean=>this.pageVisible&&!this.readerDisposed&&this.drawer&&this.drawerTab===1&&
      this.visibleBookmarkPreviewKeys.has(key)&&this.book.id===book.id&&this.book.fingerprint===book.fingerprint&&this.book.parserVersion===book.parserVersion,
      (id:string,quote:string):void=>{this.bookmarkPreviewQuotes=rememberBookmarkPreview(this.bookmarkPreviewQuotes,id,quote);});
  }
  private async bookmark(): Promise<void> {
    if (this.loading || this.error || this.bookmarkBusy || this.directoryDeleteBusy) { return; }
    this.bookmarkBusy = true;
    try {
    const generation = this.generation; const page = this.page; const chapter = this.book.chapter; const bookId = this.book.id;
    if (!await this.ensureReaderDetails(1)) { this.toast(appUiText('书签暂时无法读取，请重试', this.appUiLanguage)); return; }
    if (this.readerDisposed || bookId !== this.book.id || generation !== this.generation || page !== this.page || chapter !== this.book.chapter || this.loading) { return; }
    // The body gesture/page flag is a direct toggle. Only list deletion asks for confirmation.
    const existing = this.marks.filter((mark: Mark) => this.hasAnchor(mark));
    if (existing.length) {
      for (const mark of existing) { await Library.deleteMark(mark.id); }
    }
    else {
      // Only the preview quote changes; the canonical bookmark anchor and ID
      // remain untouched, including exact migrated/resumed positions.
      const layout = this.layoutGeneration;
      const fromPageSentence = await Library.readSettingsPreference(BOOKMARK_PAGE_SENTENCE_KEY, 'true') === 'true';
      if (this.readerDisposed || bookId !== this.book.id || generation !== this.generation || page !== this.page ||
        chapter !== this.book.chapter || layout !== this.layoutGeneration || this.loading) { return; }
      this.bookmarkPageSentence = fromPageSentence;
      let quote = ''; let priorParagraph = -1;
      for (const block of this.blocks) {
        if (!block.text) { continue; }
        if (quote && block.paragraph !== priorParagraph) { quote += '\n'; }
        quote += block.text; priorParagraph = block.paragraph;
      }
      const first = this.blocks.find((b: PageBlock): boolean => b.text.trim().length > 0);
      if (fromPageSentence && first && this.currentEntry) {
        quote = bookmarkPageSentencePreview(this.currentEntry.paragraphs, first.paragraph, first.start, quote);
      }
      await Library.mark(this.book, quote);
    }
    const marks = await Library.marks(bookId);
    if (!this.readerDisposed && bookId === this.book.id) {
      this.publishMarks(marks); this.updateMarked(); this.toast(existing.length ? '已删除本页书签' : '已添加本页书签');
    }
    } catch (_) { this.toast(appUiText('书签操作失败，请重试', this.appUiLanguage)); } finally { this.bookmarkBusy = false; }
  }
  private paginationFontIdentity(): string {
    const family = this.renderFontFamily();
    const option = this.fontOptions.find((candidate: ReaderFontOption) => candidate.family === family && candidate.installed !== false);
    if (!option || !option.family) { return family + ':system'; }
    const asset = downloadFontForKey(option.key);
    const files = this.context().filesDir;
    const identity = (path: string): string => {
      try {
        const info = fs.lstatSync(path);
        if (info.isFile() && !info.isSymbolicLink()) { return info.size + ':' + info.mtime; }
      } catch (_) {}
      return '';
    };
    if (asset) {
      return family + ':' + asset.sha256 + ':' + identity(files + '/' + DOWNLOADED_READER_FONT_DIR + '/' + downloadFontFileName(option.key));
    }
    if (/^JYExtFont[0-9]+$/.test(family)) {
      const path = files + '/' + IMPORTED_READER_FONT_DIR + '/' + family;
      return family + ':' + (identity(path + '.ttf') || identity(path + '.otf'));
    }
    return family;
  }
  private paginationLayoutKey(): string {
    const ui = this.getUIContext();
    return (richTextBookFormat(this.book.format) ? 'pagination-v12-epub:' : 'pagination-v10:') + JSON.stringify([this.book.id, this.book.fingerprint, this.book.parserVersion, this.book.tocVersion, this.book.format, this.book.encoding,
      this.bodyWidth, this.bodyHeight, this.fontSize, this.letterSpacing, this.lineSpacing, this.paragraphSpacing,
      this.replacementVersion, this.traditional, this.bottomAlign, this.paginationFontIdentity(), ui.vp2px(100), ui.fp2px(100), deviceInfo.osFullName]);
  }
  private async repaginate(): Promise<void> {
    // Native Back may leave the page mounted while the pop animation runs.
    // A queued viewport/replacement callback must not start another layout.
    if (this.readerDisposed || this.exitingReaderRoute) { return; }
    const key = this.paginationLayoutKey();
    const s = Library.style; s.fontSize = this.fontSize; s.theme = this.theme; s.letterSpacing = this.letterSpacing;
    s.traditional = this.traditional; s.fontFamily = this.fontFamily;
    s.lineSpacing = this.lineSpacing; s.paragraphSpacing = this.paragraphSpacing; s.bottomAlign = this.bottomAlign; s.animation = this.pageAnimation;
    s.horizontalMargin = this.horizontalMargin; s.verticalMargin = this.verticalMargin;
    s.headerMargin = this.headerMargin; s.footerMargin = this.footerMargin;
    Library.styleSave().catch(() => {});
    // The initial resize and prepare can both request the exact same layout.
    // Do not reset a ready/inflight chapter or repeat work for that key.
    if (this.countKey === key && !this.error && (this.layoutStarting || this.currentPages.length > 0)) { return; }
    if (this.reflowParagraph < 0) { this.reflowParagraph = this.book.paragraph; this.reflowCharacter = this.book.character || 0; }
    if (richTextBookFormat(this.book.format) && !this.visualResumeHint && this.reflowParagraph === this.book.paragraph && this.reflowCharacter === (this.book.character || 0)) { this.visualResumeHint = captureEpubVisualResume(this.book, this.blocks); }
    const paragraph = this.reflowParagraph; const character = this.reflowCharacter;
    this.cancelProgressSeek();
    const layout = ++this.layoutGeneration; this.cache.clear(); this.partialEntries?.clear(); this.partialShown = false; this.queuedForwardPage = -1; this.countedChapters = 0; this.countFailed = false; this.counts = this.book.chapters.map(() => 0); this.wholeTotal = 0;
    this.countKey = key; this.layoutStarting = true; this.loading = true; const navigation = this.generation;
    try {
      let saved = '[]'; try { saved = await Library.setting(key, '[]'); } catch (_) {}
      if (layout !== this.layoutGeneration || navigation !== this.generation || this.readerDisposed || this.exitingReaderRoute) { return; }
      this.counts = restorePageCounts(saved, this.book.chapters.length); this.countSavedAt = 0; this.countSnapshot = JSON.stringify(this.counts);
      // The normalized restored vector has already been snapshotted; seed
      // its exact layout/vector/revision so the first hide/dispose never
      // serializes thousands of unchanged chapter counts a second time.
      // Actual mutations and new layouts still change the marker.
      this.countPersistedKey=key;this.countPersistedVector=this.counts;this.countPersistedRevision=this.countsRevision;
      console.info('JYPERF pagination-restored known=' + this.counts.filter((count: number) => count > 0).length + ' chapters=' + this.counts.length);
      await this.open(this.book.chapter, paragraph, character, false, true);
      if (layout === this.layoutGeneration) { this.countAll(layout); }
    } finally { if (layout === this.layoutGeneration) { this.layoutStarting = false; } }
  }
  private resize(width: number, height: number): void {
    if (this.readerDisposed || this.exitingReaderRoute) { return; }
    // Controls are a temporary overlay on top of the same reading page. They
    // never reserve space, resize the viewport or repaginate the book: showing
    // or hiding the toolbar must leave every visible paragraph exactly in place.
    if (width <= this.horizontalMargin * 2 + 1 || height <= this.verticalMargin * 2 + 2) { return; }
    const firstViewport = !this.bodyHeight;
    const w = Math.max(1, width - this.horizontalMargin * 2);
    const h = Math.max(1, height - this.verticalMargin * 2);
    if (this.deferStatusGeometry(w)) { return; }
    const stableHeight = this.readerStableContentHeight();
    if (typeof stableHeight === 'number') {
      const expected = stableHeight - READER_HEADER_BASE_HEIGHT - this.headerMargin - READER_FOOTER_BASE_HEIGHT - this.footerMargin;
      // The reading frame has a fixed native-height budget. A leftover
      // keyboard/sheet-only area event cannot resize that measured page.
      if (expected > 0 && Math.abs(height - expected) > 2) { return; }
    }
    if (Math.abs(w - this.bodyWidth) < 1 && Math.abs(h - this.bodyHeight) < 1) { return; }
    // Only a genuine width/orientation change can require remeasuring the
    // physical top inset. Ordinary toolbar/status visibility never does.
    if (this.bodyWidth > 0 && Math.abs(w - this.bodyWidth) >= 1 && this.readerStatusInset > 0) { this.statusInsetNeedsRefresh = true; }
    this.bodyWidth = w; this.bodyHeight = h;
    // Geometry changes now, not when the debounce timer fires. Invalidate
    // older asynchronous measurements immediately so they cannot store a
    // new viewport under the old layout key.
    if (this.prepared) { this.layoutGeneration++; this.cache?.clear(); this.partialEntries?.clear(); this.partialShown = false; this.queuedForwardPage = -1; this.countKey = ''; this.layoutStarting = false; this.loading = true; }
    if (this.resizeTimer >= 0) { clearTimeout(this.resizeTimer); }
    if (firstViewport && this.prepared) { this.resizeTimer = -1; this.repaginate(); }
    else { this.resizeTimer = setTimeout(() => { this.resizeTimer = -1; if (this.prepared && !this.readerDisposed && !this.exitingReaderRoute) { this.repaginate(); } }, 60); }
  }
  private changeMargin(horizontal: boolean, delta: number): void {
    if (horizontal) { const value = Math.max(8, Math.min(64, this.horizontalMargin + delta)); this.bodyWidth += (this.horizontalMargin - value) * 2; this.horizontalMargin = value; }
    else { const value = Math.max(0, Math.min(60, this.verticalMargin + delta)); this.bodyHeight += (this.verticalMargin - value) * 2; this.verticalMargin = value; }
    this.repaginate();
  }
  private changeEdgeMargin(header: boolean, delta: number): void {
    const previous = header ? this.headerMargin : this.footerMargin; const value = Math.max(0, Math.min(60, previous + delta));
    this.bodyHeight += previous - value; if (header) { this.headerMargin = value; } else { this.footerMargin = value; }
    this.repaginate();
  }
  private toggleTraditional(): void {
    this.traditional = !this.traditional;
    Library.style.traditional = this.traditional;
    this.repaginate();
  }
  private pageGap(gap: number): number { return this.paragraphSpacing + Math.max(0, gap); }
  private blockHeight(block: PageBlock, gap: number): number { return block.height + Math.max(0, block.lineCount - 1) * Math.max(0, gap); }
  private activeFontAvailable(family: string): boolean {
    return !family || this.fontOptions.some((option: ReaderFontOption) => option.family === family && option.installed !== false && option.registered !== false);
  }
  private renderFontFamily(): string { return SystemFontCatalog.renderFamily(this.activeFontAvailable(this.fontFamily) ? this.fontFamily : ''); }
  private blockFontSize(block: PageBlock): number {
    return block.rich ? epubRichFontSize(this.pageFontSize, block.richFontScale) : (block.heading ? Math.round(this.pageFontSize * 1.45) : this.pageFontSize);
  }
  private blockLineHeight(block: PageBlock): number {
    let size = this.blockFontSize(block);
    if (block.rich) {
      for (const run of block.runs) {
        if (run.end <= block.start || run.start >= block.end) { continue; }
        if (run.fontScale > 0) { size = Math.max(size, epubRichFontSize(this.pageFontSize, run.fontScale)); }
      }
    }
    return size + this.lineSpacing;
  }
  private blockFontWeight(block: PageBlock): FontWeight {
    if (block.rich) { return block.richBold ? FontWeight.Bold : FontWeight.Normal; }
    return block.heading ? FontWeight.Medium : FontWeight.Normal;
  }
  private blockTextColor(block: PageBlock): string {
    const ink = block.rich && block.richColor ? block.richColor : this.bodyFg();
    return this.themeKey === 'night' && block.rich ? ensureThemeContrast(ink, this.bg(), 4.5) : ink;
  }
  private blockTextIndent(block: PageBlock): number {
    if (!block.indent) { return 0; }
    if (block.rich) { return block.richIndentEm >= 0 ? block.richIndentEm * this.blockFontSize(block) : (this.pageFontSize + this.letterSpacing) * 2; }
    return (this.pageFontSize + this.letterSpacing) * 2;
  }
  private blockTextAlign(block: PageBlock): TextAlign {
    if (block.rich) {
      if (block.richAlign === 'center') { return TextAlign.Center; }
      if (block.richAlign === 'right' || block.richAlign === 'end') { return TextAlign.End; }
      if (block.richAlign === 'left' || block.richAlign === 'start') { return TextAlign.Start; }
      if (block.richAlign === 'justify') { return TextAlign.JUSTIFY; }
    }
    return block.heading ? TextAlign.Start : TextAlign.JUSTIFY;
  }
  private richSpans(block: PageBlock): EpubPaintSpan[] {
    const view = new EpubRichPageBlock();
    view.text = block.text; view.start = block.start; view.end = block.end;
    view.color = block.richColor; view.fontScale = block.richFontScale; view.bold = block.richBold; view.italic = block.richItalic;
    view.underline = block.richUnderline; view.strike = block.richStrike;
    const active = this.highlight(block);
    const spans = buildEpubRichSpans(view, this.richRunViews(block.runs), this.pageFontSize, block.richColor || this.bodyFg(),
      active ? this.highlightBegin(block) : -1, active ? this.highlightEnd(block) : -1,
      this.highlightInk(), speechHighlightBackground(this.highlightColor));
    // EPUB/MOBI/AZW3 may explicitly specify black text. Preserve source style
    // and highlight geometry, but blend low-contrast ink to a readable value
    // on the selected night page or the span's explicit background.
    if (this.themeKey === 'night') {
      for (const span of spans) {
        if (!span.highlight) { span.color = ensureThemeContrast(span.color, span.background || this.bg(), 4.5); }
      }
    }
    return spans;
  }
  private fontLabel(): string {
    const family = this.activeFontAvailable(this.fontFamily) ? this.fontFamily : '';
    return family ? SystemFontCatalog.labelFor(family, this.fontOptions) : appUiText('系统字体', this.appUiLanguage);
  }
  private fontOptionLabel(option: ReaderFontOption): string { return readerFontDisplayLabel(option.key, option.label, (label: string): string => appUiText(label, this.appUiLanguage)); }
  private fontOptionDetail(option: ReaderFontOption): string { return readerFontDisplayDetail(option.key, option.detail, (label: string): string => appUiText(label, this.appUiLanguage)); }
  private isFontOptionSelected(option: ReaderFontOption): boolean {
    return option.family === (this.activeFontAvailable(this.fontFamily) ? this.fontFamily : '');
  }
  private fontPreviewFamily(option: ReaderFontOption): string { return SystemFontCatalog.renderFamily(option.installed === false || option.registered === false ? '' : option.family); }
  private hasStaticFontPreview(key: string): boolean {
    return ['neo-zhisong', 'neo-xihei', 'wenkai', 'zhuque-fangsong', 'zhenkai'].includes(key);
  }
  private staticFontPreview(key: string): Resource {
    const dark = this.tv().dark;
    if (key === 'neo-zhisong') { return dark ? $r('app.media.reader_font_preview_neo_zhisong_light') : $r('app.media.reader_font_preview_neo_zhisong'); }
    if (key === 'neo-xihei') { return dark ? $r('app.media.reader_font_preview_neo_xihei_light') : $r('app.media.reader_font_preview_neo_xihei'); }
    if (key === 'wenkai') { return dark ? $r('app.media.reader_font_preview_wenkai_light') : $r('app.media.reader_font_preview_wenkai'); }
    if (key === 'zhuque-fangsong') { return dark ? $r('app.media.reader_font_preview_zhuque_fangsong_light') : $r('app.media.reader_font_preview_zhuque_fangsong'); }
    return dark ? $r('app.media.reader_font_preview_zhenkai_light') : $r('app.media.reader_font_preview_zhenkai');
  }

  private styleButtonWidth(): number { return readerStyleButtonWidth(this.stylePanelWidth); }
  private primaryStyleActionWidth(): number { return readerPrimaryStyleColumns(this.stylePanelWidth, READER_OVERLAY_TOUCH).actionWidth; }
  private primaryStyleRightGap(): number { return readerPrimaryStyleColumns(this.stylePanelWidth, READER_OVERLAY_TOUCH).rightGap; }
  private primaryStyleLeftPitch(): number { return readerPrimaryStyleColumns(this.stylePanelWidth, READER_OVERLAY_TOUCH).leftPitch; }
  private primaryStyleRightWidth(): number { return 2 * this.primaryStyleLeftPitch(); }
  private primaryStyleActionTextSize(): number { return this.styleActionTextSize(); }
  private styleFieldTextSize(): number { return readerStyleFieldTextSize(this.stylePanelWidth); }
  private styleActionTextSize(): number { return readerStyleActionTextSize(this.styleButtonWidth()); }
  /** N147: narrow floating card (320vp screen → 260vp content) trims the label column so three presets / four chips still fit beside the custom button. */
  private styleRowLabelWidth(): number { return readerStyleSwatchLabelWidth(this.stylePanelWidth); }
  private context(): common.UIAbilityContext { return this.getUIContext().getHostContext() as common.UIAbilityContext; }
  private headerTitle(): string { return this.page === 0 ? this.displayText(this.book.title) : this.displayText(this.book.chapters[this.book.chapter]?.title || ''); }
  private async chooseFont(family: string): Promise<void> {
    if (!SystemFontCatalog.supports(family, this.fontOptions)) { this.toast(appUiText('该字体当前不可用', this.appUiLanguage)); return; }
    const request = ++this.fontChoiceGeneration;
    if (family === this.fontFamily && this.activeFontAvailable(family)) { this.styleSection = 0; return; }
    try {
      const selected = await ReaderFontStore.restoreSelected(this.getUIContext().getFont(), this.context().filesDir, family);
      if (this.readerDisposed || request !== this.fontChoiceGeneration) { return; }
      const ready = selected.find((option: ReaderFontOption) => option.family === family && option.installed !== false && option.registered !== false);
      if (!ready) { this.toast(appUiText('字体启用失败，仍使用原字体', this.appUiLanguage)); return; }
      this.fontOptions = this.fontOptions.map((option: ReaderFontOption) => option.family === family ? ready : option);
      this.fontFamily = family; this.styleSection = 0;
      await this.repaginate();
    } catch (_) { if (!this.readerDisposed && request === this.fontChoiceGeneration) { this.toast(appUiText('字体启用失败，仍使用原字体', this.appUiLanguage)); } }
  }
  private removeBackgroundFile(stored: string): void {
    const path: string = readerBackgroundAbsolutePath(this.context().filesDir, stored);
    if (!path) { return; }
    try { fs.unlinkSync(path); } catch (_) { /* the photo may already be gone */ }
  }
  private clearImageBackground(): boolean {
    const hadImage: boolean = this.backgroundImageFile.length > 0;
    const previous: string = this.backgroundImageFile;
    this.backgroundImageFile = '';
    Library.style.backgroundImage = '';
    if (previous) { this.removeBackgroundFile(previous); }
    return hadImage;
  }
  // N131: the preference is only a validated relative filename. A missing or
  // tampered file degrades to the underlying colour theme without trapping the
  // reader on a blank backdrop.
  private restoreImageBackground(): void {
    const stored: string = (Library.style.backgroundImage || '').trim();
    const relative: string = readerBackgroundStoredPath(stored);
    const path: string = readerBackgroundAbsolutePath(this.context().filesDir, stored);
    let exists: boolean = false;
    if (relative && path) {
      try { exists = fs.accessSync(path); } catch (_) { exists = false; }
    }
    if (exists) {
      this.backgroundImageFile = stored;
      Library.style.backgroundImage = stored;
      return;
    }
    this.backgroundImageFile = '';
    if (Library.style.backgroundImage) {
      Library.style.backgroundImage = '';
      Library.styleSave().catch(() => {});
    }
  }
  private async importBackgroundImage(): Promise<void> {
    if (this.backgroundImporting) { return; }
    this.backgroundImporting = true;
    let srcFd: number = -1;
    let destFd: number = -1;
    let stored: string = '';
    let committed: boolean = false;
    try {
      const options = new picker.DocumentSelectOptions();
      options.maxSelectNumber = 1;
      options.fileSuffixFilters = ['图片 (.jpg,.jpeg,.png,.webp,.bmp,.gif)|.jpg,.jpeg,.png,.webp,.bmp,.gif'];
      const uris: string[] = await new picker.DocumentViewPicker(this.context()).select(options);
      if (!uris.length) { return; }
      const source: string = uris[0];
      srcFd = fs.openSync(source, fs.OpenMode.READ_ONLY).fd;
      const size: number = fs.statSync(srcFd).size;
      if (size <= 0 || size > READER_IMAGE_MAX_BYTES) {
        this.toast(appUiText('图片超过 25 MB 或内容为空，请重新选择', this.appUiLanguage));
        return;
      }
      const dir: string = this.context().filesDir + '/' + READER_IMAGE_DIRECTORY;
      try { if (!fs.accessSync(dir)) { fs.mkdirSync(dir, true); } } catch (_) {
        try { fs.mkdirSync(dir, true); } catch (_) { /* openSync below reports the real failure */ }
      }
      stored = readerBackgroundFileName(Date.now(), source);
      const destPath: string = dir + '/' + stored;
      destFd = fs.openSync(destPath, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC).fd;
      fs.copyFileSync(srcFd, destFd);
      try { fs.closeSync(destFd); } catch (_) { /* closed below if still open */ }
      destFd = -1;
      try { fs.closeSync(srcFd); } catch (_) { /* closed in finally if still open */ }
      srcFd = -1;
      const copied: number = fs.statSync(destPath).size;
      if (copied !== size) { throw new Error('copied size mismatch'); }
      const previous: string = this.backgroundImageFile;
      const previousStyle: string = Library.style.backgroundImage;
      Library.style.backgroundImage = stored;
      try { await Library.styleSave(); } catch (_) {
        Library.style.backgroundImage = previousStyle;
        throw new Error('background preference save failed');
      }
      this.backgroundImageFile = stored;
      committed = true;
      this.requestReaderAppearance('light');
      if (previous && previous !== stored) { this.removeBackgroundFile(previous); }
      this.styleSection = 0;
      this.closeReaderPrimaryPanel();
      this.toast(appUiText('已应用图片背景', this.appUiLanguage));
    } catch (_) {
      if (stored && !committed) { this.removeBackgroundFile(stored); }
      this.toast(appUiText('图片背景导入失败，请重试', this.appUiLanguage));
    } finally {
      if (destFd >= 0) { try { fs.closeSync(destFd); } catch (_) { /* already closed */ } }
      if (srcFd >= 0) { try { fs.closeSync(srcFd); } catch (_) { /* already closed */ } }
      this.backgroundImporting = false;
    }
  }
  private async downloadReaderFont(option: ReaderFontOption): Promise<void> {
    if (!option.downloadable || option.installed !== false || this.fontDownloadKey || this.fontImporting) { return; }
    this.fontDownloadKey = option.key;
    try {
      const result = await ReaderFontStore.downloadFont(this.getUIContext().getFont(), option.key, this.context().filesDir);
      if (!result.ok) { if (this.pageVisible) { this.toast(result.message); } return; }
      // Installation alone never changes the actual face in this page.
      // A deliberate picker selection activates the downloaded alias.
      this.fontOptions = this.fontOptions.map((value: ReaderFontOption) => value.key === option.key ? result.option : value);
      if (this.pageVisible) { this.toast(appUiText('字体已下载，点击使用', this.appUiLanguage)); }
    } finally { this.fontDownloadKey = ''; }
  }

  private async removeReaderFont(option: ReaderFontOption): Promise<void> {
    if (!option.downloadable || option.installed === false || this.fontDownloadKey) { return; }
    try {
      const confirm = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(), title: appUiText('移除{label}？', this.appUiLanguage).replace('{label}', option.label),
        message: appUiText('仅移除下载的字体文件，可随时重新下载。书籍和阅读记录不会删除。', this.appUiLanguage),
        buttons: [{ text: appUiText('取消', this.appUiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('移除', this.appUiLanguage), color: $r('app.color.app_dialog_danger') }] });
      if (confirm.index !== 1 || this.fontDownloadKey) { return; }
      this.fontChoiceGeneration++;
      if (!ReaderFontStore.removeDownloaded(option.key, this.context().filesDir)) { this.toast(appUiText('字体移除失败，请重试', this.appUiLanguage)); return; }
      const catalog = await SystemFontCatalog.available();
      const unavailable = catalog.find((value: ReaderFontOption) => value.key === option.key);
      if (unavailable) {
        this.fontOptions = this.fontOptions.map((value: ReaderFontOption) => value.key === option.key ? unavailable : value);
      }
      if (this.fontFamily === option.family) {
        this.fontFamily = ''; Library.style.fontFamily = '';
        if (this.pageVisible && this.prepared) { await this.repaginate(); }
        else { await Library.styleSave(); this.fontNeedsRepaginate = true; }
      }
      if (this.pageVisible) { this.toast(appUiText('字体已移除', this.appUiLanguage)); }
    } catch (_) { if (this.pageVisible) { this.toast(appUiText('字体移除未完成', this.appUiLanguage)); } }
  }

  private async importFont(): Promise<void> {
    if (this.fontImporting || this.fontDownloadKey) { return; }
    this.fontImporting = true; this.fontChoiceGeneration++;
    try {
      const options = new picker.DocumentSelectOptions();
      options.maxSelectNumber = 1;
      options.fileSuffixFilters = ['字体|.ttf,.otf'];
      const uris = await new picker.DocumentViewPicker(this.context()).select(options);
      if (!uris || !uris.length) { return; }
      const result = await ReaderFontStore.importFont(this.getUIContext().getFont(), uris[0], this.context().filesDir);
      if (!result.ok) { this.toast(result.message); return; }
      this.fontOptions = this.fontOptions.concat([result.option]);
      this.fontFamily = result.option.family;
      this.styleSection = 0;
      this.toast(appUiText('已导入字体「', this.appUiLanguage) + result.option.label + '」');
      await this.repaginate();
    } catch (_) {
      this.toast(appUiText('字体导入失败，请重试', this.appUiLanguage));
    } finally {
      this.fontImporting = false;
    }
  }
  private displayText(value: string): string {
    return this.traditional ? ChineseText.display(value) : value;
  }
  private currentTocEntries(): EpubTocEntry[] {
    if (this.book.toc && this.book.toc.length) { return this.book.toc; }
    return flatTocEntries(this.book.chapters.map((chapter: Chapter): string => chapter.title));
  }
  private sameTocRows(left: EpubTocEntry[], right: EpubTocEntry[]): boolean {
    if (left.length !== right.length) { return false; }
    for (let index = 0; index < left.length; index++) {
      if (left[index] !== right[index]) { return false; }
    }
    return true;
  }
  private refreshToc(): void {
    if (this.tocDirty) {
      this.tocEntries = this.currentTocEntries();
      this.tocDirty = false;
    }
    const rows: EpubTocEntry[] = visibleEpubToc(this.tocEntries, this.tocCollapsed);
    if (!this.sameTocRows(this.tocVisible, rows)) {
      this.tocVisible = rows;
      this.tocSource.replace(rows);
    }
  }
  private tocGroupExpanded(id: string): boolean { return this.tocCollapsed.indexOf(id) < 0; }
  private toggleTocGroup(id: string): void {
    this.getUIContext().animateTo({ duration: SETTINGS_ACCORDION_MS, curve: Curve.EaseOut }, () => {
      this.tocCollapsed = toggleCollapsedToc(this.tocCollapsed, id);
      this.refreshToc();
    });
    const bookId = this.book.id; const parser = this.book.parserVersion; const tocVersion = this.book.tocVersion;
    const token = ++this.tocPersistGeneration;
    ReadingDataTocV3.save(bookId,parser,tocVersion,serializeCollapsedToc(this.tocCollapsed)).catch(async (): Promise<void> => {
      if (this.readerDisposed || token !== this.tocPersistGeneration || this.book.id !== bookId || this.book.parserVersion !== parser || this.book.tocVersion !== tocVersion) { return; }
      try {
        const raw = await Library.setting('tocCollapsed:' + bookId,'');
        const legacy = decodeCollapsedToc(raw,this.currentTocEntries());
        const restored = await ReadingDataTocV3.load(bookId,parser,tocVersion,legacy);
        if (this.readerDisposed || token !== this.tocPersistGeneration || this.book.id !== bookId || this.book.parserVersion !== parser || this.book.tocVersion !== tocVersion) { return; }
        this.tocCollapsed = restored; this.refreshToc();
      } catch (_) {}
      if (!this.readerDisposed && token === this.tocPersistGeneration && this.book.id === bookId) { this.toast(this.selectionT('目录折叠状态未保存，请重试')); }
    });
  }
  private directoryRowIds(tab: number): string[] {
    if (tab === 0) { return this.tocVisible.map((entry: EpubTocEntry): string => entry.id); }
    if (tab === 1) { return this.marks.map((mark: Mark): string => mark.id); }
    return this.notes.map((note: Note): string => note.id);
  }
  private directoryRowId(tab: number, index: number): string {
    if (tab === 0) { return this.tocVisible[index]?.id || ''; }
    if (tab === 1) { return this.marks[index]?.id || ''; }
    return this.notes[index]?.id || '';
  }
  private savedDirectoryIndex(tab: number, fallback: number): number {
    const saved = this.directoryPositions[tab];
    return saved.bookId === this.book.id ? directoryPositionIndex(saved, this.directoryRowIds(tab), fallback) : fallback;
  }
  private directoryListAppeared(tab: number): void {
    this.directoryVisibleIndices[tab] = tab === 0 ? this.tocInitialIndex() : this.savedDirectoryIndex(tab, 0);
    const saved = this.directoryPositions[tab];
    this.directoryRestorePending[tab] = saved.bookId === this.book.id && saved.index >= 0;
  }
  private restoreDirectoryPosition(tab: number): void {
    if (!this.drawer || !this.directoryRestorePending[tab]) { return; }
    const ids = this.directoryRowIds(tab);
    if (!ids.length) { return; }
    const saved = this.directoryPositions[tab];
    const index = directoryPositionIndex(saved, ids, 0);
    this.directoryRestorePending[tab] = false;
    try {
      // START plus the partially hidden row offset preserves the exact list viewport.
      this.directoryScrollers[tab].scrollToIndex(index, false, ScrollAlign.START,
        { extraOffset: LengthMetrics.vp(ids[index] === saved.rowId ? saved.offset : 0) });
    } catch (_) { this.directoryRestorePending[tab] = true; }
  }
  private directoryScrollIndex(tab: number, index: number): void {
    if (index < 0) { return; }
    this.directoryVisibleIndices[tab] = index;
    if (this.directoryRestorePending[tab]) { this.restoreDirectoryPosition(tab); return; }
    this.captureDirectoryPosition(tab);
  }
  private captureDirectoryPosition(tab: number): void {
    // Preloaded/inactive swiper pages must not overwrite their saved locations.
    if (!this.drawer || this.drawerTab !== tab || this.directoryRestorePending[tab]) { return; }
    const index = this.directoryVisibleIndices[tab];
    if (index < 0) { return; }
    const rowId = this.directoryRowId(tab, index);
    if (!rowId) { return; }
    try {
      const rect = this.directoryScrollers[tab].getItemRect(index);
      if (!Number.isFinite(rect.y) || rect.height <= 0) { return; }
      const saved = new DirectoryScrollPosition();
      saved.bookId = this.book.id; saved.rowId = rowId; saved.index = index;
      saved.offset = Math.max(0, Math.min(rect.height, -rect.y));
      this.directoryPositions[tab] = saved;
    } catch (_) {}
  }
  private async confirmDirectoryDelete(label: string): Promise<boolean> {
    try {
      // Match ReadingRecords.deleteAnnotation's native prompt, including the
      // same text, button ordering and themed resource colors for one list item.
      const result = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText(label === '书签' ? '删除书签？' : '删除笔记？', this.appUiLanguage),
        message: appUiText(label === '书签' ? '仅删除这条书签，不会更改阅读进度。' : '仅删除这条笔记，不会更改阅读进度。', this.appUiLanguage),
        buttons: [{ text: appUiText('取消', this.appUiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('删除', this.appUiLanguage), color: $r('app.color.app_dialog_danger') }]
      });
      return result.index === 1;
    } catch (_) { return false; }
  }
  private async deleteDirectoryEntry(id: string, note: boolean): Promise<void> {
    if (this.directoryDeleteBusy || this.bookmarkBusy) { return; }
    this.directoryDeleteBusy = true;
    const bookId = this.book.id;
    try {
      if (!await this.confirmDirectoryDelete(note ? '笔记' : '书签') || this.readerDisposed || bookId !== this.book.id) { return; }
      if (note) {
        if (!this.notes.some((item: Note): boolean => item.id === id)) { return; }
        await Library.deleteNote(id);
        const notes = await Library.notes(bookId);
        if (!this.readerDisposed && bookId === this.book.id) { this.publishNotes(notes); }
      } else {
        if (!this.marks.some((item: Mark): boolean => item.id === id)) { return; }
        await Library.deleteMark(id);
        const marks = await Library.marks(bookId);
        if (!this.readerDisposed && bookId === this.book.id) { this.publishMarks(marks); this.updateMarked(); }
      }
    } catch (_) { this.toast(appUiText('删除失败，请重试', this.appUiLanguage)); }
    finally { this.directoryDeleteBusy = false; }
  }
  private tocInitialIndex(): number {
    let at = -1;
    for (let index = 0; index < this.tocVisible.length; index++) {
      if (tocEntryContainsChapter(this.tocVisible[index], this.book.chapter)) { at = index; break; }
    }
    return this.savedDirectoryIndex(0, at >= 0 ? Math.max(0, at - 2) : 0);
  }
  private tocPageLabel(chapter: number): string {
    if (!this.wholeTotal || chapter < 0) { return String(chapter + 1); }
    const offset: number = chapter < this.tocPagePrefix.length ? this.tocPagePrefix[chapter] : this.wholeTotal;
    return String(offset + 1);
  }
  private backgroundPaused(index: number = -1, counting: boolean = false): boolean {
    const adjacent = index >= 0 && Math.abs(index - this.book.chapter) <= 1;
    // Real foreground work, reflow and hidden pages retain priority.
    // A visible directory is not a reason to suspend exact page counting:
    // count slices have their own cooperative delay in yieldChapter.
    const busy = !this.pageVisible || this.exitingReaderRoute || this.readerDisposed || this.progressSeekDragging ||
      this.loading || this.showStyle || this.showSearch || this.showNote || this.showReplace || this.replacementSheetFlow || this.hasSelection;
    return busy || (!counting && (this.drawer || this.showMore || this.showListening ||
      (!adjacent && Date.now() - this.lastInteraction < 700)));
  }
  private readerPrimaryPanel(): ReaderPrimaryPanel {
    if (this.drawer) { return 'directory'; }
    if (this.showStyle) { return 'style'; }
    if (this.showListening) { return 'listening'; }
    if (this.showMore) { return 'more'; } return 'none';
  }
  private readerPrimaryPanelActive(): boolean { return this.readerPrimaryPanel() !== 'none'; }
  private clearReaderPrimaryFlags(): void {
    if (this.showListening) { this.listeningPanelGeneration++; this.listeningColorOpen = false; this.listeningBackHandler = undefined; }
    this.drawer = false; this.showStyle = false; this.showListening = false; this.showMore = false;
  }
  private switchReaderPrimaryPanel(target: ReaderPrimaryPanel, tab: number = this.drawerTab): void {
    if (this.bookSettingsNavigationPending || this.moreHandoff.hasPending() || this.showSearch || this.showNote || this.showReplace || this.replacementSheetFlow) { return; }
    if (target === this.readerPrimaryPanel()) { this.closeReaderPrimaryPanel(); return; }
    this.getUIContext().animateTo({ duration: DIRECTORY_MENU_MS, curve: Curve.FastOutSlowIn }, (): void => {
      this.clearReaderPrimaryFlags();
      if (target === 'directory') { this.drawerTab = tab; this.drawer = true; }
      else if (target === 'style') { this.styleSection = 0; this.showStyle = true; }
      else if (target === 'listening') { this.showListening = true; }
      else if (target === 'more') { this.showMore = true; }
    });
    this.controls = false; this.applyWindowStyle();
    if (target === 'directory') {
      if (this.detailsReady[0] && tab === 0) { this.refreshToc(); } else { this.ensureReaderDetails(tab); }
    } else if (target === 'listening') { this.save(); this.loadListeningRecord().catch(() => {}); }
  }
  private closeReaderPrimaryPanel(restoreControls: boolean = true): void {
    if (!this.readerPrimaryPanelActive() || this.replacementSheetFlow || this.bookSettingsNavigationPending) { return; }
    // Set the return toolbar target before removing the panel; no intermediate hidden lower-card state.
    this.controls = restoreControls;
    this.getUIContext().animateTo({ duration: DIRECTORY_MENU_MS, curve: Curve.FastOutSlowIn }, (): void => {
      this.clearReaderPrimaryFlags();
    });
    this.applyWindowStyle();
  }
  private showDirectory(tab: number = this.drawerTab): void { this.switchReaderPrimaryPanel('directory', tab); }
  private closeDirectory(): void { this.captureDirectoryPosition(this.drawerTab); this.closeReaderPrimaryPanel(); }
  private refreshSelectionLanguage(): void {
    try {
      const preferred = i18n.System.getAppPreferredLanguage();
      this.selectionLanguage = normalizeUiLanguage(!preferred || preferred === 'default' ? i18n.System.getSystemLanguage() : preferred);
    } catch (_) { this.selectionLanguage = 'zh-Hans'; }
  }
  private selectionT(value: string): string { return localizeText(value, this.selectionLanguage); }
  private selectionBlockKey(block: PageBlock): string {
    return this.book.id + ':' + this.book.chapter + ':' + this.page + ':' + this.pageLayoutGeneration + ':' + this.selectionEpoch + ':' + block.paragraph + ':' + block.start;
  }
  private observeSelectionTouch(block: PageBlock, event: TouchEvent): void {
    const key: string = this.selectionBlockKey(block);
    if (event.touches.length > 1) { this.selectionIntent.cancel(); return; }
    if (event.type === TouchType.Cancel) { this.selectionIntent.cancel(Date.now()); return; }
    const point = event.changedTouches[0] || event.touches[0];
    if (!point) { this.selectionIntent.cancel(); return; }
    if (event.type === TouchType.Down) {
      this.selectionTouchWindowY = point.windowY;
      this.selectionIntent.down(key, point.id, point.windowX, point.windowY, Date.now());
    } else if (event.type === TouchType.Move) {
      this.selectionIntent.move(key, point.id, point.windowX, point.windowY);
    } else if (event.type === TouchType.Up) {
      if (this.selectionIntent.up(key, point.id, point.windowX, point.windowY, Date.now())) {
        // Native Text internally counts taps and may reuse the same selection
        // range without another change callback. Reset the actual controller.
        this.rejectNativeSelection(block, key);
      }
    }
  }
  private rejectNativeSelection(block: PageBlock, key: string): void {
    const controller = this.textController(block);
    const serial = ++this.selectionRejectSerial;
    this.selectionPendingRejects.set(key, serial);
    const current = (): boolean => this.pageVisible && !this.readerDisposed && key === this.selectionBlockKey(block) &&
      this.selectionPendingRejects.get(key) === serial && !this.selectionIntent.allowsMenu(key);
    const clear = (): void => {
      if (!current()) { return; }
      // MenuPolicy.HIDE by itself only hides a menu; the collapsed range
      // actually clears native highlight and both handles.
      try { controller.closeSelectionMenu(); } catch (_) {}
      try { controller.setTextSelection(0, 0, { menuPolicy: MenuPolicy.HIDE }); } catch (_) {}
    };
    const finish = (): void => {
      clear();
      if (this.selectionPendingRejects.get(key) === serial) { this.selectionPendingRejects.delete(key); }
    };
    // Native Text may finish constructing its double-tap overlay after
    // selection-change (or emit no duplicate event). Clear after the event
    // and once in the next native frame; generation gates protect new holds.
    Promise.resolve().then((): void => {
      if (!current()) { finish(); return; }
      clear();
      try { this.getUIContext().postFrameCallback(new ReaderSelectionCleanupFrame(finish)); }
      catch (_) { finish(); }
    });
  }
  private updateSelectionPlacement(block: PageBlock, start: number, end: number): void {
    const ui = this.getUIContext();
    const stableHeight = this.readerStableContentHeight();
    let viewport: number = typeof stableHeight === 'number' ? stableHeight : this.bodyHeight;
    let top: number = this.selectionTouchWindowY >= 0 ? this.selectionTouchWindowY - this.readerStatusInset - this.blockLineHeight(block) : viewport / 2;
    let bottom: number = top + this.blockLineHeight(block) * 2;
    try {
      const chrome = ui.getComponentUtils().getRectangleById('readerChromeSafeFrame');
      const chromeTop: number = ui.px2vp(chrome.windowOffset.y) + this.readerStatusInset;
      const height: number = ui.px2vp(chrome.size.height) - this.readerStatusInset - this.readerChromeBottomInset();
      if (height > 0) { viewport = height; }
      const row = ui.getComponentUtils().getRectangleById('paragraph_' + block.paragraph + '_' + block.start);
      const rowTop: number = ui.px2vp(row.windowOffset.y) - chromeTop;
      // Bounds of the actual native Text range, not estimated line wrapping.
      const manager = this.textController(block).getLayoutManager();
      const boxes = manager?.getRectsForRange({ start: start, end: end }, graphicsText.RectWidthStyle.TIGHT, graphicsText.RectHeightStyle.MAX);
      if (boxes && boxes.length > 0) {
        let first: number = Number.POSITIVE_INFINITY;
        let last: number = Number.NEGATIVE_INFINITY;
        for (const box of boxes) {
          first = Math.min(first, box.rect.top);
          last = Math.max(last, box.rect.bottom);
        }
        if (Number.isFinite(first) && Number.isFinite(last) && last > first) {
          top = rowTop + ui.px2vp(first); bottom = rowTop + ui.px2vp(last);
        } else { top = rowTop; bottom = rowTop + ui.px2vp(row.size.height); }
      } else { top = rowTop; bottom = rowTop + ui.px2vp(row.size.height); }
    } catch (_) { /* Unmounted range: use the original touch location only. */ }
    this.selectionPlacement = readerSelectionPlacement(viewport, top, bottom);
  }
  private selectionMenuAppeared(block: PageBlock): void {
    const key = this.selectionBlockKey(block);
    if (!this.hasSelection || !this.selectionIntent.allowsMenu(key)) { this.rejectNativeSelection(block, key); return; }
    this.selectionActive = true; this.controls = false;
    if (this.dictionaryTimer < 0 && this.selectionLookupInFlight !== this.selectionGeneration && !this.selectionCloudEntry && !this.selectionCloudApprovalTicket) { this.lookupSelection(); }
  }
  private selectionMenuDisappeared(block: PageBlock): void {
    if (this.activeTextController !== this.textController(block)) { return; }
    this.selectionActive = false;
    // Native handles may temporarily hide the menu while dragging. Cancel a
    // previous query; reopening starts a fresh stable selection interval.
    this.selectionGeneration++;
    if (this.dictionaryTimer >= 0) { clearTimeout(this.dictionaryTimer); this.dictionaryTimer = -1; }
    this.selectionCloudEntry = undefined; this.selectionCloudApprovalTicket = ''; this.selectionCloudOrigin = '';
    this.applyWindowStyle();
  }
  private selectText(block: PageBlock, start: number, end: number): void {
    if (!this.pageVisible || this.readerDisposed) { return; }
    const key = this.selectionBlockKey(block);
    const range = readerNativeSelectionRange(block.text, start, end);
    if (range.action === 'ignore') { return; }
    if (range.action === 'reject' || this.readerOverlayActive()) {
      if (this.selectionIntent.allowsMenu(key)) { this.clearSelection(); }
      this.rejectNativeSelection(block, key); return;
    }
    start = range.start; end = range.end;
    if (!this.selectionIntent.accept(key, Date.now())) { this.rejectNativeSelection(block, key); return; }
    if (this.hasSelection && this.selectionRangeKey === key && this.selectionRangeStart === start && this.selectionRangeEnd === end) {
      this.updateSelectionPlacement(block, start, end); return;
    }
    this.selectionRangeKey = key; this.selectionRangeStart = start; this.selectionRangeEnd = end;
    this.hasSelection = true;
    this.pauseBackground();
    this.selectedText = block.text.substring(start, end); this.selectedParagraph = block.paragraph;
    this.activeTextController = this.textController(block);
    this.selectedCharacter = this.currentEntry?.anchors[block.paragraph]?.[block.start + start] ?? block.start + start;
    this.refreshSelectionLanguage();
    this.updateSelectionPlacement(block, start, end);
    this.lookupSelection();
  }
  private lookupSelection(immediate: boolean = false, approvedTicket: string = ''): void {
    if (!this.pageVisible || !this.hasSelection || this.readerDisposed) { return; }
    this.selectionCloudEntry = undefined; this.selectionCloudApprovalTicket = ''; this.selectionCloudOrigin = '';
    this.selectionStatus = '正在云端查询…'; const token = ++this.selectionGeneration;
    const selected = this.selectedText;
    if (this.dictionaryTimer >= 0) { clearTimeout(this.dictionaryTimer); this.dictionaryTimer = -1; }
    if (selected.length > CLOUD_SELECTION_MAX) { this.selectionStatus = '云端查询最多支持320个字符。'; return; }
    if (!cloudSelectionInput(selected)) { this.selectionStatus = ''; return; }
    const active = (): boolean => token === this.selectionGeneration && this.pageVisible && this.hasSelection &&
      this.selectionActive && !this.readerDisposed && !this.readerOverlayActive();
    const language = this.selectionLanguage;
    this.dictionaryTimer = setTimeout(async (): Promise<void> => {
      if (token !== this.selectionGeneration) { return; }
      this.dictionaryTimer = -1;
      if (!active()) { return; }
      this.selectionLookupInFlight = token;
      try {
        const result = await CloudSelectionDictionary.lookup(selected, language, active, approvedTicket);
        if (!active()) { return; }
        if (result.status === 'success' && result.entry) {
          this.selectionCloudEntry = result.entry; this.selectionStatus = '';
        } else if (result.status === 'permission' && result.approvalTicket) {
          this.selectionCloudApprovalTicket = result.approvalTicket; this.selectionCloudOrigin = result.origin;
          this.selectionStatus = '启用后，选中文字将自动发送至当前已配置模型获取释义和翻译。';
        } else if (result.status === 'unconfigured') { this.selectionStatus = '请先配置并启用分析模型。'; }
        else if (result.status === 'tooLong') { this.selectionStatus = '云端查询最多支持320个字符。'; }
        else if (result.status === 'empty') { this.selectionStatus = ''; }
        else if (result.status === 'cancelled') { this.selectionStatus = '查询已取消，请重新选择文字。'; }
        else { this.selectionStatus = '云端查询暂不可用，请检查模型、登录与网络。'; }
      } catch (_) { if (active()) { this.selectionStatus = '云端查询暂不可用，请检查模型、登录与网络。'; } }
      finally { if (this.selectionLookupInFlight === token) { this.selectionLookupInFlight = -1; } }
    }, immediate ? 0 : CLOUD_SELECTION_DEBOUNCE_MS);
  }
  private clearSelection(): void {
    this.selectionIntent.reset();
    this.selectionTouchWindowY = -1;
    this.selectionRangeKey = ''; this.selectionRangeStart = -1; this.selectionRangeEnd = -1;
    this.selectionCloudEntry = undefined; this.selectionCloudApprovalTicket = ''; this.selectionCloudOrigin = '';
    this.selectionGeneration++;
    if (this.dictionaryTimer >= 0) { clearTimeout(this.dictionaryTimer); this.dictionaryTimer = -1; }
    this.activeTextController?.closeSelectionMenu();
    try { this.activeTextController?.setTextSelection(0, 0, { menuPolicy: MenuPolicy.HIDE }); } catch (_) { this.selectionEpoch++; }
    this.selectionActive = false; this.hasSelection = false;
    this.syncVolumeKeys();
  }
  private textController(block: PageBlock): TextController { const key = this.book.chapter + ':' + block.paragraph + ':' + block.start; let controller = this.textControllers.get(key); if (!controller) { controller = new TextController(); this.textControllers.set(key, controller); } return controller; }
  private async copySelection(): Promise<void> {
    const text = this.selectedText; const token = this.selectionGeneration;
    if (!text || !this.hasSelection || !this.pageVisible || this.readerDisposed) { return; }
    const active = (): boolean => token === this.selectionGeneration && this.hasSelection && this.pageVisible && !this.readerDisposed;
    try {
      await pasteboard.getSystemPasteboard().setData(pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, text));
      if (!active()) { return; }
      this.clearSelection(); this.toast(this.selectionT('已复制选中文字'));
    } catch (_) { if (active()) { this.toast(this.selectionT('操作失败，请重试')); } }
  }
  private async persistReplacements(next: ReplacementRule[]): Promise<void> {
    const id = this.book.id;
    // One native transaction owns the effective literals and mutation journal.
    // A rejected commit leaves the old UI list and local cache identity intact.
    const previousVersion = this.replacementVersion;
    await ReplacementStore.saveLocal(id,next);
    this.replacements = next; this.replacementSource.replace(next);
    // Persistence has succeeded; a later refresh failure is not a failed
    // save and must not roll the committed rules back in the visible list.
    try { await this.loadReplacements(); if (previousVersion !== this.replacementVersion) { await this.repaginate(); Speech.refreshReplacements(id); } }
    catch (_) { this.toast(appUiText('规则已保存，请稍后重试刷新', this.appUiLanguage)); }
  }
  private async deleteReplacement(index: number): Promise<void> {
    if (this.replacementSaving || index < 0 || index >= this.replacements.length) { return; }
    this.replacementSaving = true;
    try { await this.persistReplacements(this.replacements.filter((_: ReplacementRule, i: number) => i !== index)); }
    catch (e) { this.toast((e as Error).message); } finally { this.replacementSaving = false; }
  }
  private replacementSourceValue(): string { return this.creatingReplacement ? this.replacementSourceInput.trim() : this.selectedText; }
  private canApplyReplacement(): boolean { const source = this.replacementSourceValue(); return source.length > 0 && source.length <= 200 && this.replacementText.length <= 200 && !this.replacementSaving; }
  private beginNewReplacement(): void { if (this.replacementSaving) { return; } this.clearSelection(); this.creatingReplacement = true; this.replacementSourceInput = ''; this.replacementText = ''; }
  private async confirmDiscardEditorDraft(): Promise<boolean> {
    if (this.editorClosePrompt) { return false; } this.editorClosePrompt = true;
    try {
      const result = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(), title: appUiText('放弃未保存的内容？', this.appUiLanguage),
        message: appUiText('尚未保存的输入将不会保留。', this.appUiLanguage),
        buttons: [{ text: appUiText('继续编辑', this.appUiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('放弃', this.appUiLanguage), color: $r('app.color.app_dialog_danger') }] });
      return result.index === 1;
    } catch (_) { return false; } finally { this.editorClosePrompt = false; }
  }
  private async requestCloseNote(): Promise<boolean> {
    if (!this.showNote) { return true; }
    if (this.noteSaving || this.editorClosePrompt) { return false; }
    if (this.noteText.trim() && !await this.confirmDiscardEditorDraft()) { return false; }
    if (this.noteSaving || !this.showNote) { return false; }
    this.noteText = ''; this.showNote = false; return true;
  }
  private async requestCloseReplacement(backToList: boolean = false): Promise<boolean> {
    if (!this.showReplace) { return true; }
    if (this.replacementSaving || this.editorClosePrompt) { return false; }
    const edited = (!this.manageReplacements || this.creatingReplacement) &&
      (this.replacementSourceInput.trim().length > 0 || this.replacementText.length > 0);
    if (edited && !await this.confirmDiscardEditorDraft()) { return false; }
    if (this.replacementSaving || !this.showReplace) { return false; }
    if (backToList && this.manageReplacements && this.creatingReplacement) {
      this.creatingReplacement = false; this.replacementSourceInput = ''; this.replacementText = ''; return false;
    }
    this.closeReplacementSheet(); return true;
  }
  private closeReplacementSheet(): void {
    // The book-level rule list came from More; selection replacement did not.
    const returnToTools: boolean = this.manageReplacements;
    if (returnToTools && this.pageVisible && !this.readerDisposed) {
      // Restore the originating tools behind the departing native sheet.
      // replacementSheetFlow keeps body input and geometry frozen until the
      // real native onDisappear, so this does not alter reading position.
      this.controls = false; this.showMore = true;
    }
    this.showReplace = false; this.manageReplacements = false; this.creatingReplacement = false;
    this.replacementSourceInput = ''; this.replacementText = '';
    if (!returnToTools || this.selectionActive || this.hasSelection) { this.clearSelection(); }
    // A queued X/back click must not turn the text beneath a dismissing sheet.
    this.suppressTapUntil = Date.now() + 400;
  }
  private async applyReplacement(): Promise<void> {
    if (this.replacementSaving) { return; }
    const source = this.replacementSourceValue();
    if (!source || source.length > 200) { this.toast(appUiText('要替换的文字需为 1–200 字', this.appUiLanguage)); return; }
    if (this.replacementText.length > 200) { this.toast(appUiText('替换文字不能超过 200 字', this.appUiLanguage)); return; }
    this.replacementSaving = true;
    try {
      const rule = manualReplacement(source, this.replacementText);
      const next = this.replacements.filter((item: ReplacementRule) => item.from !== rule.from).concat(rule).slice(-100);
      await this.persistReplacements(next);
      if (this.creatingReplacement) {
        this.creatingReplacement = false; this.replacementSourceInput = ''; this.replacementText = '';
        this.manageReplacements = true; this.toast(appUiText('已新建本书文字替换规则', this.appUiLanguage));
      } else { this.closeReplacementSheet(); this.toast(appUiText('已应用本书文字替换', this.appUiLanguage)); }
    } catch (e) { this.toast((e as Error).message); }
    finally { this.replacementSaving = false; }
  }
  private cancelSearch(): void {
    this.searchGeneration++;
    if (this.searchDebounceTimer >= 0) { clearTimeout(this.searchDebounceTimer); this.searchDebounceTimer = -1; }
    if (this.searchRequest) { this.searchRequest.cancel(); this.searchRequest = undefined; }
    if (this.searchRunning) { this.searchRunning = false; this.searchStatus = '已停止，保留 ' + this.searchCount + ' 条结果'; }
  }
  private beginReplacementSheetFlow(toolbar: boolean): void {
    this.replacementSheetFlow = true; this.replacementToolbarFlow = toolbar;
    this.beginSearchGeometryHold(); this.pauseBackground(); this.cancelProgressSeek();
  }
  private finishReplacementSheetFlow(): void {
    if (this.showReplace) { return; }
    this.replacementSheetFlow = false; this.replacementToolbarFlow = false;
    this.suppressTapUntil = Date.now() + 400;
    this.scheduleSearchGeometryRelease(this.searchGeometryToken); this.applyWindowStyle(); this.syncVolumeKeys();
  }
  // One hold for native editable sheets: search, replacements and notes.
  private beginSearchGeometryHold(nativeSearchResize: boolean = false): void {
    this.searchGeometryToken++;
    if (this.searchGeometryTimer >= 0) { clearTimeout(this.searchGeometryTimer); this.searchGeometryTimer = -1; }
    if (this.searchGeometryHolding) {
      // A new editable modal may take ownership before the old keyboard tail
      // settles. Retain the original saved mode and transfer only avoidance.
      if (this.searchNativeKeyboardResize !== nativeSearchResize) {
        this.applySearchKeyboardMode(nativeSearchResize);
      }
      return;
    }
    // Freeze the actual pre-search frame, not merely pagination dimensions.
    // With no cached native safe-area inset the old percentage fallback could
    // still render a compressed body/footer even while the layout key stayed.
    const full = this.readerStableContentHeight();
    if (typeof full === 'number') { this.searchHeldContentHeight = full; }
    else if (this.bodyHeight > 0) {
      this.searchHeldContentHeight = this.bodyHeight + this.verticalMargin * 2 +
        READER_HEADER_BASE_HEIGHT + this.headerMargin + READER_FOOTER_BASE_HEIGHT + this.footerMargin;
    }
    if (this.bodyWidth > 0) { this.searchHeldContentWidth = this.bodyWidth + this.horizontalMargin * 2; }
    this.searchGeometryHolding = true;
    // Native search resizes only the flexible overlay; the reading paper/body
    // is fixed. Native note/replacement sheets retain their own avoidance.
    try { this.searchPreviousKeyboardMode = this.getUIContext().getKeyboardAvoidMode(); } catch (_) {}
    this.applySearchKeyboardMode(nativeSearchResize);
  }
  private applySearchKeyboardMode(nativeSearchResize: boolean): void {
    try {
      this.getUIContext().setKeyboardAvoidMode(nativeSearchResize ? PageKeyboardAvoidMode.RESIZE : PageKeyboardAvoidMode.NONE);
      this.searchNativeKeyboardResize = nativeSearchResize;
    } catch (_) {
      // A failed setter does not prove the current mode. Read it before
      // choosing the manual fallback, never subtract again in native RESIZE.
      try {
        const ui = this.getUIContext();
        this.searchNativeKeyboardResize = ui.getKeyboardAvoidMode() === PageKeyboardAvoidMode.RESIZE;
        if (nativeSearchResize && !this.searchNativeKeyboardResize) { ui.setKeyboardAvoidMode(PageKeyboardAvoidMode.NONE); }
      } catch (_) {}
    }
  }
  private cancelSearchGeometryHold(): void {
    this.searchGeometryToken++;
    if (this.searchGeometryTimer >= 0) { clearTimeout(this.searchGeometryTimer); this.searchGeometryTimer = -1; }
    this.searchGeometryHolding = false;
    this.searchNativeKeyboardResize = false;
    this.searchHeldContentHeight = 0; this.searchHeldContentWidth = 0;
    const previous = this.searchPreviousKeyboardMode;
    this.searchPreviousKeyboardMode = undefined;
    if (previous !== undefined) { try { this.getUIContext().setKeyboardAvoidMode(previous); } catch (_) {} }
  }
  private scheduleSearchGeometryRelease(token: number, attempt: number = 0, width: number = 0, height: number = 0): void {
    if (token !== this.searchGeometryToken || !this.searchGeometryHolding || this.showSearch || this.showReplace || this.showNote || this.replacementSheetFlow) { return; }
    if (this.searchGeometryTimer >= 0) { clearTimeout(this.searchGeometryTimer); }
    this.searchGeometryTimer = setTimeout((): void => {
      this.searchGeometryTimer = -1;
      this.releaseSearchGeometry(token, attempt, width, height);
    }, 160);
  }
  private async releaseSearchGeometry(token: number, attempt: number, width: number, height: number): Promise<void> {
    if (token !== this.searchGeometryToken || !this.searchGeometryHolding || this.showSearch || this.showReplace || this.showNote || this.replacementSheetFlow || !this.pageVisible || this.readerDisposed) { return; }
    let fresh: number[] = [];
    try { fresh = await WindowStyle.readerViewportSnapshot(); } catch (_) {}
    if (token !== this.searchGeometryToken || this.showSearch || this.showReplace || this.showNote || this.replacementSheetFlow || !this.pageVisible || this.readerDisposed) { return; }
    const valid = fresh.length === 3 && fresh[0] > 0 && fresh[1] > 0 && fresh.every((value: number): boolean => Number.isFinite(value)) && fresh[2] === 0;
    // Two post-dismiss, keyboard-free matching reads prevent the asynchronous
    // window/IME tail from becoming the persistent body measurement.
    if (!valid || fresh[0] !== width || fresh[1] !== height) {
      if (attempt < 20) { this.scheduleSearchGeometryRelease(token, attempt + 1, valid ? fresh[0] : 0, valid ? fresh[1] : 0); return; }
      // Native query failed repeatedly: restore input behavior, do not replay
      // any stale geometry; later native/area notifications may update normally.
      this.cancelSearchGeometryHold(); return;
    }
    const ui = this.getUIContext();
    const changed = Math.abs(ui.px2vp(fresh[0]) - this.readerNativeWindowWidth) >= 1 || Math.abs(ui.px2vp(fresh[1]) - this.readerNativeWindowHeight) >= 1;
    this.cancelSearchGeometryHold();
    this.updateReaderNativeViewport(fresh[0], fresh[1], 0);
    const insets=this.pendingReaderInsets;
    let insetChanged=false;
    if(insets&&insets.length===2){
      const oldTop=this.readerStatusInset,oldBottom=this.readerNavigationInset;
      if(insets[0]>0){this.readerStatusInset=ui.px2vp(insets[0]);this.readerStatusLayoutReady=true;}
      if(this.readerStatusInset>0&&insets[1]>=0){this.readerNavigationInset=ui.px2vp(insets[1]);}
      insetChanged=oldTop!==this.readerStatusInset||oldBottom!==this.readerNavigationInset;
      this.pendingReaderInsets=[];
    }
    if (this.readerOverlayActive()) { return; }
    this.cancelStatusGeometryHold();
    if (!changed && !insetChanged) { return; }
    const settledToken = this.searchGeometryToken;
    setTimeout((): void => {
      if (settledToken !== this.searchGeometryToken || this.searchGeometryHolding || this.readerOverlayActive() || !this.pageVisible || this.readerDisposed) { return; }
      // A genuine resize may have already emitted onAreaChange while held.
      // Sample the live component in px and convert, never replay a stored area.
      try {
        const ui = this.getUIContext();
        const dimensions = ui.getComponentUtils().getRectangleById('readerTapSurface').size;
        this.resize(ui.px2vp(dimensions.width), ui.px2vp(dimensions.height));
      } catch (_) {}
    }, 48);
  }
  private openSearch(): void {
    this.beginSearchGeometryHold(true);
    this.showSearch = true;
    this.closeReaderPrimaryPanel(false); this.controls = false;
    this.queueSearch();
    this.loadSearchSuggestions().catch(() => {});
  }
  private readerSearchBack(): void {
    // If the framework forwards Back while the native keyboard is visible,
    // dismiss only the IME; retain results and let native RESIZE expand them.
    if (this.readerKeyboardInset > 0) {
      try { this.searchInputController.stopEditing(); } catch (_) {}
      return;
    }
    this.closeSearch();
  }
  private closeSearch(): void {
    if (this.searchFocusTimer >= 0) { clearTimeout(this.searchFocusTimer); this.searchFocusTimer = -1; }
    // Restore from the logical closed state before the IME dismissal tail.
    this.showSearch = false;
    try { this.searchInputController.stopEditing(); } catch (_) {}
    if (this.searchRunning) { this.cancelSearch(); }
    this.applyWindowStyle();
  }
  private onSearchVisibilityChanged(): void {
    this.pauseBackground();
    if (this.showSearch && (!this.searchGeometryHolding || this.searchGeometryTimer >= 0)) { this.beginSearchGeometryHold(true); }
    if (!this.showSearch && this.searchGeometryHolding) { this.scheduleSearchGeometryRelease(this.searchGeometryToken); }
    if (!this.showSearch) {
      if (this.searchFocusTimer >= 0) { clearTimeout(this.searchFocusTimer); this.searchFocusTimer = -1; }
      if (this.searchRunning) { this.cancelSearch(); }
    }
    // Repaint the current logical overlay state on any visibility change.
    this.applyWindowStyle();
  }
  private onSearchDisappeared(): void {
    // Reapply only the current state after the inline transition; a reopened
    // search or another overlay retains its own scrim.
    if (!this.showSearch && this.searchRunning) { this.cancelSearch(); }
    if (!this.showSearch) { this.scheduleSearchGeometryRelease(this.searchGeometryToken); }
    this.applyWindowStyle();
  }
  private onSearchAppear(): void {
    this.applyWindowStyle();
  }
  // A conditional TextInput must request focus after its first real layout.
  // One request per open generation, not defaultFocus plus a second timer.
  private onSearchInputLayout(width: number, height: number): void {
    const token = this.searchGeometryToken;
    if (!this.showSearch || !this.pageVisible || this.readerDisposed || width <= 0 || height <= 0 ||
        !Number.isFinite(width) || !Number.isFinite(height) || this.searchFocusRequestedFor === token) { return; }
    this.searchFocusRequestedFor = token;
    this.scheduleSearchFocus(0, token);
  }
  private scheduleSearchFocus(attempt: number, token: number): void {
    if (this.searchFocusTimer >= 0) { clearTimeout(this.searchFocusTimer); }
    this.searchFocusTimer = setTimeout(() => {
      if (token !== this.searchGeometryToken || !this.showSearch || !this.pageVisible || this.readerDisposed) { return; }
      this.searchFocusTimer = -1;
      try { this.getUIContext().getFocusController().requestFocus('bookSearchQuery'); return; }
      catch (_) { console.warn('Book search auto focus unavailable'); }
      if (attempt < 2) { this.scheduleSearchFocus(attempt + 1, token); }
    }, attempt === 0 ? 0 : 48);
  }
  private resetSearchResults(): void {
    this.cancelSearch();
    this.searchSubmittedQuery = ''; this.searchStatus = '';
    this.searchCount = 0; this.searchSource.replace([]);
  }
  private changeSearchQuery(value: string): void {
    if (value === this.searchQuery) { return; }
    const changed: boolean = value.trim() !== this.searchQuery.trim();
    this.searchQuery = value;
    if (changed) { this.queueSearch(); }
  }
  private queueSearch(): void {
    this.resetSearchResults();
    const query = this.searchQuery.trim();
    if (!query || !this.showSearch || this.readerDisposed) { return; }
    this.searchSubmittedQuery = query; this.searchRunning = true; this.searchStatus = '正在检索…';
    const token = this.searchGeneration; const bookId = this.book.id;
    // Short debounce avoids starting a scan for every intermediate IME composition.
    this.searchDebounceTimer = setTimeout((): void => {
      this.searchDebounceTimer = -1;
      if (this.searchIsCurrent(token, bookId, query)) { this.searchBook(); }
    }, 130);
  }
  private searchIsCurrent(token: number, bookId: string, query: string): boolean {
    return token === this.searchGeneration && bookId === this.book.id && query === this.searchQuery.trim() &&
      this.showSearch && !this.readerDisposed;
  }
  private searchStatusVisible(): boolean {
    return this.searchSubmittedQuery.length > 0 && this.searchSubmittedQuery === this.searchQuery.trim() && this.searchStatus.length > 0;
  }
  private searchSuggestionsVisible(): boolean {
    return this.searchQuery.trim().length === 0 && this.searchCount === 0 && !this.searchRunning && this.searchSuggestions.length > 0;
  }
  private async loadSearchSuggestions(): Promise<void> {
    const bookId = this.book.id;
    const names: string[] = [];
    try {
      const cast = await Speech.cast(bookId);
      for (const role of cast.roles) { names.push(role.name); }
    } catch (_) { console.warn('Book search suggestions unavailable'); }
    if (bookId !== this.book.id) { return; }
    const pageText: string = this.blocks.map((block: PageBlock): string => block.text).join('\n');
    this.searchSuggestions = searchSuggestionTerms(names, pageText, 10);
  }
  private async searchBook(): Promise<void> {
    const query = this.searchQuery.trim();
    if (!query || !this.showSearch || this.readerDisposed) { return; }
    if (this.searchDebounceTimer >= 0) { clearTimeout(this.searchDebounceTimer); this.searchDebounceTimer = -1; }
    if (this.searchRequest) { return; }
    // Keyboard submit is merely an optional immediate trigger; the input stays focused.
    this.resetSearchResults();
    const token = this.searchGeneration; const bookId = this.book.id;
    this.searchSubmittedQuery = query; this.searchRunning = true; this.searchStatus = '正在检索…';
    try {
      const chapterCount = this.book.chapters.length;
      const titles = searchChapterTitles(this.book.chapters.map((chapter: Chapter): string => chapter.title || ''), query, 50);
      if (titles.length) { this.searchSource.append(titles); this.searchCount = titles.length; }
      const metadata = JSON.stringify(this.book);
      // First chapter returns ASAP; larger batches amortize IPC and parse overhead.
      for (let chapter = 0; chapter < chapterCount && this.searchCount < 300;) {
        if (!this.searchIsCurrent(token, bookId, query)) { return; }
        const end = Math.min(chapterCount, chapter + (chapter === 0 ? 1 : 6));
        const request = new BookSearchRequest(metadata, chapter, end, query, 300 - this.searchCount);
        this.searchRequest = request;
        const found = await request.execute();
        if (!this.searchIsCurrent(token, bookId, query)) { return; }
        this.searchRequest = undefined;
        if (found.length) { this.searchSource.append(found); this.searchCount += found.length; }
        chapter = end;
        this.searchStatus = '正在检索 ' + chapter + ' / ' + chapterCount + ' 章 · ' + this.searchCount + ' 条';
      }
      if (!this.searchIsCurrent(token, bookId, query)) { return; }
      this.searchStatus = this.searchCount >= 300 || titles.length >= 50 ? '结果较多，请增加关键词缩小范围' : this.searchCount ? '找到 ' + this.searchCount + ' 条' : '没有找到相关文字';
    } catch (e) { if (this.searchIsCurrent(token, bookId, query)) { this.searchStatus = '检索中断：' + (e as Error).message; } }
    finally { if (this.searchIsCurrent(token, bookId, query)) { this.searchRequest = undefined; this.searchRunning = false; } }
  }
  @Builder searchSuggestionsBlock() {
    Column({ space: READER_OVERLAY_SECTION_GAP }) {
      Text(appUiText('猜你想搜', this.appUiLanguage)).id('bookSearchSuggestTitle').fontSize(18).fontWeight(FontWeight.Medium).fontColor(this.searchInkColor()).width('100%')
      Flex({ wrap: FlexWrap.Wrap }) {
        ForEach(this.searchSuggestions, (term: string, index: number) => {
          Text(term).id('bookSearchSuggestion_' + index).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.searchInkColor())
            .padding({ left: 10, right: 10, top: 8, bottom: 8 }).margin({ right: 6, bottom: 6 }).constraintSize({ minHeight: READER_OVERLAY_TOUCH, minWidth: READER_OVERLAY_TOUCH })
            .backgroundColor(this.searchFieldColor()).borderRadius(10)
            .stateStyles({ normal: { .backgroundColor(this.searchFieldColor()) }, pressed: { .backgroundColor(this.tv().accentSoft) } })
            .onClick(() => { this.changeSearchQuery(term); this.searchBook(); })
        }, (term: string) => term)
      }.width('100%')
    }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: 16 })
  }
  @Builder searchPanel() {
    Column() {
    Column() {
      Row() {
        Row().width(24).height(3).borderRadius(2).backgroundColor(this.searchMutedColor()).opacity(0.35)
      }.width('100%').height(12).justifyContent(FlexAlign.Center)
      Row({ space: 2 }) {
        Button({ type: ButtonType.Circle }) { AppIcon({ name: 'chevron-left', iconSize: 20 }) }.id('bookSearchBack').width(44).height(44).backgroundColor(Color.Transparent).accessibilityText(appUiText('关闭书内搜索', this.appUiLanguage)).onClick(() => this.closeSearch())
        Row({ space: 3 }) {
          AppIcon({ name: 'search', iconSize: 18 })
          TextInput({ text: this.searchQuery, placeholder: appUiText('搜索全文中的句子、章节、角色名', this.appUiLanguage), controller: this.searchInputController }).id('bookSearchQuery').layoutWeight(1).height(44).maxLength(100).onAreaChange((_: Area, area: Area): void => this.onSearchInputLayout(Number(area.width), Number(area.height))).fontSize(16).fontColor(this.searchInkColor()).placeholderColor(this.searchMutedColor()).placeholderFont({ size: 14 }).backgroundColor(Color.Transparent).padding({ left: 2, right: 2 }).enterKeyType(EnterKeyType.Search).onChange((value: string) => {
            this.changeSearchQuery(value);
          }).onSubmit(() => this.searchBook())
          if (this.searchQuery.length > 0) {
            Button({ type: ButtonType.Circle }) { AppIcon({ name: 'x', iconSize: 14 }) }.id('bookSearchClear').width(READER_OVERLAY_TOUCH).height(READER_OVERLAY_TOUCH).backgroundColor(Color.Transparent).accessibilityText(appUiText('清空检索关键词', this.appUiLanguage)).onClick(() => this.changeSearchQuery(''))
          }
        }.layoutWeight(1).height(44).backgroundColor(this.searchFieldColor()).borderRadius(18).padding({ left: 8, right: 2 }).alignItems(VerticalAlign.Center)
        Button(this.searchRunning ? appUiText('停止', this.appUiLanguage) : appUiText('搜索', this.appUiLanguage)).id('bookSearchSubmit').width(44).height(44).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.searchQuery.trim().length > 0 || this.searchRunning ? this.searchGoldColor() : this.searchGoldDisabledColor()).backgroundColor(Color.Transparent).padding({ left: 2, right: 2 }).enabled(this.searchQuery.trim().length > 0 || this.searchRunning).onClick(() => { if (this.searchRunning) { this.cancelSearch(); } else { this.searchBook(); } })
      }.width('100%').alignItems(VerticalAlign.Center)
      if (this.searchSuggestionsVisible()) {
        Scroll() { this.searchSuggestionsBlock() }.layoutWeight(1).width('100%').scrollBar(BarState.Off).align(Alignment.TopStart)
      } else {
        if (this.searchStatusVisible()) {
          Text(appUiText(this.searchStatus, this.appUiLanguage)).id('bookSearchStatus').fontSize(12).fontColor(this.searchMutedColor()).width('100%').lineHeight(20).margin({ top: 12 })
        }
        List({ space: READER_OVERLAY_SECTION_GAP }) {
          LazyForEach(this.searchSource, (hit: SearchHit) => {
            ListItem() {
              Column({ space: READER_OVERLAY_SECTION_GAP }) {
                Text(hit.isChapterTitle ? appUiText('章节', this.appUiLanguage) : (this.book.chapters[hit.chapter]?.title || appUiText('正文', this.appUiLanguage))).fontSize(12).fontColor(this.searchMutedColor()).width('100%')
                Text() { Span(hit.before); Span(hit.match).fontWeight(FontWeight.Bold).fontColor(this.tv().accent); Span(hit.after) }.fontSize(15).fontColor(this.searchInkColor()).lineHeight(25).width('100%')
              }.id((hit.isChapterTitle ? 'bookSearchChapterResult_' : 'bookSearchResult_') + hit.chapter + '_' + hit.paragraph + '_' + hit.character).padding(READER_OVERLAY_CARD_PADDING).width('100%').backgroundColor(this.searchFieldColor()).borderRadius(READER_OVERLAY_CARD_RADIUS).stateStyles({ normal: { .backgroundColor(this.searchFieldColor()) }, pressed: { .backgroundColor(this.tv().accentSoft) } }).onClick(() => { this.closeSearch(); this.controls = false; this.navigateChapter(hit.chapter, hit.paragraph, hit.character); })
            }
          }, (hit: SearchHit) => this.searchSubmittedQuery + ':' + hit.isChapterTitle + ':' + hit.chapter + ':' + hit.paragraph + ':' + hit.character)
        }.layoutWeight(1).width('100%').scrollBar(BarState.Off).margin({ top: READER_OVERLAY_SECTION_GAP })
      }
    }.padding({ left: READER_OVERLAY_GUTTER, right: READER_OVERLAY_GUTTER, top: READER_OVERLAY_TOP, bottom: READER_OVERLAY_BOTTOM }).height('100%').width('100%').backgroundColor(this.searchSurfaceColor()).borderRadius(READER_FLOATING_SHEET_RADIUS).border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).clip(true)
    }.width('100%').height('100%').padding({ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE, top: READER_FLOATING_SHEET_TOP, bottom: READER_FLOATING_SHEET_BOTTOM })
  }
  @Builder selectionMenuAnchor() {
    // Native selection and drag handles stay anchored to the text.
    Row().width(1).height(1).opacity(0).hitTestBehavior(HitTestMode.None).accessibilityLevel('no-hide-descendants')
  }
  @Builder selectionMenu() {
    Column({ space: READER_OVERLAY_SECTION_GAP }) {
      Row() {
        Button() {
          Column({ space: 3 }) {
            SymbolGlyph($r('sys.symbol.doc_text_on_doc_text')).fontSize(20).fontColor([this.tv().text])
            Text(this.selectionT('复制')).fontSize(11).fontColor(this.tv().text).maxLines(1)
          }.justifyContent(FlexAlign.Center)
        }.id('selectionCopy').layoutWeight(1).height(48).constraintSize({ minWidth: 48 }).padding(0).backgroundColor(Color.Transparent).accessibilityText(this.selectionT('复制')).onClick(() => this.copySelection())
        Button() {
          Column({ space: 3 }) {
            AppIcon({ name: 'notebook-pen', iconSize: 20, themeKey: this.appUiThemeKey })
            Text(this.selectionT('笔记')).fontSize(11).fontColor(this.tv().text).maxLines(1)
          }.justifyContent(FlexAlign.Center)
        }.id('selectionNote').layoutWeight(1).height(48).constraintSize({ minWidth: 48 }).padding(0).backgroundColor(Color.Transparent).accessibilityText(this.selectionT('笔记')).onClick(() => { this.clearSelection(); this.noteText = ''; this.showNote = true; })
        Button() {
          Column({ space: 3 }) {
            AppIcon({ name: 'book-open', iconSize: 20, themeKey: this.appUiThemeKey })
            Text(this.selectionT('词典')).fontSize(11).minFontSize(8).maxFontSize(11).heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST).fontColor(this.tv().text).maxLines(2).textAlign(TextAlign.Center).width('100%')
          }.justifyContent(FlexAlign.Center)
        }.id('selectionDictionary').layoutWeight(1).height(48).constraintSize({ minWidth: 48 }).padding(0).backgroundColor(Color.Transparent).accessibilityText(this.selectionT('词典')).onClick(() => this.lookupSelection(true))
        Button() {
          Column({ space: 3 }) {
            AppIcon({ name: 'refresh-cw', iconSize: 20, themeKey: this.appUiThemeKey })
            Text(this.selectionT('替换')).fontSize(11).fontColor(this.tv().text).maxLines(1)
          }.justifyContent(FlexAlign.Center)
        }.id('selectionReplace').layoutWeight(1).height(48).constraintSize({ minWidth: 48 }).padding(0).backgroundColor(Color.Transparent).accessibilityText(this.selectionT('替换')).onClick(() => { this.clearSelection(); this.manageReplacements = false; this.creatingReplacement = false; this.replacementSourceInput = ''; this.replacementText = ''; this.beginReplacementSheetFlow(false); this.showReplace = true; })
      }.width('100%').border({ width: { bottom: this.selectionPlacement.compact ? 0 : 0.5 }, color: this.tv().border })
      if (!this.selectionPlacement.compact) {
      Scroll() {
        Column({ space: 6 }) {
          Text() {
            Span(this.selectedText).fontColor(this.tv().accent)
            if (this.selectionCloudEntry?.pronunciation) {
              Span('  ' + this.selectionCloudEntry.pronunciation).fontSize(13).fontColor(this.tv().muted)
            }
          }.id('selectionText').fontSize(17).width('100%')
          if (this.selectionCloudEntry) {
            Text(this.selectionT('释义')).fontSize(12).fontColor(this.tv().muted).width('100%')
            Text(this.selectionCloudEntry.definition).fontSize(14).lineHeight(22).fontColor(this.tv().text).width('100%')
            Text(this.selectionT('翻译')).fontSize(12).fontColor(this.tv().muted).width('100%')
            Text(this.selectionCloudEntry.translation).fontSize(14).lineHeight(22).fontColor(this.tv().text).width('100%')
          }
          if (this.selectionStatus) { Text(this.selectionT(this.selectionStatus)).fontSize(13).lineHeight(22).fontColor(this.tv().text).width('100%') }
          if (this.selectionCloudApprovalTicket) {
            Text(this.selectionCloudOrigin).fontSize(11).fontColor(this.tv().muted).width('100%')
            Button(this.selectionT('启用云端查询')).id('selectionEnableCloud').height(48).width('100%')
              .backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary)
              .onClick(() => this.lookupSelection(true, this.selectionCloudApprovalTicket))
          }
        }.width('100%')
      }.constraintSize({ maxHeight: Math.max(22, Math.min(210, this.selectionPlacement.height - 100)) }).width('100%')
      if (this.selectionCloudEntry) { Text(this.selectionT('AI生成')).fontSize(10).fontColor(this.tv().muted).width('100%') }
      }
    }.id('readerSelectionCard').width('100%').constraintSize({ maxWidth: 360, maxHeight: this.selectionPlacement.height }).padding(this.selectionPlacement.compact ? 8 : READER_OVERLAY_CARD_PADDING)
      .backgroundColor(this.surface()).borderRadius(READER_OVERLAY_CARD_RADIUS)
      .border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 })
  }
  @Builder replacePanel() {
    Column() {
    Column({ space: READER_OVERLAY_FORM_GAP }) {
      Row({ space: 8 }) {
        Text(this.creatingReplacement ? appUiText('新建替换规则', this.appUiLanguage) : (this.manageReplacements ? appUiText('本书替换规则', this.appUiLanguage) : appUiText('替换选中文字', this.appUiLanguage))).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.fg()).layoutWeight(1)
        if (!this.manageReplacements || this.creatingReplacement) { Button(appUiText('应用', this.appUiLanguage)).id('replacementApply').height(READER_OVERLAY_ACTION_VISUAL).constraintSize({ minWidth: READER_OVERLAY_TOUCH }).fontSize(13).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH }).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).enabled(this.canApplyReplacement()).onClick(() => this.applyReplacement()) }
        Button({ type: ButtonType.Circle }) { AppIcon({ name: 'x', iconSize: 16 }) }.id('replacementClose').width(READER_OVERLAY_ICON_VISUAL).height(READER_OVERLAY_ICON_VISUAL).responseRegion({ x: -readerTouchInset(READER_OVERLAY_ICON_VISUAL), y: -readerTouchInset(READER_OVERLAY_ICON_VISUAL), width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).backgroundColor(Color.Transparent).accessibilityText(appUiText('关闭替换规则', this.appUiLanguage)).enabled(!this.replacementSaving).onClick(() => { this.requestCloseReplacement(); })
      }.width('100%').height(READER_OVERLAY_TOUCH)
      if (!this.manageReplacements || this.creatingReplacement) {
        if (this.creatingReplacement) {
          TextInput({ text: this.replacementSourceInput, placeholder: appUiText('要替换的文字（1–200 字）', this.appUiLanguage) }).id('replacementSourceInput').maxLength(200).fontColor(this.fg()).placeholderColor(this.tv().muted).backgroundColor(this.buttonBg()).onChange((value: string) => this.replacementSourceInput = value)
        } else {
          Text(this.selectedText).fontSize(15).fontColor(this.fg()).width('100%').maxLines(3)
        }
        TextInput({ text: this.replacementText, placeholder: appUiText('替换为（留空表示隐藏）', this.appUiLanguage) }).id('replacementInput').maxLength(200).fontColor(this.fg()).placeholderColor(this.tv().muted).backgroundColor(this.buttonBg()).onChange((value: string) => this.replacementText = value)
        Blank().layoutWeight(1)
      } else {
        Row({ space: 8 }) {
          Row() {
            Checkbox({ name: 'globalReplacements' }).id('useGlobalReplacements').width(24).height(24).responseRegion({ x: -10, y: -10, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).select(this.useGlobalReplacements).selectedColor(this.tv().primary).enabled(!this.replacementSaving).onChange((value: boolean) => this.toggleGlobalReplacements(value))
          }.width(READER_OVERLAY_TOUCH).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
          Text(appUiText('启用全局替换规则', this.appUiLanguage)).fontSize(15).fontColor(this.fg()).layoutWeight(1)
        }.width('100%')
        List() { LazyForEach(this.replacementSource, (rule: ReplacementRule, index: number) => {
          ListItem() { Row() { Text(rule.from + ' → ' + (rule.to || appUiText('隐藏', this.appUiLanguage))).fontSize(14).fontColor(this.fg()).layoutWeight(1).maxLines(2); Button(appUiText('删除', this.appUiLanguage)).id('replacementDelete_' + index).height(READER_OVERLAY_TOUCH).fontSize(12).constraintSize({ minWidth: READER_OVERLAY_TOUCH }).enabled(!this.replacementSaving).onClick(() => this.deleteReplacement(index)) }.padding({ left: 10, right: 10, top: 2, bottom: 2 }) }
        }, (rule: ReplacementRule, index: number): string => JSON.stringify([index, rule.from, rule.to])) }.layoutWeight(1).width('100%').cachedCount(2)
        if (!this.replacements.length) { Text(appUiText('还没有文字替换规则', this.appUiLanguage)).fontColor(this.fg()).fontSize(14) }
        Button(appUiText('新建', this.appUiLanguage)).id('replacementNew').width('100%').height(READER_OVERLAY_TOUCH).fontSize(13).fontWeight(FontWeight.Medium).fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary).borderRadius(READER_OVERLAY_CARD_RADIUS).accessibilityText(appUiText('新建本书文字替换规则', this.appUiLanguage)).onClick(() => this.beginNewReplacement())
      }
      Text(appUiText('规则只用于本书的阅读显示和听书，不修改原始文件。', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).width('100%')
}.id('replacementPanel').padding({ left: READER_OVERLAY_GUTTER, right: READER_OVERLAY_GUTTER, top: READER_OVERLAY_TOP, bottom: READER_OVERLAY_BOTTOM }).width('100%').height('100%').backgroundColor(this.surface()).borderRadius(READER_FLOATING_SHEET_RADIUS).border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).clip(true)
    }.width('100%').height('100%').padding({ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE, top: READER_FLOATING_SHEET_TOP, bottom: READER_FLOATING_SHEET_BOTTOM })
}
  @Builder tocGroupRow(entry: EpubTocEntry) {
    Row({ space: 2 }) {
      if (entry.depth > 0) { Blank().width(Math.min(entry.depth, 3) * 14) }
      Button({ type: ButtonType.Circle }) {
        AppIcon({ name: 'chevron-down', iconSize: 16 })
      }
      .id('tocToggle_' + entry.id)
      .width(44)
      .height(44)
      .backgroundColor(Color.Transparent)
      .rotate({ angle: this.tocGroupExpanded(entry.id) ? 0 : -90 }).animation({ duration: SETTINGS_ACCORDION_MS, curve: Curve.EaseOut })
      .accessibilityText((this.tocGroupExpanded(entry.id) ? appUiText('收起分组：', this.appUiLanguage) : appUiText('展开分组：', this.appUiLanguage)) + this.displayText(entry.title))
      .onClick(() => this.toggleTocGroup(entry.id))
      Column({ space: 4 }) {
        Row({ space: 8 }) {
          Text(this.displayText(entry.title)).id('tocGroupTitle_' + entry.id).fontSize(15).fontWeight(FontWeight.Medium).fontColor(tocEntryContainsChapter(entry, this.book.chapter) ? this.tv().accent : this.fg()).layoutWeight(1).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).accessibilityText(this.displayText(entry.title))
          Text(entry.chapter >= 0 ? entry.childCount + appUiText(' 章 · ', this.appUiLanguage, entry.childCount) + this.tocPageLabel(entry.chapter) : entry.childCount + appUiText(' 章', this.appUiLanguage, entry.childCount)).fontSize(12).fontColor(this.tv().muted)
        }.width('100%')
      }.layoutWeight(1).constraintSize({ minHeight: READER_OVERLAY_TOUCH }).justifyContent(FlexAlign.Center).padding({ top: 8, bottom: 8 }).onClick(() => {
        if (entry.chapter >= 0) { this.closeDirectory(); this.navigateChapter(entry.chapter, entry.paragraph, entry.character); }
        else { this.toggleTocGroup(entry.id); }
      })
    }.padding({ left: 8, right: 8, top: 1, bottom: 1 }).width('100%').backgroundColor(tocEntryContainsChapter(entry, this.book.chapter) ? this.tv().accentSoft : Color.Transparent).stateStyles({ normal: { .backgroundColor(tocEntryContainsChapter(entry, this.book.chapter) ? this.tv().accentSoft : Color.Transparent) }, pressed: { .backgroundColor(this.tv().accentSoft) } }).borderRadius(12).transition(settingsAccordionTransition())
  }
  @Builder tocLeafRow(entry: EpubTocEntry) {
    Column() {
      Row({ space: 8 }) {
        if (entry.depth > 0) {
          Blank().width(Math.min(entry.depth, 4) * 14)
          Row().width(2).height(20).borderRadius(1).backgroundColor(this.tv().border)
        }
        Text(this.displayText(entry.title)).id('tocLeafTitle_' + entry.id).fontSize(entry.depth > 0 ? 14 : 15).fontColor(tocEntryContainsChapter(entry, this.book.chapter) ? this.tv().accent : this.fg()).layoutWeight(1).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).accessibilityText(this.displayText(entry.title))
        Text(this.tocPageLabel(entry.chapter)).fontSize(13).fontColor(this.tv().muted)
      }.padding({ top: 10, bottom: 10 }).width('100%').constraintSize({ minHeight: 48 }).border({ width: { bottom: 0.5 }, color: this.tv().border })
    }.padding({ left: 20, right: 20 }).width('100%').borderRadius(12).stateStyles({ normal: { .backgroundColor(Color.Transparent) }, pressed: { .backgroundColor(this.tv().accentSoft) } }).transition(settingsAccordionTransition())
    .onClick(() => { this.closeDirectory(); this.navigateChapter(entry.chapter, entry.paragraph, entry.character); })
  }
  @Builder directoryDetailState(tab: number) {
    Column({ space: 8 }) {
      if (this.detailsError[tab]) {
        Text(appUiText(this.detailsError[tab], this.appUiLanguage)).fontSize(13).fontColor(this.tv().muted)
        Button(appUiText('重试', this.appUiLanguage)).height(44).constraintSize({ minWidth: READER_OVERLAY_TOUCH }).fontSize(13).backgroundColor(Color.Transparent).fontColor(this.tv().accent).onClick(() => this.ensureReaderDetails(tab))
      } else { LoadingProgress().width(20).height(20).color(this.tv().accent); Text(appUiText('正在读取', this.appUiLanguage) + [appUiText('目录', this.appUiLanguage), appUiText('书签', this.appUiLanguage), appUiText('笔记', this.appUiLanguage)][tab]).fontSize(13).fontColor(this.tv().muted) }
    }.layoutWeight(1).width('100%').justifyContent(FlexAlign.Center)
  }
  private directoryNoteChapterLabel(note: Note): string {
    return Number.isInteger(note.chapter) && note.chapter >= 0 && note.chapter < this.book.chapters.length
      ? appUiText('第{index}章', this.appUiLanguage).replace('{index}', String(note.chapter + 1)) : appUiText('章节未知', this.appUiLanguage);
  }
  @Builder catalog() {
    Column() {
    Column() {
      Row() {
        ForEach(['目录', '书签', '笔记'], (title: string, index: number) => {
          Column({ space: 4 }) {
            AppIcon({ name: ['list', 'bookmark', 'notebook-pen'][index], iconSize: 18, tone: this.drawerTab === index ? 'accent' : 'normal' })
            Text(appUiText(title, this.appUiLanguage)).fontSize(12).fontColor(this.drawerTab === index ? this.tv().accent : this.tv().muted)
            Row().width(16).height(2).borderRadius(2).backgroundColor(this.drawerTab === index ? this.tv().accent : Color.Transparent)
          }.id('directoryTab_' + index).height(64).justifyContent(FlexAlign.Center).layoutWeight(1).accessibilityText(appUiText(title, this.appUiLanguage) + (this.drawerTab === index ? appUiText('，已选中', this.appUiLanguage) : '')).borderRadius(32).stateStyles({ normal: { .backgroundColor(Color.Transparent) }, pressed: { .backgroundColor(this.tv().accentSoft) } }).onClick(() => this.tabs.changeIndex(index, true))
        })
      }.width('100%').backgroundColor(this.surface())
      Swiper(this.tabs) {
        Column() {
        if (!this.detailsReady[0]) { this.directoryDetailState(0) } else {
        List({ initialIndex: this.tocInitialIndex(), scroller: this.directoryScrollers[0] }) {
          LazyForEach(this.tocSource, (entry: EpubTocEntry, index: number) => {
            if (entry.group) {
              ListItem() {
                this.tocGroupRow(entry)
              }.id('tocGroup_' + entry.id).margin({ left: 12, right: 12, top: 4, bottom: 3 })
            } else {
              ListItem() {
                this.tocLeafRow(entry)
              }.id('tocChapter_' + entry.id)
            }
          }, (entry: EpubTocEntry): string => entry.id)
        }.layoutWeight(1).width('100%')
          .onAppear(() => this.directoryListAppeared(0)).onAreaChange(() => this.restoreDirectoryPosition(0))
          .onScrollIndex((start: number) => this.directoryScrollIndex(0, start)).onDidScroll(() => this.captureDirectoryPosition(0))
        }
        }.id('directoryContents_0').height('100%').width('100%')
        Column() {
        if (!this.detailsReady[1]) { this.directoryDetailState(1) } else {
        if (!this.marks.length) { Text(appUiText('向下滑动正文，添加或移除本页书签', this.appUiLanguage)).fontSize(14).fontColor(this.tv().muted).padding(16) }
        List({ initialIndex: this.savedDirectoryIndex(1, 0), scroller: this.directoryScrollers[1] }) { LazyForEach(this.markSource, (mark: Mark) => {
          ListItem() { Row({ space: ANNOTATION_ACTION_GAP }) {
            Column({ space: 6 }) { Text(this.book.chapters[mark.chapter]?.title || appUiText('正文', this.appUiLanguage)).fontSize(14).fontColor(this.fg()); Text(formatBookmarkPreviewText(this.bookmarkPreviewQuotes.get(bookmarkPreviewKey(this.book.id,this.book.fingerprint,this.book.parserVersion,mark)) ?? mark.quote, this.bookmarkPageSentence, mark.character === 0)).fontSize(14).width('100%').maxLines(4).textOverflow({ overflow: TextOverflow.Ellipsis }).fontColor(this.fg()) }.alignItems(HorizontalAlign.Start).layoutWeight(1).constraintSize({ minHeight: READER_OVERLAY_TOUCH }).justifyContent(FlexAlign.Center).onClick(() => { this.closeDirectory(); this.navigateChapter(mark.chapter, mark.paragraph, mark.character); })
            Button({ type: ButtonType.Circle }) { AppIcon({ name: 'trash-2', iconSize: 16, tone: this.appUiThemeKey === APP_UI_THEME_KEY ? 'normal' : 'danger' }) }.width(44).height(44).backgroundColor(this.appUiThemeKey === APP_UI_THEME_KEY ? this.tv().surface : Color.Transparent).border({ width: this.appUiThemeKey === APP_UI_THEME_KEY ? 1 : 0, color: this.tv().border }).accessibilityText(appUiText('删除书签', this.appUiLanguage)).onClick(() => this.deleteDirectoryEntry(mark.id, false))
          }.padding({ left: 12, right: ANNOTATION_ROW_TRAILING, top: 8, bottom: 8 }) }.onVisibleAreaChange([0.01], (visible: boolean, ratio: number): void => { this.requestBookmarkPreview(mark,visible&&ratio>0); })
        }, (mark: Mark) => mark.id) }.layoutWeight(1)
          .onDisAppear(() => this.bookmarkPreviewLoader.cancel()).onAppear(() => this.directoryListAppeared(1)).onAreaChange(() => this.restoreDirectoryPosition(1))
          .onScrollIndex((start: number) => this.directoryScrollIndex(1, start)).onDidScroll(() => this.captureDirectoryPosition(1))
        }
        }.id('directoryContents_1').height('100%').width('100%')
        Column() {
        if (!this.detailsReady[2]) { this.directoryDetailState(2) } else {
        if (!this.notes.length) { Text(appUiText('长按正文选中文字，添加你的笔记', this.appUiLanguage)).fontSize(14).fontColor(this.tv().muted).padding(16) }
        List({ initialIndex: this.savedDirectoryIndex(2, 0), scroller: this.directoryScrollers[2] }) { LazyForEach(this.noteSource, (note: Note) => {
          ListItem() { Row({ space: ANNOTATION_ACTION_GAP }) {
            Column({ space: 6 }) {
              Text(this.directoryNoteChapterLabel(note)).id('directoryNoteChapter_' + note.id).fontSize(12).fontColor(this.tv().muted).maxLines(1)
              Text(note.quote).fontSize(13).fontColor(this.tv().muted).maxLines(2)
              Text(note.text).fontSize(15).fontColor(this.fg())
            }.alignItems(HorizontalAlign.Start).layoutWeight(1).constraintSize({ minHeight: READER_OVERLAY_TOUCH }).justifyContent(FlexAlign.Center).onClick(() => { this.closeDirectory(); this.navigateChapter(note.chapter, note.paragraph, note.character); })
            Button({ type: ButtonType.Circle }) { AppIcon({ name: 'trash-2', iconSize: 16, tone: this.appUiThemeKey === APP_UI_THEME_KEY ? 'normal' : 'danger' }) }.width(44).height(44).backgroundColor(this.appUiThemeKey === APP_UI_THEME_KEY ? this.tv().surface : Color.Transparent).border({ width: this.appUiThemeKey === APP_UI_THEME_KEY ? 1 : 0, color: this.tv().border }).accessibilityText(appUiText('删除笔记', this.appUiLanguage)).onClick(() => this.deleteDirectoryEntry(note.id, true))
          }.padding({ left: 12, right: ANNOTATION_ROW_TRAILING, top: 8, bottom: 8 }) }
        }, (note: Note) => note.id) }.layoutWeight(1)
          .onAppear(() => this.directoryListAppeared(2)).onAreaChange(() => this.restoreDirectoryPosition(2))
          .onScrollIndex((start: number) => this.directoryScrollIndex(2, start)).onDidScroll(() => this.captureDirectoryPosition(2))
        }
        }.id('directoryContents_2').height('100%').width('100%')
      }.index(this.drawerTab).loop(false).indicator(false).duration(DIRECTORY_MENU_MS).curve(Curve.EaseOut).cachedCount(1).layoutWeight(1).width('100%').onChange((index: number) => { this.drawerTab = index; this.ensureReaderDetails(index); })
      Text(this.displayText(this.book.title) + ' · ' + this.book.chapters.length + appUiText(' 章', this.appUiLanguage, this.book.chapters.length)).fontSize(12).fontColor(this.tv().muted).maxLines(1).padding(12)
    }.id('directoryDrawer').width('100%').height(READER_DIRECTORY_HEIGHT_PERCENT).backgroundColor(this.surface()).borderRadius(READER_FLOATING_SHEET_RADIUS).border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).clip(true)
    }.width('100%').height('100%').padding({ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE, top: READER_FLOATING_SHEET_TOP, bottom: 0 }).justifyContent(FlexAlign.End).hitTestBehavior(HitTestMode.Transparent)
  }
  @Builder adjust(label: string, kind: number, decrease: () => void, increase: () => void) {
    Row({ space: READER_STYLE_GAP }) {
      Text(appUiText(label, this.appUiLanguage)).fontSize(this.styleFieldTextSize()).fontColor(this.fg()).width(kind === 0 ? this.styleRowLabelWidth() : READER_STYLE_LABEL_WIDTH).maxLines(1)
      Text(kind === 0 ? String(this.fontSize) : kind === 1 ? this.letterSpacing.toFixed(1) : kind === 2 ? String(this.lineSpacing) : kind === 3 ? String(this.paragraphSpacing) : kind === 4 ? String(this.horizontalMargin) : kind === 5 ? String(this.verticalMargin) : kind === 6 ? String(this.headerMargin) : String(this.footerMargin)).id('readingValue_' + kind).fontSize(this.styleFieldTextSize()).fontColor(this.fg()).layoutWeight(1).textAlign(TextAlign.Center).maxLines(1)
      Button() { AppIcon({ name: 'minus', iconSize: 16 }) }.id('readingMinus_' + kind).height(READER_OVERLAY_ACTION_VISUAL).width(this.styleButtonWidth()).backgroundColor(Color.Transparent).borderRadius(READER_OVERLAY_ACTION_VISUAL / 2).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH }).accessibilityText(appUiText('减小', this.appUiLanguage) + appUiText(label, this.appUiLanguage)).onClick(decrease)
      Button() { AppIcon({ name: 'plus', iconSize: 16 }) }.id('readingPlus_' + kind).height(READER_OVERLAY_ACTION_VISUAL).width(this.styleButtonWidth()).backgroundColor(Color.Transparent).borderRadius(READER_OVERLAY_ACTION_VISUAL / 2).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH }).accessibilityText(appUiText('增大', this.appUiLanguage) + appUiText(label, this.appUiLanguage)).onClick(increase)
    }.width('100%').height(READER_OVERLAY_TOUCH)
  }
  // Only the four-row main card uses this optical correction. Keep the
  // original value/minus/plus order and the secondary adjust() unchanged.
  @Builder primaryFontSizeRow() {
    Row({ space: READER_STYLE_GAP }) {
      Text(appUiText('字号', this.appUiLanguage)).fontSize(this.styleFieldTextSize()).fontColor(this.fg()).width(this.styleRowLabelWidth()).maxLines(1).translate({ y: READER_STYLE_PRIMARY_TEXT_Y })
      Row() {
        Text(String(this.fontSize)).id('readingValue_0').fontSize(this.styleFieldTextSize()).fontColor(this.fg()).layoutWeight(1).textAlign(TextAlign.Center).maxLines(1).translate({ y: READER_STYLE_PRIMARY_TEXT_Y })
        Row({ space: this.primaryStyleRightGap() }) {
          Column() {
            Button() { AppIcon({ name: 'minus', iconSize: 16 }) }.id('readingMinus_0').height(READER_OVERLAY_ACTION_VISUAL).width(this.primaryStyleActionWidth()).backgroundColor(Color.Transparent).borderRadius(READER_OVERLAY_ACTION_VISUAL / 2).align(Alignment.Center).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH }).accessibilityText(appUiText('减小字号', this.appUiLanguage)).onClick(() => { this.fontSize = Math.max(14, this.fontSize - 1); this.repaginate(); })
          }.width(this.primaryStyleLeftPitch()).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
          Column() {
            Button() { AppIcon({ name: 'plus', iconSize: 16 }) }.id('readingPlus_0').height(READER_OVERLAY_ACTION_VISUAL).width(this.primaryStyleActionWidth()).backgroundColor(Color.Transparent).borderRadius(READER_OVERLAY_ACTION_VISUAL / 2).align(Alignment.Center).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH }).accessibilityText(appUiText('增大字号', this.appUiLanguage)).onClick(() => { this.fontSize = Math.min(40, this.fontSize + 1); this.repaginate(); })
          }.width(this.primaryStyleLeftPitch()).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
        }.width(this.primaryStyleRightWidth()).height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
      }.layoutWeight(1).height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
    }.width('100%').height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
  }
  private themeAccessibilityLabel(theme: string): string {
    let name: string = theme;
    switch (theme) {
      case 'paper': name = '纸色'; break; case 'white': name = '白色'; break;
      case 'sand': name = '沙色'; break; case 'beige': name = '米色'; break;
      case 'gray': name = '灰色'; break; case 'lavender': name = '淡紫'; break;
      case 'green': name = '护眼绿'; break; case 'mint': name = '薄荷绿'; break;
      case 'blue': name = '蓝色'; break; case 'rose': name = '玫瑰色'; break; case 'night': name = '夜间'; break;
      case 'texture-linen': name = '亚麻纹理'; break; case 'texture-grain': name = '颗粒纹理'; break;
      case 'texture-fiber': name = '纤维纹理'; break; case 'texture-wave': name = '波浪纹理'; break;
      case 'texture-plaid': name = '网格纹理'; break; case 'texture-leaf': name = '叶片纹理'; break;
      default: break;
    }
    return name + (this.themeSelected(theme) ? '，已选中' : '');
  }
  @Builder themeChip(theme: string, size: number) {
    Row().width(size).height(size).backgroundColor(this.themeColor(theme)).borderRadius(size / 2).border({ width: this.themeSelected(theme) ? 2 : 0.5, color: this.themeSelected(theme) ? this.tv().accent : this.tv().border }).responseRegion({ x: -(READER_OVERLAY_TOUCH - size) / 2, y: -(READER_OVERLAY_TOUCH - size) / 2, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).id('readingTheme_' + theme).accessibilityText(this.themeAccessibilityLabel(theme)).accessibilitySelected(this.themeSelected(theme)).onClick(() => this.chooseTheme(theme))
  }
  private textureSource(theme: string): Resource {
    const key = readerTextureKey(theme);
    if (key === 'grain') { return $r('app.media.reader_texture_grain'); }
    if (key === 'fiber') { return $r('app.media.reader_texture_fiber'); }
    if (key === 'wave') { return $r('app.media.reader_texture_wave'); }
    if (key === 'plaid') { return $r('app.media.reader_texture_plaid'); }
    if (key === 'leaf') { return $r('app.media.reader_texture_leaf'); }
    return $r('app.media.reader_texture_linen');
  }
  @Builder textureBackdrop(theme: string) {
    if (readerTextureIsFullPage(theme)) {
      Column().width('100%').height('100%').backgroundColor(this.themeColor(theme)).backgroundImage(this.textureSource(theme), ImageRepeat.NoRepeat).backgroundImageSize(ImageSize.Contain).backgroundImagePosition(Alignment.Center)
        .transition(TransitionEffect.IDENTITY).hitTestBehavior(HitTestMode.None).enabled(false).accessibilityLevel('no-hide-descendants')
    } else {
      Column().width('100%').height('100%').backgroundColor(this.themeColor(theme)).backgroundImage(this.textureSource(theme), ImageRepeat.XY).backgroundImageSize({ width: 220, height: 220 })
        .transition(TransitionEffect.IDENTITY).hitTestBehavior(HitTestMode.None).enabled(false).accessibilityLevel('no-hide-descendants')
    }
  }
  @Builder imageBackdrop() {
    Stack() {
      Image(this.backgroundImageUri()).width('100%').height('100%').objectFit(ImageFit.Cover)
      Column().width('100%').height('100%').backgroundColor(READER_IMAGE_SCRIM)
    }.width('100%').height('100%').hitTestBehavior(HitTestMode.None).enabled(false).accessibilityLevel('no-hide-descendants')
  }
  @Builder customThemeChip() {
    Stack({ alignContent: Alignment.Center }) {
      Row()
        .id('readingThemeCustomDot')
        .width(28)
        .height(28)
        .borderRadius(14)
        .clip(true)
        .sweepGradient({ center: ['50%', '50%'], end: 360, colors: [['#ff6b6b', 0], ['#ffd96b', 0.17], ['#80c97c', 0.34], ['#6bc9d9', 0.5], ['#8c8ee8', 0.67], ['#d18acb', 0.84], ['#ff6b6b', 1]] })
      Stack({ alignContent: Alignment.Center }) {
        Circle().width(12).height(12).fill(this.customBgColor).stroke('#ffffff').strokeWidth(2)
      }.id('readingThemeCustomCore').width(14).height(14)
    }.width(28).height(28).borderRadius(14)
      .border({ width: this.customThemeSelected() ? 2 : 0, color: this.tv().accent })
      .responseRegion({ x: -(READER_OVERLAY_TOUCH - 28) / 2, y: -(READER_OVERLAY_TOUCH - 28) / 2, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH })
      .id('readingTheme_custom').accessibilityText(appUiText('自选背景颜色', this.appUiLanguage) + (this.customThemeSelected() ? appUiText('，已选中', this.appUiLanguage) : '')).accessibilitySelected(this.customThemeSelected()).onClick(() => this.openCustomBackground())
  }
  @Builder textureChip(theme: string, size: number) {
    Stack({ alignContent: Alignment.Center }) {
      if (readerTextureIsFullPage(theme)) {
        Column().width('100%').height('100%').backgroundColor(this.themeColor(theme)).backgroundImage(this.textureSource(theme), ImageRepeat.NoRepeat).backgroundImageSize(ImageSize.Contain).backgroundImagePosition(Alignment.Center).borderRadius(size / 2)
      } else {
        Column().width('100%').height('100%').backgroundImage(this.textureSource(theme), ImageRepeat.XY).backgroundImageSize({ width: size, height: size }).backgroundColor(this.themeColor(theme)).borderRadius(size / 2)
      }

    }.width(size).height(size).borderRadius(size / 2).clip(true).border({ width: this.themeSelected(theme) ? 2 : 0.5, color: this.themeSelected(theme) ? this.tv().accent : this.tv().border })
      .responseRegion({ x: -(READER_OVERLAY_TOUCH - size) / 2, y: -(READER_OVERLAY_TOUCH - size) / 2, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH })
      .id('readingTheme_' + theme).accessibilityText(this.themeAccessibilityLabel(theme)).accessibilitySelected(this.themeSelected(theme)).onClick(() => this.chooseTheme(theme))
  }
  @Builder backgroundSwatchGrid(themes: string[], includeCustom: boolean, textures: boolean) {
    Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.SpaceBetween }) {
      ForEach(themes, (theme: string) => {
        Column() {
          if (textures) { this.textureChip(theme, 32); } else { this.themeChip(theme, 28); }
        }.width(READER_OVERLAY_TOUCH).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
      }, (theme: string) => theme)
      if (includeCustom) { Column() { this.customThemeChip() }.width(READER_OVERLAY_TOUCH).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center) }
    }.width('100%')
  }
  @Builder primaryPreset(index: number) {
    Button() {
      Column({ space: readerPresetIconLineSpace(index) }) {
        ForEach(READER_STYLE_PRESET_LINES[index], (line: number) => {
          Row().id('readingPresetLine_' + index + '_' + line).width(READER_STYLE_PRESET_LINE_WIDTH).height(READER_STYLE_PRESET_LINE_HEIGHT).borderRadius(READER_STYLE_PRESET_LINE_HEIGHT / 2).backgroundColor(readerPresetSelected(index, this.lineSpacing, this.paragraphSpacing) ? this.tv().accent : this.tv().icon)
        }, (line: number) => 'presetLine_' + index + '_' + line)
      }.justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center).width(READER_STYLE_PRESET_SIZE).height(READER_STYLE_PRESET_SIZE).backgroundColor(Color.Transparent)
    }.id('readingPreset_' + index).width(READER_OVERLAY_TOUCH).height(READER_OVERLAY_TOUCH).padding(0).backgroundColor(Color.Transparent).align(Alignment.Center).responseRegion({ x: 0, y: 0, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).accessibilityText([appUiText('紧凑排版', this.appUiLanguage), appUiText('舒适排版', this.appUiLanguage), appUiText('宽松排版', this.appUiLanguage)][index] + (readerPresetSelected(index, this.lineSpacing, this.paragraphSpacing) ? appUiText('，已选中', this.appUiLanguage) : '')).onClick(() => this.layoutPreset(index))
  }
  @Builder stylePanel() {
    Column() {
    Column({ space: READER_OVERLAY_SECTION_GAP }) {
      if (this.styleSection !== 4) {
        Row({ space: 8 }) {
          if (this.styleSection) { Button({ type: ButtonType.Circle }) { AppIcon({ name: 'chevron-left', iconSize: 16 }) }.id('readingStyleBack').width(READER_OVERLAY_ICON_VISUAL).height(READER_OVERLAY_ICON_VISUAL).backgroundColor(Color.Transparent).responseRegion({ x: -6, y: -6, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).accessibilityText(appUiText('返回阅读排版上一层', this.appUiLanguage)).onClick(() => this.backReaderStyle()) }
          Text(this.styleSection === 1 ? appUiText('自定义排版', this.appUiLanguage) : this.styleSection === 2 ? appUiText('更多背景', this.appUiLanguage) : this.styleSection === 3 ? appUiText('选择字体', this.appUiLanguage) : this.styleSection === 4 ? appUiText('自选背景', this.appUiLanguage) : appUiText('字体与排版', this.appUiLanguage)).fontSize(16).fontColor(this.fg()).layoutWeight(1)
          if (this.styleSection === 3) {
            Button({ type: ButtonType.Circle }) { AppIcon({ name: 'plus', iconSize: 16 }) }.id('readingFontImport').width(READER_OVERLAY_ICON_VISUAL).height(READER_OVERLAY_ICON_VISUAL).backgroundColor(Color.Transparent).responseRegion({ x: -6, y: -6, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).accessibilityText(appUiText('导入外部字体', this.appUiLanguage)).onClick(() => this.importFont())
          } else if (this.styleSection === 2) {
            Button({ type: ButtonType.Circle }) { AppIcon({ name: 'plus', iconSize: 16 }) }.id('readingBgImport').width(READER_OVERLAY_ICON_VISUAL).height(READER_OVERLAY_ICON_VISUAL).backgroundColor(Color.Transparent).responseRegion({ x: -6, y: -6, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).accessibilityText(appUiText('选择外部图片背景', this.appUiLanguage)).onClick(() => this.importBackgroundImage())
          } else {
            Button({ type: ButtonType.Circle }) { AppIcon({ name: 'x', iconSize: 16 }) }.id('readingStyleClose').width(READER_OVERLAY_ICON_VISUAL).height(READER_OVERLAY_ICON_VISUAL).backgroundColor(Color.Transparent).responseRegion({ x: -6, y: -6, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).accessibilityText(appUiText('关闭阅读排版', this.appUiLanguage)).onClick(() => this.closeReaderPrimaryPanel())
          }
        }.width('100%').height(40)
      }
      if (this.styleSection === 4) {
        Row({ space: 8 }) {
          Button({ type: ButtonType.Circle }) { AppIcon({ name: 'chevron-left', iconSize: 16 }) }.id('readingBgBack').width(36).height(36).backgroundColor(Color.Transparent).responseRegion({ x: -4, y: -4, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).accessibilityText(appUiText('返回更多背景', this.appUiLanguage)).onClick(() => this.closeCustomBackground())
          Column({ space: 2 }) {
            Text(appUiText('自定义背景颜色', this.appUiLanguage)).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.fg())
            Text(appUiText('拖动色块选区，滑动明度条调深浅', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted)
          }.alignItems(HorizontalAlign.Start).layoutWeight(1)
          Button({ type: ButtonType.Circle }) { AppIcon({ name: 'check', iconSize: 16, tone: 'accent' }) }.id('readingBgSave').width(36).height(36).backgroundColor(Color.Transparent).responseRegion({ x: -4, y: -4, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).accessibilityText(appUiText('保存自定义背景颜色', this.appUiLanguage)).onClick(() => this.saveCustomBackground())
        }.width('100%').height(44)
      }
      if (this.styleSection === 0) {
        Scroll() {
          Column({ space: READER_OVERLAY_SECTION_GAP }) {
        this.primaryFontSizeRow()
        Row({ space: READER_STYLE_GAP }) {
          Text(appUiText('字体', this.appUiLanguage)).fontSize(this.styleFieldTextSize()).fontColor(this.fg()).width(this.styleRowLabelWidth()).maxLines(1).translate({ y: READER_STYLE_PRIMARY_TEXT_Y })
          Row() {
            Text(this.fontLabel()).id('readingFontName').fontSize(this.styleFieldTextSize()).fontFamily(this.renderFontFamily()).fontColor(this.fg()).layoutWeight(1)
              .maxLines(1).minFontSize(10).maxFontSize(this.styleFieldTextSize()).textAlign(TextAlign.Center).translate({ y: READER_STYLE_PRIMARY_TEXT_Y }).accessibilityText(appUiText('当前字体：', this.appUiLanguage) + this.fontLabel())
            Row({ space: this.primaryStyleRightGap() }) {
              Column() {
                Button(appUiText('繁体', this.appUiLanguage)).id('readingTraditional').height(READER_OVERLAY_ACTION_VISUAL).width(this.primaryStyleActionWidth()).fontSize(this.primaryStyleActionTextSize()).padding({ left: 3, right: 3, top: READER_STYLE_PRIMARY_TEXT_Y * 2, bottom: 0 }).align(Alignment.Center).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH })
              .fontColor(this.traditional ? this.tv().onPrimary : this.fg())
              .backgroundColor(this.traditional ? this.tv().primary : Color.Transparent)
              .accessibilityText(this.traditional ? appUiText('繁体显示已开启', this.appUiLanguage) : appUiText('繁体显示未开启', this.appUiLanguage))
              .onClick(() => this.toggleTraditional())
              }.width(this.primaryStyleLeftPitch()).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
              Column() {
                Button(appUiText('自定义', this.appUiLanguage)).id('readingFontPicker').height(READER_OVERLAY_ACTION_VISUAL).width(this.primaryStyleActionWidth()).fontSize(readerPrimaryFontPickerSize(this.primaryStyleActionWidth())).padding({ left: readerPrimaryFontPickerPadding(this.primaryStyleActionWidth()), right: readerPrimaryFontPickerPadding(this.primaryStyleActionWidth()), top: READER_STYLE_PRIMARY_TEXT_Y * 2, bottom: 0 }).align(Alignment.Center).fontColor(this.fg()).backgroundColor(Color.Transparent).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH })
              .accessibilityText(appUiText('自定义字体，当前', this.appUiLanguage) + this.fontLabel()).onClick(() => { this.styleSection = 3; this.prepareFontCatalog(); })
              }.width(this.primaryStyleLeftPitch()).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
            }.width(this.primaryStyleRightWidth()).height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
          }.layoutWeight(1).height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
        }.width('100%').height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)

        Row({ space: READER_STYLE_GAP }) {
          Text(appUiText('排版', this.appUiLanguage)).fontSize(this.styleFieldTextSize()).fontColor(this.fg()).width(this.styleRowLabelWidth()).maxLines(1).translate({ y: READER_STYLE_PRIMARY_TEXT_Y })
          Row() {
            Row() {
              ForEach(READER_STYLE_PRESET_LINES.slice(0, 2), (lines: number[], index: number) => {
                Column() { this.primaryPreset(index) }.width(this.primaryStyleLeftPitch()).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
              }, (lines: number[], index: number) => 'presetButton_' + index)
            }.layoutWeight(1).height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center).justifyContent(FlexAlign.Center)
            Row({ space: this.primaryStyleRightGap() }) {
              Column() { this.primaryPreset(2) }.width(this.primaryStyleLeftPitch()).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
              Column() {
                Button(appUiText('自定义', this.appUiLanguage)).id('readingCustomLayout').fontSize(this.primaryStyleActionTextSize()).height(READER_OVERLAY_ACTION_VISUAL).width(this.primaryStyleActionWidth()).padding({ left: 4, right: 4, top: READER_STYLE_PRIMARY_TEXT_Y * 2, bottom: 0 }).align(Alignment.Center).fontColor(this.fg()).backgroundColor(Color.Transparent).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH }).onClick(() => this.styleSection = 1)
              }.width(this.primaryStyleLeftPitch()).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
            }.width(this.primaryStyleRightWidth()).height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
          }.layoutWeight(1).height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
        }.width('100%').height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
        Row({ space: READER_STYLE_GAP }) {
          Text(appUiText('背景', this.appUiLanguage)).fontSize(this.styleFieldTextSize()).fontColor(this.fg()).width(this.styleRowLabelWidth()).maxLines(1).translate({ y: READER_STYLE_PRIMARY_TEXT_Y })
          Row() {
            Row() {
              ForEach(['paper', 'white', 'green'], (theme: string) => {
                Column() { this.themeChip(theme, 28) }.width(this.primaryStyleLeftPitch()).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
              })
            }.layoutWeight(1).height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center).justifyContent(FlexAlign.Center)
            Row({ space: this.primaryStyleRightGap() }) {
              Column() { this.themeChip('night', 28) }.width(this.primaryStyleLeftPitch()).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
              Column() {
                Button(appUiText('更多', this.appUiLanguage)).id('readingMoreBackgrounds').fontSize(this.primaryStyleActionTextSize()).height(READER_OVERLAY_ACTION_VISUAL).width(this.primaryStyleActionWidth()).padding({ left: 4, right: 4, top: READER_STYLE_PRIMARY_TEXT_Y * 2, bottom: 0 }).align(Alignment.Center).fontColor(this.fg()).backgroundColor(Color.Transparent).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH }).onClick(() => this.styleSection = 2)
              }.width(this.primaryStyleLeftPitch()).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
            }.width(this.primaryStyleRightWidth()).height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
          }.layoutWeight(1).height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
        }.width('100%').height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
          }.width('100%')
        }.width('100%').layoutWeight(1).scrollBar(BarState.Off)
      } else if (this.styleSection === 1) {
        Scroll() {
          Column({ space: READER_OVERLAY_SECTION_GAP }) {
            this.adjust('字间距', 1, () => { this.letterSpacing = Math.max(0, this.letterSpacing - 0.5); this.repaginate(); }, () => { this.letterSpacing = Math.min(8, this.letterSpacing + 0.5); this.repaginate(); })
            this.adjust('行间距', 2, () => { this.lineSpacing = Math.max(0, this.lineSpacing - 2); this.repaginate(); }, () => { this.lineSpacing = Math.min(32, this.lineSpacing + 2); this.repaginate(); })
            this.adjust('段间距', 3, () => { this.paragraphSpacing = Math.max(0, this.paragraphSpacing - 2); this.repaginate(); }, () => { this.paragraphSpacing = Math.min(40, this.paragraphSpacing + 2); this.repaginate(); })
            this.adjust('左右边距', 4, () => this.changeMargin(true, -2), () => this.changeMargin(true, 2))
            this.adjust('上下边距', 5, () => this.changeMargin(false, -2), () => this.changeMargin(false, 2))
            this.adjust('页眉边距', 6, () => this.changeEdgeMargin(true, -2), () => this.changeEdgeMargin(true, 2))
            this.adjust('页脚边距', 7, () => this.changeEdgeMargin(false, -2), () => this.changeEdgeMargin(false, 2))
          }.width('100%')
        }.width('100%').layoutWeight(1).scrollBar(BarState.Off)
      } else if (this.styleSection === 2) {
        Scroll() {
        Column({ space: 8 }) {
          Text(appUiText('纯色', this.appUiLanguage)).fontSize(11).fontColor(this.tv().muted).width('100%')
          this.backgroundSwatchGrid(['paper', 'white', 'sand', 'beige', 'gray', 'lavender'], false, false)
          this.backgroundSwatchGrid(['green', 'mint', 'blue', 'rose', 'night'], true, false)
          Row() {
            Text(appUiText('纹理', this.appUiLanguage)).fontSize(11).fontColor(this.tv().muted).layoutWeight(1)
            if (this.hasImageBackground()) { Text(appUiText('图片背景已启用 · 选纯色或纹理可移除', this.appUiLanguage)).id('readingBgImageActive').fontSize(10).fontColor(this.tv().muted) }
          }.width('100%').height(16)
          this.backgroundSwatchGrid(READER_TEXTURE_THEMES, false, true)
        }.width('100%')
        }.width('100%').layoutWeight(1).scrollBar(BarState.Off)
      } else if (this.styleSection === 4) {
        Scroll() {
          Column({ space: 8 }) {
            HsvColorPicker({
              themeKey: this.appUiThemeKey,
              color: $customBgColor,
              rectId: 'readingBgRect',
              brightnessId: 'readingBgBrightness',
              hexInputId: 'readingBgHex',
              rgbId: 'readingBgRgb',
              dotId: 'readingBgDot',
              onColorChange: (hex: string): void => { this.customBgColor = hex; }
            })
            Column({ space: 6 }) {
              Row() {
                Text(appUiText('背景预览', this.appUiLanguage)).fontSize(11).fontColor(this.tv().muted).layoutWeight(1)
              }.width('100%').height(16)
              Text(appUiText('山风与书页，让阅读回到文字本身。', this.appUiLanguage))
                .id('readingBgPreview').width('100%')
                .fontSize(this.customBgPreviewFontSize() + 'vp').lineHeight((this.customBgPreviewFontSize() + 5) + 'vp')
                .fontFamily(this.renderFontFamily()).letterSpacing(this.letterSpacing).fontColor(this.customBgPreviewInk())
                .backgroundColor(this.customBgColor).borderRadius(10).border({ width: 1, color: this.tv().border })
                .padding({ left: 10, right: 10, top: 6, bottom: 6 }).maxLines(1)
                .accessibilityText(appUiText('自定义背景预览，当前颜色 ', this.appUiLanguage) + this.customBgColor + appUiText('，文字对比度 ', this.appUiLanguage) + this.customBgPreviewContrast())
              Text(appUiText('返回不保存，点右上角 √ 后应用；正文文字颜色会按背景自动取深色或浅色。', this.appUiLanguage)).fontSize(10).fontColor(this.tv().muted).width('100%').lineHeight(15)
            }.width('100%').alignItems(HorizontalAlign.Start)
          }.width('100%')
        }.width('100%').layoutWeight(1).scrollBar(BarState.Off)
      } else {
        if (!this.fontCatalogReady) {
          Column({ space: 8 }) {
            if (this.fontCatalogError) { Text(this.fontCatalogError).fontSize(13).fontColor(this.tv().muted); Button(appUiText('重试', this.appUiLanguage)).height(44).constraintSize({ minWidth: READER_OVERLAY_TOUCH }).backgroundColor(Color.Transparent).fontColor(this.tv().accent).onClick(() => this.prepareFontCatalog()) }
            else { LoadingProgress().width(20).height(20).color(this.tv().accent); Text(appUiText('正在读取字体', this.appUiLanguage)).fontSize(13).fontColor(this.tv().muted) }
          }.layoutWeight(1).width('100%').justifyContent(FlexAlign.Center)
        } else {
        Scroll() {
          Column({ space: READER_STYLE_FONT_ROW_GAP }) {
            ForEach(this.fontOptions, (option: ReaderFontOption) => {
              Row({ space: READER_FONT_ACTION_GAP }) {
                Row({ space: 8 }) {
                  Column({ space: 3 }) {
                    Row({ space: 3 }) {
                      Text(this.fontOptionLabel(option)).fontSize(15).fontFamily(this.fontPreviewFamily(option)).fontWeight(this.isFontOptionSelected(option) ? FontWeight.Medium : FontWeight.Regular)
                        .fontColor(this.fg()).maxLines(1).minFontSize(12).maxFontSize(15).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
                    }.width('100%')
                    Text(option.registered === false && !option.downloadable ? appUiText('启用后显示字形 · ', this.appUiLanguage) + this.fontOptionDetail(option) : this.fontOptionDetail(option)).fontSize(11).fontColor(this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
                  }.alignItems(HorizontalAlign.Start).layoutWeight(1)
                  Row() {
                    if ((option.installed === false || option.registered === false) && this.hasStaticFontPreview(option.key)) {
                      // Exact public original specimen; no unrelated native font registration.
                      Image(this.staticFontPreview(option.key)).id('readerFontPreview_' + option.key)
                        .width(option.installed === false ? READER_FONT_PREVIEW_STILL_WIDTH : READER_FONT_PREVIEW_SLOT_WIDTH).height(option.installed === false ? READER_FONT_PREVIEW_STILL_HEIGHT : READER_FONT_PREVIEW_STILL_HEIGHT * 1.15).objectFit(ImageFit.Contain)
                        .colorFilter(new ColorFilter(iconTintMatrix(this.fg(), this.tv().dark))).opacity(0.88)
                        .accessibilityText(READER_FONT_PREVIEW_SAMPLE + (option.installed === false ? appUiText('，原字体样张，未下载', this.appUiLanguage) : appUiText('，原字体样张，已下载未启用', this.appUiLanguage))).draggable(false).hitTestBehavior(HitTestMode.None)
                    } else {
                      Text(option.key === 'system' ? appUiText(READER_FONT_PREVIEW_SAMPLE, this.appUiLanguage) : READER_FONT_PREVIEW_SAMPLE).id('readerFontPreview_' + option.key)
                        .fontSize(option.installed === false ? 15 : READER_FONT_PREVIEW_READY_SIZE).fontFamily(this.fontPreviewFamily(option))
                        .fontColor(this.fg()).opacity(0.9).width(readerFontPreviewSlotWidth(option.downloadable === true && option.installed === false, READER_OVERLAY_TOUCH)).textAlign(TextAlign.Center).maxLines(1)
                        .accessibilityText((option.key === 'system' ? appUiText(READER_FONT_PREVIEW_SAMPLE, this.appUiLanguage) : READER_FONT_PREVIEW_SAMPLE) + (option.installed === false || option.registered === false ? appUiText('，系统字体示例，启用后显示真实字形', this.appUiLanguage) : appUiText('，真实字体预览', this.appUiLanguage)))
                    }
                  }.width(readerFontPreviewSlotWidth(option.downloadable === true && option.installed === false, READER_OVERLAY_TOUCH)).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)

                }.height('100%').layoutWeight(1)
                  .accessibilityText(this.fontOptionLabel(option) + '，' + this.fontOptionDetail(option) + (option.downloadable && option.installed !== false ? appUiText('，长按可移除', this.appUiLanguage) : '') + (option.installed === false ? appUiText('，未下载', this.appUiLanguage) : this.isFontOptionSelected(option) ? appUiText('，当前使用', this.appUiLanguage) : ''))
                  .borderRadius(12).stateStyles({ normal: { .backgroundColor(Color.Transparent) }, pressed: { .backgroundColor(option.installed === false ? Color.Transparent : this.tv().accentSoft) } })
                  .onClick(() => { if (option.installed !== false) { this.chooseFont(option.family); } })
                  .priorityGesture(LongPressGesture({ repeat: false }).onAction(() => {
                    if (option.downloadable && option.installed !== false) { this.removeReaderFont(option); }
                  }))
                // Only pending downloads render a separate action. Installed
                // samples use the full combined area and remain fully clickable.
                if (option.downloadable && option.installed === false) {
                  Row() {
                    Button({ type: ButtonType.Circle }) {
                      if (this.fontDownloadKey === option.key) { LoadingProgress().width(16).height(16).color(this.tv().accent) }
                      else { AppIcon({ name: 'download', iconSize: 16, tone: 'accent' }) }
                    }.id('readerFontDownload_' + option.key).width(30).height(30).padding(0)
                      .backgroundColor(Color.Transparent).enabled(!this.fontDownloadKey)
                      .responseRegion({ x: -7, y: -7, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH })
                      .accessibilityText((this.fontDownloadKey === option.key ? appUiText('正在下载', this.appUiLanguage) : appUiText('下载', this.appUiLanguage)) + this.fontOptionLabel(option)).onClick(() => this.downloadReaderFont(option))

                  }.id('readerFontAction_' + option.key).width(READER_OVERLAY_TOUCH).height(READER_OVERLAY_TOUCH).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
                }
              }.id('readerFontOption_' + option.key).width('100%').height(READER_STYLE_FONT_ROW_HEIGHT).padding({ left: READER_OVERLAY_CARD_PADDING, right: 6 }).borderRadius(READER_OVERLAY_CARD_RADIUS)
                .backgroundColor(this.isFontOptionSelected(option) ? this.tv().accentSoft : this.buttonBg())
            }, (option: ReaderFontOption) => option.key + ':' + (option.installed === false ? 'download' : option.registered === false ? 'available' : 'ready'))

          }.width('100%')
        }.width('100%').layoutWeight(1).scrollBar(BarState.Off)
        }
      }
    }.id('readingStylePanel').padding({ left: this.styleSection === 2 ? READER_STYLE_BACKGROUND_GUTTER : this.styleSection === 4 ? READER_OVERLAY_GUTTER : READER_STYLE_GRID_GUTTER, right: this.styleSection === 2 ? READER_STYLE_BACKGROUND_GUTTER : this.styleSection === 4 ? READER_OVERLAY_GUTTER : READER_STYLE_GRID_GUTTER, top: READER_OVERLAY_TOP, bottom: READER_OVERLAY_BOTTOM }).width('100%').height('100%').backgroundColor(this.surface()).borderRadius(READER_FLOATING_SHEET_RADIUS).border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).clip(true)
      .onAreaChange((_: Area, area: Area) => {
        const content = Number(area.width) - READER_STYLE_GRID_GUTTER * 2;
        if (content > 0 && Math.abs(content - this.stylePanelWidth) >= 1) { this.stylePanelWidth = content; }
      })
    }.width('100%').height('100%').padding({ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE, top: READER_FLOATING_SHEET_TOP, bottom: 0 }).hitTestBehavior(HitTestMode.Transparent)
  }
  @Builder morePanel() {
    Column() {
    Column({ space: READER_OVERLAY_SECTION_GAP }) {
      this.panelHeader('阅读工具', () => this.closeReaderPrimaryPanel())
      Scroll() {
        Column({ space: READER_OVERLAY_SECTION_GAP }) {
      Row() { Button(appUiText('本书替换规则', this.appUiLanguage)).id('readerBookReplacement').width('100%').height(READER_OVERLAY_ACTION_VISUAL).fontSize(13).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH }).backgroundColor(Color.Transparent).fontColor(this.fg()).onClick(() => { this.requestBookReplacement(); }) }.width('100%').height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
      Row() { Button(appUiText('书籍设置', this.appUiLanguage)).id('readerBookSettings').width('100%').height(READER_OVERLAY_ACTION_VISUAL).fontSize(13).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH }).backgroundColor(Color.Transparent).fontColor(this.fg()).onClick(() => { this.requestBookSettings(); }) }.width('100%').height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
        }.width('100%')
      }.width('100%').layoutWeight(1).scrollBar(BarState.Off)
    }.id('readingMorePanel').padding({ left: READER_OVERLAY_GUTTER, right: READER_OVERLAY_GUTTER, top: READER_OVERLAY_TOP, bottom: READER_OVERLAY_BOTTOM }).width('100%').height('100%').backgroundColor(this.surface()).borderRadius(READER_FLOATING_SHEET_RADIUS).border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).clip(true)
    }.width('100%').height('100%').padding({ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE, top: READER_FLOATING_SHEET_TOP, bottom: 0 }).hitTestBehavior(HitTestMode.Transparent)
  }
  @Builder listeningPanel(generation: number) {
    Column() {
    Column() {
    ListeningPanel({
      floatingCard: true,
      book: this.book,
      onClose: (): void => { if (generation === this.listeningPanelGeneration) { this.closeReaderPrimaryPanel(); } },
      onOpenSettings: (): void => {
        if (generation !== this.listeningPanelGeneration) { return; }
        this.closeReaderPrimaryPanel(false); this.save();
        this.route.push('Settings').catch((): void => { if (this.pageVisible) { this.toast(appUiText('无法打开个人设置', this.appUiLanguage)); } });
      },
      onHighlightColor: (color: string): void => { if (generation === this.listeningPanelGeneration) { this.setHighlightColor(color); } },
      onColorPanel: (open: boolean): void => { if (generation === this.listeningPanelGeneration) { this.listeningColorOpen = open; } },
      onBackHandler: (handler: () => boolean): void => { if (generation === this.listeningPanelGeneration) { this.listeningBackHandler = handler; } },
      onClearBackHandler: (): void => { if (generation === this.listeningPanelGeneration) { this.listeningBackHandler = undefined; } }
    })
    }.width('100%').height('100%').backgroundColor(this.surface()).borderRadius(READER_FLOATING_SHEET_RADIUS).border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).clip(true)
      // Only the real card surface owns touches; the padded outside area still
      // reaches the scrim. Children/scroll/preview stay independently interactive.
      .hitTestBehavior(HitTestMode.BLOCK_HIERARCHY)
    }.width('100%').height('100%').padding({ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE, top: READER_FLOATING_SHEET_TOP, bottom: 0 }).hitTestBehavior(HitTestMode.Transparent)
  }
  @Builder notePanel() {
    Column() {
    Column({ space: READER_OVERLAY_FORM_GAP }) {
      Row({ space: 10 }) {
        Text(appUiText('选中文字笔记', this.appUiLanguage)).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.fg()).layoutWeight(1)
        Button(appUiText('保存', this.appUiLanguage)).id('saveSelectionNote').height(READER_OVERLAY_ACTION_VISUAL).constraintSize({ minWidth: READER_OVERLAY_TOUCH }).fontSize(13).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH }).enabled(this.noteText.trim().length > 0 && !this.noteSaving).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).onClick(() => this.saveNote())
        Button({ type: ButtonType.Circle }) { AppIcon({ name: 'x', iconSize: 16 }) }.id('notePanelClose').width(READER_OVERLAY_ICON_VISUAL).height(READER_OVERLAY_ICON_VISUAL).responseRegion({ x: -readerTouchInset(READER_OVERLAY_ICON_VISUAL), y: -readerTouchInset(READER_OVERLAY_ICON_VISUAL), width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).backgroundColor(Color.Transparent).enabled(!this.noteSaving).accessibilityText(appUiText('关闭笔记', this.appUiLanguage)).onClick(() => { this.requestCloseNote(); })
      }.width('100%').height(READER_OVERLAY_TOUCH)
      Text(this.selectedText).fontSize(13).maxLines(2).fontColor(this.tv().muted).width('100%')
      TextArea({ text: this.noteText, placeholder: appUiText('写下你的想法…', this.appUiLanguage) }).id('selectionNoteInput').layoutWeight(1).maxLength(4000).fontColor(this.fg()).placeholderColor(this.tv().muted).backgroundColor(this.buttonBg()).onChange((value: string) => this.noteText = value)
    }.padding({ left: READER_OVERLAY_GUTTER, right: READER_OVERLAY_GUTTER, top: READER_OVERLAY_TOP, bottom: READER_OVERLAY_BOTTOM }).width('100%').height('100%').backgroundColor(this.surface()).borderRadius(READER_FLOATING_SHEET_RADIUS).border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).clip(true)
    }.width('100%').height('100%').padding({ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE, top: READER_FLOATING_SHEET_TOP, bottom: READER_FLOATING_SHEET_BOTTOM })
  }
  private async saveNote(): Promise<void> {
    if (!this.noteText.trim() || this.noteSaving) { return; } this.noteSaving = true;
    try { const anchor = JSON.parse(JSON.stringify(this.book)) as Book; anchor.paragraph = this.selectedParagraph; anchor.character = this.selectedCharacter;
      const quote = this.selectedText; const draft = this.noteText.trim();
      const pending = this.detailsTasks.get(2); if (pending) { await pending; }
      if (this.readerDisposed) { return; }
      await Library.note(anchor, quote, draft); const after = this.detailsTasks.get(2); if (after) { await after; }
      if (this.detailsReady[2] && !this.readerDisposed) { this.publishNotes(await Library.notes(this.book.id)); } this.showNote = false; this.toast(appUiText('笔记已保存', this.appUiLanguage)); }
    catch (e) { this.toast((e as Error).message); }
    finally { this.noteSaving = false; }
  }
  private singleImagePage(blocks: PageBlock[]): boolean {
    return blocks.length === 1 && blocks[0].rich && blocks[0].richKind === 'image';
  }
  private inlineImageZoomTouchWidth(block:PageBlock):number {
    // The image is centered in the same body width as the three tap zones.
    // Only the intersection with the middle zone arbitrates double vs single.
    return Math.max(0,Math.min(block.imageWidth,(this.bodyWidth+this.horizontalMargin*2)/3));
  }
  private observeInlineImage(event:TouchEvent):void{
    // Guard the ancestor native onClick while the child's exclusive tap group
    // decides whether it was a single or double tap. Do not consume touch/pan.
    if(event.type!==TouchType.Down&&event.type!==TouchType.Up)return;
    const point=event.changedTouches[0];
    if(!point)return;
    this.inlineTapX=point.windowX;this.inlineTapY=point.windowY;this.inlineTapUntil=Date.now()+500;
  }
  private openInlineZoom(block:PageBlock):void{
    if(!this.pageVisible||this.readerDisposed||this.exitingReaderRoute||this.loading||this.error||
      this.readerOverlayActive()||this.hasSelection||this.selectionActive||this.animationTimer>=0||this.dragBlocks.length||
      !block.rich||block.richKind!=='image'||!this.book.cache||!block.imageSrc.startsWith('file://'+this.book.cache+'/')||block.imageSrc.includes('/../'))return;
    const ratio=block.imageHeight/Math.max(1,block.imageWidth);
    if(!Number.isFinite(ratio)||ratio<=0)return;
    this.inlineZoomAlt=block.imageAlt;this.inlineZoomRatio=ratio;
    this.inlineZoomUri=block.imageSrc;this.cancelProgressSeek();this.pauseBackground();
  }
  private closeInlineZoom():void{
    this.inlineZoomUri='';this.inlineTapUntil=Date.now()+300;this.syncVolumeKeys();
  }
  private async saveInlineImage(uri:string,toGallery:boolean=true):Promise<void>{
    if(this.inlineImageSaving||this.readerDisposed||this.exitingReaderRoute||!uri.startsWith('file://'+this.book.cache+'/'))return;
    const bookId=this.book.id;
    const path=uri.substring(7);
    this.inlineImageSaving=true;
    const active=():boolean=>!this.readerDisposed&&!this.exitingReaderRoute&&this.book.id===bookId;
    try{
      const source:ImageSaveSource={path:path,name:path.substring(path.lastIndexOf('/')+1)};
      const saved=toGallery?await ImageLocalSave.saveGallery(this.context(),source,active):await ImageLocalSave.save(this.context(),source,active);
      if(saved&&active())this.toast(toGallery?'已保存到图库':'图片已保存');
    }catch(e){if(active()){const message=(e as Error).message;this.toast(message==='图库不支持此图片格式，请保存到文件'||message==='图库保存不可用，请保存到文件'?message:appUiText('图片保存失败，请重试', this.appUiLanguage));}}
    finally{this.inlineImageSaving=false;}
  }
  @Builder inlineImageMenu(block:PageBlock){
    Menu(){
      MenuItem({content:appUiText('保存到图库', this.appUiLanguage)}).id('readerInlineImageSaveGallery').enabled(!this.inlineImageSaving).onClick(()=>this.saveInlineImage(block.imageSrc,true))
      MenuItem({content:appUiText('保存到文件', this.appUiLanguage)}).id('readerInlineImageSave').enabled(!this.inlineImageSaving).onClick(()=>this.saveInlineImage(block.imageSrc,false))
    }
  }
  @Builder richImageBlock(block: PageBlock, gap: number) {
    Column() {
      Stack({alignContent:Alignment.Center}) {
      Image(block.imageSrc).id('epubImage_' + block.paragraph + '_' + block.richExtraIndex).width(block.imageWidth).height(block.imageHeight).objectFit(ImageFit.Contain)
        .sourceSize({ width: Math.max(1, Math.ceil(block.imageWidth * 1.25)), height: Math.max(1, Math.ceil(block.imageHeight * 1.25)) })
        .syncLoad(false).interpolation(ImageInterpolation.Medium).accessibilityText(block.imageAlt || appUiText('插图', this.appUiLanguage))
        .draggable(false)
      // A center-only gesture target leaves both side thirds on the ordinary
      // immediate native reader click/pan path. Its visual footprint is zero.
      Row().width(this.inlineImageZoomTouchWidth(block)).height(block.imageHeight).backgroundColor(Color.Transparent)
        .onTouch((event:TouchEvent)=>this.observeInlineImage(event))
        .gesture(GestureGroup(GestureMode.Exclusive,
          TapGesture({count:2,fingers:1}).onAction(()=>this.openInlineZoom(block)),
          TapGesture({count:1,fingers:1}).onAction((event:GestureEvent)=>{
            if(event.fingerList.length){const f=event.fingerList[0];this.tap(f.globalX,f.globalY,true);}
          })))
      }.width(block.imageWidth).height(block.imageHeight)
        .bindContextMenu(this.inlineImageMenu(block),ResponseType.LongPress)
    }.width('100%').height(this.blockHeight(block, gap)).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
  }
  @Builder richRuleBlock(block: PageBlock, gap: number) {
    Column() {
      if (block.ruleStyle === 'dashed') {
        Row({ space: 5 }) {
          ForEach([0, 1, 2, 3, 4, 5, 6, 7], (item: number) => {
            Row().layoutWeight(1).height(1).backgroundColor(block.ruleColor || '#999999')
          }, (item: number) => 'ruleSeg_' + item)
        }.width('100%').opacity(0.6)
      } else {
        Row().width('100%').height(1).backgroundColor(block.ruleColor || '#999999').opacity(0.6)
      }
    }.id('epubRule_' + block.paragraph + '_' + block.richExtraIndex).width('100%').height(this.blockHeight(block, gap)).justifyContent(FlexAlign.Center)
  }
  @Builder previousPageContent(blocks: PageBlock[], gap: number) {
    Column({ space: this.pageGap(gap) }) {
      ForEach(blocks, (block: PageBlock) => {
        Column() {
          if (block.rich && block.richKind === 'image') {
            this.richImageBlock(block, gap)
          } else if (block.rich && block.richKind === 'hr') {
            this.richRuleBlock(block, gap)
          } else {
            Text() {
              if (block.rich) {
                ForEach(this.richSpans(block), (segment: EpubPaintSpan, index: number) => {
                  if (segment.background) {
                    Span(segment.text).fontColor(segment.color).fontSize(segment.fontSize + 'vp').fontWeight(segment.bold ? FontWeight.Bold : FontWeight.Normal).fontStyle(segment.italic ? FontStyle.Italic : FontStyle.Normal).decoration({ type: segment.underline ? TextDecorationType.Underline : (segment.strike ? TextDecorationType.LineThrough : TextDecorationType.None), color: segment.color }).textBackgroundStyle({ color: segment.background, radius: segment.highlight ? 3 : 4 })
                  } else {
                    Span(segment.text).fontColor(segment.color).fontSize(segment.fontSize + 'vp').fontWeight(segment.bold ? FontWeight.Bold : FontWeight.Normal).fontStyle(segment.italic ? FontStyle.Italic : FontStyle.Normal).decoration({ type: segment.underline ? TextDecorationType.Underline : (segment.strike ? TextDecorationType.LineThrough : TextDecorationType.None), color: segment.color })
                  }
                }, (segment: EpubPaintSpan, index: number) => 'prev:' + block.start + ':' + index + ':' + segment.text.length + ':' + (this.speaking ? this.speakingStart + '-' + this.speakingEnd + '-' + this.highlightInk() + '-' + this.highlightColor : '') + ':' + this.selectionEpoch + ':' + this.themeKey)
              } else { Span(block.text) }
              if (!block.rich && block.continues) { ImageSpan($r('app.media.reader_layout_spacer')).size({ width: this.bodyWidth, height: 1 }) }
            }.fontSize(this.blockFontSize(block) + 'vp').fontFamily(this.renderFontFamily()).fontWeight(this.blockFontWeight(block)).fontColor(this.blockTextColor(block)).lineHeight(this.blockLineHeight(block)).letterSpacing(this.letterSpacing).lineSpacing(LengthMetrics.vp(Math.max(0, gap)), { onlyBetweenLines: true }).textIndent(this.blockTextIndent(block)).padding({ left: block.rich ? block.richInsetLeft : 0 }).height(this.blockHeight(block, gap)).align(Alignment.TopStart).textAlign(this.blockTextAlign(block)).wordBreak(WordBreak.NORMAL).attributeModifier(new PunctuationModifier()).width('100%')
            if (block.endsHeading) { Row().width('100%').height(1).backgroundColor(this.bodyFg()).opacity(0.3).margin({ top: 16, bottom: 20 }) }
          }
        }.width('100%')
      }, (block: PageBlock) => 'previous:' + (block.rich ? block.richKind : 'plain') + ':' + block.paragraph + ':' + block.start + ':' + block.richExtraIndex)
    }.padding({ left: this.horizontalMargin, right: this.horizontalMargin, top: this.verticalMargin, bottom: this.singleImagePage(blocks) ? this.verticalMargin : 0 }).width('100%').height('100%').justifyContent(this.singleImagePage(blocks) ? FlexAlign.Center : FlexAlign.Start).backgroundColor(this.contentBg())
  }
  @Builder previousPage() {
    Stack({ alignContent: Alignment.TopStart }) {
      this.previousPageContent(this.previousBlocks, this.previousGap)
      if (this.pageAnimation === 'curl' && this.previousShade > 0) {
        Column().width('100%').height('100%').linearGradient({ angle: this.previousHingeOnRight ? 270 : 90, colors: [['#d9000000', 0.0], ['#a6000000', 0.25], ['#40000000', 0.6], ['#00000000', 1.0]] }).opacity(this.previousShade).hitTestBehavior(HitTestMode.None)
      }
    }.width('100%').height('100%').translate({ x: this.previousShift, y: this.previousY }).opacity(this.previousOpacity)
      .rotate({ x: 0, y: 1, z: 0, angle: this.previousAngle, centerX: this.previousCenterX, perspective: 1000 })
      .zIndex(pageTurnIncomingOnTop(this.pageAnimation, this.turningFromDirection) ? 0 : 1)
      .hitTestBehavior(HitTestMode.None).accessibilityLevel('no-hide-descendants')
  }
  @Builder curlGutterShadow() {
    Column().width('100%').height('100%').linearGradient({ angle: this.previousHingeOnRight ? 270 : 90, colors: [['#b3000000', 0.0], ['#66000000', 0.2], ['#00000000', 0.58], ['#00000000', 1.0]] }).opacity(this.curlGutterShade).hitTestBehavior(HitTestMode.None)
  }
  // N144: the reader has one compact circular listen entry. It always returns to
  // Player (resuming a paused session); while playing, an audio-bars glyph and a
  // gentle breathing/glow animation show that narration is live. X at the opposite
  // corner remains the only control that closes the session.
  @Builder floatingListenButton() {
    Button({ type: ButtonType.Circle }) {
      AppIcon({ name: this.sessionPlaying ? 'audio-lines' : (this.sessionActive ? 'play' : 'headphones'), iconSize: 20, tone: this.sessionActive ? 'accent' : 'normal', themeKey: this.appUiThemeKey })
    }.id('readerFloatingListen').width(46).height(46).responseRegion({ x: -4, y: -4, width: 54, height: 54 }).backgroundColor(this.surface()).border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 })

      .scale({ x: this.sessionPlaying && this.listenPulse ? 1.08 : 1, y: this.sessionPlaying && this.listenPulse ? 1.08 : 1 })
      .opacity(this.sessionPlaying && !this.listenPulse ? 0.86 : 1)
      .animation({ duration: 760, curve: Curve.EaseInOut })

      .hitTestBehavior(HitTestMode.Block)
      .accessibilityText(this.sessionActive ? (this.sessionPlaying ? appUiText('正在朗读，进入听书页', this.appUiLanguage) : appUiText('继续朗读并进入听书页', this.appUiLanguage)) : appUiText('听书', this.appUiLanguage)).onClick(() => { this.handleFloatingListen(); })
  }
  @Builder floatingStopButton() {
    Button({ type: ButtonType.Circle }) {
      AppIcon({ name: 'x', iconSize: 18, themeKey: this.appUiThemeKey })
    }.id('readerFloatingStop').width(46).height(46).responseRegion({ x: -4, y: -4, width: 54, height: 54 }).backgroundColor(this.surface()).border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 })

      .hitTestBehavior(HitTestMode.Block).accessibilityText(appUiText('停止朗读', this.appUiLanguage)).onClick(() => { this.stopSpeechFromFloating(); })
  }
  @Builder floatingListeningCard() {
    Column({ space: 6 }) {
      Row({ space: 8 }) {
        Stack() { AppIcon({ name: this.sessionPlaying ? 'pause' : 'headphones', iconSize: 17, tone: 'accent' }) }.width(32).height(32).borderRadius(16).backgroundColor(Color.Transparent).alignContent(Alignment.Center)
        Column({ space: 1 }) {
          Text(this.floatingTitle()).id('readerFloatingTitle').fontSize(13).fontWeight(FontWeight.Medium).fontColor(this.fg()).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
          Text(appUiText(this.listeningStatusLabel(), this.appUiLanguage) + ' · ' + this.listeningMeta()).id('readerFloatingMeta').fontSize(11).fontColor(this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        AppIcon({ name: 'chevron-right', iconSize: 16 })
      }.id('readerFloatingOpenPlayer').width('100%').constraintSize({ minHeight: 44 }).alignItems(VerticalAlign.Center).onClick(() => { this.openPlayerFromFloating(); })
      Row({ space: 4 }) {
        Button() {
          Row({ space: 2 }) { AppIcon({ name: 'chevron-left', iconSize: 15 }); Text(appUiText('上一句', this.appUiLanguage)).fontSize(12).fontColor(this.fg()) }
        }.id('readerFloatingPrevious').layoutWeight(1).height(44).padding({ left: 4, right: 4 }).backgroundColor(this.tv().surfaceAlt).borderRadius(22).enabled(this.isSpeechSession()).opacity(this.isSpeechSession() ? 1 : 0.4).accessibilityText(appUiText('上一句', this.appUiLanguage)).onClick(() => { this.skipFloatingSentence(-1); })
        Button() {
          Row({ space: 3 }) { AppIcon({ name: this.sessionPlaying ? 'pause' : 'play', iconSize: 15, light: true }); Text(appUiText(this.floatingToggleLabel(), this.appUiLanguage)).fontSize(12).fontWeight(FontWeight.Medium).fontColor(this.tv().onPrimary) }
        }.id('readerFloatingToggle').layoutWeight(1.2).height(44).padding({ left: 6, right: 6 }).backgroundColor(this.tv().primary).borderRadius(22).accessibilityText(this.sessionPlaying ? appUiText('暂停听书', this.appUiLanguage) : this.isSpeechSession() ? appUiText('继续听书', this.appUiLanguage) : appUiText('开始听书', this.appUiLanguage)).onClick(() => { this.toggleSpeech(); })
        Button() {
          Row({ space: 2 }) { Text(appUiText('下一句', this.appUiLanguage)).fontSize(12).fontColor(this.fg()); AppIcon({ name: 'chevron-right', iconSize: 15 }) }
        }.id('readerFloatingNext').layoutWeight(1).height(44).padding({ left: 4, right: 4 }).backgroundColor(this.tv().surfaceAlt).borderRadius(22).enabled(this.isSpeechSession()).opacity(this.isSpeechSession() ? 1 : 0.4).accessibilityText(appUiText('下一句', this.appUiLanguage)).onClick(() => { this.skipFloatingSentence(1); })
      }.width('100%').alignItems(VerticalAlign.Center)
    }.id('readerFloatingListenLegacyCard').width('100%').constraintSize({ maxWidth: 280 }).padding({ left: 12, right: 12, top: 10, bottom: 10 }).backgroundColor(this.surface()).borderRadius(20).border({ width: 1, color: this.tv().border }).shadow({ radius: 16, color: '#2b1f2b23', offsetY: 5 })
  }
  private recordFirstBodyLayout(block:PageBlock,width:number,height:number):void {
    const first=this.blocks[0];
    if (this.firstBodyLayoutRecorded || !this.readReadyRecorded || !this.pageVisible || this.readerDisposed ||
      !first || first.paragraph!==block.paragraph || first.start!==block.start || first.richExtraIndex!==block.richExtraIndex ||
      !Number.isFinite(width) || !Number.isFinite(height) || width<=0 || height<=0) { return; }
    this.firstBodyLayoutRecorded=true;
    const now=Date.now();
    console.info('R3READUI stage=firstBlockLayout readerMs='+(now-this.readStartedAt)+
      ' routeMs='+(this.shelfOpenStartedAt?now-this.shelfOpenStartedAt:-1)+
      ' readyToLayoutMs='+(now-this.readPageReadyAt)+' format='+this.book.format+' kind='+(block.rich?block.richKind:'text'));
  }
  @Builder activePageContent() {
            Column({ space: this.pageGap(this.bottomGap) }) {
              ForEach(this.blocks, (block: PageBlock) => {
                Column() {
                  if (block.rich && block.richKind === 'image') {
                    this.richImageBlock(block, this.bottomGap)
                  } else if (block.rich && block.richKind === 'hr') {
                    this.richRuleBlock(block, this.bottomGap)
                  } else {
                    Text(undefined, { controller: this.textController(block) }) {
                      if (block.rich) {
                        ForEach(this.richSpans(block), (segment: EpubPaintSpan, index: number) => {
                          if (segment.href) {
                            if (segment.background) {
                              Span(segment.text).fontColor(segment.color).fontSize(segment.fontSize + 'vp').fontWeight(segment.bold ? FontWeight.Bold : FontWeight.Normal).fontStyle(segment.italic ? FontStyle.Italic : FontStyle.Normal).decoration({ type: segment.underline ? TextDecorationType.Underline : (segment.strike ? TextDecorationType.LineThrough : TextDecorationType.None), color: segment.color }).textBackgroundStyle({ color: segment.background, radius: segment.highlight ? 3 : 4 }).id('epubLink_' + block.paragraph + '_' + block.start + '_' + index).onClick((): void => { this.followEpubLink(segment.href); })
                            } else {
                              Span(segment.text).fontColor(segment.color).fontSize(segment.fontSize + 'vp').fontWeight(segment.bold ? FontWeight.Bold : FontWeight.Normal).fontStyle(segment.italic ? FontStyle.Italic : FontStyle.Normal).decoration({ type: segment.underline ? TextDecorationType.Underline : (segment.strike ? TextDecorationType.LineThrough : TextDecorationType.None), color: segment.color }).id('epubLink_' + block.paragraph + '_' + block.start + '_' + index).onClick((): void => { this.followEpubLink(segment.href); })
                            }
                          } else if (segment.background) {
                            Span(segment.text).fontColor(segment.color).fontSize(segment.fontSize + 'vp').fontWeight(segment.bold ? FontWeight.Bold : FontWeight.Normal).fontStyle(segment.italic ? FontStyle.Italic : FontStyle.Normal).decoration({ type: segment.underline ? TextDecorationType.Underline : (segment.strike ? TextDecorationType.LineThrough : TextDecorationType.None), color: segment.color }).textBackgroundStyle({ color: segment.background, radius: segment.highlight ? 3 : 4 })
                          } else {
                            Span(segment.text).fontColor(segment.color).fontSize(segment.fontSize + 'vp').fontWeight(segment.bold ? FontWeight.Bold : FontWeight.Normal).fontStyle(segment.italic ? FontStyle.Italic : FontStyle.Normal).decoration({ type: segment.underline ? TextDecorationType.Underline : (segment.strike ? TextDecorationType.LineThrough : TextDecorationType.None), color: segment.color })
                          }
                        }, (segment: EpubPaintSpan, index: number) => 'cur:' + block.start + ':' + index + ':' + segment.text.length + ':' + (this.speaking ? this.speakingStart + '-' + this.speakingEnd + '-' + this.highlightInk() + '-' + this.highlightColor : '') + ':' + this.selectionEpoch + ':' + this.themeKey)
                      } else if (this.highlight(block)) {
                        Span(block.text.substring(0, this.highlightBegin(block)))
                        Span(block.text.substring(this.highlightBegin(block), this.highlightEnd(block))).fontColor(this.highlightInk()).textBackgroundStyle({ color: speechHighlightBackground(this.highlightColor), radius: 3 })
                        Span(block.text.substring(this.highlightEnd(block)))
                      } else { Span(block.text) }
                      if (!block.rich && block.continues) { ImageSpan($r('app.media.reader_layout_spacer')).size({ width: this.bodyWidth, height: 1 }) }
                    }.id('paragraph_' + block.paragraph + '_' + block.start).fontSize(this.blockFontSize(block) + 'vp').fontFamily(this.renderFontFamily()).fontWeight(this.blockFontWeight(block)).fontColor(this.blockTextColor(block)).lineHeight(this.blockLineHeight(block)).letterSpacing(this.letterSpacing).lineSpacing(LengthMetrics.vp(Math.max(0, this.bottomGap)), { onlyBetweenLines: true }).textIndent(this.blockTextIndent(block)).padding({ left: block.rich ? block.richInsetLeft : 0 }).height(this.blockHeight(block, this.bottomGap)).align(Alignment.TopStart).textAlign(this.blockTextAlign(block)).wordBreak(WordBreak.NORMAL).attributeModifier(new PunctuationModifier()).width('100%').accessibilityText(block.text).copyOption(CopyOptions.LocalDevice)
                    .onClick((event: ClickEvent) => this.tap(event.windowX,event.windowY))
                    .onTouch((event: TouchEvent) => this.observeSelectionTouch(block, event))
                    .onTextSelectionChange((start: number, end: number) => this.selectText(block, start, end))
                    .bindSelectionMenu(TextSpanType.TEXT, this.selectionMenuAnchor(), TextResponseType.LONG_PRESS, { onAppear: (): void => this.selectionMenuAppeared(block), onDisappear: (): void => this.selectionMenuDisappeared(block) })
                    if (block.endsHeading) { Row().id('readerChapterDivider').width('100%').height(1).backgroundColor(this.bodyFg()).opacity(0.3).margin({ top: 16, bottom: 20 }) }
                  }
                }.width('100%').onAreaChange((_old:Area,next:Area):void=>{this.recordFirstBodyLayout(block,Number(next.width),Number(next.height));})
              }, (block: PageBlock) => this.book.chapter + ':' + (block.rich ? block.richKind : 'plain') + ':' + block.paragraph + ':' + block.start + ':' + block.richExtraIndex + ':' + this.pageLayoutGeneration + ':' + this.selectionEpoch)
            }.id('readerContent').enabled(!this.loading).padding({ left: this.horizontalMargin, right: this.horizontalMargin, top: this.verticalMargin, bottom: this.singleImagePage(this.blocks) ? this.verticalMargin : 0 }).width('100%').height('100%').justifyContent(this.singleImagePage(this.blocks) ? FlexAlign.Center : FlexAlign.Start).backgroundColor(this.contentBg())
  }
  @Builder continuousReading() {
    List({ scroller: this.continuousList, initialIndex: this.continuousIndex }) {
      LazyForEach(this.continuousPages, (item: ReaderScrollPage) => {
        ListItem() {
          Stack() {
            if (item.chapter === this.book.chapter && item.index === this.page) { this.activePageContent() }
            else { this.previousPageContent(item.page.blocks, bottomAlignmentGap(item.page, this.bodyHeight - 2, this.bottomAlign, 37)) }
          }.width('100%').height(Math.max(1, this.bodyHeight + this.verticalMargin * 2))
        }
      }, (item: ReaderScrollPage): string => item.key)
    }.id('readerContinuousScroll').width('100%').height('100%').listDirection(Axis.Vertical).scrollBar(BarState.Off)
      .clip(true).cachedCount(2, true).maintainVisibleContentPosition(true)
      .onAppear(() => { this.continuousMounted = true; })
      .onDisAppear(() => { this.continuousMounted = false; this.continuousDragging = false; })
      .onWillScroll((_offset: number, _state: ScrollState, source: ScrollSource) => {
        if (source === ScrollSource.DRAG && !this.continuousDragging) {
          this.continuousDragging = true;
          this.followingSpeech = false; this.speechFollowWriteHold=undefined;
          this.lastInteraction = Date.now();
          this.controls = false;
        }
      })
      .onScrollIndex((_start: number, _end: number, center: number) => { this.continuousCenter = this.continuousPages.getData(center); })
      .onScrollStop(() => this.finishContinuousScroll())
  }
  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      Stack({ alignContent: Alignment.TopStart }) {
      // Preserve the normal paper below image/texture and the single content mask.
      Row().width('100%').height('100%').backgroundColor(this.bg()).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
      if (this.hasImageBackground()) { this.imageBackdrop() }
      else if (this.hasTexture()) {
        ForEach([this.themeKey], (theme: string) => { this.textureBackdrop(theme) }, (theme: string) => theme)
      }
      }.id('readerPaperFrame').width('100%').height(this.readerPaperFrameHeight()).hitTestBehavior(HitTestMode.None)
      Stack({ alignContent: Alignment.TopStart }) {
      Column() {
        Row() {
          Text(this.headerTitle()).id('readerPageHeader').fontSize(12).fontColor(this.bodyFg()).opacity(readerHeaderOpacity()).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
          if (this.marked) { Row() { AppIcon({ name: 'bookmark-page', iconSize: 20, light: this.hasImageBackground(), tone: 'accent', themeKey: this.themeKey }) }.id('pageBookmarkFlag').width(28).height(READER_HEADER_BASE_HEIGHT).responseRegion({ x: -8, y: 0, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH }).accessibilityText(appUiText('删除当前页书签', this.appUiLanguage)).borderRadius(6).justifyContent(FlexAlign.Center).stateStyles({ normal: { .backgroundColor(Color.Transparent) }, pressed: { .backgroundColor(appThemeFor(this.pageIconThemeKey()).accentSoft) } }).onClick(() => this.bookmark()) }
        }.id('readerHeaderFrame').height(READER_HEADER_BASE_HEIGHT + this.headerMargin).padding({ left: this.horizontalMargin, right: this.horizontalMargin, bottom: this.headerMargin }).width('100%')
          .alignItems(VerticalAlign.Top)
          .hitTestBehavior(this.controls ? HitTestMode.None : HitTestMode.Default)
        Stack({ alignContent: Alignment.TopStart }) {
          if (this.pageAnimation === 'scroll' && this.continuousReady && !this.error) {
            this.continuousReading()
          } else {
          if (this.dragBlocks.length) {
            Stack() {
              this.previousPageContent(this.dragBlocks, this.dragGap)
            }.width('100%').height('100%')
              .translate({ x: this.pageDragFrame().pageShift, y: this.pageDragFrame().pageY })
              .opacity(this.pageDragFrame().pageOpacity)
              .zIndex(pageTurnIncomingOnTop(this.pageAnimation, this.dragDirection) ? 1 : 0)
              .hitTestBehavior(HitTestMode.None).accessibilityLevel('no-hide-descendants')
          }
          if (this.previousBlocks.length && this.pageAnimation !== 'curl') { this.previousPage() }
          if (this.error) { Text(appUiText(this.error, this.appUiLanguage)).fontSize(15).fontColor(this.bodyFg()).padding(24) }
          else {
            Stack() { this.activePageContent() }.width('100%').height('100%')
              .opacity(this.dragBlocks.length && this.curlSnapshot ? 0 : this.pageOpacity)
              .translate({ x: this.dragBlocks.length ? this.pageDragFrame().previousShift : this.pageShift,
                y: this.dragBlocks.length ? this.pageDragFrame().previousY : this.pageY })
              .zIndex(this.dragBlocks.length && !pageTurnIncomingOnTop(this.pageAnimation, this.dragDirection) ? 1 : 0)
          }
          if (this.curlSnapshot && (this.previousBlocks.length || this.dragBlocks.length)) {
            Stack() {
              ReaderPageCurl({ snapshot: this.curlSnapshot, turnDirection: this.dragBlocks.length ? this.dragDirection : this.turningFromDirection,
                topCorner: this.touchY < (this.bodyHeight + this.verticalMargin * 2) / 2, paper: this.bg(), progress: this.curlProgress })
            }.width('100%').height('100%').zIndex(2).hitTestBehavior(HitTestMode.None)
          } else if (this.previousBlocks.length && this.pageAnimation === 'curl') {
            if (this.curlGutterShade > 0) { this.curlGutterShadow() }
            this.previousPage()
          }
          }
        }.id('readerTapSurface').layoutWeight(1).width('100%').clip(true).onClick((event: ClickEvent) => this.tap(event.windowX,event.windowY))
          .onTouch((event: TouchEvent) => {
            const point = event.touches[0]; if (!point) { return; }
            // A new touch must not inherit the previous drag's click suppression window.
            if (event.type === TouchType.Down) { this.touchX = point.x; this.touchY = point.y; this.suppressTapUntil = 0; }
            else if (event.type === TouchType.Move && (Math.abs(point.x - this.touchX) > 12 || Math.abs(point.y - this.touchY) > 12)) { this.suppressTapUntil = Date.now() + 400; }
          })
          .gesture(PanGesture({ direction: this.pageAnimation === 'scroll' ? PanDirection.None : PanDirection.All, distance: 10 })
            .onActionStart(() => this.pagePanStart())
            .onActionUpdate((event: GestureEvent) => this.pagePanUpdate(event))
            .onActionEnd((event: GestureEvent) => this.pagePanFinish(event))
            .onActionCancel(() => this.pagePanFinish()))
          .onAreaChange((_: Area, area: Area) => this.resize(Number(area.width), Number(area.height)))
        Row() {
          Text(this.book.title).fontSize(10).fontColor(this.bodyFg()).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
          Text(this.readerFooterPageText()).id('readerPageCounter').fontColor(this.bodyFg()).fontSize(10).margin({ left: 16 }).accessibilityText(this.readerFooterPageReady() ? appUiText('全书第 ', this.appUiLanguage) + this.wholePage + appUiText(' 页，共 ', this.appUiLanguage) + this.wholeTotal + appUiText(' 页', this.appUiLanguage) : '').accessibilityLevel(this.readerFooterPageReady() ? 'auto' : 'no')
        }.id('readerFooterFrame').opacity(0.5).height(READER_FOOTER_BASE_HEIGHT + this.footerMargin).width('100%').padding({ left: this.horizontalMargin, right: this.horizontalMargin, top: this.footerMargin })
          .alignItems(VerticalAlign.Bottom)
      }.height(this.readerStableContentHeight()).width(this.readerStableContentWidth()).translate({ y: this.pullOffset })
        .accessibilityLevel(this.readerPrimaryPanelActive() || this.showSearch || this.inlineZoomUri ? 'no-hide-descendants' : 'auto')
      }.id('readerBodySafeFrame').width('100%').height(this.readerPaperFrameHeight()).padding({ top: this.readerStatusInset, bottom: this.readerNavigationInset }).hitTestBehavior(HitTestMode.Transparent)
      // One visual frame shades the actual reading content and both physical
      // system-bar bands; the chrome's separate transparent click interceptors
      // never paint or alter the page's safe-area budget.
      if (this.showSearch) {
        Column().id('readerSearchScrim').width('100%').height('100%').backgroundColor('#66000000')
          .hitTestBehavior(HitTestMode.None).accessibilityLevel('no').transition(menuBackdropTransition())
      } else if (this.readerPrimaryPanelActive()) {
        Column().id('readerWindowScrim').width('100%').height('100%').backgroundColor(READER_PRIMARY_PANEL_SCRIM)
          .hitTestBehavior(HitTestMode.None).accessibilityLevel('no').transition(menuBackdropTransition())
      }
      Stack({ alignContent: Alignment.TopStart }) {
      if (this.pullOffset > 0) { Row({ space: 8 }) { AppIcon({ name: 'bookmark', iconSize: 18, light: this.hasImageBackground(), themeKey: this.themeKey }); Text(this.marked ? appUiText('下拉移除书签', this.appUiLanguage) : appUiText('下拉添加书签', this.appUiLanguage)).fontSize(12).fontColor(this.bodyFg()) }.width('100%').height(this.pullOffset).justifyContent(FlexAlign.Center).opacity(Math.min(1, this.pullOffset / 40)) }
        Column() {
          Row() {
            Button({ type: ButtonType.Circle }) { Stack({ alignContent: Alignment.Center }) { AppIcon({ name: 'chevron-left', iconSize: 20, centeredBack: true, themeKey: this.appUiThemeKey }) }.width(20).height(20).hitTestBehavior(HitTestMode.None) }.id('readerBack').width(40).height(40).padding(0).responseRegion({ x: -4, y: -4, width: 48, height: 48 }).backgroundColor(this.surface()).border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).accessibilityText(appUiText('返回书架', this.appUiLanguage)).onClick(() => this.leaveReaderRoute())
            Row() {
              Row() {
                Text(this.headerTitle()).id('readerToolbarTitle').fontSize(14).fontColor(this.fg()).flexShrink(1).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
              }.height(34).padding({ left: 12, right: 12 }).backgroundColor(this.surface()).borderRadius(17).border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).constraintSize({ maxWidth: '100%' }).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
            }.layoutWeight(1).padding({ left: 8, right: 8 }).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
            Button({ type: ButtonType.Circle }) { AppIcon({ name: 'search', iconSize: 18, themeKey: this.appUiThemeKey }) }.id('readerSearch').width(40).height(40).responseRegion({ x: -4, y: -4, width: 48, height: 48 }).backgroundColor(this.surface()).border({ width: 0.5, color: this.tv().border }).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).accessibilityText(appUiText('书内检索', this.appUiLanguage)).onClick(() => this.openSearch())
          }.id('readerTopToolbar').width('100%').height(READER_TOOLBAR_HEIGHT).padding({ left: 8, right: 8 })
            .opacity(this.controls ? 1 : 0).animation({ duration: READER_TOOLBAR_MS, curve: Curve.EaseOut }).translate({ y: this.controls ? 0 : -READER_TOP_TOOLBAR_OFFSET }).animation({ curve: popupSpringCurve() })
        }.width('100%').height(READER_TOOLBAR_HEIGHT).enabled(this.controls).hitTestBehavior(this.controls ? HitTestMode.Transparent : HitTestMode.None).accessibilityLevel(this.controls ? 'auto' : 'no-hide-descendants')
      // Primary controls are sibling overlays, above one click-blocking mask.
      // The lower action card is one persistent node; only its upper slot swaps.
      if (this.readerPrimaryPanelActive()) {
        // One full-content mask covers header, body and footer. Its condition
        // remains true while swapping cards, so only open/close fades run.
        Column().id('readerPrimaryPanelMask').width('100%').height('100%').backgroundColor(Color.Transparent)
          .onClick(() => this.closeReaderPrimaryPanel())
      }
      Column() {
        Stack({ alignContent: Alignment.Bottom }) {
          // Keep progress mounted beneath the mutually exclusive panel. Its opaque slot surface
          // survives the handoff while only the old controls fade and lose input; the rising
          // panel covers it at the shared bottom anchor (no uncovered page frame).
          Column() {
          // N134: no horizontal listening card. Keep the compact listen circle at
          // the lower right and restore the independent X at the opposite corner.
          Row() {
            if (this.sessionActive) { this.floatingStopButton() }
            Blank()
            this.floatingListenButton()
          }.width('100%').alignItems(VerticalAlign.Bottom).padding({ left: 12, right: 16, bottom: 10 })
            .opacity(this.controls && !this.readerPrimaryPanelActive() ? 1 : 0).animation({ duration: READER_TOOLBAR_MS, curve: Curve.EaseOut }).translate({ y: this.controls || this.readerPrimaryPanelActive() || this.hideReadingStatusBar ? 0 : READER_TOOLBAR_OFFSET }).animation({ curve: popupSpringCurve() })
          Column() {
            Column() {
            Row({ space: 8 }) {
              Button() { AppIcon({ name: 'player-chapter-previous', iconSize: 20, themeKey: this.appUiThemeKey }) }.id('readerPrevious').height(READER_OVERLAY_ACTION_VISUAL).constraintSize({ minWidth: READER_OVERLAY_TOUCH }).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH }).padding(0).backgroundColor(Color.Transparent).accessibilityText(appUiText('上一章', this.appUiLanguage)).onClick(() => { this.changeProgressChapter(-1); }).enabled(this.chapterProgressAvailable(-1))
              if (!this.wholeTotal && this.book.chapters.length > 0) {
                Row({ space: 4 }) {
                  Progress({ value: this.countedChapters, total: this.book.chapters.length, type: ProgressType.Linear })
                    .id('readerCountProgress').layoutWeight(1).height(3).color(this.tv().accent).backgroundColor(this.tv().border)
                    .accessibilityText((this.countFailed ? appUiText('页码计算暂停，已计算 ', this.appUiLanguage) : appUiText('正在计算页码，已计算 ', this.appUiLanguage)) + this.countedChapters + appUiText(' 章，共 ', this.appUiLanguage) + this.book.chapters.length + appUiText(' 章', this.appUiLanguage))
                  if (this.countFailed) {
                    Button({ type: ButtonType.Circle }) { AppIcon({ name: 'refresh-cw', iconSize: 16, tone: 'accent' }) }
                      .id('readerCountRetry').width(READER_OVERLAY_TOUCH).height(READER_OVERLAY_TOUCH).padding(0).backgroundColor(Color.Transparent)
                      .accessibilityText(appUiText('重试页码计算', this.appUiLanguage)).onClick(() => { this.countAll(this.layoutGeneration); })
                  }
                }.layoutWeight(1).height(READER_OVERLAY_TOUCH).alignItems(VerticalAlign.Center)
              } else {
              Slider({ value: this.progressSliderValue(), min: 1, max: Math.max(2, this.wholeTotal), step: 1 }).layoutWeight(1).height(READER_OVERLAY_TOUCH).trackThickness(2).blockSize({ width: 14, height: 14 }).selectedColor(this.tv().accent).trackColor(this.tv().border).blockColor(this.tv().accent).enabled(this.progressSeekActive() && this.wholeTotal > 1).id('readerPageSeek').onTouch((event: TouchEvent) => { if (event.type === TouchType.Cancel) { this.cancelProgressSeek(); } }).onChange((value: number, mode: SliderChangeMode) => this.onProgressSeek(value, mode))
              }
              Button() { AppIcon({ name: 'player-chapter-next', iconSize: 20, themeKey: this.appUiThemeKey }) }.id('readerNext').height(READER_OVERLAY_ACTION_VISUAL).constraintSize({ minWidth: READER_OVERLAY_TOUCH }).responseRegion({ x: 0, y: -readerTouchInset(READER_OVERLAY_ACTION_VISUAL), width: '100%', height: READER_OVERLAY_TOUCH }).padding(0).backgroundColor(Color.Transparent).accessibilityText(appUiText('下一章', this.appUiLanguage)).onClick(() => { this.changeProgressChapter(1); }).enabled(this.chapterProgressAvailable(1))
            }.width('100%').height(READER_OVERLAY_TOUCH)
              .opacity(this.controls && !this.readerPrimaryPanelActive() ? 1 : 0)
              .enabled(this.chapterProgressControlsActive() || this.progressSeekActive())
              .animation({ duration: READER_TOOLBAR_MS, curve: Curve.EaseOut })
            }.id('readerProgressControls').width('100%').height(readerFooterCardHeight(READER_OVERLAY_TOUCH))
              .padding({ left: 12, right: 12, top: READER_FOOTER_CARD_PAD, bottom: READER_FOOTER_CARD_PAD })
              .borderRadius(this.readerPrimaryPanelActive() ? READER_FLOATING_SHEET_RADIUS : 18).backgroundColor(this.surface())
              .opacity(this.controls || this.readerPrimaryPanelActive() ? 1 : 0)
              .animation({ duration: READER_TOOLBAR_MS, curve: Curve.EaseOut })
              .translate({ y: this.controls || this.readerPrimaryPanelActive() ? 0 : READER_TOOLBAR_OFFSET }).animation({ curve: popupSpringCurve() })
          }.width('100%').padding({ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE }).hitTestBehavior(HitTestMode.Transparent)
          }.width('100%').hitTestBehavior(this.controls && !this.readerPrimaryPanelActive() ? HitTestMode.Transparent : HitTestMode.None)
            .accessibilityLevel(this.controls && !this.readerPrimaryPanelActive() ? 'auto' : 'no-hide-descendants')
        if (this.readerPrimaryPanelActive()) {
          Column() {
            if (this.drawer) {
              Column() { this.catalog() }.width('100%').height('100%').hitTestBehavior(HitTestMode.Transparent)
                .transition(TransitionEffect.OPACITY.animation({ duration: DIRECTORY_MENU_MS, curve: Curve.FastOutSlowIn }))
            } else if (this.showStyle) {
              Column() { this.stylePanel() }.width('100%').height(readerStylePanelHeight(this.styleSection) + READER_FLOATING_SHEET_TOP)
                .constraintSize({ maxHeight: '100%' }).hitTestBehavior(HitTestMode.Transparent)
                .transition(TransitionEffect.OPACITY.animation({ duration: DIRECTORY_MENU_MS, curve: Curve.FastOutSlowIn }))
            } else if (this.showListening) {
              Column() { this.listeningPanel(this.listeningPanelGeneration) }.width('100%').height(listeningPanelHeight(this.listeningColorOpen, READER_FLOATING_SHEET_TOP))
                .constraintSize({ maxHeight: '100%' }).hitTestBehavior(HitTestMode.Transparent)
                .transition(TransitionEffect.OPACITY.animation({ duration: DIRECTORY_MENU_MS, curve: Curve.FastOutSlowIn }))
            } else if (this.showMore) {
              Column() { this.morePanel() }.width('100%').height(READER_MORE_PANEL_HEIGHT + READER_FLOATING_SHEET_TOP)
                .constraintSize({ maxHeight: '100%' }).hitTestBehavior(HitTestMode.Transparent)
                .transition(TransitionEffect.OPACITY.animation({ duration: DIRECTORY_MENU_MS, curve: Curve.FastOutSlowIn }))
            }
          }.id('readerPrimaryPanelSlot').width('100%').height('100%').justifyContent(FlexAlign.End).hitTestBehavior(HitTestMode.Transparent)
            // The slot mounts only for the first primary panel; switching child panels never repeats the rise.
            .transition(toolbarRiseTransition())
        }
        }.width('100%').layoutWeight(1).hitTestBehavior(HitTestMode.Transparent)
        Blank().height(READER_FOOTER_CARD_GAP).hitTestBehavior(HitTestMode.None)
        Column() {
          Column() {
            Row() {
              Column() { AppIcon({ name: 'list', iconSize: 20, tone: this.readerPrimaryPanel() === 'directory' ? 'accent' : 'normal' }) }.height(READER_FOOTER_ACTION_HEIGHT).justifyContent(FlexAlign.Center).layoutWeight(1).id('readerCatalog').accessibilityText(appUiText('目录', this.appUiLanguage) + (this.readerPrimaryPanel() === 'directory' ? appUiText('，已选中', this.appUiLanguage) : '')).borderRadius(READER_FOOTER_ACTION_HEIGHT / 2).stateStyles({ normal: { .backgroundColor(Color.Transparent) }, pressed: { .backgroundColor(this.tv().accentSoft) } }).onClick(() => this.switchReaderPrimaryPanel('directory'))
              Column() { AppIcon({ name: 'type', iconSize: 20, tone: this.readerPrimaryPanel() === 'style' ? 'accent' : 'normal' }) }.height(READER_FOOTER_ACTION_HEIGHT).justifyContent(FlexAlign.Center).layoutWeight(1).id('readerStyle').accessibilityText(appUiText('字体', this.appUiLanguage) + (this.readerPrimaryPanel() === 'style' ? appUiText('，已选中', this.appUiLanguage) : '')).borderRadius(READER_FOOTER_ACTION_HEIGHT / 2).stateStyles({ normal: { .backgroundColor(Color.Transparent) }, pressed: { .backgroundColor(this.tv().accentSoft) } }).onClick(() => this.switchReaderPrimaryPanel('style'))
              Column() { AppIcon({ name: 'headphones', iconSize: 20, tone: this.readerPrimaryPanel() === 'listening' ? 'accent' : 'normal' }) }.height(READER_FOOTER_ACTION_HEIGHT).justifyContent(FlexAlign.Center).layoutWeight(1).id('readerListen').accessibilityText(appUiText('听书', this.appUiLanguage) + (this.readerPrimaryPanel() === 'listening' ? appUiText('，已选中', this.appUiLanguage) : '')).borderRadius(READER_FOOTER_ACTION_HEIGHT / 2).stateStyles({ normal: { .backgroundColor(Color.Transparent) }, pressed: { .backgroundColor(this.tv().accentSoft) } }).onClick(() => this.switchReaderPrimaryPanel('listening'))
              Column() { AppIcon({ name: 'ellipsis', iconSize: 20, tone: this.readerPrimaryPanel() === 'more' ? 'accent' : 'normal' }) }.height(READER_FOOTER_ACTION_HEIGHT).justifyContent(FlexAlign.Center).layoutWeight(1).id('readerMore').accessibilityText(appUiText('更多', this.appUiLanguage) + (this.readerPrimaryPanel() === 'more' ? appUiText('，已选中', this.appUiLanguage) : '')).borderRadius(READER_FOOTER_ACTION_HEIGHT / 2).stateStyles({ normal: { .backgroundColor(Color.Transparent) }, pressed: { .backgroundColor(this.tv().accentSoft) } }).onClick(() => this.switchReaderPrimaryPanel('more'))
            }.width('100%').height(READER_FOOTER_ACTION_HEIGHT)
          }.id('readerBottomControls').width('100%').height(readerFooterCardHeight(READER_FOOTER_ACTION_HEIGHT))
            .padding({ left: 12, right: 12, top: READER_FOOTER_CARD_PAD, bottom: READER_FOOTER_CARD_PAD })
            .borderRadius(18).backgroundColor(this.surface())
            .opacity(this.controls || this.readerPrimaryPanelActive() ? 1 : 0)
              .animation({ duration: READER_TOOLBAR_MS, curve: Curve.EaseOut })
            .translate({ y: this.controls || this.readerPrimaryPanelActive() ? 0 : READER_TOOLBAR_OFFSET }).animation({ curve: popupSpringCurve() })
        }.width('100%').padding({ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE }).hitTestBehavior(HitTestMode.Transparent)
      }.id('readerBottomControlsFrame').width(this.readerStableContentWidth()).height(this.readerControlsContentHeight()).padding({ bottom: READER_FOOTER_BOTTOM_INSET }).backgroundColor(Color.Transparent)
        .enabled(this.controls || this.readerPrimaryPanelActive()).hitTestBehavior(this.controls || this.readerPrimaryPanelActive() ? HitTestMode.Transparent : HitTestMode.None)
        .accessibilityLevel(this.controls || this.readerPrimaryPanelActive() ? 'auto' : 'no-hide-descendants')
      if (this.speaking && !this.controls && !this.readerPrimaryPanelActive() && !this.showSearch && !this.speechOnPage()) {
        // N112: off-page speech actions are a pure overlay. They never enter the
        // page's layout flow, so starting or stopping narration cannot change
        // the body height or repaginate the current page.
        // N125: each action is its own floating pill (same surface, border,
        // radius and shadow language as readerFloatingListen), rather than a
        // full-width strip. They still sit above the body/footer as an overlay.
        Column() {
          Row({ space: 10 }) {
            Button(appUiText('返回朗读页', this.appUiLanguage)).id('readerReturnToSpeech').layoutWeight(1).height(38).fontSize(12).fontWeight(FontWeight.Medium).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).borderRadius(19).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).padding({ left: 12, right: 12 }).onClick(() => this.returnToSpeech())
            Button(appUiText('从本页听', this.appUiLanguage)).id('readerListenFromPage').layoutWeight(1).height(38).fontSize(12).fontWeight(FontWeight.Medium).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).borderRadius(19).shadow({ radius: 10, color: '#2b1f2b23', offsetY: 3 }).padding({ left: 12, right: 12 }).onClick(() => this.listenFromPage())
          }.id('readerAudioActions').width('100%').constraintSize({ maxWidth: 226 }).height(38).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
        }.width('100%').height(this.readerStableContentHeight()).alignItems(HorizontalAlign.Center).justifyContent(FlexAlign.End).padding({ bottom: READER_FOOTER_BASE_HEIGHT + this.footerMargin })
          .hitTestBehavior(HitTestMode.Transparent).accessibilityGroup(false)
      }
      if (this.selectionActive && this.selectedText.length > 0 && !this.readerOverlayActive()) {
        Stack({ alignContent: this.selectionPlacement.above ? Alignment.Bottom : Alignment.Top }) {
          this.selectionMenu()
        }.id('readerSelectionOverlay').width('100%').height(this.selectionPlacement.height)
          .position({ x: 0, y: this.selectionPlacement.y }).padding({ left: 16, right: 16 })
          .hitTestBehavior(HitTestMode.Transparent)
      }
      // Remaining editable native sheets keep separate permanent hosts.
      Row().width(0).height(0).hitTestBehavior(HitTestMode.None)
        .bindSheet($$this.showReplace, this.replacePanel(), { height: (this.creatingReplacement ? 560 : 400) + READER_FLOATING_SHEET_CHROME, showClose: false, keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE, maskColor: Color.Transparent, backgroundColor: Color.Transparent, mode: SheetMode.EMBEDDED, onWillAppear: (): void => { this.beginSearchGeometryHold(); this.applyWindowStyle(); }, onWillDismiss: (action: DismissSheetAction): void => { this.requestCloseReplacement().then((allowed: boolean): void => { if (allowed) { action.dismiss(); } }); }, onWillDisappear: (): void => this.applyWindowStyle(), onDisappear: (): void => this.finishReplacementSheetFlow() })
      // Search remains inline. Native RESIZE drives its available height while
      // the reading page keeps its pre-search fixed geometry. The click mask
      // never scales; only the card uses the shelf menu's top-anchored spring.
      if (this.showSearch) {
        Column().id('readerSearchMask').width(this.readerStableContentWidth()).height(this.searchNativeKeyboardResize ? '100%' : this.readerStableContentHeight()).backgroundColor(Color.Transparent)
          .onClick(() => this.closeSearch()).accessibilityLevel('no')
        Column() { this.searchPanel() }.id('readerSearchOverlay').width(this.readerStableContentWidth()).height(this.readerSearchContentHeight())
          .backgroundColor(Color.Transparent).transition(menuRevealTransition())
          .onAppear((): void => this.onSearchAppear()).onDisAppear((): void => this.onSearchDisappeared())
      }
      }.id('readerChromeSafeFrame').width('100%').height('100%').padding({ top: this.readerStatusInset, bottom: this.readerChromeBottomInset() }).zIndex(1).hitTestBehavior(HitTestMode.Transparent)
      if(this.inlineZoomUri){
        InlineImagePreview({uri:this.inlineZoomUri,alt:this.inlineZoomAlt,ratio:this.inlineZoomRatio,paper:this.pageTopColor(),
          themeKey:this.pageIconThemeKey(),topInset:this.readerStatusInset,saving:this.inlineImageSaving,onSave:(toGallery:boolean)=>this.saveInlineImage(this.inlineZoomUri,toGallery),onClose:()=>this.closeInlineZoom()})
          .zIndex(3)
      }
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.readerStatusInset > 0 ? LayoutPolicy.matchParent : '100%')).backgroundColor(this.pageTopColor())
      .background(this.pageTopColor(), { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.readerStatusInset > 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.readerStatusInset > 0 ? [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] : [])
      .bindSheet($$this.showNote, this.notePanel(), { height: 400 + READER_FLOATING_SHEET_CHROME, showClose: false, keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE, maskColor: Color.Transparent, backgroundColor: Color.Transparent, mode: SheetMode.EMBEDDED, onWillAppear: (): void => { this.beginSearchGeometryHold(); this.applyWindowStyle(); }, onWillDismiss: (action: DismissSheetAction): void => { this.requestCloseNote().then((allowed: boolean): void => { if (allowed) { action.dismiss(); } }); }, onWillDisappear: (): void => this.applyWindowStyle(), onDisappear: (): void => { this.scheduleSearchGeometryRelease(this.searchGeometryToken); this.applyWindowStyle(); } })
  }
}

/** Dispatch by selected book format without putting images through text layout. */
@Component
export struct ReaderFormatBody {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  route: AppRoutePort = new BoundAppRoute({
    active: (): boolean => false,
    push: async (_name: AppRouteName, _params: AppRouteParams): Promise<void> => { throw new Error('Reader route unavailable'); },
    pop: (): void => {}, popToIndex: (): void => {}
  });
  @Prop params: AppRouteParams = {};
  @Prop hostVisible: boolean = true;
  @Prop navigationHidden: boolean = false;
  @State fixed:boolean=false;
  aboutToAppear():void {this.fixed=fixedPageFormat(Library.current?.format||'');}
  build(){
    if(this.fixed){FixedReaderBody({route:this.route,hostVisible:this.hostVisible,params:this.params})}
    else{ReaderBody({route:this.route,hostVisible:this.hostVisible,params:this.params,navigationHidden:this.navigationHidden})}
  }
}

/** Legacy route stays available while the central host validates Reader/Player jointly. */
@Entry
@Component
struct Reader {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @State private params: AppRouteParams = {};
  @State private routerVisible: boolean = false;
  @StorageProp('readingAppActive') foreground: boolean = true;
  private route: AppRoutePort = new BoundAppRoute({
    active: (): boolean => this.routerVisible && this.foreground,
    push: async (name: AppRouteName, params: AppRouteParams): Promise<void> => {
      await this.getUIContext().getRouter().pushUrl({ url: 'pages/' + name, params: params });
    },
    pop: (): void => { this.getUIContext().getRouter().back(); },
    popToIndex: (): void => { this.getUIContext().getRouter().back({ url: 'pages/Index' }); }
  });
  aboutToAppear(): void {
    try { this.params = validateAppRoute('Reader', (this.getUIContext().getRouter().getParams() || {}) as AppRouteParams); }
    catch (_) { this.params = {}; }
  }
  onPageShow(): void { this.routerVisible = true; }
  onPageHide(): void { this.routerVisible = false; }
  aboutToDisappear(): void { this.route.setBackHandler(undefined); this.routerVisible = false; }
  private fromShelfReturn(): boolean { return this.params.fromShelfPlayerReturn === true && parseReaderSpeechAnchor(this.params.readerSpeechAnchor || '') !== undefined; }
  onBackPress(): boolean {
    if (this.fromShelfReturn()) { this.route.backToIndex(); } else { this.route.back(); }
    return true;
  }
  pageTransition() {
    if (this.fromShelfReturn()) {
      PageTransitionEnter({ type: RouteType.Push, duration: 220, curve: Curve.FastOutSlowIn }).slide(SlideEffect.Left)
    }
  }
  build() { Stack() { ReaderFormatBody({ route: this.route, params: this.params, hostVisible: this.routerVisible && this.foreground }) }.width('100%').height('100%') }
}

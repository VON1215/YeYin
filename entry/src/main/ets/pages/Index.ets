import { appUiText } from '../service/AppUiText';
import { CentralDestination, CentralRouteEntry } from '../navigation/CentralDestination';
import { parseReaderSpeechAnchor } from '../service/ReaderSpeechReturn';
import { AppRoutePort, AppRouteName, AppRouteParams, BoundAppRoute, unboundAppRoute } from '../navigation/AppRoutePort';
import { common } from '@kit.AbilityKit';
import { curves, PathShape, FrameCallback } from '@kit.ArkUI';
import { deviceInfo, BusinessError } from '@kit.BasicServicesKit';
import { importFailure, importFailureLine, importFailureLabel } from '../model/ImportFailure';
import lazy uiMaterial from '@ohos.arkui.uiMaterial';
import { picker, fileIo as fs, fileShare, fileUri } from '@kit.CoreFileKit';
import { uniformTypeDescriptor } from '@kit.ArkData';
import { systemShare } from '@kit.ShareKit';
import { Book, ListSource, ShelfSource, shelfChapterCount } from '../model/Books';
import { RecentReadEvent,RecentReadFeed,RecentReadProjection } from '../service/RecentReadFeed';
import { Library } from '../service/Library';
import { ReadingRecordsWarm } from '../service/ReadingRecordsWarm';
import { ComicNextBook } from '../service/ComicNextBook';
import { BookTasks } from '../service/BookTasks';
import { Plugins } from '../service/Plugins';
import { Speech } from '../service/Speech';
import { WindowStyle } from '../service/WindowStyle';
import { AppServices } from '../service/AppServices';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor, ensureThemeContrast } from '../model/AppTheme';
import { AppIcon } from '../components/AppIcon';
import { settingsSectionTransition, menuRevealTransition, dockedPopupSpringCurve } from '../components/SettingsMotion';
import { TxtCover } from '../components/TxtCover';
import { CoverThumbnails } from '../service/CoverThumbnails';
import { FolderCoverImage } from '../components/FolderCoverImage';
import { folderCoverWindow,folderCoverWarmOrder,FOLDER_COVER_WINDOW_MAX,sortCoverPlan } from '../service/FolderCoverPrefetch';
import { FolderCoverFrames } from '../service/FolderCoverFrames';
import { isDefaultTxtCover } from '../model/TxtCovers';
import { recentShelfLayout, recentShelfBoardWidth, recentShelfCoverFrameWidth, ShelfPlacement, RECENT_SHELF_LIMIT, RECENT_SHELF_COVER_ASPECT, RECENT_SHELF_COVER_RADIUS, recentShelfSideShadeSide, recentShelfSideShadeWidth } from '../service/RecentShelf';
import { shelfReadingHours, shelfReadingHoursParts } from '../service/ReadingTime';
import { i18n } from '@kit.LocalizationKit';
import { normalizeUiLanguage, shelfImportProgressText, shelfImportResultText } from '../service/AppLanguage';
import { shelfOrder, shelfSortMode, ShelfSortEntry, ShelfSortChanges, shelfSortScope } from '../service/ShelfSort';
import { shelfManageLabel } from '../service/ShelfMenu';
import { shelfSearchMatches } from '../service/ShelfSearch';
import { shelfUsesListeningAction, shelfReadingActionLabel, SHELF_RANDOM_SCOPE_KEY, SHELF_RANDOM_LOOSE_ROOT, RandomReadingScope, RandomScopeOption, decodeRandomReadingScope, encodeRandomReadingScope, chooseRandomReadingId } from '../service/ShelfReadingAction';
import { ShelfImportSource, ShelfImportBook, ShelfImportControl, ShelfImportLookahead, importBookPlan, uniqueImportPlan, REIMPORT_BATCH_SIZE, REIMPORT_PROOF_MS, inspectImportSelections, IMPORT_PERMISSION_BATCH } from '../service/ShelfImport';
import { canDeleteFolderSelection, canRenameFolderSelection, checkFolderTitle, folderDeleteCopy } from '../service/ShelfFolders';
import { shelfModeInfo, normalizeShelfMode, shelfGridColumns, shelfGridGap, shelfGridRowGap, shelfGridGutter, shelfGridCoverAspect, shelfGridTitleGap, shelfModeShowsAuthor, shelfModeShowsRecent, shelfModeUsesList, shelfTitleFontSize, shelfTitleFrameHeight, shelfTitleLineHeight } from '../service/ShelfModes';
import { SHELF_BATCH_ACTION_HEIGHT, SHELF_CARD_RADIUS, SHELF_CHIP_GAP, SHELF_CONTROL_SIZE, SHELF_CTA_HEIGHT, SHELF_DOCK_CIRCLE_SIZE, SHELF_DOCK_ICON_SIZE, SHELF_DOCK_PADDING_BOTTOM, SHELF_DOCK_PADDING_TOP, SHELF_HEADER_PADDING_Y, SHELF_READING_HEADER_PADDING_Y, SHELF_INPUT_HEIGHT, SHELF_INSET_RADIUS, SHELF_LIST_COVER_WIDTH, SHELF_LIST_ROW_GAP, SHELF_LIST_ROW_PADDING_Y, SHELF_LIST_SPACE, SHELF_PAGE_GUTTER, SHELF_RECENT_PADDING_TOP, SHELF_RECENT_STACK_EXTRA, SHELF_SECTION_GAP, SHELF_SHEET_GAP, SHELF_SHEET_PADDING, SHELF_SHEET_PADDING_BOTTOM, SHELF_MIN_TOUCH, SHELF_NAV_ICON_SIZE, SHELF_SHEET_ICON_SIZE, SHELF_SHEET_VISUAL_DISC, SHELF_DOCK_VISUAL_DISC, SHELF_SELECTION_DISC, SHELF_SELECTION_GLYPH, SHELF_SORT_SHEET_HEIGHT, SHELF_CREATE_SHEET_HEIGHT, SHELF_RENAME_SHEET_HEIGHT, SHELF_EXPORT_SHEET_HEIGHT, ShelfBoardStyle, shelfBoardStyle, recentShelfBoardHeight, recentShelfShadowHeight, recentShelfBottomPadding, recentShelfBackdropHeight, recentShelfBackdropPath } from '../service/ShelfRhythm';
import { ShelfFolderPull, shelfFolderAtTop, shelfFolderPullDistance, shelfFolderPullOpacity } from '../service/ShelfFolderPull';
import { SHELF_REVEAL_MS, SHELF_REVEAL_OFFSET, SHELF_FOLDER_TARGET_RADIUS, ShelfFolderTarget, ShelfFolderRect, ShelfFolderOverlayPlan, shelfFolderOverlayPlan, shelfFolderTargetFrame, shelfCacheFolder, shelfProjectedFolderBytes, SHELF_PROJECTED_FOLDER_MAX_BOOKS, SHELF_PROJECTED_FOLDER_MAX_BYTES } from '../service/ShelfFolderMotion';
import { BookExportTasks } from '../service/BookExportTasks';
import { BOOK_EXTENSIONS, bookFormatFromName, textBookFormat, isComicFormat } from '../model/BookFormats';
import { ReplacementStore } from '../service/ReplacementStore';
import { BatchBook, BatchDeleteCopy, BatchRule, batchDeleteCopy, deleteResultMessage, exportLocationLabel, exportResultMessage, uniqueExportNames } from '../service/ShelfBatch';
import { BOOK_GROUPS_SETTING, BookGroup, GroupFolderDeleteCopy, GroupMoveCopy, assignToGroup, checkGroupName, createBookGroup, groupBookIds, groupFolderBookId, groupFolderDeleteCopy, groupFolderIdFromUri, groupFolderUri, groupedBookIds, moveGroupCopy, parseBookGroups, pruneBookGroups, removeFromGroups, removeGroupFolders, renameGroupFolder, serializeBookGroups } from '../service/BookGroups';
import { ReadingDataOrganizationV2 } from '../service/ReadingDataOrganizationV2';
import { ShelfRevisionStamp,shelfRevisionSame,shelfRevisionSameStructure } from '../service/ShelfRevision';
import { ReadingDataShelfSortV3, FolderSortProjectionV3 } from '../service/ReadingDataShelfSortV3';
import { intl } from '@kit.LocalizationKit';

interface GroupPreviewRow {
  id: string;
  name: string;
  covers: Book[];
}

class ShelfSnapshot {
  books: Book[] = [];
  recent: Book[] = [];
  recentRevision:number=-1;
  sort: string = 'title';
  groups: BookGroup[] = [];
  groupMembers: Book[] = [];
  searchBooks: Book[] | undefined = undefined;
  searchLoading: boolean = false;
  folderEntries: Map<string, Book[]> = new Map<string, Book[]>();
  folderSorts: Map<string, string> = new Map<string, string>();
  preparedFolderOrder:boolean=false;
  deltaComplete:boolean=false;
  deltaStamp?:ShelfRevisionStamp;
}

/** Wait for layout to reach the compositor rather than assuming a 60Hz timer.
 * onIdle follows the rendered next frame; caller uses a bounded fallback. */
class ShelfFrameCommit extends FrameCallback {
  private complete:()=>void;
  constructor(complete:()=>void){super();this.complete=complete;}
  onFrame(_time:number):void{}
  onIdle(_remaining:number):void{this.complete();}
}

/** Symmetric local reveal from the requested edge. */
const SHELF_FOLDER_SORT_MS: number = 220;

// Entry keeps the original docked spring. Exit moves the complete panel,
// including its measured navigation padding, and fades to zero on the same
// bounded cadence as the two scrims. No translucent spring tail over content.
function folderSortPanelTransition(travel:number):TransitionEffect {
  return TransitionEffect.asymmetric(
    TransitionEffect.translate({y:travel}),
    TransitionEffect.translate({y:travel}).combine(TransitionEffect.OPACITY)
      .animation({duration:SHELF_FOLDER_SORT_MS,curve:Curve.FastOutSlowIn})
  );
}

function shelfRevealTransition(direction: number): TransitionEffect {
  return TransitionEffect.translate({ y: direction * SHELF_REVEAL_OFFSET }).combine(TransitionEffect.OPACITY)
    .animation({ duration: SHELF_REVEAL_MS, curve: Curve.EaseOut });
}

// Search has its own spring transform: a short, softly overshooting drop,
// while opacity settles without spring overshoot and removal stays understated.
function shelfSearchTransition(): TransitionEffect {
  return TransitionEffect.asymmetric(
    TransitionEffect.translate({ y: -12 })
      .combine(TransitionEffect.scale({ x: 0.98, y: 0.92, centerY: '0%' }))
      .animation({ curve: curves.springMotion(0.30, 0.80, 0.05) })
      .combine(TransitionEffect.OPACITY.animation({ duration: 140, curve: Curve.FastOutSlowIn })),
    TransitionEffect.translate({ y: -8 }).combine(TransitionEffect.OPACITY)
      .animation({ duration: 180, curve: Curve.FastOutSlowIn })
  );
}

// Management uses short local spring transforms while the shelf data stays mounted.
function shelfManageTransition(direction: number): TransitionEffect {
  return TransitionEffect.asymmetric(
    TransitionEffect.translate({ y: direction * 10 }).animation({ curve: curves.springMotion(0.28, 0.80, 0.05) })
      .combine(TransitionEffect.OPACITY.animation({ duration: 130, curve: Curve.FastOutSlowIn })),
    TransitionEffect.translate({ y: direction * 8 }).combine(TransitionEffect.OPACITY)
      .animation({ duration: 160, curve: Curve.FastOutSlowIn })
  );
}
function shelfManageMarkTransition(): TransitionEffect {
  return TransitionEffect.scale({ x: 0.72, y: 0.72 })
    .animation({ curve: curves.springMotion(0.26, 0.75, 0.05) })
    .combine(TransitionEffect.OPACITY.animation({ duration: 130, curve: Curve.FastOutSlowIn }));
}

interface ShelfScrollAnchor {
  yOffset: number;
  firstIndex: number;
  firstId: string;
  shelfType: string;
}

@Component
export struct IndexBody {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  route: AppRoutePort = unboundAppRoute();
  @Prop @Watch('onHostVisibleChanged') hostVisible: boolean = true;
  @Prop @Watch('onShelfRefreshHeldChanged') shelfRefreshHeld:boolean=false;
  @Prop shelfReadingReturnEligible:boolean=false;
  @Prop params: AppRouteParams = {};
  @State books: Book[] = [];
  @State recent: Book[] = [];
  @State rootRecent: Book[] = [];
  private rootRecentLatest:Map<string,Book>=new Map<string,Book>();
  private recentProjection?:RecentReadProjection;
  private recentFeedOff?:()=>void;
  private recentInvalidated:Map<string,number>=new Map<string,number>();
  private recentUnknown:Map<string,RecentReadEvent>=new Map<string,RecentReadEvent>();
  private recentChecks:Map<string,number>=new Map<string,number>();
  private recentCheckSequence:number=0;
  private recentCoverGeneration:number=0;
  // Short, generated-only shelves keep their complete small native card tree.
  @State private rootEagerRows:Book[]=[];
  @State private folderEagerRows:Book[]=[];
  @State private rootProgressRows:Map<string,string>=new Map<string,string>();
  @State private folderProgressRows:Map<string,string>=new Map<string,string>();
  @State rootBookCount: number = 0;
  @State rootFilteredCount: number = 0;
  @State recentWidth: number = 360;
  @State shelfWidth: number = 360;
  @State shelfHeight: number = 0;
  @State totalReadingMs: number = -1;
  @StorageProp('huaweiShelfSyncPhase') huaweiShelfSyncPhase: string = '';
  private measuredReadingMs:number=-1;
  @State shelfUiLanguage: string = 'zh-Hans';
  @State query: string = '';
  @State @Watch('shelfBackdropChanged') searching: boolean = false;
  @State @Watch('updateAutoSyncVisibility') ready: boolean = false;
  @State shelfLoading: boolean = true;
  @State @Watch('updateAutoSyncVisibility') shelfLoaded: boolean = false;
  @State @Watch('updateAutoSyncVisibility') busy: boolean = false;
  @State status: string = '';
  private importControl?:ShelfImportControl;
  private importLookahead?:ShelfImportLookahead;
  private importReaderRequest?:Book;
  private importPausedForReader:boolean=false;
  private importResume?:()=>void;
  @State importProgressActive: boolean = false;
  @State importProgressTotal: number = 0;
  @State importProgressDone: number = 0;
  @State importCancelPending: boolean = false;
  @State importProgressFinishing: boolean = false;
  @State @Watch('shelfBackdropChanged') managing: boolean = false;
  @State selected: string[] = [];
  @State groups: BookGroup[] = [];
  // N148: 当前打开的虚拟书籍文件夹（旧分组）id；只用于进入文件夹，不再作为顶部筛选条件。
  @State @Watch('shelfBackdropChanged') activeGroup: string = '';
  @State @Watch('updateAutoSyncVisibility') deleteSheet: boolean = false;
  @State deleteLocal: boolean = false;
  @State deleteReadingData: boolean = false;
  @State deleteBookTargets: Book[] = [];
  @State deleteFolderTargets: Book[] = [];
  private deleteSingleTarget: boolean = false;
  @State @Watch('updateAutoSyncVisibility') deleteBusy: boolean = false;
  @State @Watch('updateAutoSyncVisibility') dissolveSheet: boolean = false;
  @State dissolveDeleteBooks: boolean = false;
  @State dissolveClearReadingData: boolean = false;
  @State @Watch('updateAutoSyncVisibility') dissolveBusy: boolean = false;
  @State dissolveFolderCount: number = 0;
  @State dissolveGroupCount: number = 0;
  @State dissolveBookCount: number = 0;
  @State @Watch('updateAutoSyncVisibility') groupSheet: boolean = false;
  @State @Watch('updateAutoSyncVisibility') groupCreateSheet: boolean = false;
  @State @Watch('updateAutoSyncVisibility') importSheet: boolean = false;
  @State importGroups: boolean = false;
  @State importSelectionCount: number = 0;
  @State groupName: string = '';
  @State groupError: string = '';
  @State @Watch('updateAutoSyncVisibility') groupBusy: boolean = false;
  @State groupCreateMode: boolean = false;
  @State groupLoading: boolean = false;
  @State groupPreviewError: boolean = false;
  @State @Watch('onGroupPreviewsChanged') groupPreviews: GroupPreviewRow[] = [];
  private groupPreviewSource: ListSource<GroupPreviewRow> = new ListSource<GroupPreviewRow>();
  @State @Watch('updateAutoSyncVisibility') exportSheet: boolean = false;
  @State exportApplyRules: boolean = true;
  @State @Watch('updateAutoSyncVisibility') exportBusy: boolean = false;
  @State @Watch('updateAutoSyncVisibility') exportPickerOpen: boolean = false;
  @State exportNote: string = '';
  @State @Watch('updateAutoSyncVisibility') shareBusy: boolean = false;
  @StorageProp('appUiResolvedThemeKey') @Watch('shelfUiThemeChanged') themeKey: string = APP_UI_THEME_KEY;
  @StorageProp('readingAppActive') @Watch('onHostVisibleChanged') appActive: boolean = true;
  @StorageProp('readingCoverTrimRevision') @Watch('onCoverMemoryPressure') private coverTrimRevision:number=0;
  @State @Watch('shelfBackdropChanged') shelfType: string = 'classic';
  @State @Watch('shelfBackdropChanged') activeRoot: string = '';
  @State rootTitle: string = '';
  @State @Watch('updateAutoSyncVisibility') folderAnimating: boolean = false;
  @State folderFrameX: number = 0;
  @State folderFrameY: number = 0;
  @State folderFrameWidth: number = 0;
  @State folderFrameHeight: number = 0;
  @State folderContentWidth: number = 0;
  @State folderContentHeight: number = 0;
  @State folderFrameRadius: number = 0;
  @State folderFrameOpacity: number = 1;
  @State folderPullOffset: number = 0;
  private folderPull:ShelfFolderPull=new ShelfFolderPull();
  private folderPullSettling:boolean=false;
  private folderPullTicket:number=0;
  @State shelfNavigationInset: number = -1;
  @State shelfStatusInset: number = -1;
  @State folderContentOpacity: number = 1;
  @State rootFrozenBusy: boolean = false;
  @State rootFrozenStatus: string = '';
  @State rootFrozenImportActive: boolean = false;
  @State rootFrozenImportTotal: number = 0;
  @State rootFrozenImportDone: number = 0;
  @State rootFrozenImportCancel: boolean = false;
  @State rootFrozenImportFinishing: boolean = false;
  @State sortMode: string = 'title';
  @State @Watch('updateAutoSyncVisibility') sortSheet: boolean = false;
  @State @Watch('updateAutoSyncVisibility') folderSortOverlayOpen: boolean = false;
  @State @Watch('updateAutoSyncVisibility') folderSortOverlayClosing: boolean = false;
  @State dockListening: boolean = false;
  @State showRecentReading: boolean = true;
  @State showRandomReading: boolean = true;
  @State @Watch('updateAutoSyncVisibility') randomScopeSheet: boolean = false;
  @State @Watch('updateAutoSyncVisibility') randomActionBusy: boolean = false;
  @State randomScopeSaving: boolean = false;
  @State randomScopeAll: boolean = true;
  @State randomScopeDraft: string[] = [];
  @State randomScopeOptions: RandomScopeOption[] = [];
  private lastRandomReadId: string = '';
  @State @Watch('updateAutoSyncVisibility') renameSheet: boolean = false;
  @State renameValue: string = '';
  @State renameError: string = '';
  @State @Watch('updateAutoSyncVisibility') renameBusy: boolean = false;
  private titleCollator: intl.Collator = new intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
  @StorageLink('incomingBookUri') @Watch('incomingChanged') incomingUri: string = '';
  private rootSource: ShelfSource = new ShelfSource();
  private folderSource: ShelfSource = new ShelfSource();
  private folderFrames:FolderCoverFrames=new FolderCoverFrames();
  private rootFrames:FolderCoverFrames=new FolderCoverFrames(8*1024*1024);
  private rootFrameKey:string='';
  private coldRecentCoverTicket:number=0;
  private folderCoverRevision:number=0;
  private folderCoverKey:string='';
  private folderCoverFirst:number=0;
  private folderCoverLast:number=-1;
  private rootDecorationKey: string = '';
  private folderDecorationKey: string = '';
  private rootNeedsRefresh: boolean = false;
  private rootRefreshRevision: number = 0;
  private rootViewport: ShelfFolderRect | undefined = undefined;
  private folderOpeningViewport: ShelfFolderRect | undefined = undefined;
  private folderSourceId: string = '';
  private groupBooks: Book[] = [];
  private groupPreviewGeneration: number = 0;
  private searchTimer: number = -1;
  private queryController: TextInputController = new TextInputController();
  private cancelled: boolean = false;
  private reloadGeneration: number = 0;
  private initializingShelf: boolean = false;
  private folderMotion: string = 'idle';
  private folderMotionRequest: number = 0;
  private rootSnapshot: ShelfSnapshot | undefined = undefined;
  private folderDeltaStamp?:ShelfRevisionStamp;
  private folderDeltaScope:string='';
  private groupReturnGroupId: string = '';
  private groupReturnQuery: string = '';
  private groupReturnSearching: boolean = false;
  private folderAreas: Map<string, ShelfFolderRect> = new Map<string, ShelfFolderRect>();
  private gridScroller: Scroller = new Scroller();
  private listScroller: Scroller = new Scroller();
  private folderGridScroller: Scroller = new Scroller();
  private folderListScroller: Scroller = new Scroller();
  private rootScrollAnchor: ShelfScrollAnchor | undefined = undefined;
  private rootFirstIndex: number = 0;
  private rootCoverLast:number=-1;
  private rootCoverViewportHeight:number=0;
  private folderCoverViewportHeight:number=0;
  private sortCoverTicket:number=0;
  private sortLayoutTicket:number=0;
  private sortLayoutStarted:number=0;
  private sortLayoutScope:string='';
  private sortLayoutExpected:Set<string>=new Set<string>();
  private sortLayoutCount:number=0;
  private sortCoverWarming:boolean=false;
  private rootFirstId: string = '';
  private foreground: boolean = false;
  private pendingShelfActivation:number=-1;
  private disposed: boolean = false;
  private hostGeneration: number = 0;
  private openingReader: boolean = false;
  private shownShelfRefreshGeneration:number=-1;
  private syncShelfOwner: number = 0;
  private readonly reloadAfterSync: () => void = (): void => {
    if (this.syncShelfIdle()) { this.reload(false).catch(() => {}); }
  };
  private syncJobs: Map<string, Promise<void>> = new Map();
  private syncControls:Map<string,ShelfImportControl>=new Map<string,ShelfImportControl>();
  private stoppedRoots: Set<string> = new Set();
  private renameTarget: Book | undefined = undefined;
  private folderDeletePromptOpen: boolean = false;
  private realFolderDeleteDialogOpen: boolean = false;
  private speechStateOff: (() => void) | undefined = undefined;
  private pendingSortSheet: boolean = false;
  private rootSortRequest: number = 0;
  private rootSortSettling: boolean = false;
  private pendingFolderSortScope: string = '';
  private pendingFolderSortGeneration: number = 0;
  private pendingFolderSortExit: string = '';
  private folderSortExitGeneration: number = 0;
  @State @Watch('updateAutoSyncVisibility') sortSheetNativeVisible: boolean = false;
  @State private sortSheetNativeClosing:boolean=false;
  @State nativeDockedSheets: string[] = [];
  @State private nativeDockedClosingSheets:string[]=[];
  private nativeDockedSheetEpochs:Map<string,number>=new Map<string,number>();
  private sortSheetEpoch:number=0;
  // Optional native material: never construct or load it during shelf startup.
  @State shelfMenuMaterialReady: boolean = false;
  private shelfMenuMaterialProbed: boolean = false;
  private shelfMenuPalette: string = '';
  private shelfMenuMaterial: SystemUiMaterial | undefined = undefined;
  private sortChanges: ShelfSortChanges = new ShelfSortChanges();
  private sortWrites: Promise<void> = Promise.resolve();
  private pendingSortWrites: number = 0;
  private dissolveFolders: Book[] = [];
  private importSources: ShelfImportSource[] = []; private pickerOpen: boolean = false;
  private context(): common.UIAbilityContext { return this.getUIContext().getHostContext() as common.UIAbilityContext; }
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  // The default white UI uses a gray page and white elevated panels. Keep
  // custom and dark palettes exactly as they were.
  private shelfPanelSurface(): string { return this.themeKey === APP_UI_THEME_KEY ? this.tv().surface : this.tv().bg; }
  private shelfPanelField(): string { return this.themeKey === APP_UI_THEME_KEY ? this.tv().field : this.tv().surface; }
  private shelfPageField(): string { return this.themeKey === APP_UI_THEME_KEY ? this.tv().surface : this.tv().field; }
  private shelfFolderCard(): string { return this.themeKey === APP_UI_THEME_KEY ? this.tv().surface : this.tv().surfaceAlt; }
  private folderSurface(): string { return this.tv().dark ? this.tv().surface : this.tv().bg; }
  private shelfUiThemeChanged(): void {
    this.resetShelfMenuPalette();
    this.syncShelfWindowStyle();
  }
  private shelfBackdropPaintQueued: boolean = false;
  private shelfBackdropChanged(): void {
    this.updateAutoSyncVisibility();
    if (this.shelfBackdropPaintQueued) { return; }
    this.shelfBackdropPaintQueued = true;
    Promise.resolve().then((): void => {
      this.shelfBackdropPaintQueued = false;
      this.syncShelfWindowStyle();
    });
  }
  private folderOverlayScrimColor(): string { return this.tv().dark ? '#35000000' : '#18000000'; }
  private shelfStatusTop(): string {
    const t: AppThemeTokens = this.tv();
    const root: string = !this.pageManaging(false) && shelfModeShowsRecent(this.shelfType) ?
      shelfBoardStyle(t.dark).backdrop : t.bg;
    return root;
  }
  private shelfNavigationColor(): string { return this.tv().bg; }
  private shelfBottomBackdrop(): string { return this.shelfNavigationColor(); }
  private shelfBottomInset(): number { return Math.max(0, this.shelfNavigationInset); }
  private shelfHasTopInset(): boolean { return this.shelfStatusInset > 0 && this.shelfNavigationInset >= 0; }
  private shelfTopInset(): number { return this.shelfHasTopInset() ? this.shelfStatusInset : 0; }
  private updateShelfNavigationInset(): void {
    const inset = WindowStyle.cachedStatusBottomInset();
    const top = WindowStyle.cachedStatusTopInset();
    if (inset >= 0) {
      this.shelfNavigationInset = this.getUIContext().px2vp(inset);
      // A hidden/unmeasured status bar must not erase the retained layout budget.
      if (top > 0) { this.shelfStatusInset = this.getUIContext().px2vp(top); }
    }
  }
  private shelfHeaderBackground(folderPage: boolean): ResourceColor {
    if (folderPage) { return Color.Transparent; }
    return this.shelfStatusTop();
  }
  private syncTheme(): void {
    const t: AppThemeTokens = this.tv(); const top: string = this.shelfStatusTop();
    const nav: string = this.shelfNavigationColor();
    // The retained root and its single animated scrim paint the top inset.
    // Native route gaps (including the lower viewport) use the stable app
    // surface, not the classic shelf-only header tint.
    // Both bars draw icons only; the root and moving folder edge own their paint.
    WindowStyle.apply('#00000000', ensureThemeContrast(t.statusInk, top, 4.5), '#00000000', ensureThemeContrast(t.statusInk, nav, 4.5), true, nav);
  }
  private shelfSheetVisible(): boolean {
    return this.folderSortOverlayClosing || this.nativeShelfSheetVisible() || this.folderSortOverlayOpen;
  }
  private nativeShelfPaintRequested():boolean{
    // Native onWillDisappear starts the shared paint exit. Actual native
    // visibility stays separate until onDisappear to guard modality/reopen.
    const closing=this.nativeDockedClosingSheets;
    return Boolean((this.sortSheet&&!this.sortSheetNativeClosing)||
      (this.renameSheet&&!closing.includes('rename'))||(this.deleteSheet&&!closing.includes('delete'))||
      (this.exportSheet&&!closing.includes('export'))||(this.dissolveSheet&&!closing.includes('dissolve'))||
      (this.groupCreateSheet&&!closing.includes('groupCreate'))||(this.importSheet&&!closing.includes('import'))||(this.randomScopeSheet&&!closing.includes('randomScope')));
  }
  private shelfSheetMaskVisible(): boolean {
    return this.folderSortOverlayOpen || this.nativeShelfPaintRequested();
  }
  private nativeShelfSheetVisible(): boolean {
    return this.renameSheet || this.deleteSheet || this.exportSheet || this.dissolveSheet ||
      this.groupCreateSheet || this.importSheet || this.sortSheet || this.sortSheetNativeVisible || this.randomScopeSheet === true;
  }
  private nativeDockedSheetShown(kind: string): void {
    this.nativeDockedSheetEpochs.set(kind,(this.nativeDockedSheetEpochs.get(kind)??0)+1);
    if (!this.nativeDockedSheets.includes(kind)) { this.nativeDockedSheets = this.nativeDockedSheets.concat(kind); }
    this.nativeDockedClosingSheets=this.nativeDockedClosingSheets.filter((item:string):boolean=>item!==kind);
  }
  private nativeDockedSheetClosing(kind:string):void{
    // ArkUI forbids reactive state mutations inside Sheet.onWillDisappear.
    // The normal binding already owns explicit closes; a platform-only close
    // starts the shared scrim/bottom fade in the next event-loop turn instead.
    const epoch=this.nativeDockedSheetEpochs.get(kind);
    setTimeout(():void=>{
      if(!this.disposed&&epoch===this.nativeDockedSheetEpochs.get(kind)&&this.nativeDockedSheets.includes(kind)&&!this.nativeDockedClosingSheets.includes(kind)){
        this.nativeDockedClosingSheets=this.nativeDockedClosingSheets.concat(kind);
      }
    },0);
  }
  private nativeDockedSheetHidden(kind: string): void {
    this.nativeDockedSheetEpochs.set(kind,(this.nativeDockedSheetEpochs.get(kind)??0)+1);
    this.nativeDockedSheets = this.nativeDockedSheets.filter((item: string): boolean => item !== kind);
    this.nativeDockedClosingSheets=this.nativeDockedClosingSheets.filter((item:string):boolean=>item!==kind);
  }
  private nativeDockedBottomVisible(): boolean {
    return this.nativeShelfSheetVisible() || this.nativeDockedSheets.length > 0;
  }
  private shelfBottomPaintVisible():boolean {
    // The sheet band follows exactly the same requested paint lifecycle as
    // its scrim, not the later native dismissal-completion guard.
    return this.nativeShelfPaintRequested();
  }
  private shelfSheetScrimHeight():Length {
    // A single full-height scrim blends app content and physical gesture
    // band identically throughout dismissal, including the native tail.
    return '100%';
  }
  private rootDockVisible():boolean {
    return !this.pageManaging(false)&&!this.pageSearching(false)&&((this.showRecentReading!==false&&this.rootRecent.length>0)||this.dockListening||this.showRandomReading===true);
  }
  private shelfTailInset(folderPage:boolean):number {
    const base=24+this.shelfBottomInset();if(folderPage){return base;}
    if(this.pageManaging(false)&&this.selected.length>0){return 24;} // batch footer already reserves the inset
    if(!this.rootDockVisible()){return base;}
    const count=(this.showRecentReading!==false&&this.rootRecent.length>0?1:0)+(this.dockListening?1:0)+(this.showRandomReading===true?1:0);
    return base+count*SHELF_DOCK_CIRCLE_SIZE+Math.max(0,count-1)*6+8;
  }
  private syncShelfWindowStyle(): void {
    if (!this.foreground || this.appActive === false) { return; }
    // Sheets use a shared application-owned mask. Native bars remain transparent
    // and do not receive modal-specific color writes.
    this.syncTheme();
  }
  private restoreWindowStyle(): void { this.syncShelfWindowStyle(); }
  private syncShelfIdle(): boolean {
    return !this.disposed && this.foreground && this.appActive && this.hostVisible && this.ready && this.shelfLoaded &&
      !this.initializingShelf && !this.busy && !this.openingReader && !this.shelfRefreshHeld && !this.pickerOpen && !this.exportPickerOpen &&
      !Speech.activeBookId && !Speech.playing && !Speech.pausing && !this.incomingUri &&
      !this.searching && !this.managing && !this.showingFolder() && !this.folderAnimating && this.folderMotion === 'idle' &&
      !this.groupSheet && !this.randomActionBusy && !this.randomScopeSaving && !this.shelfSheetVisible() && !this.pendingSortSheet && this.pendingSortWrites === 0 &&
      !this.deleteBusy && !this.dissolveBusy && !this.renameBusy && !this.groupBusy && !this.exportBusy && !this.shareBusy &&
      this.syncJobs.size === 0;
  }
  private updateAutoSyncVisibility(): void {
    AppServices.reportIdleShelf(this.syncShelfOwner, this.syncShelfIdle() ? this.reloadAfterSync : undefined);
  }
  aboutToAppear(): void {
    this.updateShelfNavigationInset();
    this.recentProjection=new RecentReadProjection();
    this.recentFeedOff=RecentReadFeed.subscribe((event:RecentReadEvent):void=>this.onRecentRead(event));
    this.syncShelfOwner = AppServices.registerShelf(); this.route.setBackHandler((): boolean => this.consumeBack()); this.onHostVisibleChanged();
  }
  private onHostVisibleChanged(): void {
    const visible: boolean = !this.disposed && this.hostVisible && this.appActive;
    if (visible && !this.foreground) { this.showPage(); }
    else if (!visible && this.foreground) { this.hidePage(); }
  }
  private showPage(): void {
    // Restore ownership, interaction and native window colors immediately.
    // Only auxiliary work waits for the native return; retaining root
    // visibility must never swallow the user's rapid next book tap.
    this.foreground = true; this.openingReader = false;
    const generation = ++this.hostGeneration;
    this.pendingShelfActivation=generation;
    this.updateShelfNavigationInset();this.syncShelfWindowStyle();
    if(!this.ready&&!this.shelfRefreshHeld){this.finishShelfActivation(generation);return;}
    setTimeout(()=>{this.finishShelfActivation(generation);},0);
  }
  private finishShelfActivation(generation:number):void{
    if(this.pendingShelfActivation!==generation||!this.foreground||this.disposed||
      generation!==this.hostGeneration||this.shelfRefreshHeld||!this.route.active()||this.openingReader){return;}
    this.pendingShelfActivation=-1;
    try { const preferred = i18n.System.getAppPreferredLanguage(); this.shelfUiLanguage = normalizeUiLanguage(!preferred || preferred === 'default' ? i18n.System.getSystemLanguage() : preferred); } catch (_) { this.shelfUiLanguage = 'zh-Hans'; }
    if(!this.shelfRefreshHeld){this.importResume?.();}
    WindowStyle.statusTopInset().then((): void => { if (this.foreground && generation === this.hostGeneration) { this.updateShelfNavigationInset(); } });
    this.attachSpeechState(); this.updateAutoSyncVisibility();
    if (!this.ready) { this.initialize(); }
    else {this.refreshShownShelf(generation);}
    this.incomingChanged();
  }
  private onShelfRefreshHeldChanged():void{
    this.updateAutoSyncVisibility();
    if(!this.shelfRefreshHeld&&this.foreground&&!this.disposed&&this.route.active()){
      if(this.pendingShelfActivation===this.hostGeneration){this.finishShelfActivation(this.hostGeneration);return;}
      this.importResume?.();this.refreshShownShelf(this.hostGeneration);
    }
  }
  private refreshShownShelf(generation:number):void{
    if(this.shelfRefreshHeld||!this.ready||this.initializingShelf||this.busy||this.pickerOpen||this.exportPickerOpen){return;}
    if(this.shownShelfRefreshGeneration===generation){return;}
    this.shownShelfRefreshGeneration=generation;
    const active=():boolean=>this.foreground&&!this.disposed&&!this.shelfRefreshHeld&&!this.openingReader&&
      this.route.active()&&generation===this.hostGeneration&&!this.busy&&!this.pickerOpen&&!this.exportPickerOpen;
    // The retained shelf and recent feed are already visible. Let ArkUI paint
    // the first settled native frame before starting optional catalogue work.
    this.waitForFolderFrame().then(async():Promise<void>=>{
      if(!active()){return;}
      const mode=await this.readShelfMode();if(!active()){return;}
      const unchangedMode=this.shelfType===mode;this.shelfType=mode;
      if(unchangedMode&&this.shelfReadingReturnEligible){
        if(await this.tryReaderShelfDelta(active)){return;}
        if(this.activeRoot&&active()&&await this.tryActiveFolderDelta(active)){return;}
      }
      if(active()){await this.reload();}
    }).catch((_error:Error)=>{}).finally(()=>{
      if(this.shownShelfRefreshGeneration===generation){this.shownShelfRefreshGeneration=-1;}
    });
  }
  /** A read-only native session can use the proven DB change set, including
   * multiple books reached by comic next/previous or the background player.
   * No partial snapshot is published until every guard has been verified. */
  private async tryReaderShelfDelta(active:()=>boolean,attempt:number=0):Promise<boolean>{
    const base=this.rootSnapshot,prior=base?.deltaStamp,started=Date.now();
    const skip=(code:number):boolean=>{console.info('R3SHELF stage=readerDeltaFallback code='+code+' elapsedMs='+(Date.now()-started));return false;};
    const scope=this.sortScope(),revision=this.rootRefreshRevision,sortRevision=this.sortChanges.revision(),reload=this.reloadGeneration;
    const current=():boolean=>active()&&this.rootSnapshot===base&&revision===this.rootRefreshRevision&&
      sortRevision===this.sortChanges.revision()&&reload===this.reloadGeneration&&scope===this.sortScope()&&this.folderMotion==='idle';
    if(!base){return skip(10);}if(!prior){return skip(11);}if(!base.deltaComplete){return skip(12);}
    if(!current()){return skip(14);}
    if(this.managing||this.searching||this.query.trim()||this.importProgressActive||this.pendingSortWrites){return skip(15);}
    try{
      const stamp=await Library.shelfStamp();
      if(!current()||!shelfRevisionSameStructure(prior,stamp)||stamp.progress<prior.progress){return skip(2);}
      const ids=stamp.progress===prior.progress?[]:await Library.shelfDirtyIds(prior.progress);
      if(!current()||(stamp.progress!==prior.progress&&!ids.length)){return skip(3);}
      const rows=ids.length?await Library.shelfVisibleBooksByIds(ids):[];
      if(rows.length!==ids.length||!current()||rows.some((row:Book):boolean=>!Number.isSafeInteger(row.shelfChapterCount)||row.chapters.length!==0||(row.toc?.length||0)>0||(row.pdfOutline?.length||0)>0||(row.folderPreview?.length||0)>0)){return skip(4);}
      const changed=new Map<string,Book>();for(const row of rows){changed.set(row.id,row);}
      if(ids.some((id:string):boolean=>!changed.has(id))){return skip(5);}
      const found=new Set<string>();
      const update=(old:Book[]):Book[]=>{
        if(!changed.size){return old;}
        let touched=false;const result=old.map((book:Book):Book=>{
          const fresh=changed.get(book.id);if(!fresh||book.folderUri){return book;}
          if(!this.recentIdentity(book,fresh)){throw new Error('Shelf delta identity mismatch');}
          found.add(book.id);
          if(this.sameDeltaBook(book,fresh)){return book;}
          touched=true;return fresh;
        });return touched?result:old;
      };
      const next=new ShelfSnapshot();next.deltaComplete=true;next.deltaStamp=stamp;
      next.sort=base.sort;next.groups=base.groups;next.folderSorts=base.folderSorts;
      next.books=update(base.books);next.groupMembers=update(base.groupMembers);
      next.searchBooks=base.searchBooks?update(base.searchBooks):undefined;
      const changedFolders=new Set<string>();
      base.folderEntries.forEach((books:Book[],uri:string):void=>{
        const updated=update(books),mode=base.folderSorts.get(uri)||'title';
        if(updated!==books){changedFolders.add(uri);}
        next.folderEntries.set(uri,updated!==books&&mode==='recent'?this.sortedPreviewBooks(updated,mode):updated);
      });
      if(found.size!==ids.length){return skip(6);}
      // Refresh only affected folder preview(s). Title/imported order and
      // untouched covers never receive a new visual identity.
      let rootCardsChanged=false;
      for(let i=0;i<next.books.length;i++){
        const book=next.books[i];
        if(!book.folderUri){continue;}
        const groupId=groupFolderIdFromUri(book.folderUri);const folder=next.folderEntries.get(book.folderUri);
        let preview:Book[]|undefined;
        if(folder&&changedFolders.has(book.folderUri)){preview=folder.slice(0,4);}
        else if(groupId){
          const members=groupBookIds(next.groups,groupId);
          if(members.some((id:string):boolean=>changed.has(id))){
            const wanted=new Set<string>(members);preview=this.sortedPreviewBooks(next.groupMembers.filter((row:Book):boolean=>wanted.has(row.id)),next.folderSorts.get(book.folderUri)||'title').slice(0,4);
          }
        }
        if(!preview){continue;}
        const card=this.deletedFolderCard(book,book.bookCount,preview);
        if(this.shelfVisualKey(card)===this.shelfVisualKey(book)){continue;}
        if(!rootCardsChanged){next.books=next.books.slice();rootCardsChanged=true;}
        next.books[i]=card;
      }
      next.recentRevision=this.recentProjection?.revision()??-1;
      next.recent=await Library.shelfRecent();const total=await Library.totalReadingMs();
      const verified=await Library.shelfStamp();
      if(!current()||!shelfRevisionSame(stamp,verified)){
        if(attempt===0&&current()&&shelfRevisionSameStructure(stamp,verified)&&verified.progress>stamp.progress){return await this.tryReaderShelfDelta(active,1);}
        return skip(7);
      }
      // Current visible real-folder membership is in the complete root cache.
      // If not, fall back before changing a single UI field.
      const folderRows=this.activeRoot?next.folderEntries.get(this.activeRoot):undefined;
      if(this.activeRoot&&!folderRows){return skip(8);}
      this.rootSnapshot=next;
      // A dirty hint is not an actual catalogue change. Only a complete prior
      // snapshot plus the unchanged authoritative structural stamp and exact
      // dirty-ID reconciliation above permit clearing it.
      this.rootNeedsRefresh=false;
      if(this.recentProjection){if(next.recentRevision>=0){this.recentProjection.setBase(next.recent,next.recentRevision);next.recentRevision=-1;}next.recent=this.recentProjection.rows();}
      // The visual recent projection may already be current from the live
      // feed; publishRootRecent still retains exact newer coordinates.
      if(this.publishRootRecent(next.recent)){this.recent=next.recent;}
      this.publishReadingTotal(total);
      if(this.activeRoot){
        if(folderRows&&!this.sameDeltaRows(this.books,folderRows)){this.books=folderRows;}
        if(this.groupBooks.length){this.groupBooks=[];}
        this.folderDeltaStamp=stamp;this.folderDeltaScope=this.activeRoot;
      }else{
        if(!this.sameDeltaRows(this.books,next.books)){this.books=next.books;}
        const members=this.activeGroup?this.groupBooksFor(this.activeGroup,next.groupMembers):[];
        if(!this.sameDeltaRows(this.groupBooks,members)){this.groupBooks=members;}
      }
      if(this.showingFolder()){
        // The hidden root can contain a direct book or retained search match.
        // Patch just those exact rows. Only a changed preview/identity/order
        // requires the root projection to be rebuilt and sorted.
        if(rootCardsChanged||!this.patchDeltaProgressRows(this.rootSource,rows,false,next.sort==='recent')){
          this.prepareRootBacking(next,this.groupReturnQuery);
        }
        if(folderRows){
          // A cached real folder already carries the authoritative order.
          const ordered=this.folderSource.totalCount()===folderRows.length&&folderRows.every((book:Book,i:number):boolean=>this.folderSource.getData(i).id===book.id);
          if(!ordered||!this.patchDeltaProgressRows(this.folderSource,rows,true,false)){this.filter(folderRows);}
        }else if(!this.patchDeltaProgressRows(this.folderSource,rows,true,this.sortMode==='recent')){this.filter();}
      }else if(rootCardsChanged||!this.patchDeltaProgressRows(this.rootSource,rows,false,this.sortMode==='recent')){this.filter();}
      console.info('R3SHELF stage=readerDelta changed='+ids.length+' folders='+changedFolders.size+' elapsedMs='+(Date.now()-started));
      return true;
    }catch(_){return skip(9);}
  }
  // A verified unchanged structural stamp fixes all metadata fields. Compare
  // the exact coordinates/order and visual identity before replacing a row.
  private sameDeltaBook(a:Book,b:Book):boolean{
    return a===b||(a.id===b.id&&a.parserVersion===b.parserVersion&&a.chapter===b.chapter&&a.paragraph===b.paragraph&&
      a.character===b.character&&a.lastRead===b.lastRead&&a.importedOrder===b.importedOrder&&a.shelfChapterCount===b.shelfChapterCount&&
      this.shelfVisualKey(a)===this.shelfVisualKey(b));
  }
  private sameDeltaRows(a:Book[],b:Book[]):boolean{
    return a===b||(a.length===b.length&&a.every((row:Book,i:number):boolean=>this.sameDeltaBook(row,b[i])));
  }
  /** Preflight the complete delta before patching any mounted source. A
   * coordinate-only change is silent; real visual/order changes use filter. */
  private patchDeltaProgressRows(source:ShelfSource,rows:Book[],folderPage:boolean,checkRecentOrder:boolean):boolean{
    const local:Book[]=[];
    for(const row of rows){
      const old=source.getById(row.id);if(!old){continue;}
      if(!this.recentIdentity(old,row)||this.shelfVisualKey(old)!==this.shelfVisualKey(row)||
        (checkRecentOrder&&old.lastRead!==row.lastRead)){return false;}
      local.push(row);
    }
    const previous=folderPage?this.folderProgressRows:this.rootProgressRows;
    let progress:Map<string,string>|undefined;
    for(const row of local){
      const old=source.getById(row.id);
      if(old&&!this.sameDeltaBook(old,row)){source.changeBook(row,false);}
      const label=this.shelfProgressText(row);
      if(previous.get(row.id)!==label){if(!progress){progress=new Map<string,string>(previous);}progress.set(row.id,label);}
    }
    if(progress){if(folderPage){this.folderProgressRows=progress;}else{this.rootProgressRows=progress;}}
    return true;
  }
  private publishReadingTotal(total:number):void{
    // The database and this backing retain exact milliseconds. The visible
    // shelf label is truncated to hundredths of hours, and need not render
    // again when the actual duration stays within this display precision.
    this.measuredReadingMs=total;
    if(shelfReadingHours(this.totalReadingMs,this.shelfUiLanguage)!==shelfReadingHours(total,this.shelfUiLanguage)){this.totalReadingMs=total;}
  }
  private compactFolderRows(books:Book[]):boolean{
    return books.every((row:Book):boolean=>Number.isSafeInteger(row.shelfChapterCount)&&row.chapters.length===0&&
      (row.toc?.length||0)===0&&(row.pdfOutline?.length||0)===0&&(row.folderPreview?.length||0)===0);
  }
  /** Real folder has its own authoritative baseline even if the retained root
   * catalogue was dirty, incomplete or too large to cache. Keep the root dirty
   * for its existing reconciliation, but never reread this unrelated directory
   * when the proven local membership/metadata were unchanged. */
  private async tryActiveFolderDelta(active:()=>boolean):Promise<boolean>{
    const root=this.activeRoot,prior=this.folderDeltaStamp,books=this.books,started=Date.now();
    const generation=this.reloadGeneration,sortRevision=this.sortChanges.revision();
    const current=():boolean=>active()&&!!root&&root===this.activeRoot&&root===this.folderDeltaScope&&
      this.folderDeltaStamp===prior&&this.books===books&&generation===this.reloadGeneration&&sortRevision===this.sortChanges.revision()&&
      this.folderMotion==='idle'&&!this.managing&&!this.searching&&!this.query.trim()&&!this.pendingSortWrites&&!this.importProgressActive;
    if(!prior||!current()){return false;}
    try{
      const stamp=await Library.shelfStamp();
      if(!current()||!shelfRevisionSameStructure(prior,stamp)||stamp.progress<prior.progress){return false;}
      const ids=stamp.progress===prior.progress?[]:await Library.shelfDirtyIds(prior.progress);
      if(!current()||(stamp.progress!==prior.progress&&!ids.length)){return false;}
      const local=ids.filter((id:string):boolean=>!!this.folderSource.getById(id));
      const rows=local.length?await Library.shelfVisibleBooksByIds(local):[];
      if(!current()||rows.length!==local.length||!this.compactFolderRows(rows)){return false;}
      const latest=new Map<string,Book>();
      for(const row of rows){
        if(!this.recentIdentity(this.folderSource.getById(row.id),row)||!local.includes(row.id)){return false;}
        latest.set(row.id,row);
      }
      if(latest.size!==local.length){return false;}
      let updated=books;
      if(rows.length){for(let i=0;i<books.length;i++){const fresh=latest.get(books[i].id);
        if(fresh&&!this.sameDeltaBook(books[i],fresh)){if(updated===books){updated=books.slice();}updated[i]=fresh;}
      }}
      const recentRevision=this.recentProjection?.revision()??-1;
      const recent=await Library.shelfRecent();const total=await Library.totalReadingMs();const verified=await Library.shelfStamp();
      if(!current()||!shelfRevisionSame(stamp,verified)){return false;}
      this.folderDeltaStamp=stamp;if(updated!==books){this.books=updated;}this.publishReadingTotal(total);
      // Root may have actual unrelated structure changes, so leave its
      // snapshot conservatively dirty. Recent is independently authoritative.
      if(!this.rootNeedsRefresh){this.markRootRefresh();}
      if(this.recentProjection){if(recentRevision>=0){this.recentProjection.setBase(recent,recentRevision);}this.publishRecentProjection();}
      else{if(this.publishRootRecent(recent)){this.recent=recent;}}
      if(!this.patchDeltaProgressRows(this.folderSource,rows,true,this.sortMode==='recent')){this.filter();}
      console.info('R3SHELF stage=folderReaderDelta changed='+local.length+' other='+(ids.length-local.length)+' elapsedMs='+(Date.now()-started));
      return true;
    }catch(_){return false;}
  }
  private onCoverMemoryPressure():void{
    // Native memory pressure may retire idle maps. Mounted Image leases
    // remain valid until the existing cell detaches, including in background.
    this.folderFrames.clear();this.rootFrames.clear();
    this.folderCoverKey='';this.rootFrameKey='';
  }
  private hidePage(): void {
    ReadingRecordsWarm.cancelUnclaimed();
    this.syncControls?.forEach((control:ShelfImportControl):void=>control.cancel());
    this.folderPull.reset();this.folderPullOffset=0;this.folderPullSettling=false;this.folderPullTicket++;
    if(this.folderMotion==='idle'){this.folderFrameOpacity=1;}
    // A normal foreground/background round-trip is not a cache invalidation.
    // Both pools are bounded; actual memory pressure or host destruction may
    // retire them, but returning to the app reuses unchanged decoded covers.
    if(this.disposed){this.folderFrames.clear();this.rootFrames.clear();}
    else{this.folderFrames.pause();this.rootFrames.pause();}
    this.folderCoverKey='';this.rootFrameKey='';
    if (!this.foreground) { return; }
    this.foreground = false; this.pendingShelfActivation=-1; this.hostGeneration++; this.reloadGeneration++;
    this.updateAutoSyncVisibility(); this.pendingSortSheet = false; this.pendingFolderSortScope = ''; this.pendingFolderSortExit=''; this.detachSpeechState();
  }
  aboutToDisappear(): void { this.disposed = true; this.recentFeedOff?.();this.recentFeedOff=undefined;this.hidePage(); this.route.setBackHandler(undefined); this.foreground = false; AppServices.unregisterShelf(this.syncShelfOwner); this.syncShelfOwner = 0; this.cancelled = true; this.importResume?.(); this.pendingSortSheet = false; this.pendingFolderSortScope = ''; this.folderSortOverlayOpen = false; this.folderSortOverlayClosing = false; this.detachSpeechState(); this.reloadGeneration++; this.folderMotionRequest++; if (this.searchTimer >= 0) { clearTimeout(this.searchTimer); } this.resetShelfMotion(); }
  private attachSpeechState(): void {
    this.syncReadingAction();
    if (!this.speechStateOff) { this.speechStateOff = Speech.subscribeState((): void => this.syncReadingAction()); }
  }
  private detachSpeechState(): void { if (this.speechStateOff) { this.speechStateOff(); this.speechStateOff = undefined; } }
  private syncReadingAction(): void { this.dockListening = shelfUsesListeningAction(Speech.activeBookId, Speech.sessionBook()?.id || ''); this.updateAutoSyncVisibility(); }
  private async readShelfMode(): Promise<string> {
    const generation = this.hostGeneration;
    const stored: string = await Library.setting('shelfType', 'grid');
    try {
      const flags = await Promise.all([Library.readSettingsPreference('shelfRecentReadingVisible', 'true'),
        Library.readSettingsPreference('shelfRandomReadingVisible', 'true')]);
      if (this.foreground && !this.disposed && generation === this.hostGeneration) {
        this.showRecentReading = flags[0] !== 'false'; this.showRandomReading = flags[1] !== 'false';
      }
    } catch (_) { /* Retain last verified visibility on temporary storage failure. */ }
    const mode: string = normalizeShelfMode(stored);
    if (mode !== stored) { try { await Library.setSetting('shelfType', mode); } catch (_) {} }
    return mode;
  }
  private async initialize(): Promise<void> {
    if (this.initializingShelf || !this.foreground || this.disposed) { return; }
    this.initializingShelf = true; this.shelfLoading = true;
    const hostGeneration = this.hostGeneration;
    const started = Date.now();
    try {
      await AppServices.whenReady();
      console.info('R3SHELF stage=libraryInit elapsedMs=' + (Date.now() - started));
      if (!this.foreground || this.disposed) { return; }
      const mode = await this.readShelfMode();
      if (!this.foreground || this.disposed) { return; }
      this.shelfType = mode; this.syncShelfWindowStyle(); this.ready = true;
      const painted = await this.reload();
      console.info('R3SHELF stage=firstPaint elapsedMs=' + (Date.now() - started) + ' published=' + painted);
      if (!painted) { this.status = '书架暂时无法读取，请稍后重试'; }
      if (!this.foreground || this.disposed) { return; }
      const migrationStarted = Date.now();
      if (await Library.groupExistingFolders()) { await this.reload(); }
      console.info('R3SHELF stage=folderMigration elapsedMs=' + (Date.now() - migrationStarted));
      this.incomingChanged();
    } catch (_) { this.status = '无法打开书库，请重启应用'; }
    finally {
      this.initializingShelf = false; this.shelfLoading = false; this.updateAutoSyncVisibility();
      if (this.foreground && !this.disposed && hostGeneration !== this.hostGeneration) {
        if (!this.ready) { this.initialize(); } else if (!this.shelfLoaded) { this.reload(); }
      }
    }
  }
  private async reload(markRootDirty: boolean = true, importCheckpoint:boolean=false): Promise<boolean> {
    if (!this.foreground || this.disposed) { this.markRootRefresh(); return false; }
    const started = Date.now();
    const generation = ++this.reloadGeneration; const root = this.activeRoot; const scope = this.sortScope(); if (scope && markRootDirty) { this.markRootRefresh(); } const rootRevision = this.rootRefreshRevision; const sortRevision = this.sortChanges.revision();
    let snapshot: ShelfSnapshot;let initialStamp:ShelfRevisionStamp|undefined=undefined;
    try{initialStamp=await Library.shelfStamp();}catch(_){}
    try { snapshot = root && !markRootDirty ? await this.collectFolderDisplaySnapshot(root) : await this.collectShelf(root,():boolean=>generation===this.reloadGeneration&&!this.openingReader); }
    catch (_) { return false; }
    const current = (): boolean => this.foreground && !this.disposed && generation === this.reloadGeneration && scope === this.sortScope();
    if (!current()) { return false; }
    if(initialStamp&&(snapshot.deltaComplete||(!!root&&this.compactFolderRows(snapshot.books)))){try{const end=await Library.shelfStamp();if(shelfRevisionSame(initialStamp,end)){snapshot.deltaStamp=end;}}catch(_){}}
    if(!current()){return false;}
    console.info('R3SHELF stage=metadata elapsedMs=' + (Date.now() - started) + ' count=' + snapshot.books.length);
    await this.prepareShelfFirstPaint(snapshot, scope, current, this.query);
    if (!current()) { return false; }
    if (!root) { this.rootSnapshot = snapshot; }
    const persistedSort = root ? snapshot.sort : (scope ? (snapshot.folderSorts.get(scope) || 'title') : snapshot.sort);
    if(this.recentProjection){if(snapshot.recentRevision>=0){this.recentProjection.setBase(snapshot.recent,snapshot.recentRevision);snapshot.recentRevision=-1;}snapshot.recent=this.recentProjection.rows();}
    this.recent = snapshot.recent; this.sortMode = this.sortChanges.snapshotMode(scope, persistedSort, sortRevision, this.sortMode); this.groups = snapshot.groups;
    this.books = snapshot.books;
    if (root) {
      this.groupBooks = [];this.folderDeltaScope=root;this.folderDeltaStamp=snapshot.deltaStamp;
    } else if (this.activeGroup) {
      let openGroup: BookGroup | undefined = undefined;
      for (const group of snapshot.groups) { if (group.id === this.activeGroup) { openGroup = group; break; } }
      if (openGroup) {
        this.rootTitle = openGroup.name;
        this.groupBooks = this.groupBooksFor(openGroup.id, snapshot.groupMembers);
      } else {
        this.activeGroup = ''; this.groupBooks = []; this.rootTitle = '';
        this.clearGroupReturnSearch();
      }
    } else { this.groupBooks = []; }
    const rowsChanged = this.filter();
    if (!scope && this.searching && this.query.trim()) { this.refreshRootSearch(); }
    if (scope && rowsChanged) { this.markRootRefresh(); }
    if (!scope && rootRevision === this.rootRefreshRevision) { this.rootNeedsRefresh = false; }
    this.shelfLoaded = true;
    if (!this.showingFolder()) { this.refreshReadingTotal(current); }
    console.info('R3SHELF stage=publish elapsedMs=' + (Date.now() - started));
    if(!importCheckpoint){this.warmShelfCovers(snapshot, scope, current);}
    return true;
  }
  private refreshReadingTotal(current: () => boolean): void {
    // Do not add an aggregate to the existing first-paint dependency chain.
    // Keep the last measured total if a transient database query fails.
    Library.totalReadingMs().then((milliseconds: number): void => {
      if (current() && this.foreground && !this.showingFolder()) { this.publishReadingTotal(milliseconds); }
    }).catch((_error: Error): void => {});
  }
  private shelfCoverPriority(snapshot: ShelfSnapshot, scope: string, queryText: string, width:number=0, height:number=0): Book[] {
    const groupId = groupFolderIdFromUri(scope);
    let books = snapshot.books;
    if (groupId) {
      const ids: Set<string> = new Set<string>(groupBookIds(snapshot.groups, groupId));
      books = snapshot.groupMembers.filter((book: Book): boolean => ids.has(book.id));
    }
    const savedSort = scope ? (snapshot.folderSorts.get(scope) || snapshot.sort) : snapshot.sort;
    const visible = scope ? books.filter((book: Book): boolean => shelfSearchMatches(book.title, book.author, book.folderUri ? '' : Library.fileName(book.uri), queryText)) : this.rootSearchRows(snapshot, queryText);
    if(scope){const window=folderCoverWindow(this.shelfType,width||this.folderContentWidth||this.shelfWidth,height||this.folderContentHeight||this.shelfHeight,visible.length);return this.sortedPreviewBooks(visible,savedSort).slice(window.first,window.end);}
    return snapshot.recent.concat(this.sortedPreviewBooks(visible, savedSort).slice(0, 16));
  }
  private warmColdRecent(books:Book[],current:()=>boolean):void{
    if(this.shelfLoaded||this.query.trim()||this.showingFolder()||!shelfModeShowsRecent(this.shelfType)||!current()){console.info('R3SHELF stage=recentCoverEarlySkipped reason=scope count='+books.length);return;}
    const recent=books.slice(0,RECENT_SHELF_LIMIT);if(!recent.length){console.info('R3SHELF stage=recentCoverEarlySkipped reason=empty count=0');return;}
    const ticket=++this.coldRecentCoverTicket,started=Date.now();
    console.info('R3SHELF stage=recentCoverEarlyStarted count='+recent.length);
    // Only this small cache-only lookup is speculative. Once frames start,
    // they share the real shelf lifetime, not the lookup ticket; the final
    // preparation can retain ready or in-flight maps of the same role/size.
    const live=():boolean=>current()&&!this.shelfLoaded&&!this.query.trim()&&!this.showingFolder()&&!this.openingReader;
    const lookup=():boolean=>live()&&ticket===this.coldRecentCoverTicket&&Date.now()-started<80;
    CoverThumbnails.prepare(recent,recent.length,lookup,true,false).then(():void=>{
      if(lookup()){
        this.prepareCoverFrames(recent,this.shelfWidth||360,false,live,recent.length);
        console.info('R3SHELF stage=recentCoverEarly elapsedMs='+(Date.now()-started)+' count='+recent.length);
      }else{console.info('R3SHELF stage=recentCoverEarlySkipped reason='+(!live()?'scope':ticket!==this.coldRecentCoverTicket?'superseded':'deadline')+' count='+recent.length);}
    }).catch((_error:Error):void=>{console.info('R3SHELF stage=recentCoverEarlySkipped reason=lookup count='+recent.length);});
  }
  private async prepareShelfFirstPaint(snapshot: ShelfSnapshot, scope: string, current: () => boolean, query: string = ''): Promise<void> {
    // Only resolve existing thumbnail paths for the first viewport. Missing
    // covers may paint from their original while native decoding warms later.
    if(scope){return;} // the opening range starts after its ordered folder source is published, without a second cache probe
    // No late speculative callback may reset the combined frame queue.
    this.coldRecentCoverTicket++;
    const priority=this.shelfCoverPriority(snapshot, scope, query);
    const started=Date.now();const cold=!this.shelfLoaded;
    // Extra cold probes are local cache-only, include them in the same
    // first-paint window rather than extending startup for overflow rows.
    const lookupActive=():boolean=>current()&&(!cold||Date.now()-started<24);
    await CoverThumbnails.prepare(priority, cold?48:16, lookupActive, true);
    if(!current()||!this.foreground||this.disposed){return;}
    this.prepareCoverFrames(priority,this.shelfWidth||360,false,current,snapshot.recent?.length||0);
    if(!this.shelfLoaded){
      // A cold process must decode local cached artwork once. Hide that work
      // behind the existing first-paint gate, not after mounting blank cells.
      // Only already admitted local frames, never original books/archives.
      const budget=Math.max(0,80-(Date.now()-started));
      const before=this.rootFrames.readiness(priority,snapshot.recent?.length||0);
      if(budget>0&&before.pending>0&&current()){await this.rootFrames.waitAdmitted(current,budget);}
      if(current()){const after=this.rootFrames.readiness(priority,snapshot.recent?.length||0);
        console.info('R3SHELF stage=firstCoverWarm elapsedMs='+(Date.now()-started)+' initialReady='+before.ready+' ready='+after.ready+' pending='+after.pending+' targets='+after.total);}
    }
  }
  /** Warm the currently displayed lazy range and one following row. Never
   * await image work from the folder animation or reload the data source. */
  private prepareCoverFrames(books:Book[],width:number,folderPage:boolean,active:()=>boolean,recentCount:number=0):void{
    const mode=this.shelfType,columns=shelfModeInfo(mode).columns;
    const cellWidth=mode==='list'?SHELF_LIST_COVER_WIDTH:
      Math.max(1,(width-2*shelfGridGutter(mode,width)-(columns-1)*shelfGridGap(mode,width))/columns);
    const aspect=mode==='list'?0.69:shelfGridCoverAspect(mode,folderPage);
    const px=this.getUIContext().vp2px(cellWidth);
    const height=this.getUIContext().vp2px(cellWidth/aspect);
    const recentWidth=recentCount>0?recentShelfCoverFrameWidth(recentCount,width):cellWidth;
    const recentPx=this.getUIContext().vp2px(recentWidth),recentHeight=this.getUIContext().vp2px(recentWidth/RECENT_SHELF_COVER_ASPECT);
    (folderPage?this.folderFrames:this.rootFrames).prepare(books,px,height,active,recentCount,recentPx,recentHeight);
  }
  private warmRootFrameRange(first:number,last:number):void{
    if(last>=first){this.rootCoverLast=last;}
    if(this.sortCoverWarming||this.showingFolder()||!this.foreground||this.disposed||this.openingReader)return;
    const window=folderCoverWindow(this.shelfType,this.shelfWidth,this.shelfHeight,this.rootSource.totalCount(),first,last);
    const rows:Book[]=this.rootRecent.slice();
    for(const i of folderCoverWarmOrder(window.first,window.end,shelfModeInfo(this.shelfType).columns,last)){rows.push(this.rootSource.getData(i));}
    const key=this.shelfType+':'+this.shelfWidth+':'+rows.map((book:Book):string=>book.id+':'+book.cover+':'+book.fingerprint).join('|');
    if(key===this.rootFrameKey)return;this.rootFrameKey=key;
    const active=():boolean=>this.rootFrameKey===key&&this.foreground&&!this.disposed&&!this.showingFolder()&&!this.openingReader;
    this.prepareCoverFrames(rows,this.shelfWidth||360,false,active,this.rootRecent.length);
  }
  private warmFolderCoverRange(first:number,last:number):void{
    if(!this.showingFolder()||!this.foreground||this.disposed||this.folderMotion==='closing'||this.openingReader){return;}
    this.folderCoverFirst=first;this.folderCoverLast=last;
    if(this.sortCoverWarming||this.folderAnimating){return;}
    const range=folderCoverWindow(this.shelfType,this.folderContentWidth||this.shelfWidth,this.folderContentHeight||this.shelfHeight,this.folderSource.totalCount(),first,last);
    const rows:Book[]=[];for(const i of folderCoverWarmOrder(range.first,range.end,shelfModeInfo(this.shelfType).columns,last)){rows.push(this.folderSource.getData(i));}
    const scope=this.sortScope(),key=scope+':'+this.shelfType+':'+this.folderContentWidth+':'+rows.map((book:Book):string=>book.id+':'+book.cover+':'+book.fingerprint).join('\n');
    if(key===this.folderCoverKey){return;}this.folderCoverKey=key;
    const request=this.folderMotionRequest,revision=++this.folderCoverRevision;
    const active=():boolean=>revision===this.folderCoverRevision&&request===this.folderMotionRequest&&scope===this.sortScope()&&this.foreground&&!this.disposed&&this.folderMotion!=='closing'&&!this.openingReader;
    this.prepareCoverFrames(rows,this.folderContentWidth||this.shelfWidth||360,true,active);
    const expire=():void=>{if(revision===this.folderCoverRevision&&!active()){this.folderCoverKey='';}};
    setTimeout(()=>{if(active()){CoverThumbnails.prepare(rows,FOLDER_COVER_WINDOW_MAX,active).then(expire).catch((_error:Error):void=>{if(revision===this.folderCoverRevision){this.folderCoverKey='';}});}else{expire();}},this.folderAnimating?220:0);
  }
  private noteCoverViewport(folderPage:boolean,area:Area):void{
    const height=Number(area.height);if(height<=0){return;}
    if(folderPage){this.folderCoverViewportHeight=height;}else{this.rootCoverViewportHeight=height;}
  }
  private async prepareSortViewport(ordered:Book[],folderPage:boolean,current:()=>boolean):Promise<void>{
    const ticket=++this.sortCoverTicket;this.sortCoverWarming=true;
    const active=():boolean=>ticket===this.sortCoverTicket&&current();
    const width=folderPage?(this.folderContentWidth||this.shelfWidth||360):(this.shelfWidth||360);
    const height=folderPage?(this.folderCoverViewportHeight||this.folderContentHeight||this.shelfHeight):(this.rootCoverViewportHeight||this.shelfHeight);
    const first=folderPage?this.folderCoverFirst:this.rootFirstIndex,last=folderPage?this.folderCoverLast:this.rootCoverLast;
    const plan=sortCoverPlan(this.shelfType,width,height,ordered.length,first,last,folderPage);
    const bottom:Book[]=plan.bottom.map((i:number):Book=>ordered[i]);
    const frames=folderPage?this.folderFrames:this.rootFrames;const started=Date.now();
    try{
      if(!active()){return;}
      // Invalidate old range callbacks before native cells see the new order.
      if(folderPage){this.folderCoverKey='';this.folderCoverRevision++;}else{this.rootFrameKey='';}
      // Only stage the actually visible clipped row. Native post-publication
      // warmup owns the successor rows; they must not consume this budget.
      this.prepareCoverFrames(bottom,width,folderPage,active);
      const before=frames.readiness(bottom);
      const budget=before.pending>0?Math.max(0,96-(Date.now()-started)):0;
      if(budget>0&&active()){await frames.waitVisible(bottom,active,budget);}
      const after=frames.readiness(bottom);
      if(active()){console.info('R3SORT_COVER elapsedMs='+(Date.now()-started)+' budgetMs='+budget+' cells='+bottom.length+' targets='+before.total+' initialReady='+before.ready+' mounted='+before.mounted+' mountedDecoded='+before.mountedDecoded+' mountedUndecoded='+before.mountedUndecoded+' pending='+before.pending+' ready='+after.ready+' remaining='+after.pending+' afterMountedDecoded='+after.mountedDecoded+' afterMountedUndecoded='+after.mountedUndecoded+' other='+after.other);}
    }finally{if(ticket===this.sortCoverTicket){this.sortCoverWarming=false;}}
  }
  private warmShelfCovers(snapshot: ShelfSnapshot, scope: string, current: () => boolean): void {
    if(scope){if(current()){this.warmFolderCoverRange(this.folderCoverFirst,this.folderCoverLast);}return;}
    // Start decoding after publishing the list, keeping visible covers first.
    // Cover warmup publishes only thumbnail paths. It does not change the
    // cover field used by LazyForEach to identify already visible cells.
    setTimeout(() => {
      const active = (): boolean => current() && this.foreground && !this.openingReader;
      if (!active()) { return; }
      const started = Date.now();
      const all=this.shelfCoverPriority(snapshot,scope,this.query);
      this.warmRootFrameRange(0,-1);
      CoverThumbnails.prepare(all,48,active).then((): void => {
        if (active()) { console.info('R3SHELF stage=coverWarm elapsedMs=' + (Date.now() - started)); }
      }).catch((_error: Error): void => {});
    }, 0);
  }
  /** 读取书架/真实文件夹；根层把旧分组记录映射为虚拟书籍文件夹卡片，并把成员书从根层隐藏。 */
  private async collectShelf(root: string, current:()=>boolean=():boolean=>true): Promise<ShelfSnapshot> {
    const generation = this.hostGeneration;
    const active = (): boolean => this.foreground && !this.disposed && generation === this.hostGeneration && current();
    const fresh = (): void => { if (!active()) { throw new Error('Shelf host changed'); } };
    fresh();
    const collectedAt=Date.now();
    const snapshot: ShelfSnapshot = new ShelfSnapshot();
    // Only independent cached preference reads overlap the book query.
    // RDB reads that can repair metadata remain serialized as before.
    let rawBooks:Book[]=[];let rootSort:string='title',groupText:string='[]';
    await Promise.all([Library.shelfBooks(root).then((rows:Book[]):void=>{rawBooks=rows;}),
      Library.setting('shelfSort:'+(root||'root'),'title').then((value:string):void=>{rootSort=value;}),
      Library.setting(BOOK_GROUPS_SETTING,'[]').then((value:string):void=>{groupText=value;})]);
    fresh(); snapshot.recentRevision=this.recentProjection?.revision()??-1; snapshot.recent = await Library.shelfRecent();
    fresh();
    if(!root&&!this.shelfLoaded){this.warmColdRecent(snapshot.recent,active);}
    snapshot.sort=shelfSortMode(rootSort);let groups:BookGroup[]=parseBookGroups(groupText);
    let portableSorts = new FolderSortProjectionV3();
    if (root || groups.length > 0 || rawBooks.some((book: Book): boolean => !!book.folderUri)) {
      fresh(); try { portableSorts = await ReadingDataShelfSortV3.projection(); } catch (_) {}
      if (root) { snapshot.sort = portableSorts.mode(root, snapshot.sort); }
    }
    if (root) {
      // Virtual folders group shelf entries; they do not remove the original file
      // from a connected real folder. Opening a real folder always lists its files.
      snapshot.books = rawBooks;
      snapshot.groups = groups;
      return snapshot;
    }
    const headersAt=Date.now();
    // A real folder card preview must match the order the folder itself opens in.
    let cachedBooks = 0; let cachedChapters = 0; let projectedBooks=0;let projectedBytes=0; let fallbackFolders: Book[] | undefined = undefined;
    const realFolders = rawBooks.filter((book: Book): boolean => !!book.folderUri && !groupFolderIdFromUri(book.folderUri));
    let batch: Map<string, Book[]> | undefined = undefined;
    const sortReadRevision=this.sortChanges.revision();
    const sortScopes:string[]=realFolders.map((folder:Book):string=>folder.folderUri).concat(groups.map((group:BookGroup):string=>groupFolderUri(group.id)));
    const sortValues:Map<string,string>=new Map<string,string>();
    const sortTask=(async ():Promise<void>=>{
      for(let offset=0;offset<sortScopes.length&&active();offset+=4){
        const chunk=sortScopes.slice(offset,offset+4);
        await Promise.all(chunk.map(async (scope:string):Promise<void>=>{
          try{const value=await Library.setting('shelfSort:'+scope,'title');if(active()){sortValues.set(scope,value);}}catch(_){/* individual fallback retains prior failure semantics */}
        }));
      }
    })();
    if (realFolders.length) {
      fresh();
      try { batch = await Library.shelfFolderMembers(realFolders.map((folder: Book): string => folder.folderUri), active); }
      catch (_) { /* Preserve individual folder recovery if projection is unavailable. */ }
      fresh();
    }
    await sortTask;fresh();
    const batchAt=Date.now();let sortMs=0,budgetMs=0,reusedFolders=0;
    for (const folder of realFolders) {
      try {
        fresh(); const members: Book[] = batch?.get(folder.folderUri) || await Library.shelfBooks(folder.folderUri);
        fresh();
        const preloaded=sortReadRevision===this.sortChanges.revision()?sortValues.get(folder.folderUri):undefined;
        const persistedFolderSort: string = portableSorts.mode(folder.folderUri,preloaded??await Library.setting('shelfSort:' + folder.folderUri, 'title'));
        const folderSort=this.sortChanges.snapshotMode(folder.folderUri,persistedFolderSort,this.sortChanges.revision(),persistedFolderSort);
        fresh(); folder.bookCount = members.length;
        const sortingAt=Date.now();
        const previous=this.rootSnapshot?.folderSorts.get(folder.folderUri)===folderSort?this.rootSnapshot?.folderEntries.get(folder.folderUri):undefined;
        const retained=previous?this.reuseFolderOrder(members,folderSort,previous):undefined;
        if(retained){reusedFolders++;}
        const ordered=retained||this.sortedPreviewBooks(members,folderSort);sortMs+=Date.now()-sortingAt;
        folder.folderPreview = ordered.slice(0, 4);
        snapshot.folderSorts.set(folder.folderUri, folderSort);
        // This query already returned lightweight rows for the folder preview.
        // A thousand CBZ pages live in the removed chapter array, not in this
        // display snapshot. Keep bounded projections, not the full parser index.
        const budgetAt=Date.now();const projected=projectedBooks+ordered.length<=SHELF_PROJECTED_FOLDER_MAX_BOOKS?
          shelfProjectedFolderBytes(ordered,SHELF_PROJECTED_FOLDER_MAX_BYTES-projectedBytes):-1;
        budgetMs+=Date.now()-budgetAt;
        if(projected>=0){
          snapshot.folderEntries.set(folder.folderUri,ordered);projectedBooks+=ordered.length;projectedBytes+=projected;
        }else if(ordered.every((member:Book):boolean=>member.shelfChapterCount===undefined)){
          let chapterCount=0;ordered.forEach((member:Book):void=>{chapterCount+=shelfChapterCount(member);});
          if(shelfCacheFolder(ordered.length,chapterCount)&&cachedBooks+ordered.length<=96&&cachedChapters+chapterCount<=2400){
            snapshot.folderEntries.set(folder.folderUri,ordered);cachedBooks+=ordered.length;cachedChapters+=chapterCount;
          }
        }
      } catch (_) {
        // On a failed member query only, recover the old count/preview query
        // instead of showing zero for a nonempty real folder.
        fresh(); if (!fallbackFolders) { fallbackFolders = await Library.books(); }
        const fallback = fallbackFolders.find((book: Book): boolean => book.folderUri === folder.folderUri);
        if (fallback) { folder.bookCount = fallback.bookCount; folder.folderPreview = fallback.folderPreview; }
      }
    }
    console.info('R3FOLDER projectionCache rows='+projectedBooks+' utf8Bytes='+projectedBytes+' headersMs='+(headersAt-collectedAt)+' memberMs='+(batchAt-headersAt)+' sortMs='+sortMs+' budgetMs='+budgetMs+' reusedFolders='+reusedFolders+' folderMetaMs='+(Date.now()-batchAt));
    const ids: string[] = groupedBookIds(groups);
    let memberBooks: Book[] = [];
    let membersResolved: boolean = true;
    if (ids.length > 0) {
      fresh(); try { memberBooks = await Library.shelfVisibleBooksByIds(ids); }
      catch (_) { membersResolved = false; }
    }
    if (!membersResolved) {
      // A transient read failure must not prune saved memberships; show the raw root shelf and retry later.
      snapshot.books = rawBooks;
      snapshot.groups = groups;
      return snapshot;
    }
    const byId: Map<string, Book> = new Map<string, Book>();
    const visibleIds: string[] = [];
    for (const book of memberBooks) { byId.set(book.id, book); visibleIds.push(book.id); }
    const pruned: BookGroup[] = pruneBookGroups(groups, visibleIds);
    if (serializeBookGroups(groups) !== serializeBookGroups(pruned)) {
      // Legacy groups are the book-folder records; only drop ids that are no longer visible books.
      fresh(); try { await Library.setSetting(BOOK_GROUPS_SETTING, serializeBookGroups(pruned)); } catch (_) {}
    }
    groups = pruned;
    snapshot.groups = groups;
    snapshot.groupMembers = memberBooks;
    const hidden: Set<string> = new Set<string>(groupedBookIds(groups));
    const entries: Book[] = rawBooks.filter((book: Book) => !!book.folderUri || !hidden.has(book.id));
    for (const group of groups) {
      const previews: Book[] = [];
      for (const id of group.bookIds) {
        const member = byId.get(id);
        if (member) { previews.push(member); }
      }
      const folder = new Book();
      folder.id = groupFolderBookId(group.id);
      folder.folderUri = groupFolderUri(group.id);
      folder.title = group.name;
      folder.bookCount = group.bookIds.length;
      fresh(); const preloaded=sortReadRevision===this.sortChanges.revision()?sortValues.get(folder.folderUri):undefined;
      const persistedGroupSort = portableSorts.mode(folder.folderUri,preloaded??await Library.setting('shelfSort:' + folder.folderUri, 'title'));
      const groupSort=this.sortChanges.snapshotMode(folder.folderUri,persistedGroupSort,this.sortChanges.revision(),persistedGroupSort);
      fresh(); snapshot.folderSorts.set(folder.folderUri, groupSort);
      folder.folderPreview = this.sortedPreviewBooks(previews, groupSort).slice(0, 4);
      entries.push(folder);
    }
    snapshot.books = entries;
    // Reserve bounded space for coordinate-number growth over repeated deltas.
    snapshot.deltaComplete=!fallbackFolders&&projectedBytes<=SHELF_PROJECTED_FOLDER_MAX_BYTES-256*1024&&realFolders.every((folder:Book):boolean=>snapshot.folderEntries.get(folder.folderUri)?.length===folder.bookCount);
    return snapshot;
  }
  /** Same identities and every comparator input: retain order, NOT old data.
   * New rows remain authoritative for latest progress, title/source/cover. */
  private reuseFolderOrder(fresh:Book[],mode:string,ordered:Book[]):Book[]|undefined{
    if(fresh.length!==ordered.length){return undefined;}
    const byId=new Map<string,Book>();for(const book of fresh){if(byId.has(book.id)){return undefined;}byId.set(book.id,book);}
    const result:Book[]=[];
    for(const old of ordered){
      const book=byId.get(old.id);
      if(!book||book.title!==old.title||!!book.folderUri!==!!old.folderUri||
        (mode==='recent'&&book.lastRead!==old.lastRead)||(mode==='imported'&&(book.importedOrder||0)!==(old.importedOrder||0))){return undefined;}
      result.push(book);byId.delete(old.id);
    }
    return byId.size===0?result:undefined;
  }
  private sortedPreviewBooks(books: Book[], mode: string): Book[] {
    const ids: string[] = shelfOrder(books.map((book: Book): ShelfSortEntry => ({ id: book.id, title: book.title, folderUri: book.folderUri, lastRead: book.lastRead, importedOrder: book.importedOrder })), mode, (a: string, b: string): number => this.titleCollator.compare(a, b));
    const byId: Map<string, Book> = new Map<string, Book>();
    books.forEach((book: Book) => byId.set(book.id, book));
    const ordered: Book[] = [];
    for (const id of ids) { const book = byId.get(id); if (book) { ordered.push(book); } }
    return ordered;
  }
  private consumeBack(): boolean {
    if (this.folderMotion !== 'idle') { return true; }
    if (this.randomScopeSheet) { if (!this.randomScopeSaving) { this.randomScopeSheet = false; } return true; }
    if (this.importSheet) { this.cancelImportSelection(); return true; }
    if (this.groupCreateSheet) { this.backToGroupPicker(); return true; }
    if (this.dissolveSheet) { this.closeDissolveSheet(); return true; }
    if (this.deleteSheet) { this.closeDeleteSheet(); return true; }
    if (this.exportSheet) { this.closeExportSheet(); return true; }
    if (this.renameSheet) { this.closeRename(); return true; }
    if (this.folderSortOverlayOpen) { this.closeFolderSortOverlay(); return true; }
    if (this.folderSortOverlayClosing) { this.backToShelf(); return true; }
    if (this.sortSheet || this.sortSheetNativeVisible || this.rootSortSettling) {
      // A second Back while native dismissal is still running belongs to
      // this sheet, not the exposed bookshelf or a queued reopen.
      this.pendingSortSheet=false;this.rootSortRequest++;
      this.sortSheet = false; return true;
    }
    if (this.groupSheet) { this.closeGroupSheet(); return true; }
    if (this.managing) { this.endManage(); return true; }
    if (this.activeRoot || this.activeGroup) { this.backToShelf(); return true; }
    if (this.searching) { this.changeSearch(false); return true; }
    return false;
  }
  private backToShelf(): void {
    if(this.folderSortOverlayOpen){this.closeFolderSortOverlay();return;}
    if(this.folderSortOverlayClosing){
      // An actual Back supersedes any queued reopening of the sort panel.
      this.pendingFolderSortScope='';this.pendingFolderSortExit=this.sortScope();this.folderSortExitGeneration=this.hostGeneration;return;
    }
    this.closeFolderWithMotion();
  }
  private sortScope(): string { return shelfSortScope(this.activeRoot, this.activeGroup); }
  private changeSearch(open: boolean): void {
    if (this.searchTimer >= 0) { clearTimeout(this.searchTimer); this.searchTimer = -1; }
    if (!open) { this.queryController.stopEditing(); if (this.rootSnapshot) { this.rootSnapshot.searchBooks = undefined; } }
    // Same spring for both directions so rapid toggles inherit layout velocity.
    this.getUIContext().animateTo({ curve: curves.springMotion(0.30, 0.88, 0.05) }, (): void => {
      this.searching = open;
      if (!open) { this.query = ''; this.filter(); }
    });
  }
  private endManage(): void { this.changeManagement(false, []); }
  private changeManagement(open: boolean, selected: string[]): void {
    // Toggling presentation must not reload or resort the virtual data source.
    this.getUIContext().animateTo({ curve: curves.springMotion(0.30, 0.90, 0.05) }, (): void => {
      this.managing = open; this.selected = open ? selected : [];
    });
  }
  private waitForShelfMotion(ms: number): Promise<void> {
    return new Promise<void>((resolve: () => void) => { setTimeout(() => { resolve(); }, ms); });
  }
  private waitForFolderFrame():Promise<boolean>{
    return new Promise<boolean>((resolve:(rendered:boolean)=>void)=>{
      let finished=false;let fallback=-1;
      const done=(rendered:boolean):void=>{if(finished)return;finished=true;if(fallback>=0){clearTimeout(fallback);}resolve(rendered);};
      fallback=setTimeout(()=>done(false),32);
      try{this.getUIContext().postFrameCallback(new ShelfFrameCommit(()=>done(true)));}catch(_){clearTimeout(fallback);fallback=setTimeout(()=>done(false),16);}
    });
  }
  private logRootGeometry(stage: string, changed: boolean): void {
    let offset = 0;
    try { offset = Math.round(Number(this.rootScroller().currentOffset().yOffset) || 0); } catch (_) {}
    console.info('R3FOLDER rootGeometry stage=' + stage + ' widthVp=' + Math.round(this.shelfWidth) +
      ' heightVp=' + Math.round(this.shelfHeight) + ' offsetVp=' + offset + ' count=' + this.rootSource.totalCount() + ' changed=' + changed);
  }
  private rootScroller(): Scroller {
    return shelfModeUsesList(this.shelfType) ? this.listScroller : this.gridScroller;
  }
  private rememberRootScroll(start: number): void {
    if (this.showingFolder() || this.managing) { return; }
    const first = this.rootSource.getData(start);
    if (first && first.id) { this.rootFirstIndex = start; this.rootFirstId = first.id; }
  }
  private captureRootScroll(): void {
    this.rootScrollAnchor = undefined;
    if (this.showingFolder() || this.managing) { return; }
    const count = this.rootSource.totalCount();
    if (count <= 0) { return; }
    let start = Math.min(Math.max(this.rootFirstIndex, 0), count - 1);
    let firstId = this.rootFirstId;
    if (firstId) {
      for (let i = 0; i < count; i++) {
        const book = this.rootSource.getData(i);
        if (book && book.id === firstId) { start = i; break; }
      }
    } else {
      const first = this.rootSource.getData(start);
      firstId = first ? first.id : '';
    }
    let yOffset = 0;
    try { yOffset = Math.max(0, Number(this.rootScroller().currentOffset().yOffset) || 0); } catch (_) {}
    this.rootScrollAnchor = { yOffset: yOffset, firstIndex: start, firstId: firstId, shelfType: this.shelfType };
  }
  private restoreRootScroll(): void {
    const anchor = this.rootScrollAnchor;
    this.rootScrollAnchor = undefined;
    if (!anchor || anchor.shelfType !== this.shelfType || this.rootSource.totalCount() <= 0) { return; }
    const count = this.rootSource.totalCount();
    let index = Math.min(Math.max(anchor.firstIndex, 0), count - 1);
    if (anchor.firstId) {
      for (let i = 0; i < count; i++) {
        const book = this.rootSource.getData(i);
        if (book && book.id === anchor.firstId) { index = i; break; }
      }
    }
    // The root scroller was never unmounted. Only actual data changes need
    // restoration, while the opaque folder still covers the root.
    try {
      if (index === anchor.firstIndex) { this.rootScroller().scrollTo({ xOffset: 0, yOffset: anchor.yOffset }); }
      else { this.rootScroller().scrollToIndex(index, false); }
    } catch (_) {}
  }
  /** Cold real-folder fallback: reuse only the coherent, already displayed
   * root snapshot. Fetch the requested membership, not root-wide groups,
   * recents and sort projection again. On any revision race use the full path. */
  private async collectFolderDisplaySnapshot(root:string):Promise<ShelfSnapshot>{
    const base=this.rootSnapshot,revision=this.rootRefreshRevision,sortRevision=this.sortChanges.revision(),host=this.hostGeneration;
    if(!root||!base||this.rootNeedsRefresh||!base.folderSorts.has(root)){return await this.collectShelf(root);}
    const books=await Library.shelfBooks(root);
    if(!this.foreground||this.disposed||host!==this.hostGeneration){throw new Error('Shelf host changed');}
    if(base!==this.rootSnapshot||this.rootNeedsRefresh||revision!==this.rootRefreshRevision||sortRevision!==this.sortChanges.revision()){return await this.collectShelf(root);}
    const snapshot=new ShelfSnapshot();snapshot.books=books;snapshot.recent=base.recent;snapshot.groups=base.groups;
    snapshot.sort=base.folderSorts.get(root)||'title';return snapshot;
  }
  private async loadShelfSnapshot(root: string, groupId: string = '', prepareCovers:boolean=true): Promise<ShelfSnapshot> {
    const generation = this.hostGeneration;let initial:ShelfRevisionStamp|undefined;
    if(root){try{initial=await Library.shelfStamp();}catch(_){}}
    const snapshot = root ? await this.collectFolderDisplaySnapshot(root) : await this.collectShelf(root);
    if(root&&initial&&this.compactFolderRows(snapshot.books)){try{const end=await Library.shelfStamp();if(shelfRevisionSame(initial,end)){snapshot.deltaStamp=end;}}catch(_){}}
    if (!this.foreground || this.disposed || generation !== this.hostGeneration) { throw new Error('Shelf host changed'); }
    if(prepareCovers){await this.prepareShelfFirstPaint(snapshot, shelfSortScope(root, groupId), (): boolean => this.foreground && !this.disposed && generation === this.hostGeneration);}
    return snapshot;
  }
  private groupBooksFor(groupId: string, members: Book[]): Book[] {
    const byId: Map<string, Book> = new Map<string, Book>();
    for (const book of members) { byId.set(book.id, book); }
    const loaded: Book[] = [];
    for (const id of groupBookIds(this.groups, groupId)) {
      const book = byId.get(id);
      if (book) { loaded.push(book); }
    }
    return loaded;
  }
  private applyShelfSnapshot(root: string, title: string, snapshot: ShelfSnapshot, groupId: string = '', restoredSearch: boolean = false, restoredQuery: string = '',preparedRows?:Book[],preparedSort:string=''): void {
    // Invalidate any reload that captured the old root while the transition was loading.
    this.reloadGeneration++;
    this.activeRoot = groupId ? '' : root; this.activeGroup = groupId;this.folderDeltaScope=this.activeRoot;this.folderDeltaStamp=this.activeRoot?snapshot.deltaStamp:undefined; this.rootTitle = title; this.query = restoredQuery; this.searching = restoredSearch; this.managing = false; this.selected = [];
    if(this.recentProjection){if(snapshot.recentRevision>=0){this.recentProjection.setBase(snapshot.recent,snapshot.recentRevision);snapshot.recentRevision=-1;}snapshot.recent=this.recentProjection.rows();}
    this.books = snapshot.books; this.recent = snapshot.recent; this.groups = snapshot.groups;
    const persistedSort = groupId ? (snapshot.folderSorts.get(this.sortScope()) || 'title') : snapshot.sort;
    this.sortMode = this.sortChanges.snapshotMode(this.sortScope(), persistedSort, this.sortChanges.revision(), persistedSort);
    if (!root) { this.rootSnapshot = snapshot; }
    this.groupBooks = groupId ? this.groupBooksFor(groupId, snapshot.groupMembers) : [];
    // The first folder window was sorted once before native cover preparation.
    // Reuse exactly those rows if the chosen persisted/optimistic sort agrees.
    // No search or selection is active in this new destination.
    if(this.showingFolder()&&preparedRows&&this.sortMode===preparedSort&&!this.query.trim()){
      const changed=this.replacePageSource(this.folderSource,preparedRows,true);
      if(changed){this.warmFolderCoverRange(0,-1);}
    }else{this.filter();}
    this.shelfLoaded = true;
    if (!this.showingFolder() && this.searching && this.query.trim()) { this.refreshRootSearch(); }
  }
  private applyFolderTarget(viewport: ShelfFolderRect | undefined): void {
    if (!viewport) { return; }
    const frame = shelfFolderTargetFrame(viewport);
    this.folderContentWidth = frame.width; this.folderContentHeight = frame.height;
    this.setFolderFrame(frame, Math.min(SHELF_FOLDER_TARGET_RADIUS, frame.width / 2, frame.height / 2), 1);
  }
  private resetShelfMotion(): void {
    this.folderPull.reset();this.folderPullOffset=0;this.folderPullSettling=false;this.folderPullTicket++;
    if (this.showingFolder()) { this.applyFolderTarget(this.rootViewport); }
    this.folderFrameOpacity = 1; this.folderContentOpacity = 1;
    this.folderMotion = 'idle'; this.folderAnimating = false;
    this.flushFolderSort();
  }
  private rememberFolderArea(bookId: string, area: Area): void {
    const position = area.globalPosition;
    if (!position) { return; }
    const x = Number(position.x); const y = Number(position.y);
    const width = Number(area.width); const height = Number(area.height);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !(width > 0) || !(height > 0)) { return; }
    this.folderAreas.set(bookId, { x: x, y: y, width: width, height: height });
  }
  private overlayPlan(target: ShelfFolderTarget): ShelfFolderOverlayPlan {
    const viewport: ShelfFolderRect = this.rootViewport || { x: 0, y: 0, width: 0, height: 0 };
    const opened = this.folderOpeningViewport;
    const geometryStable = target === 'folder' || (!!opened && Math.abs(opened.width - viewport.width) <= 1 && Math.abs(opened.height - viewport.height) <= 1 && Math.abs(opened.x - viewport.x) <= 1 && Math.abs(opened.y - viewport.y) <= 1);
    return shelfFolderOverlayPlan(geometryStable ? this.folderAreas.get(this.folderSourceId) : undefined, viewport);
  }
  private setFolderFrame(rect: ShelfFolderRect, radius: number, opacity: number): void {
    this.folderFrameX = rect.x; this.folderFrameY = rect.y; this.folderFrameWidth = rect.width;
    this.folderFrameHeight = rect.height; this.folderFrameRadius = radius; this.folderFrameOpacity = opacity;
  }
  private animateFolderFrame(plan: ShelfFolderOverlayPlan, rect: ShelfFolderRect, radius: number, opacity: number): Promise<void> {
    return new Promise<void>((resolve: () => void) => {
      let finished = false;
      const finish = (): void => { if (!finished) { finished = true; resolve(); } };
      this.getUIContext().animateTo({ duration: plan.durationMs, curve: Curve.FastOutSlowIn, onFinish: finish }, (): void => {
        this.setFolderFrame(rect, radius, opacity);
      });
      // A cancelled platform animation need not call onFinish; bounded fallback,
      // never used to restore root scroll or to wait on data.
      setTimeout(finish, plan.durationMs + 40);
    });
  }
  private async runShelfSwap(request: number, target: ShelfFolderTarget, apply: () => void,pulledDown:boolean=false): Promise<boolean> {
    const plan = this.overlayPlan(target);
    this.folderContentWidth = plan.target.width; this.folderContentHeight = plan.target.height;
    this.folderAnimating = true;
    if (target === 'folder') {
      // Root source and scroller remain mounted throughout; only the shell grows
      // from the measured cover. Its content is fixed to the inset target frame.
      this.setFolderFrame(plan.source, plan.sourceRadius, 0);
      this.folderContentOpacity = 0;
      apply();
      const frameAt=Date.now(),rendered=await this.waitForFolderFrame();
      console.info('R3FOLDER frameCommitted elapsedMs='+(Date.now()-frameAt)+' nativeIdle='+rendered);
      if (request !== this.folderMotionRequest) { return false; }
      this.folderMotion = 'entering';
      this.getUIContext().animateTo({ duration: plan.contentFadeMs, delay: plan.contentDelayMs, curve: Curve.EaseOut }, (): void => {
        this.folderContentOpacity = 1;
      });
      await this.animateFolderFrame(plan, plan.target, plan.targetRadius, 1);
    } else {
      if(pulledDown){await this.animateFolderPullOffscreen();}
      else {
        this.getUIContext().animateTo({ duration: plan.contentFadeMs, curve: Curve.EaseOut }, (): void => {
          this.folderContentOpacity = 0;
        });
        await this.animateFolderFrame(plan, plan.source, plan.sourceRadius, 0);
      }
      if (request !== this.folderMotionRequest) { return false; }
      apply();
    }
    if (request !== this.folderMotionRequest) { return false; }
    this.resetShelfMotion();
    return true;
  }
  private folderPullAllowed():boolean {
    return this.foreground&&!this.disposed&&this.appActive!==false&&this.showingFolder()&&this.folderMotion==='idle'&&
      !this.folderAnimating&&!this.folderPullSettling&&!this.managing&&!this.groupSheet&&!this.shelfSheetVisible()&&!this.openingReader&&!this.sortCoverWarming;
  }
  private folderTopOffset():number {
    if(this.folderSource.totalCount()===0){return 0;}
    try {const scroller=shelfModeUsesList(this.shelfType)?this.folderListScroller:this.folderGridScroller;
      return Number(scroller.currentOffset().yOffset);}
    catch(_){return NaN;}
  }
  private folderPullTouch(event:TouchEvent):void {
    // Observe the SAME scrollable node as its native gesture, as used by
    // ComicFixedPageView. No competing custom Pan, and no gesture interception.
    if(event.type===TouchType.Cancel||event.touches.length>1){if(this.folderPull.id()>=0){console.info('R3FOLDER pullCancel native='+String(event.type===TouchType.Cancel));}this.cancelFolderPull();return;}
    if(event.type===TouchType.Down){
      this.cancelFolderPull();
      const point=event.touches.length===1?event.touches[0]:undefined;
      const allowed=!!point&&(event.source===SourceType.TouchScreen||event.source===SourceType.Unknown)&&this.folderPullAllowed();
      const offset=this.folderTopOffset(),top=shelfFolderAtTop(offset);
      console.info('R3FOLDER pullDown allowed='+allowed+' top='+top+' offsetVp='+Math.round(offset)+' source='+event.source);
      if(point){this.folderPull.down(allowed,top,point.id,point.windowX,point.windowY,Date.now());}
      return;
    }
    const id=this.folderPull.id();if(id<0){return;}
    const point=event.changedTouches.find((value:TouchObject):boolean=>value.id===id);
    if(!point){this.cancelFolderPull();return;}
    if(event.type===TouchType.Move){
      const before=this.folderPull.active;
      const active=this.folderPull.move(id,point.windowX,point.windowY,Date.now(),this.folderPullAllowed());
      if(!active){if(before){this.cancelFolderPull();}return;}
      if(!before){console.info('R3FOLDER pullStart');}
      this.folderPullPaint(point.windowY);
    }else if(event.type===TouchType.Up){
      const distance=this.folderPull.dy(point.windowY);
      const dismiss=this.folderPull.release(id,point.windowX,point.windowY,Date.now(),this.folderFrameHeight,this.folderPullAllowed());
      console.info('R3FOLDER pullEnd dismiss='+dismiss+' distanceVp='+Math.round(distance));
      if(dismiss){this.folderPullPaint(point.windowY);this.closeFolderWithMotion(true);}
      else {this.cancelFolderPull();}
    }
  }
  private folderPullScrollOffset(folderPage:boolean,offset:number):number {
    // Prevent only our admitted pull/reversal from moving the original rows.
    // Root and all ordinary/inertial scrolling retain the native offset.
    return folderPage&&(this.folderPull.active||this.folderPullSettling||(this.folderMotion==='closing'&&this.folderPullOffset>0))?0:offset;
  }
  private folderPullPaint(y:number):void {
    this.folderPullOffset=shelfFolderPullDistance(this.folderPull.dy(y),this.folderFrameHeight);
    this.folderFrameOpacity=shelfFolderPullOpacity(this.folderPullOffset,this.folderFrameHeight);
  }
  private cancelFolderPull():void {
    if(this.folderMotion!=='idle'){return;}
    this.folderPull.reset();
    if(this.folderPullOffset<=0){return;}
    const ticket=++this.folderPullTicket;this.folderPullSettling=true;
    const done=():void=>{if(ticket===this.folderPullTicket){this.folderPullSettling=false;}};
    this.getUIContext().animateTo({duration:180,curve:Curve.EaseOut,onFinish:done},():void=>{
      this.folderPullOffset=0;this.folderFrameOpacity=1;
    });setTimeout(done,220);
  }
  private animateFolderPullOffscreen():Promise<void> {
    const target=Math.max(this.folderFrameHeight,this.shelfHeight-this.folderFrameY)+2;
    const duration=Math.max(120,Math.min(240,Math.round(240*(1-this.folderPullOffset/Math.max(1,target)))));
    return new Promise<void>((resolve:()=>void)=>{
      let finished=false;const done=():void=>{if(!finished){finished=true;resolve();}};
      this.getUIContext().animateTo({duration:duration,curve:Curve.FastOutSlowIn,onFinish:done},():void=>{
        this.folderPullOffset=target;this.folderFrameOpacity=0;
      });setTimeout(done,duration+40);
    });
  }
  private clearGroupReturnSearch(): void {
    this.groupReturnGroupId = '';
    this.groupReturnQuery = '';
    this.groupReturnSearching = false;
  }
  private cachedFolderSnapshot(folder: string, provenDirty:boolean=false): ShelfSnapshot | undefined {
    const cached = this.rootSnapshot;
    if (!cached||(this.rootNeedsRefresh&&!provenDirty)) { return undefined; }
    const books = cached.folderEntries.get(folder);
    if (!books) { return undefined; }
    const snapshot = new ShelfSnapshot();
    snapshot.books = books; snapshot.recent = cached.recent; snapshot.groups = cached.groups;
    snapshot.sort = cached.folderSorts.get(folder) || 'title';snapshot.preparedFolderOrder=true;
    snapshot.deltaStamp=cached.deltaStamp;
    return snapshot;
  }
  private async openFolderWithMotion(book: Book): Promise<void> {
    const root = book.folderUri;
    if (!root || this.folderMotion !== 'idle') { return; }
    const startedAt=Date.now();
    const groupId = groupFolderIdFromUri(root);
    const request = ++this.folderMotionRequest; this.reloadGeneration++;
    this.captureRootScroll();
    this.folderMotion = 'opening'; this.folderAnimating = true;
    this.folderCoverKey='';this.folderCoverRevision++;this.folderCoverFirst=0;this.folderCoverLast=-1;this.folderFrames.pause();this.rootFrameKey='';
    this.folderSourceId = book.id; this.folderOpeningViewport = this.rootViewport;
    this.rootFrozenBusy = this.busy; this.rootFrozenStatus = this.status;
    this.rootFrozenImportActive = this.importProgressActive; this.rootFrozenImportTotal = this.importProgressTotal;
    this.rootFrozenImportDone = this.importProgressDone; this.rootFrozenImportCancel = this.importCancelPending;
    this.rootFrozenImportFinishing = this.importProgressFinishing;
    this.folderGridScroller = new Scroller(); this.folderListScroller = new Scroller();
    if (this.searchTimer >= 0) { clearTimeout(this.searchTimer); this.searchTimer = -1; }
    this.logRootGeometry('beforeOpen', false);
    // A fast close/reopen can leave a conservative root dirty hint. The
    // complete old snapshot is still usable when the authoritative structural
    // clock (including folders, sources, preferences and account) agrees.
    let provenDirty=false;
    if(this.rootNeedsRefresh&&this.rootSnapshot?.deltaComplete&&this.rootSnapshot?.deltaStamp){
      const base=this.rootSnapshot,prior=base.deltaStamp,revision=this.rootRefreshRevision;
      try{const stamp=await Library.shelfStamp();provenDirty=!!prior&&request===this.folderMotionRequest&&base===this.rootSnapshot&&
        revision===this.rootRefreshRevision&&shelfRevisionSameStructure(prior,stamp);}catch(_){}
    }
    if(request!==this.folderMotionRequest){return;}
    const cached = groupId ? (this.rootNeedsRefresh&&!provenDirty?undefined:this.rootSnapshot) : this.cachedFolderSnapshot(root,provenDirty);
    let snapshot: ShelfSnapshot;
    try {
      snapshot = cached || await this.loadShelfSnapshot(groupId ? '' : root, groupId);
    } catch (_) {
      if (request === this.folderMotionRequest) { this.resetShelfMotion(); this.toast(appUiText('无法打开文件夹，请稍后重试', this.appUiLanguage)); }
      return;
    }
    if (request !== this.folderMotionRequest) { return; }
    const metadataAt=Date.now();
    if (groupId && !snapshot.groups.some((group: BookGroup): boolean => group.id === groupId)) {
      this.resetShelfMotion(); this.toast(appUiText('文件夹已不存在', this.appUiLanguage)); return;
    }
    this.groupReturnGroupId = root; this.groupReturnQuery = this.query; this.groupReturnSearching = this.searching;
    // Start actual native pixels before creating lazy destination nodes. Do
    // not wait on image IO: the existing fade gives the bottom row a head start.
    const target=this.overlayPlan('folder').target;
    const savedSort=groupId?(snapshot.folderSorts.get(root)||'title'):snapshot.sort;
    const preparedSort=this.sortChanges.snapshotMode(root,savedSort,this.sortChanges.revision(),savedSort);
    const groupIds=groupId?new Set<string>(groupBookIds(snapshot.groups,groupId)):undefined;
    const members=groupIds?snapshot.groupMembers.filter((member:Book):boolean=>groupIds.has(member.id)):snapshot.books;
    const folderRows=!groupId&&snapshot.preparedFolderOrder&&preparedSort===savedSort?members:this.sortedPreviewBooks(members,preparedSort);
    const window=folderCoverWindow(this.shelfType,target.width||this.shelfWidth,target.height||this.shelfHeight,folderRows.length);
    const priority=folderRows.slice(window.first,window.end);
    const ordered:Book[]=[],columns=shelfModeInfo(this.shelfType).columns;
    for(const i of folderCoverWarmOrder(0,priority.length,columns).slice(0,2*columns)){ordered.push(priority[i]);}
    this.prepareCoverFrames(ordered,target.width||this.shelfWidth||360,true,
      ():boolean=>request===this.folderMotionRequest&&this.foreground&&!this.disposed&&this.folderMotion!=='closing');
    const preparedAt=Date.now();console.info('R3FOLDER openPrepared elapsedMs='+(preparedAt-startedAt)+' cached='+!!cached+' metadataMs='+(metadataAt-startedAt)+' prepareMs='+(preparedAt-metadataAt)+' rows='+folderRows.length);
    if (!await this.runShelfSwap(request, 'folder', (): void => {
      this.applyShelfSnapshot(groupId ? '' : root, book.title, snapshot, groupId,false,'',folderRows,preparedSort);
    })) { return; }
    // Visible/cached bottom rows own the opening frame. Additional adjacent
    // prefetch and directory verification start only once the shell settles.
    this.warmFolderCoverRange(this.folderCoverFirst,this.folderCoverLast);
    console.info('R3FOLDER openReady elapsedMs='+(Date.now()-startedAt)+' motionMs='+(Date.now()-preparedAt));
    this.reconcileOpenedFolder(request,root,groupId,snapshot,!!cached).catch(()=>{});
  }
  private async reconcileOpenedFolder(request:number,root:string,groupId:string,snapshot:ShelfSnapshot,cached:boolean):Promise<void>{
    const host=this.hostGeneration;
    const active=():boolean=>request===this.folderMotionRequest&&host===this.hostGeneration&&this.foreground&&!this.disposed&&
      !this.openingReader&&!this.busy&&this.folderMotion==='idle'&&this.sortScope()===root;
    await this.waitForFolderFrame();if(!active()){return;}
    if(cached){
      let valid=false;
      if(snapshot.deltaStamp){try{
        const stamp=await Library.shelfStamp();
        if(!active()){return;}
        if(shelfRevisionSame(snapshot.deltaStamp,stamp)&&!this.rootNeedsRefresh){valid=true;}
        else if(shelfRevisionSameStructure(snapshot.deltaStamp,stamp)){
          valid=await this.tryReaderShelfDelta(active);
          if(!valid&&this.activeRoot&&active()){valid=await this.tryActiveFolderDelta(active);}
        }
      }catch(_){}}
      if(!active()){return;}
      if(valid){console.info('R3FOLDER cacheVerified=1');}
      else{await this.reload(false);}
    }
    // Necessary file detection is not part of the opening animation or next
    // immediate click. Once idle, the exact batch proof still checks every
    // selected source and imports all unproven changes.
    if(!groupId&&active()){setTimeout(()=>{if(active()){this.syncFolder(root);}},160);}
  }
  private async reconcileClosedRoot(request:number):Promise<void>{
    const host=this.hostGeneration;
    const active=():boolean=>request===this.folderMotionRequest&&host===this.hostGeneration&&this.foreground&&!this.disposed&&
      !this.openingReader&&!this.busy&&this.folderMotion==='idle'&&!this.showingFolder();
    await this.waitForFolderFrame();if(!active()||!this.rootNeedsRefresh){return;}
    if(await this.tryReaderShelfDelta(active)){return;}
    if(active()){await this.reload();}
  }
  private async closeFolderWithMotion(pulledDown:boolean=false): Promise<void> {
    if (this.folderMotion !== 'idle') { return; }
    this.folderPull.reset();this.folderPullSettling=false;this.folderPullTicket++;
    if(!pulledDown){this.folderPullOffset=0;this.folderFrameOpacity=1;}
    const closingScope = this.sortScope();
    const request = ++this.folderMotionRequest; this.reloadGeneration++;
    this.pendingFolderSortScope = '';
    this.folderMotion = 'closing'; this.folderAnimating = true;
    this.folderCoverRevision++;this.folderCoverKey='';this.folderFrames.pause();
    const startedAt = Date.now();
    const cached = this.rootSnapshot;
    const rootRevision = this.rootRefreshRevision;
    // Root remains mounted under the folder. If its displayed snapshot is
    // available, close against that exact retained surface even when dirty.
    // The authoritative reload happens only once the shell is off-screen.
    const deferredRefresh=!!cached&&this.rootNeedsRefresh;
    const readFresh = !cached;
    let snapshot: ShelfSnapshot;
    let refreshFailed = false;
    try { snapshot = cached || await this.loadShelfSnapshot('', '', false); }
    catch (_) {
      if (!cached) {
        if (request === this.folderMotionRequest) { this.resetShelfMotion(); this.toast(appUiText('暂时无法返回书架，请稍后重试', this.appUiLanguage)); }
        return;
      }
      snapshot = cached; refreshFailed = true;
    }
    if (request !== this.folderMotionRequest) { return; }
    if (readFresh && !refreshFailed && rootRevision === this.rootRefreshRevision) { this.rootNeedsRefresh = false; }
    const restoreSearch = closingScope === this.groupReturnGroupId && this.groupReturnSearching;
    const restoreQuery = restoreSearch ? this.groupReturnQuery : '';
    if (!cached&&restoreQuery.trim()&&!snapshot.searchBooks) {
      try { snapshot.searchBooks = await Library.shelfSearchSummaries(); } catch (_) {}
      if (request !== this.folderMotionRequest) { return; }
    }
    // While returning with an already retained dirty root, keep the old card
    // geometry throughout the reverse shared-element motion. Reconcile its
    // now-current membership/cover/ordering only after leaving the overlay.
    const changed = deferredRefresh?false:this.prepareRootBacking(snapshot, restoreQuery);
    const preparedAt=Date.now();
    console.info('R3FOLDER closePrepared elapsedMs='+(preparedAt-startedAt)+' cached='+!!cached+' deferredRefresh='+deferredRefresh+' rootChanged='+changed);
    if (changed) {
      // Root cards can have moved; don't shrink to a stale cover rectangle.
      this.folderOpeningViewport = undefined;
      await this.waitForFolderFrame();
      if (request !== this.folderMotionRequest) { return; }
      this.restoreRootScroll();
    } else { this.rootScrollAnchor = undefined; }
    if (!await this.runShelfSwap(request, 'shelf', (): void => {
      this.applyShelfSnapshot('', '', snapshot, '', restoreSearch, restoreQuery);
      this.clearGroupReturnSearch();
    },pulledDown)) { return; }
    if (refreshFailed) { this.markRootRefresh(); }
    this.folderSourceId = ''; this.folderOpeningViewport = undefined;
    console.info('R3FOLDER closeReady elapsedMs='+(Date.now()-startedAt)+' rootChanged='+changed+' deferredRefresh='+deferredRefresh+' motionMs='+(Date.now()-preparedAt));
    this.logRootGeometry('afterClose', changed);
    if (this.rootNeedsRefresh && this.foreground) { this.reconcileClosedRoot(request).catch(()=>{}); }
    else {
      const generation = this.reloadGeneration; const scope = this.sortScope();
      this.warmShelfCovers(snapshot, scope, (): boolean => generation === this.reloadGeneration && scope === this.sortScope());
      this.refreshReadingTotal((): boolean => generation === this.reloadGeneration && !this.showingFolder());
    }
  }
  private incomingChanged(): void {
    if (!this.foreground || this.disposed || !this.ready || !this.incomingUri || this.busy) { return; }
    this.busy = true; this.updateAutoSyncVisibility();
    const uri = this.incomingUri; this.incomingUri = '';
    if (/\.qyplugin$/i.test(Library.fileName(uri))) { Plugins.install(uri).then(() => { this.toast(appUiText('插件已导入', this.appUiLanguage)); this.route.push('Settings').catch((): void => {}); }).catch((e: Error) => this.toast(e.message)).finally(() => this.busy = false); return; }
    Library.persist(uri).then(async (persisted: boolean): Promise<void> => {
      // A temporary sharing grant may still work. Do not copy the source or
      // discard existing records when long-term authorization is unavailable.
      await this.importFiles([uri]);
      if (!persisted) { this.toast(appUiText('未取得长期访问权限，失效时请重新选择原文件', this.appUiLanguage)); }
    }).catch((): void => {
      this.busy = false;
      this.toast(appUiText('无法导入，请重新选择原文件', this.appUiLanguage));
    });
  }
  private currentBooks(): Book[] {
    return this.activeGroup && !this.activeRoot ? this.groupBooks : this.books;
  }
  private showingFolder(): boolean {
    return !!this.activeRoot || !!this.activeGroup;
  }
  private visibleBooks(): Book[] {
    if (!this.showingFolder() && this.rootSnapshot && this.query.trim()) { return this.rootSearchRows(this.rootSnapshot, this.query); }
    const groupIds: string[] = this.activeGroup ? groupBookIds(this.groups, this.activeGroup) : [];
    return this.currentBooks().filter((book: Book): boolean => shelfSearchMatches(book.title, book.author, book.folderUri ? '' : Library.fileName(book.uri), this.query) && (!this.activeGroup || groupIds.includes(book.id)));
  }
  private rootSearchRows(snapshot: ShelfSnapshot, query: string): Book[] {
    if (!query.trim()) { return snapshot.books; }
    // Root cards retain folder names. Without the full catalog, current group
    // members and the bounded real-folder cache provide immediate matches.
    let candidates: Book[] = snapshot.books.concat(snapshot.searchBooks || snapshot.groupMembers);
    if (!snapshot.searchBooks) { snapshot.folderEntries.forEach((books: Book[]): void => { candidates = candidates.concat(books); }); }
    const seen = new Set<string>();
    const result: Book[] = [];
    for (const book of candidates) {
      if (!seen.has(book.id) && shelfSearchMatches(book.title, book.author, book.folderUri ? '' : Library.fileName(book.uri), query)) {
        seen.add(book.id); result.push(book);
      }
    }
    return result;
  }
  private async refreshRootSearch(): Promise<void> {
    const snapshot = this.rootSnapshot;
    if (!snapshot || snapshot.searchBooks || snapshot.searchLoading || !this.query.trim() || !this.searching || this.showingFolder()) { return; }
    snapshot.searchLoading = true;
    const generation = this.reloadGeneration;
    try {
      const books = await Library.shelfSearchSummaries();
      if (this.rootSnapshot === snapshot && generation === this.reloadGeneration && this.searching && !this.showingFolder()) {
        snapshot.searchBooks = books; this.filter();
      }
    } catch (_) { /* Preserve the already visible root and member results. */ }
    finally { snapshot.searchLoading = false; }
  }
  private markRootRefresh(): void { this.rootNeedsRefresh = true; this.rootRefreshRevision++; }
  private activeSource(): ShelfSource { return this.showingFolder() ? this.folderSource : this.rootSource; }
  private pageManaging(folderPage: boolean): boolean { return (folderPage || !this.showingFolder()) && this.managing; }
  private pageSearching(folderPage: boolean): boolean { return !folderPage && (this.showingFolder() ? this.groupReturnSearching : this.searching); }
  private pageQuery(): string { return this.showingFolder() ? this.groupReturnQuery : this.query; }
  private pageBusy(folderPage: boolean): boolean { return !folderPage && this.showingFolder() ? this.rootFrozenBusy : this.busy; }
  private pageStatus(folderPage: boolean): string { return !folderPage && this.showingFolder() ? this.rootFrozenStatus : this.status; }
  private pageImportActive(folderPage: boolean): boolean { return !folderPage && this.showingFolder() ? this.rootFrozenImportActive : this.importProgressActive; }
  private pageImportTotal(folderPage: boolean): number { return !folderPage && this.showingFolder() ? this.rootFrozenImportTotal : this.importProgressTotal; }
  private pageImportDone(folderPage: boolean): number { return !folderPage && this.showingFolder() ? this.rootFrozenImportDone : this.importProgressDone; }
  private pageImportCancelPending(folderPage: boolean): boolean { return !folderPage && this.showingFolder() ? this.rootFrozenImportCancel : this.importCancelPending; }
  private pageImportFinishing(folderPage: boolean): boolean { return !folderPage && this.showingFolder() ? this.rootFrozenImportFinishing : this.importProgressFinishing; }
  private pageImportLine(folderPage: boolean): string {
    if (this.pageImportFinishing(folderPage)) { return '正在更新书架…'; }
    if (this.pageImportCancelPending(folderPage)) { return '正在停止，等待当前任务完成…'; }
    if (this.pageImportTotal(folderPage) > 0) { return this.pageStatus(folderPage) || shelfImportProgressText(this.pageImportDone(folderPage), this.pageImportTotal(folderPage), this.appUiLanguage || this.shelfUiLanguage); }
    return this.pageStatus(folderPage);
  }
  private pageCount(folderPage: boolean): number { return folderPage ? this.currentBooks().length : this.rootBookCount; }
  // LazyForEach keys contain visual and source identity, never read position.
  private shelfVisualKey(book:Book):string{
    return JSON.stringify([book.id,book.title,book.author,book.format,book.bookCount,book.fingerprint,book.cover,book.cache,book.folderUri,book.uri,book.sourceRoot,
      (book.folderPreview||[]).map((preview:Book)=>[preview.id,preview.title,preview.cover,preview.cache,preview.fingerprint,preview.format])]);
  }
  private shelfProgressText(book:Book):string{return book.lastRead ? '读至 ' + (book.chapter + 1) + ' / ' + shelfChapterCount(book) + ' 节' : book.format.toUpperCase() + ' · 未读';}
  private boundedNativeShelf(books:Book[]):boolean{
    if(!books.length||books.length>24){return false;}
    let nonGenerated=0;
    for(const book of books){
      if(book.folderUri){return false;}
      if(book.format!=='txt'||book.cover){nonGenerated++;if(nonGenerated>6){return false;}}
    }
    // Keep mostly lightweight generated cards mounted together. A few
    // mixed real-image cards retain their normal asynchronous source path.
    return nonGenerated*2<books.length;
  }
  private replacePageSource(source: ShelfSource, books: Book[], folderPage: boolean): boolean {
    const decoration = this.shelfType;
    const previous = folderPage ? this.folderDecorationKey : this.rootDecorationKey;
    let visualSame = previous === decoration && source.totalCount() === books.length;
    if (visualSame) {
      for (let i = 0; i < books.length; i++) {
        const old=source.getData(i);if(old!==books[i]&&this.shelfVisualKey(old)!==this.shelfVisualKey(books[i])){visualSame=false;break;}
      }
    }
    const progress:Map<string,string>=new Map<string,string>();
    const oldProgress=folderPage?this.folderProgressRows:this.rootProgressRows;
    let textChanged=false;
    for(const book of books){
      if(book.folderUri){continue;}const label=this.shelfProgressText(book);progress.set(book.id,label);
      if(oldProgress.get(book.id)!==label){textChanged=true;}
    }
    if(textChanged||oldProgress.size!==progress.size){if(folderPage){this.folderProgressRows=progress;}else{this.rootProgressRows=progress;}}
    if (folderPage) { this.folderDecorationKey = decoration; }
    else { this.rootDecorationKey = decoration; }
    // Fresh coordinates still replace backing rows, but a progress-only change
    // must not reload native cells (and the adjacent Image node).
    source.replaceSnapshot(books,!visualSame);
    if(!visualSame){
      // Keep small, mostly generated native card collections together.
      const eager=this.boundedNativeShelf(books);
      if(folderPage){if(eager||this.folderEagerRows?.length){this.folderEagerRows=eager?books:[];}}
      else{if(eager||this.rootEagerRows?.length){this.rootEagerRows=eager?books:[];}}
    }
    console.info('R3COVER noReload='+(visualSame?1:0)+' rows='+books.length+' folder='+(folderPage?1:0)+' progressChanged='+(textChanged?1:0));
    return !visualSame;
  }
  private recentIdentity(a:Book|undefined,b:Book):boolean{
    return !!a&&!a.folderUri&&a.id===b.id&&!!a.fingerprint&&a.fingerprint===b.fingerprint&&a.parserVersion===b.parserVersion;
  }
  private knownRecentBook(book:Book):boolean{
    if(this.recentInvalidated.has(book.id)){return false;}
    if(this.recentIdentity(this.activeSource().getById(book.id),book)||this.recentIdentity(this.rootSource.getById(book.id),book)||this.recentIdentity(this.rootRecentLatest.get(book.id),book)){return true;}
    const snapshot=this.rootSnapshot;if(!snapshot){return false;}
    if(snapshot.groupMembers.some((row:Book):boolean=>this.recentIdentity(row,book))){return true;}
    for(const members of snapshot.folderEntries.values()){if(members.some((row:Book):boolean=>this.recentIdentity(row,book))){return true;}}
    return false;
  }
  private verifyRecentCommit(event:RecentReadEvent):void{
    const id=event.book.id,previous=this.recentUnknown.get(id);
    if(previous&&previous.sequence>=event.sequence){return;}
    this.recentUnknown.set(id,event);if(previous){return;}
    const check=++this.recentCheckSequence;this.recentChecks.set(id,check);
    Library.shelfVisibleBooksByIds([id]).then((rows:Book[]):void=>{
      if(this.recentChecks.get(id)!==check){return;}
      const latest=this.recentUnknown.get(id);this.recentUnknown.delete(id);this.recentChecks.delete(id);
      if(!latest||this.disposed||latest.sequence<=(this.recentInvalidated.get(id)||0)||!this.recentIdentity(rows[0],latest.book)){return;}
      this.recentInvalidated.delete(id);this.applyRecentRead(latest);
    }).catch(()=>{if(this.recentChecks.get(id)===check){this.recentUnknown.delete(id);this.recentChecks.delete(id);}});
  }
  private onRecentRead(event:RecentReadEvent):void{
    const model=this.recentProjection;if(this.disposed||!model){return;}
    const id=event.book.id;
    if(event.kind==='remove'){
      this.folderFrames?.invalidateBook(id);this.rootFrames?.invalidateBook(id);
      this.recentInvalidated.set(id,event.sequence);this.recentUnknown.delete(id);this.recentChecks.delete(id);model.remove(id);this.publishRecentProjection();return;
    }
    if(event.sequence<=(this.recentInvalidated.get(id)||0)){return;}
    if(event.kind==='reject'){this.applyRecentRead(event);return;}
    if(this.knownRecentBook(event.book)){this.applyRecentRead(event);}
    else if(event.kind==='commit'){this.verifyRecentCommit(event);}
  }
  private applyRecentRead(event:RecentReadEvent):void{
    this.recentProjection?.apply(event);this.publishRecentProjection();
  }
  private publishRecentProjection():void{
    const model=this.recentProjection;if(this.disposed||!model){return;}
    const recent=model.rows();
    if(this.rootSnapshot){this.rootSnapshot.recent=recent;this.rootSnapshot.recentRevision=-1;}
    const changed=this.publishRootRecent(recent);if(changed){this.recent=recent;}
    // Keep the retained root surface up to date while the reader owns the
    // native route. No complete shelf reload and no native transition wait.
    if(changed){
      const generation=this.recentCoverGeneration;
      console.info('R3RECENT localChanged=1 hidden='+(!this.foreground?1:0)+' rows='+recent.length);
      if(!this.foreground&&this.appActive&&!this.disposed){
        this.prepareCoverFrames(recent,this.shelfWidth||360,false,():boolean=>!this.disposed&&this.appActive&&this.recentProjection===model&&generation===this.recentCoverGeneration,recent.length);
      }
    }
  }
  private publishRootRecent(recent: Book[]): boolean {
    this.rootRecentLatest=new Map<string,Book>();for(const book of recent){this.rootRecentLatest.set(book.id,book);}
    if (this.rootRecent.length !== recent.length || this.rootRecent.some((book: Book, i: number): boolean => this.shelfVisualKey(book) !== this.shelfVisualKey(recent[i]))) {
      this.recentCoverGeneration++;this.rootRecent = recent; return true;
    }
    return false;
  }
  private prepareRootBacking(snapshot: ShelfSnapshot, query: string): boolean {
    if(this.recentProjection){if(snapshot.recentRevision>=0){this.recentProjection.setBase(snapshot.recent,snapshot.recentRevision);snapshot.recentRevision=-1;}snapshot.recent=this.recentProjection.rows();}
    const books = this.rootSearchRows(snapshot, query);
    const sort = this.sortChanges.snapshotMode('', snapshot.sort, this.sortChanges.revision(), snapshot.sort);
    this.rootBookCount = snapshot.books.length;
    this.rootFilteredCount = books.length;
    const recentChanged = this.publishRootRecent(snapshot.recent);
    const rowsChanged = this.replacePageSource(this.rootSource, this.sortedPreviewBooks(books, sort), false);
    return recentChanged || rowsChanged;
  }
  private filter(prepared?:Book[]): boolean {
    const ordered = prepared||this.sortedPreviewBooks(this.visibleBooks(), this.sortMode);
    if (this.managing) {
      const visibleIds = new Set<string>(ordered.map((book: Book): string => book.id));
      this.selected = this.selected.filter((id: string) => visibleIds.has(id));
    }
    const folderPage = this.showingFolder();
    if (!folderPage) { this.rootBookCount = this.currentBooks().length; this.rootFilteredCount = ordered.length; this.publishRootRecent(this.recentProjection?.rows()||this.recent); }
    const changed=this.replacePageSource(this.activeSource(), ordered, folderPage);
    if(folderPage&&changed){this.warmFolderCoverRange(this.folderCoverFirst,this.folderCoverLast);}
    return changed;
  }
  private sortLabel(): string { return this.sortMode === 'recent' ? '最近阅读' : this.sortMode === 'imported' ? '最近导入' : this.sortMode === 'title-desc' ? '书名降序' : '书名升序'; }
  private publishFolderSort(scope:string,mode:string,members:Book[]):void {
    const snapshot=this.rootSnapshot;if(!snapshot){return;}
    snapshot.folderSorts.set(scope,mode);
    const ordered=this.sortedPreviewBooks(members,mode);
    if(snapshot.folderEntries.has(scope)){snapshot.folderEntries.set(scope,ordered);}
    const index=snapshot.books.findIndex((row:Book):boolean=>row.folderUri===scope);
    if(index<0){return;}
    const old=snapshot.books[index];
    const next=this.deletedFolderCard(old,old.bookCount,ordered.slice(0,4));
    if(this.shelfVisualKey(old)===this.shelfVisualKey(next)){return;}
    // Preserve root order/geometry and unrelated LazyForEach nodes. Only the
    // affected folder's preview key changes, before the reverse transition.
    snapshot.books=snapshot.books.slice();snapshot.books[index]=next;
    if(!this.activeRoot){this.books=snapshot.books;}
    this.rootSource.changeBook(next,true);
  }
  private beginSortLayoutTrace(ordered:Book[],folderPage:boolean):void{
    const ticket=++this.sortLayoutTicket;this.sortLayoutStarted=Date.now();this.sortLayoutScope=this.sortScope();
    const w=folderPage?(this.folderContentWidth||this.shelfWidth||360):(this.shelfWidth||360);
    const h=folderPage?(this.folderCoverViewportHeight||this.folderContentHeight||this.shelfHeight):(this.rootCoverViewportHeight||this.shelfHeight);
    const first=folderPage?this.folderCoverFirst:this.rootFirstIndex,last=folderPage?this.folderCoverLast:this.rootCoverLast;
    const plan=sortCoverPlan(this.shelfType,w,h,ordered.length,first,last,folderPage),source=this.activeSource();
    this.sortLayoutExpected=new Set<string>();
    for(const index of plan.bottom){if(index>=source.totalCount()||source.getData(index).id!==ordered[index].id){this.sortLayoutExpected.add(ordered[index].id);}}
    this.sortLayoutCount=this.sortLayoutExpected.size;
    const eager=this.boundedNativeShelf(ordered);
    console.info('R3SORT_LAYOUT cells='+ordered.length+' eager='+(eager?1:0)+' bottomMoved='+this.sortLayoutCount);
    if(this.sortLayoutCount){setTimeout(()=>{if(ticket===this.sortLayoutTicket&&this.sortLayoutExpected.size){
      console.info('R3SORT_LAYOUT elapsedMs='+(Date.now()-this.sortLayoutStarted)+' laidOut='+(this.sortLayoutCount-this.sortLayoutExpected.size)+' expected='+this.sortLayoutCount);
      this.sortLayoutExpected.clear();
    }},300);}
  }
  private noteSortCellLayout(book:Book,folderPage:boolean,area:Area):void{
    if(!this.sortLayoutExpected.has(book.id)||folderPage!==this.showingFolder()||this.sortLayoutScope!==this.sortScope()||Number(area.width)<=0||Number(area.height)<=0){return;}
    this.sortLayoutExpected.delete(book.id);
    if(!this.sortLayoutExpected.size){console.info('R3SORT_LAYOUT elapsedMs='+(Date.now()-this.sortLayoutStarted)+' laidOut='+this.sortLayoutCount);}
  }
  private async chooseSort(mode: string): Promise<void> {
    ++this.pendingSortWrites; this.updateAutoSyncVisibility();
    const root = this.sortScope(); if (root) { this.markRootRefresh(); } const choice = this.sortChanges.begin(root, mode, this.sortMode); this.closeSort();
    const priorSnapshot=this.rootSnapshot;const members=root?this.currentBooks().slice():[];
    this.reloadGeneration++;
    if(root){this.publishFolderSort(root,choice.mode,members);}
    const choiceGeneration=this.reloadGeneration;
    // Select immediately and preserve persistence ordering. Publish the new
    // visible rows during the existing sheet exit, after bounded cover warmup.
    this.sortMode = choice.mode;
    const ordered=this.sortedPreviewBooks(this.visibleBooks(),choice.mode);
    const choiceActive=():boolean=>this.foreground&&!this.disposed&&root===this.sortScope()&&this.sortChanges.isLatest(choice);
    const sortCurrent=():boolean=>choiceActive()&&choiceGeneration===this.reloadGeneration;
    const coverWarm=this.prepareSortViewport(ordered,!!root,sortCurrent).catch(()=>{}).then(()=>{
      if(choiceActive()){
        // A concurrent fresh snapshot invalidates only the prepared rows;
        // the still-current selection must apply to the newest backing list.
        const rows=sortCurrent()?ordered:this.sortedPreviewBooks(this.visibleBooks(),choice.mode);
        this.beginSortLayoutTrace(rows,!!root);
        this.filter(rows);
        if(!root){this.warmRootFrameRange(this.rootFirstIndex,this.rootCoverLast);}
      }
    });
    const write = this.sortWrites.catch((): void => {}).then((): Promise<void> => root ?
      ReadingDataShelfSortV3.saveChoice(root, choice.mode) : Library.setSetting('shelfSort:root', choice.mode));
    this.sortWrites = write;
    let refreshAfterFailure=false;let refreshAfterWrite=false;
    try {
      await Promise.all([coverWarm,write]);
      if (this.rootSnapshot && this.sortChanges.isLatest(choice)) {
        if (root) { this.rootSnapshot.folderSorts.set(root, choice.mode); }
        else { this.rootSnapshot.sort = choice.mode; }
      }
      if(root&&this.sortChanges.isLatest(choice)&&choiceGeneration!==this.reloadGeneration){
        this.reloadGeneration++;this.markRootRefresh();refreshAfterWrite=!this.showingFolder()&&this.folderMotion==='idle';
      }
    }
    catch (_) {
      if(this.sortChanges.isLatest(choice)){
        this.reloadGeneration++;
        if(root){
          if(root===this.sortScope()){this.publishFolderSort(root,choice.previous,this.currentBooks());}
          else if(this.rootSnapshot===priorSnapshot){this.publishFolderSort(root,choice.previous,members);}
          else {
            const cached=this.rootSnapshot?.folderEntries.get(root);
            if(cached){this.publishFolderSort(root,choice.previous,cached);}
            else {this.markRootRefresh();refreshAfterFailure=!this.showingFolder();}
          }
        }
        if(root===this.sortScope()){this.sortMode=choice.previous;this.filter();}
      }
      this.toast(appUiText('排序未保存，请重试', this.appUiLanguage));
    } finally {
      this.sortChanges.finish(choice); --this.pendingSortWrites; this.updateAutoSyncVisibility();
      if((refreshAfterFailure||refreshAfterWrite)&&this.foreground&&!this.disposed){this.reload();}
    }
  }
  private openSortAfterMenu(): void {
    if (!this.pendingSortSheet) { return; }
    // Never attach another native sheet to the same host while its prior
    // onDisappear is outstanding. That callback owns the completed request.
    if(this.sortSheetNativeVisible||this.rootSortSettling){return;}
    this.pendingSortSheet = false;
    if (this.foreground && !this.disposed && this.appActive!==false && !this.showingFolder() && this.folderMotion === 'idle') { this.sortSheet = true; }
    this.updateAutoSyncVisibility();
  }
  private requestRootSort(): void {
    if (this.pendingSortSheet || this.sortSheet || !this.foreground || this.showingFolder()) { return; }
    this.pendingSortSheet = true; this.updateAutoSyncVisibility();
    const generation = this.hostGeneration;
    const request = ++this.rootSortRequest;
    // The native dismissal normally hands off immediately. Material-backed
    // menus on some devices finish without delivering that callback.
    this.waitForShelfMotion(240).then((): void => {
      if (generation === this.hostGeneration && request === this.rootSortRequest) { this.openSortAfterMenu(); }
    });
  }
  // The panel contains the actual navigation inset. Its transition must move
  // the whole measured panel, not just the content height, or the lower band
  // remains over the retained book covers until the spring node is removed.
  private folderSortPanelHeight():number {
    const desired=SHELF_SORT_SHEET_HEIGHT+this.shelfBottomInset();
    return this.shelfHeight>0?Math.min(desired,this.shelfHeight):desired;
  }
  private folderSortPanelTravel():number{return this.folderSortPanelHeight()+4;}
  private requestFolderSort(): void {
    if (!this.foreground || this.disposed || this.appActive === false || !this.showingFolder() || this.folderMotion === 'closing' || this.sortSheet || this.folderSortOverlayOpen || this.pendingFolderSortExit) { return; }
    // A still-running dismiss spring must not swallow a real header press.
    // Coalesce repeated presses to a single scope-bound reopen request.
    this.pendingFolderSortScope = this.sortScope();this.pendingFolderSortGeneration=this.hostGeneration;
    this.flushFolderSort();
  }
  private flushFolderSort(): void {
    const scope = this.pendingFolderSortScope;
    if (!scope) { return; }
    if (!this.foreground || this.disposed || this.appActive === false || !this.showingFolder() || scope !== this.sortScope() || this.pendingFolderSortGeneration!==this.hostGeneration || this.folderMotion === 'closing' || this.pendingFolderSortExit || this.managing || this.groupSheet || this.renameSheet || this.deleteSheet || this.exportSheet || this.dissolveSheet || this.groupCreateSheet || this.importSheet) {
      this.pendingFolderSortScope = ''; return;
    }
    if (this.folderMotion !== 'idle' || this.sortSheet || this.sortSheetNativeVisible || this.folderSortOverlayClosing || this.folderSortOverlayOpen) { return; }
    this.pendingFolderSortScope = '';
    this.getUIContext().animateTo({ curve: dockedPopupSpringCurve() }, (): void => {
      this.folderSortOverlayOpen = true;
    });
  }
  private closeFolderSortOverlay(): void {
    if (!this.folderSortOverlayOpen || this.folderSortOverlayClosing) { return; }
    this.pendingFolderSortScope = '';
    this.folderSortOverlayClosing = true;
    let finished=false;
    const finish=():void=>{
      if(finished){return;}finished=true;
      this.folderSortOverlayClosing = false;
      const scope=this.pendingFolderSortExit;this.pendingFolderSortExit='';
      if(scope&&scope===this.sortScope()&&this.folderSortExitGeneration===this.hostGeneration&&this.foreground&&!this.disposed&&this.folderMotion==='idle'){
        this.pendingFolderSortScope='';this.closeFolderWithMotion();return;
      }
      // The sheet is logically dismissed; reopen only if the captured
      // request still belongs to this foreground folder and no Back won.
      this.flushFolderSort();
    };
    // A finite exit and the existing 220ms scrim share one easing and end.
    this.getUIContext().animateTo({duration:SHELF_FOLDER_SORT_MS,curve:Curve.FastOutSlowIn,finishCallbackType:FinishCallbackType.REMOVED,onFinish:finish},
      ():void=>{this.folderSortOverlayOpen=false;});
    setTimeout(finish,SHELF_FOLDER_SORT_MS+40);
  }
  private closeSort(): void {
    if (this.folderSortOverlayOpen || this.folderSortOverlayClosing) { this.closeFolderSortOverlay(); }
    else { this.sortSheet = false; }
  }
  private sortSheetAppearing(): void {
    ++this.sortSheetEpoch;
    this.sortSheetNativeClosing=false;
    this.sortSheetNativeVisible = true;
  }
  private sortSheetWillDisappear():void{
    const epoch=this.sortSheetEpoch;
    setTimeout(():void=>{
      if(!this.disposed&&epoch===this.sortSheetEpoch&&this.sortSheetNativeVisible){this.sortSheetNativeClosing=true;}
    },0);
  }
  private sortSheetDisappeared(): void {
    ++this.sortSheetEpoch;
    // The native lifetime is authoritative. System Back/outside/drag
    // may deliver the terminal callback before the two-way binding update.
    // Do not retain the application scrim or gesture strip in that state.
    this.sortSheet = false;
    this.sortSheetNativeClosing=false;
    this.sortSheetNativeVisible = false;
    this.flushFolderSort();
    if(this.pendingSortSheet&&!this.rootSortSettling){
      // Let the old native binding settle for one rendered frame before
      // applying the captured reopen; no delay on a normal dismissal.
      this.rootSortSettling=true;
      this.waitForFolderFrame().then(():void=>{
        this.rootSortSettling=false;this.openSortAfterMenu();
      });
    }
  }
  private selectedFolderBooks(): Book[] {
    return this.visibleBooks().filter((book: Book) => !!book.folderUri && this.selected.includes(book.id));
  }
  private selectedBookRows(): Book[] {
    return this.visibleBooks().filter((book: Book) => !book.folderUri && this.selected.includes(book.id));
  }
  private showsFolderActions(): boolean {
    return this.managing && canDeleteFolderSelection(this.selected.length, this.selectedFolderBooks().length);
  }
  private beginFolderManage(book: Book): void {
    if (!book.folderUri || this.busy) { return; }
    this.queryController.stopEditing();
    this.changeManagement(true, [book.id]);
  }
  private beginBookManage(book: Book): void {
    if (book.folderUri || this.busy) { return; }
    this.queryController.stopEditing();
    this.changeManagement(true, [book.id]);
  }
  private allVisibleSelected(): boolean {
    const total = this.activeSource().totalCount();
    return total > 0 && this.selected.length === total;
  }
  private selectAllVisible(): void {
    const total = this.activeSource().totalCount();
    this.getUIContext().animateTo({ curve: curves.springMotion(0.30, 0.90, 0.05) }, (): void => {
      this.selected = total > 0 && this.selected.length === total ? [] : this.visibleBooks().map((book: Book) => book.id);
    });
  }
  private selectAllInPicker(): void {
    if (this.busy || this.groupBusy) { return; }
    this.selected = this.visibleBooks().map((book: Book) => book.id);
    this.filter();
  }
  private openRename(): void {
    if (this.renameBusy || this.busy) { return; }
    const folders = this.selectedFolderBooks();
    if (!canRenameFolderSelection(this.selected.length, folders.length)) { return; }
    const target = folders[0];
    this.renameTarget = target;
    this.renameValue = target.title;
    this.renameError = '';
    this.renameSheet = true;
  }
  private renameTargetGroupId(): string {
    return this.renameTarget ? groupFolderIdFromUri(this.renameTarget.folderUri) : '';
  }
  private renamePlaceholder(): string {
    return this.renameTargetGroupId() ? '文件夹名称（1～20 个字符）' : '文件夹名称（1～40 个字符）';
  }
  private renameHint(): string {
    return this.renameTargetGroupId() ? '只修改书架中的文件夹名称，不会移动书籍或重命名本地文件夹。' : '只修改书架中的显示名称，不会重命名或移动本地文件夹。';
  }
  private closeRename(): void {
    if (this.renameBusy) { return; }
    this.renameSheet = false;
    this.renameError = '';
    this.renameTarget = undefined;
  }
  private async saveRename(): Promise<void> {
    if (this.renameBusy || this.busy) { return; }
    const target = this.renameTarget;
    if (!target || !target.folderUri) { this.closeRename(); return; }
    const groupId: string = groupFolderIdFromUri(target.folderUri);
    if (groupId) {
      const groupCheck = checkGroupName(this.renameValue, this.groups, groupId);
      if (!groupCheck.valid) { this.renameError = groupCheck.error; return; }
      this.renameBusy = true; this.renameError = '';
      try {
        if (!await this.saveGroups(renameGroupFolder(this.groups, groupId, groupCheck.name))) { this.renameError = '文件夹名称未保存，请重试'; return; }
        this.renameTarget = undefined;
        this.renameSheet = false;
        try { await this.reload(); }
        catch (_) { this.toast(appUiText('文件夹已重命名，列表刷新失败，请重试', this.appUiLanguage)); }
      } finally {
        this.renameBusy = false;
      }
      return;
    }
    const check = checkFolderTitle(this.renameValue);
    if (!check.valid) { this.renameError = check.error; return; }
    this.renameBusy = true; this.renameError = '';
    try {
      let saved = false;
      try { saved = await Library.setFolderTitle(target.folderUri, check.title); }
      catch (_) { this.renameError = '文件夹名称未保存，请重试'; return; }
      if (!saved) { this.renameError = '文件夹名称未保存，请重试'; return; }
      try { await ReadingDataOrganizationV2.physicalChanged(target.folderUri, check.title, false); } catch (_) {}
      this.renameTarget = undefined;
      this.renameSheet = false;
      try { await this.reload(); }
      catch (_) { this.toast(appUiText('文件夹已重命名，列表刷新失败，请重试', this.appUiLanguage)); }
    } finally {
      this.renameBusy = false;
    }
  }
  private groupMemberIds(groupIds: string[]): string[] {
    const result: string[] = [];
    for (const groupId of groupIds) {
      for (const id of groupBookIds(this.groups, groupId)) {
        if (!result.includes(id)) { result.push(id); }
      }
    }
    return result;
  }
  private dissolveSummary(): string {
    const realCount: number = Math.max(0, this.dissolveFolderCount - this.dissolveGroupCount);
    if ((this.appUiLanguage || this.shelfUiLanguage) === 'en') {
      if(this.dissolveGroupCount===0){return 'Remove '+realCount+' folders and their exclusive shelf entries.';}
      return 'Dissolve '+this.dissolveGroupCount+' book folders ('+this.dissolveBookCount+' books)'+(realCount>0?', and remove '+realCount+' physical folder entries':'')+'.';
    }
    if(this.dissolveGroupCount===0){return '将移除 '+realCount+' 个文件夹及其独占书籍条目。';}
    let summary: string = '将解散 ' + this.dissolveGroupCount + ' 个书籍文件夹（共 ' + this.dissolveBookCount + ' 本书）';
    if (realCount > 0) { summary += '，并移除 ' + realCount + ' 个真实文件夹条目'; }
    return summary + '。';
  }
  private closeDissolveSheet(): void {
    if (this.dissolveBusy) { return; }
    this.dissolveSheet = false;
    this.dissolveFolders = []; this.dissolveClearReadingData=false;
    this.folderDeletePromptOpen = false;
  }
  private async confirmDissolveFolders(): Promise<void> {
    if (this.dissolveBusy) { return; }
    const folders: Book[] = this.dissolveFolders.slice();
    if (!folders.length) { this.dissolveSheet = false; this.folderDeletePromptOpen = false; return; }
    this.dissolveBusy = true;
    try {
      await this.removeFolders(folders, true, this.dissolveDeleteBooks, this.dissolveClearReadingData);
    } finally {
      this.dissolveBusy = false;
      this.dissolveSheet = false;
      this.dissolveFolders = []; this.dissolveClearReadingData=false;
      this.folderDeletePromptOpen = false;
    }
  }
  private async removeFolders(folders: Book[], dissolutionConfirmed: boolean = false, deleteGroupBooks: boolean = false, clearReadingData:boolean = false): Promise<void> {
    if (this.folderDeletePromptOpen && !this.dissolveSheet && !this.dissolveBusy && !this.realFolderDeleteDialogOpen && !this.busy) { this.closeDissolveSheet(); }
    if (!folders.length || this.busy || (this.folderDeletePromptOpen && !dissolutionConfirmed)) { return; }
    const virtualFolders: Book[] = folders.filter((book: Book) => groupFolderIdFromUri(book.folderUri).length > 0);
    const realFolders: Book[] = folders.filter((book: Book) => !!book.folderUri && groupFolderIdFromUri(book.folderUri).length === 0);
    if (!dissolutionConfirmed) {
      const groupIds: string[] = virtualFolders.map((book: Book): string => groupFolderIdFromUri(book.folderUri));
      this.dissolveFolders = folders.slice();
      this.dissolveFolderCount = folders.length;
      this.dissolveGroupCount = groupIds.length;
      this.dissolveBookCount = this.groupMemberIds(groupIds).length;
      this.dissolveDeleteBooks = false;
      this.dissolveClearReadingData=false;
      this.dissolveBusy = false;
      this.folderDeletePromptOpen = true;
      this.dissolveSheet = true;
      return;
    }
    this.folderDeletePromptOpen = true;
    try {
      this.busy = true;
      try {
        const removed: string[] = [];
        const droppedSelection: string[] = [];
        let deletedGroupBooks: number = 0;
        let failedGroupBooks: number = 0;
        let failedRealFolders:number=0;
        if (virtualFolders.length > 0) {
          const groupIds: string[] = virtualFolders.map((book: Book): string => groupFolderIdFromUri(book.folderUri));
          const groupBookIdsToDelete: string[] = deleteGroupBooks ? this.groupMemberIds(groupIds) : [];
          // Dissolving a book folder returns its members to the shelf root unless the user opts in.
          if (!await this.saveGroups(removeGroupFolders(this.groups, groupIds), groupIds)) {
            this.toast(appUiText('文件夹未能解散，请重试', this.appUiLanguage));
            return;
          }
          for (const book of virtualFolders) { droppedSelection.push(book.id); }
          if (deleteGroupBooks && groupBookIdsToDelete.length > 0) {
            const members: Book[] = await Library.visibleBooksByIds(groupBookIdsToDelete);
            for (const member of members) {
              try { await Library.remove(member,clearReadingData); removed.push(member.id); deletedGroupBooks++; } catch (_) { failedGroupBooks++; }
            }
            if(removed.length){try{await ReadingDataOrganizationV2.removedBooks(removed);}catch(_){}}
          }
        }
        for (const book of realFolders) {
          try{
            await this.stopSync(book.folderUri);
            const hidden=await Library.removeRealFolder(book,clearReadingData);
            removed.push(...hidden);
            if(hidden.length){try{await ReadingDataOrganizationV2.removedBooks(hidden);}catch(_){}}
            try { await ReadingDataOrganizationV2.physicalChanged(book.folderUri, '', true); } catch (_) {}
            removed.push(book.id);droppedSelection.push(book.id);
          }catch(_){failedRealFolders++;}
        }
        if (removed.length > 0) { await this.forgetGroups(removed); }
        this.selected = this.selected.filter((id: string) => !droppedSelection.includes(id));
        if (this.selected.length === 0) { this.managing = false; }
        await this.reload();
        if(failedRealFolders>0){this.toast(appUiText('有 ', this.appUiLanguage)+failedRealFolders+' 个文件夹移除失败，请重试');}
        else if (virtualFolders.length > 0) {
          if (deleteGroupBooks) {
            if (failedGroupBooks > 0) {
              this.toast(appUiText('文件夹已解散，', this.appUiLanguage) + deletedGroupBooks + ' 本书已从书架删除，' + failedGroupBooks + ' 本删除失败');
            } else {
              this.toast(appUiText('文件夹已解散，已从书架删除 ', this.appUiLanguage) + deletedGroupBooks + ' 本书（不删源文件）');
            }
          } else {
            this.toast(virtualFolders.length === 1 ? '文件夹已解散，书籍已回到书架' : '已解散 ' + virtualFolders.length + ' 个文件夹，书籍已回到书架');
          }
        }
      } finally {
        this.busy = false;
      }
    } finally {
      this.folderDeletePromptOpen = false; this.realFolderDeleteDialogOpen = false;
    }
  }
  private folderRemovalCopy(realCount: number, groupCount: number): GroupFolderDeleteCopy {
    if (groupCount <= 0) {
      const realCopy = folderDeleteCopy(realCount);
      return { title: realCopy.title, message: realCopy.message, confirm: realCopy.confirm };
    }
    if (realCount <= 0) { return groupFolderDeleteCopy(groupCount); }
    return {
      title: appUiText('移除选中的 ', this.appUiLanguage) + (realCount + groupCount) + ' 个文件夹？',
      message: appUiText('真实文件夹中的书籍条目将从书架移除；书籍文件夹会解散，里面的书回到书架。原文件、阅读进度、书签和笔记均保留。', this.appUiLanguage),
      confirm: '移除文件夹'
    };
  }
  @Builder randomScopePanel() {
    Column({ space: 12 }) {
      Row() {
        Text(appUiText('随机阅读范围', this.appUiLanguage)).fontSize(18).fontWeight(FontWeight.Medium).fontColor(this.tv().text).layoutWeight(1)
        Button({ type: ButtonType.Circle }) { this.sheetActionGlyph('x') }.id('randomScopeClose').width(SHELF_CONTROL_SIZE).height(SHELF_CONTROL_SIZE).padding(0).backgroundColor(Color.Transparent).accessibilityText(appUiText('关闭', this.appUiLanguage)).enabled(!this.randomScopeSaving).onClick(() => { this.randomScopeSheet = false; })
      }.width('100%')
      Scroll() {
        Column({ space: 8 }) {
          Button({ type: ButtonType.Normal }) {
            Row({ space: 12 }) {
              Text('\u5168\u90e8\u4e66\u7c4d').fontSize(15).fontColor(this.tv().text).layoutWeight(1)
              if (this.randomScopeAll) { AppIcon({ name: 'check', iconSize: 18, tone: 'accent' }) }
            }.width('100%').padding({ left: 12, right: 12 }).hitTestBehavior(HitTestMode.None)
          }.id('randomScopeAllBooks').width('100%').height(52).padding(0).borderRadius(14)
            .backgroundColor(this.randomScopeAll ? this.tv().accentSoft : this.shelfPanelField())
            .accessibilityText('\u5168\u90e8\u4e66\u7c4d').accessibilityDescription(this.randomScopeAll ? '\u5df2\u52fe\u9009' : '\u672a\u52fe\u9009')
            .enabled(!this.randomScopeSaving).onClick(() => { this.chooseRandomScope('all'); })
          // Keep state reads inside the keyed ForEach body. Primitive @Builder
          // arguments are passed by value and can remain stale when selections change.
          ForEach(this.randomScopeOptions, (item: RandomScopeOption) => {
            Button({ type: ButtonType.Normal }) {
              Row({ space: 12 }) {
                Text(item.title).fontSize(15).fontColor(this.tv().text).layoutWeight(1).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
                if (!this.randomScopeAll && this.randomScopeDraft.includes(item.id)) { AppIcon({ name: 'check', iconSize: 18, tone: 'accent' }) }
              }.width('100%').padding({ left: 12, right: 12 }).hitTestBehavior(HitTestMode.None)
            }.id('randomScopeFolder_' + item.id).width('100%').height(52).padding(0).borderRadius(14)
              .backgroundColor(!this.randomScopeAll && this.randomScopeDraft.includes(item.id) ? this.tv().accentSoft : this.shelfPanelField())
              .accessibilityText(item.title).accessibilityDescription(!this.randomScopeAll && this.randomScopeDraft.includes(item.id) ? '\u5df2\u52fe\u9009' : '\u672a\u52fe\u9009')
              .enabled(!this.randomScopeSaving).onClick(() => { this.chooseRandomScope(item.id); })
          }, (item: RandomScopeOption): string => item.id)
        }.width('100%')
      }.layoutWeight(1).width('100%').scrollBar(BarState.Auto)
      Button(appUiText('确定', this.appUiLanguage)).id('randomScopeConfirm').width('100%').height(48).fontSize(16)
        .fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary).enabled(!this.randomScopeSaving && (this.randomScopeAll || this.randomScopeDraft.length > 0))
        .onClick(() => { this.saveRandomScope(); })
    }.width('100%').height('100%').padding({ left: SHELF_SHEET_PADDING, right: SHELF_SHEET_PADDING, top: SHELF_SHEET_PADDING, bottom: SHELF_SHEET_PADDING_BOTTOM }).backgroundColor(this.shelfPanelSurface())
  }
  @Builder sheetActionGlyph(name: string) {
    Stack({ alignContent: Alignment.Center }) {
      if (name === 'check') { AppIcon({ name: name, iconSize: SHELF_SHEET_ICON_SIZE, tone: 'accent' }) }
      else { AppIcon({ name: name, iconSize: SHELF_SHEET_ICON_SIZE }) }
    }.width(SHELF_SHEET_VISUAL_DISC).height(SHELF_SHEET_VISUAL_DISC).borderRadius(SHELF_SHEET_VISUAL_DISC / 2)
      .backgroundColor(Color.Transparent).hitTestBehavior(HitTestMode.None)
  }
  @Builder sortPanel() {
    Scroll() {
    Column({ space: SHELF_SHEET_GAP }) {
      Row() { Text(this.showingFolder() ? appUiText('书籍排序', this.appUiLanguage) : appUiText('书架排序', this.appUiLanguage)).fontSize(18).fontColor(this.tv().text).layoutWeight(1); Button({ type: ButtonType.Circle }) { this.sheetActionGlyph('x') }.id('shelfSortClose').accessibilityText(appUiText('关闭排序', this.appUiLanguage)).width(SHELF_CONTROL_SIZE).height(SHELF_CONTROL_SIZE).padding(0).backgroundColor(Color.Transparent).onClick(() => this.closeSort()) }.width('100%')
      ForEach(['title', 'title-desc', 'recent', 'imported'], (mode: string) => {
        Button(mode === 'title' ? appUiText('书名升序', this.appUiLanguage) : mode === 'title-desc' ? appUiText('书名降序', this.appUiLanguage) : mode === 'recent' ? appUiText('最近阅读', this.appUiLanguage) : appUiText('最近导入', this.appUiLanguage)).id('shelfSort_' + mode).width('100%').height(SHELF_BATCH_ACTION_HEIGHT).fontSize(14).fontColor(this.sortMode === mode ? this.tv().accent : this.tv().text).backgroundColor(this.sortMode === mode ? this.tv().accentSoft : this.tv().field).accessibilityDescription(this.sortMode === mode ? appUiText('已选中', this.appUiLanguage) : appUiText('未选中', this.appUiLanguage)).onClick(() => this.chooseSort(mode))
      })
    }.padding({ left: SHELF_SHEET_PADDING, right: SHELF_SHEET_PADDING, top: SHELF_SHEET_PADDING, bottom: SHELF_SHEET_PADDING_BOTTOM }).width('100%').backgroundColor(this.shelfPanelSurface())
    }.width('100%').height('100%').align(Alignment.TopStart).scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
  }
  @Builder renamePanel() {
    Scroll() {
    Column({ space: SHELF_SHEET_GAP }) {
      Row() {
        Text(appUiText('重命名文件夹', this.appUiLanguage)).fontSize(18).fontColor(this.tv().text).layoutWeight(1)
        Button({ type: ButtonType.Circle }) { this.sheetActionGlyph('x') }.id('folderRenameClose').accessibilityText(appUiText('关闭重命名', this.appUiLanguage)).width(SHELF_CONTROL_SIZE).height(SHELF_CONTROL_SIZE).padding(0).backgroundColor(Color.Transparent).enabled(!this.renameBusy).onClick(() => this.closeRename())
      }.width('100%')
      Text(appUiText(this.renameHint(), this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).width('100%')
      TextInput({ text: this.renameValue, placeholder: this.renamePlaceholder() }).id('folderRenameInput').width('100%').height(SHELF_INPUT_HEIGHT).fontSize(15).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).borderRadius(SHELF_INSET_RADIUS).onChange((value: string) => {
        this.renameValue = value;
        if (this.renameError) { this.renameError = ''; }
      })
      if (this.renameError) { Text(appUiText(this.renameError, this.appUiLanguage)).id('folderRenameError').width('100%').fontSize(12).fontColor(this.tv().dangerText) }
      Row({ space: SHELF_SHEET_GAP }) {
        Button(appUiText('取消', this.appUiLanguage)).id('folderRenameCancel').layoutWeight(1).height(SHELF_CTA_HEIGHT).fontSize(14).fontColor(this.tv().text).backgroundColor(this.tv().field).enabled(!this.renameBusy).onClick(() => this.closeRename())
        Button(appUiText('保存', this.appUiLanguage)).id('folderRenameSave').layoutWeight(1).height(SHELF_CTA_HEIGHT).fontSize(14).fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary).enabled(!this.renameBusy).onClick(() => { this.saveRename(); })
      }.width('100%')
    }.padding({ left: SHELF_SHEET_PADDING, right: SHELF_SHEET_PADDING, top: SHELF_SHEET_PADDING, bottom: SHELF_SHEET_PADDING_BOTTOM }).width('100%').backgroundColor(this.shelfPanelSurface())
    }.width('100%').height('100%').align(Alignment.TopStart).scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
  }
  @Builder deletePanel() {
    Scroll() {
    Column({ space: SHELF_SHEET_GAP }) {
      Row() {
        Text(this.deleteCopy().title).id('batchDeleteTitle').fontSize(18).fontColor(this.tv().text).layoutWeight(1)
        Button({ type: ButtonType.Circle }) { this.sheetActionGlyph('x') }.id('batchDeleteClose').accessibilityText(appUiText('关闭删除', this.appUiLanguage)).width(SHELF_CONTROL_SIZE).height(SHELF_CONTROL_SIZE).padding(0).backgroundColor(Color.Transparent).enabled(!this.deleteBusy).onClick(() => this.closeDeleteSheet())
      }.width('100%')
      if (this.deleteCopy().message) { Text(this.deleteCopy().message).id('batchDeleteMessage').fontSize(13).fontColor(this.tv().dangerText).width('100%') }
      if (this.deleteCopy().localOption) {
        Row({ space: SHELF_CHIP_GAP }) {
          Stack({ alignContent: Alignment.Center }) {
            if (this.deleteLocal) {
              AppIcon({ name: 'check', iconSize: SHELF_SELECTION_GLYPH, light: true })
            }
          }.width(SHELF_SELECTION_DISC).height(SHELF_SELECTION_DISC).borderRadius(SHELF_SELECTION_DISC / 2)
            .backgroundColor(this.deleteLocal ? this.tv().danger : this.tv().surface)
        .border({ width: 1.5, color: this.deleteLocal ? this.tv().danger : this.tv().muted })
            .shadow({ radius: 3, color: '#22000000', offsetY: 1 })
          Column({ space: 2 }) {
            Text(this.deleteCopy().checkbox).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.deleteLocal ? this.tv().dangerText : this.tv().text)
          }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        }.id('batchDeleteLocal').accessibilityText(this.deleteCopy().checkbox).accessibilityDescription(this.deleteLocal ? appUiText('已勾选', this.appUiLanguage) : appUiText('未勾选', this.appUiLanguage)).width('100%').constraintSize({ minHeight: SHELF_MIN_TOUCH }).padding({ left: 12, right: 12, top: 6, bottom: 6 }).backgroundColor(this.deleteLocal ? this.tv().dangerSoft : this.tv().field).borderRadius(SHELF_INSET_RADIUS).stateStyles({ normal: { .backgroundColor(this.deleteLocal ? this.tv().dangerSoft : this.tv().field) }, pressed: { .backgroundColor(this.tv().dangerSoft) } }).onClick(() => { if (!this.deleteBusy) { this.deleteLocal = !this.deleteLocal; } })
      }
      if (this.deleteCopy().readingOption) {
        Row({ space: SHELF_CHIP_GAP }) {
          Stack({ alignContent: Alignment.Center }) {
            if (this.deleteReadingData) {
              AppIcon({ name: 'check', iconSize: SHELF_SELECTION_GLYPH, light: true })
            }
          }.width(SHELF_SELECTION_DISC).height(SHELF_SELECTION_DISC).borderRadius(SHELF_SELECTION_DISC / 2)
            .backgroundColor(this.deleteReadingData ? this.tv().danger : this.tv().surface)
        .border({ width: 1.5, color: this.deleteReadingData ? this.tv().danger : this.tv().muted })
            .shadow({ radius: 3, color: '#22000000', offsetY: 1 })
          Column({ space: 2 }) {
            Text(this.deleteCopy().readingCheckbox).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.deleteReadingData ? this.tv().dangerText : this.tv().text)
          }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        }.id('batchDeleteReadingData').accessibilityText(this.deleteCopy().readingCheckbox).accessibilityDescription(this.deleteReadingData ? appUiText('已勾选', this.appUiLanguage) : appUiText('未勾选', this.appUiLanguage)).width('100%').constraintSize({ minHeight: SHELF_MIN_TOUCH }).padding({ left: 12, right: 12, top: 6, bottom: 6 }).backgroundColor(this.deleteReadingData ? this.tv().dangerSoft : this.tv().field).borderRadius(SHELF_INSET_RADIUS).stateStyles({ normal: { .backgroundColor(this.deleteReadingData ? this.tv().dangerSoft : this.tv().field) }, pressed: { .backgroundColor(this.tv().dangerSoft) } }).onClick(() => { if (!this.deleteBusy) { this.deleteReadingData = !this.deleteReadingData; } })
      }
      if (this.deleteBusy) { Row({ space: SHELF_CHIP_GAP }) { LoadingProgress().width(18).height(18).color(this.tv().accent); Text(appUiText('正在删除…', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted) }.width('100%') }
      if (this.deleteCopy().note) { Text(this.deleteCopy().note).id('batchDeleteNote').fontSize(12).fontColor(this.tv().muted).width('100%') }
      Row({ space: SHELF_SHEET_GAP }) {
        Button(appUiText('取消', this.appUiLanguage)).id('batchDeleteCancel').layoutWeight(1).height(SHELF_CTA_HEIGHT).fontSize(14).fontColor(this.tv().text).backgroundColor(this.tv().field).enabled(!this.deleteBusy).onClick(() => this.closeDeleteSheet())
        Button(this.deleteCopy().confirm).id('batchDeleteConfirm').layoutWeight(1).height(SHELF_CTA_HEIGHT).fontSize(14).fontColor(this.tv().onPrimary).backgroundColor(this.tv().danger).enabled(!this.deleteBusy).onClick(() => { this.confirmDelete(); })
      }.width('100%')
    }.padding({ left: SHELF_SHEET_PADDING, right: SHELF_SHEET_PADDING, top: SHELF_SHEET_PADDING, bottom: SHELF_SHEET_PADDING_BOTTOM }).width('100%').backgroundColor(this.shelfPanelSurface())
    }.width('100%').height('100%').align(Alignment.TopStart).scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
  }
  @Builder dissolvePanel() {
    Scroll() {
    Column({ space: SHELF_SHEET_GAP }) {
      Row() {
        Text(this.dissolveGroupCount>0?appUiText('解散书籍文件夹', this.appUiLanguage):appUiText('移除文件夹', this.appUiLanguage)).id('dissolveTitle').fontSize(18).fontColor(this.tv().text).layoutWeight(1)
        Button({ type: ButtonType.Circle }) { this.sheetActionGlyph('x') }.id('dissolveClose').accessibilityText(appUiText('关闭解散文件夹', this.appUiLanguage)).width(SHELF_CONTROL_SIZE).height(SHELF_CONTROL_SIZE).padding(0).backgroundColor(Color.Transparent).enabled(!this.dissolveBusy).onClick(() => { this.closeDissolveSheet(); })
      }.width('100%')
      Text(this.dissolveSummary()).id('dissolveSummary').fontSize(13).fontColor(this.tv().muted).width('100%')
      Text(this.dissolveClearReadingData?appUiText('原文件保留；实际移出的书籍的阅读数据将删除。', this.appUiLanguage):appUiText('原文件、阅读进度、书签和笔记均保留。', this.appUiLanguage)).id('dissolveNote').fontSize(12).fontColor(this.tv().muted).width('100%')
      if(this.dissolveGroupCount>0){
      Row({ space: SHELF_CHIP_GAP }) {
        Stack({ alignContent: Alignment.Center }) {
          if (this.dissolveDeleteBooks) {
            AppIcon({ name: 'check', iconSize: SHELF_SELECTION_GLYPH, light: true })
          }
        }.width(SHELF_SELECTION_DISC).height(SHELF_SELECTION_DISC).borderRadius(SHELF_SELECTION_DISC / 2)
          .backgroundColor(this.dissolveDeleteBooks ? this.tv().danger : this.tv().surface)
          .border({ width: 1.5, color: this.dissolveDeleteBooks ? this.tv().danger : this.tv().muted })
          .shadow({ radius: 3, color: '#22000000', offsetY: 1 })
        Column({ space: 2 }) {
          Text(appUiText('同时从书架删除这些书籍', this.appUiLanguage)).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.dissolveDeleteBooks ? this.tv().dangerText : this.tv().text)
          Text(appUiText('仅删除书架记录，不删除源文件', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted)
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      }.id('dissolveDeleteBooks').accessibilityText(appUiText('同时从书架删除这些书籍', this.appUiLanguage)).accessibilityDescription(this.dissolveDeleteBooks ? appUiText('已勾选', this.appUiLanguage) : appUiText('未勾选', this.appUiLanguage)).width('100%').constraintSize({ minHeight: SHELF_MIN_TOUCH }).padding({ left: 12, right: 12, top: 6, bottom: 6 }).backgroundColor(this.dissolveDeleteBooks ? this.tv().dangerSoft : this.tv().field).borderRadius(SHELF_INSET_RADIUS).stateStyles({ normal: { .backgroundColor(this.dissolveDeleteBooks ? this.tv().dangerSoft : this.tv().field) }, pressed: { .backgroundColor(this.tv().dangerSoft) } }).onClick(() => { if (!this.dissolveBusy) { this.dissolveDeleteBooks = !this.dissolveDeleteBooks; if(!this.dissolveDeleteBooks&&this.dissolveGroupCount===this.dissolveFolderCount){this.dissolveClearReadingData=false;} } })
      }
      Row({ space: SHELF_CHIP_GAP }) {
          Stack({ alignContent: Alignment.Center }) {
            if(this.dissolveClearReadingData){AppIcon({name:'check',iconSize:SHELF_SELECTION_GLYPH,light:true})}
          }.width(SHELF_SELECTION_DISC).height(SHELF_SELECTION_DISC).borderRadius(SHELF_SELECTION_DISC/2)
            .backgroundColor(this.dissolveClearReadingData?this.tv().danger:this.tv().surface)
            .border({width:1.5,color:this.dissolveClearReadingData?this.tv().danger:this.tv().muted})
          Text(appUiText('同时删除阅读进度、书签和笔记', this.appUiLanguage)).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.dissolveClearReadingData?this.tv().dangerText:this.tv().text).layoutWeight(1)
        }.id('dissolveClearReadingData').accessibilityText(appUiText('同时删除阅读进度、书签和笔记', this.appUiLanguage)).accessibilityDescription(this.dissolveClearReadingData?appUiText('已勾选', this.appUiLanguage):appUiText('未勾选', this.appUiLanguage)).width('100%').constraintSize({minHeight:SHELF_MIN_TOUCH}).padding({left:12,right:12,top:6,bottom:6}).backgroundColor(this.dissolveClearReadingData?this.tv().dangerSoft:this.tv().field).borderRadius(SHELF_INSET_RADIUS).stateStyles({normal:{.backgroundColor(this.dissolveClearReadingData?this.tv().dangerSoft:this.tv().field)},pressed:{.backgroundColor(this.tv().dangerSoft)}}).opacity(this.dissolveDeleteBooks||this.dissolveFolderCount>this.dissolveGroupCount?1:0.5).onClick(()=>{if(!this.dissolveBusy&&(this.dissolveDeleteBooks||this.dissolveFolderCount>this.dissolveGroupCount)){this.dissolveClearReadingData=!this.dissolveClearReadingData;}})
      if(this.dissolveGroupCount>0){Text(this.dissolveDeleteBooks?appUiText('勾选后将移出其中的书籍。', this.appUiLanguage):appUiText('不勾选时，文件夹中的书籍会回到书架。', this.appUiLanguage)).id('dissolveHint').fontSize(12).fontColor(this.tv().muted).width('100%').lineHeight(18)}
      if(this.dissolveClearReadingData){Text(appUiText('阅读数据删除后不可恢复。', this.appUiLanguage)).fontSize(12).fontColor(this.tv().dangerText).width('100%')}
      Row({ space: SHELF_SHEET_GAP }) {
        Button(appUiText('取消', this.appUiLanguage)).id('dissolveCancel').layoutWeight(1).height(SHELF_CTA_HEIGHT).fontSize(14).fontColor(this.tv().text).backgroundColor(this.tv().field).enabled(!this.dissolveBusy && !this.busy).onClick(() => { this.closeDissolveSheet(); })
        Button(this.dissolveGroupCount>0?appUiText('解散文件夹', this.appUiLanguage):appUiText('移除文件夹', this.appUiLanguage)).id('dissolveConfirm').layoutWeight(1).height(SHELF_CTA_HEIGHT).fontSize(14).fontColor(this.tv().onPrimary).backgroundColor((this.dissolveDeleteBooks||this.dissolveClearReadingData) ? this.tv().danger : this.tv().primary).enabled(!this.dissolveBusy && !this.busy).onClick(() => { this.confirmDissolveFolders(); })
      }.width('100%')
    }.padding({ left: SHELF_SHEET_PADDING, right: SHELF_SHEET_PADDING, top: SHELF_SHEET_PADDING, bottom: SHELF_SHEET_PADDING_BOTTOM }).width('100%').backgroundColor(this.shelfPanelSurface())
    }.width('100%').height(LayoutPolicy.wrapContent).align(Alignment.TopStart).scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
  }
  @Builder groupPickerPage() {
    Column() {
      Row() {
        Button(appUiText('取消', this.appUiLanguage)).id('groupCancel').width(64).height(SHELF_CONTROL_SIZE).fontSize(15).fontColor(this.tv().text).backgroundColor(Color.Transparent).borderRadius(0).enabled(!this.groupBusy).onClick(() => { this.closeGroupSheet(); })
        Text(this.groupMove().title).id('groupMoveTitle').fontSize(18).fontWeight(FontWeight.Bold).fontColor(this.tv().text).textAlign(TextAlign.Center).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
        Button(appUiText('全选', this.appUiLanguage)).id('groupSelectAll').width(64).height(SHELF_CONTROL_SIZE).fontSize(15).fontColor(this.tv().text).backgroundColor(Color.Transparent).borderRadius(0).enabled(!this.groupBusy && this.visibleBooks().length > 0).onClick(() => { this.selectAllInPicker(); })
      }.width('100%').padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER, top: SHELF_HEADER_PADDING_Y, bottom: SHELF_HEADER_PADDING_Y }).alignItems(VerticalAlign.Center)
      if (this.groupMove().hint) {
        Text(this.groupMove().hint).id('groupMoveHint').fontSize(12).fontColor(this.tv().muted).width('100%').padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER }).margin({ bottom: SHELF_CHIP_GAP })
      }
      if (this.groupError) {
        Text(this.groupError).id('groupMoveError').width('100%').fontSize(12).fontColor(this.tv().dangerText).padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER }).margin({ bottom: SHELF_CHIP_GAP })
      }
      if (this.groupLoading) {
        Column({ space: 10 }) {
          LoadingProgress().width(24).height(24).color(this.tv().accent)
          Text(appUiText('正在整理文件夹…', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted)
        }.width('100%').layoutWeight(1).justifyContent(FlexAlign.Center)
      } else if (this.groupPreviewError) {
        Column({ space: SHELF_CHIP_GAP }) {
          Text(appUiText('文件夹暂时无法读取，请重试', this.appUiLanguage)).fontSize(13).fontColor(this.tv().muted).textAlign(TextAlign.Center)
          Button(appUiText('重试', this.appUiLanguage)).id('groupPreviewRetry').height(SHELF_CONTROL_SIZE).constraintSize({ minWidth: SHELF_MIN_TOUCH }).fontSize(14).fontColor(this.tv().text).backgroundColor(this.shelfPageField()).onClick(() => this.retryGroupPreviews())
        }.width('100%').layoutWeight(1).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
      } else {
        if (this.groups.length === 0) {
          Text(appUiText('还没有文件夹，点“新建文件夹”新建第一个文件夹', this.appUiLanguage)).id('groupEmptyHint').fontSize(13).fontColor(this.tv().muted).width('100%').padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER }).margin({ bottom: SHELF_SECTION_GAP })
        }
        this.groupTargetGrid()
      }
      if (this.activeGroup && !this.groupLoading) {
        Row() {
          Button(appUiText('移出当前文件夹，放回书架', this.appUiLanguage)).id('groupLeaveFolder').width('100%').height(SHELF_CTA_HEIGHT).fontSize(14).fontColor(this.tv().text).backgroundColor(this.shelfPageField()).enabled(!this.groupBusy).onClick(() => { this.removeSelectedFromCurrentGroup(); })
        }.width('100%').padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER, bottom: 12 })
      }
    }.id('groupPickerPage').width('100%').height('100%').padding({ bottom: this.shelfBottomInset() }).backgroundColor(this.tv().bg).transition(settingsSectionTransition())
  }
  @Builder groupCreatePanel() {
    Scroll() {
    Column({ space: SHELF_SHEET_GAP }) {
      Row() {
        Row().width(64).height(SHELF_CONTROL_SIZE).accessibilityLevel('no')
        Text(appUiText('新建文件夹', this.appUiLanguage)).id('groupCreateTitle').fontSize(18).fontWeight(FontWeight.Bold).fontColor(this.tv().text).textAlign(TextAlign.Center).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
        Row() {
          Button({ type: ButtonType.Circle }) { this.sheetActionGlyph('check') }.id('groupCreateConfirm').width(SHELF_CONTROL_SIZE).height(SHELF_CONTROL_SIZE).padding(0).backgroundColor(Color.Transparent).enabled(!this.groupBusy && !this.busy).accessibilityText(appUiText('确认新建文件夹', this.appUiLanguage)).onClick(() => { this.createGroupFromSelection(); })
        }.width(64).height(SHELF_CONTROL_SIZE).justifyContent(FlexAlign.End)
      }.width('100%').alignItems(VerticalAlign.Center)
      Text(appUiText('将已选的 ', this.appUiLanguage) + this.selectedBookRows().length + appUiText(' 本书移入新文件夹 · 每本书只属于一个文件夹', this.appUiLanguage) + (this.selectedFolderBooks().length > 0 ? appUiText('（文件夹将跳过 ', this.appUiLanguage) + this.selectedFolderBooks().length + appUiText(' 个）', this.appUiLanguage) : '')).id('groupCreateHint').fontSize(12).fontColor(this.tv().muted).width('100%').lineHeight(19)
      TextInput({ text: this.groupName, placeholder: appUiText('文件夹名称（1～20 个字符）', this.appUiLanguage) }).id('groupNameInput').width('100%').height(SHELF_INPUT_HEIGHT).fontSize(15).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).borderRadius(SHELF_INSET_RADIUS).onChange((value: string) => {
        this.groupName = value;
        if (this.groupError) { this.groupError = ''; }
      })
      if (this.groupError) { Text(this.groupError).id('groupNameError').width('100%').fontSize(12).fontColor(this.tv().dangerText) }
    }.padding({ left: SHELF_SHEET_PADDING, right: SHELF_SHEET_PADDING, top: SHELF_SHEET_PADDING, bottom: SHELF_SHEET_PADDING_BOTTOM }).width('100%').backgroundColor(this.shelfPanelSurface())
    }.width('100%').height('100%').align(Alignment.TopStart).scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
  }
  private onGroupPreviewsChanged(): void { this.groupPreviewSource.replace(this.groupPreviews); }
  @Builder groupTargetGrid() {
    Grid() {
      LazyForEach(this.groupPreviewSource, (group: GroupPreviewRow) => {
        GridItem() { this.groupMoveCard(group) }
      }, (group: GroupPreviewRow) => group.id + ':' + group.name + ':' + group.covers.map((book: Book) => book.id + ':' + book.title + ':' + book.cover).join('|'))
      GridItem() { this.groupAddCard() }
    }.columnsTemplate('1fr 1fr 1fr').columnsGap(20).rowsGap(14).cachedCount(3).width('100%').layoutWeight(1).padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER, bottom: 24 }).scrollBar(BarState.Off)
  }
  @Builder groupPreviewCover(group: GroupPreviewRow) {
    Stack({ alignContent: Alignment.Center }) {
      if (group.covers.length === 0) {
        Text(appUiText('暂无图书', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted)
      } else {
        Column({ space: 5 }) {
          ForEach([0, 1], (row: number) => {
            Row({ space: 5 }) {
              ForEach([0, 1], (column: number) => {
                Stack() {
                  if (group.covers[row * 2 + column]) { this.miniCover(group.covers[row * 2 + column]) }
                }.layoutWeight(1).height('100%').backgroundColor(this.tv().field).borderRadius(2)
              })
            }.layoutWeight(1).width('100%')
          })
        }.padding(7).width('100%').height('100%')
      }
    }.width('100%').aspectRatio(0.69).backgroundColor(this.shelfFolderCard()).border({ width: 1, color: this.tv().border }).borderRadius(6).clip(true)
  }
  @Builder groupMoveCard(group: GroupPreviewRow) {
    Column({ space: 8 }) {
      this.groupPreviewCover(group)
      Text(group.name).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.tv().text).lineHeight(22).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
    }.id('groupChoice_' + group.id).accessibilityText(appUiText('移入文件夹 ', this.appUiLanguage) + group.name).width('100%').alignItems(HorizontalAlign.Start).borderRadius(12).stateStyles({ normal: { .backgroundColor(Color.Transparent) }, pressed: { .backgroundColor(this.tv().accentSoft) } }).enabled(!this.groupBusy).onClick(() => { this.assignExistingGroup(group.id); })
  }
  @Builder groupAddCard() {
    Column({ space: 8 }) {
      Stack({ alignContent: Alignment.Center }) {
        AppIcon({ name: 'plus', iconSize: 22 })
      }.width('100%').aspectRatio(0.69).backgroundColor(this.shelfFolderCard()).border({ width: 1, color: this.tv().border }).borderRadius(6)
      Text(appUiText('新建文件夹', this.appUiLanguage)).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.tv().text).lineHeight(22).maxLines(1).width('100%')
    }.id('groupCreateCard').width('100%').alignItems(HorizontalAlign.Start).borderRadius(12).stateStyles({ normal: { .backgroundColor(Color.Transparent) }, pressed: { .backgroundColor(this.tv().accentSoft) } }).enabled(!this.groupBusy).accessibilityText(appUiText('新建文件夹', this.appUiLanguage)).onClick(() => { this.beginGroupCreate(); })
  }
  @Builder selectMark(book: Book) {
    Stack({ alignContent: Alignment.Center }) {
      if (this.selected.includes(book.id)) {
        AppIcon({ name: 'check', iconSize: SHELF_SELECTION_GLYPH, light: true })
      }
    }.id('shelfSelectMark_' + book.id).width(SHELF_SELECTION_DISC).height(SHELF_SELECTION_DISC).borderRadius(SHELF_SELECTION_DISC / 2)
      .backgroundColor(this.selected.includes(book.id) ? '#ee8a2b' : this.tv().surface)
      .border({ width: 1.5, color: this.selected.includes(book.id) ? '#ee8a2b' : this.tv().muted })
      .shadow({ radius: 5, color: '#2b000000', offsetY: 1 })
      .margin({ top: 3, right: 3 }).hitTestBehavior(HitTestMode.None).transition(shelfManageMarkTransition())
  }
  @Builder exportPanel() {
    Scroll() {
    Column({ space: SHELF_SHEET_GAP }) {
      Row() {
        Text(appUiText('导出书籍', this.appUiLanguage)).fontSize(18).fontColor(this.tv().text).layoutWeight(1)
        Button({ type: ButtonType.Circle }) { this.sheetActionGlyph('x') }.id('exportClose').accessibilityText(appUiText('关闭导出', this.appUiLanguage)).width(SHELF_CONTROL_SIZE).height(SHELF_CONTROL_SIZE).padding(0).backgroundColor(Color.Transparent).enabled(!this.exportBusy && !this.exportPickerOpen).onClick(() => this.closeExportSheet())
      }.width('100%')
      Text(appUiText('已选 ', this.appUiLanguage) + this.selectedBookRows().length + appUiText(' 本书', this.appUiLanguage) + (this.selectedFolderBooks().length > 0 ? appUiText('（文件夹不支持导出，将跳过 ', this.appUiLanguage) + this.selectedFolderBooks().length + appUiText(' 个）', this.appUiLanguage) : '') + appUiText(' · 有文字的书籍导出为 TXT', this.appUiLanguage)).id('exportSummary').fontSize(12).fontColor(this.tv().muted).width('100%')
      Row({ space: SHELF_CHIP_GAP }) {
        Stack({ alignContent: Alignment.Center }) {
          if (this.exportApplyRules) {
            AppIcon({ name: 'check', iconSize: SHELF_SELECTION_GLYPH, light: true })
          }
        }.width(SHELF_SELECTION_DISC).height(SHELF_SELECTION_DISC).borderRadius(SHELF_SELECTION_DISC / 2)
          .backgroundColor(this.exportApplyRules ? this.tv().primary : this.tv().surface)
          .border({ width: 1.5, color: this.exportApplyRules ? this.tv().primary : this.tv().muted })
          .shadow({ radius: 3, color: '#22000000', offsetY: 1 })
        Column({ space: 2 }) {
          Text(appUiText('应用替换规则', this.appUiLanguage)).fontSize(14).fontColor(this.tv().text).fontWeight(FontWeight.Medium)
          Text(appUiText('使用该书已启用的全局与本书替换规则', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      }.id('exportApplyRules').accessibilityText(appUiText('应用替换规则', this.appUiLanguage)).accessibilityDescription(this.exportApplyRules ? appUiText('已勾选', this.appUiLanguage) : appUiText('未勾选', this.appUiLanguage)).width('100%').constraintSize({ minHeight: SHELF_MIN_TOUCH }).padding({ left: 12, right: 12, top: 6, bottom: 6 }).backgroundColor(this.tv().field).borderRadius(SHELF_INSET_RADIUS).stateStyles({ normal: { .backgroundColor(this.tv().field) }, pressed: { .backgroundColor(this.tv().accentSoft) } }).onClick(() => { if (!this.exportBusy && !this.exportPickerOpen) { this.exportApplyRules = !this.exportApplyRules; } })
      if (this.exportBusy || this.exportPickerOpen) { Row({ space: SHELF_CHIP_GAP }) { LoadingProgress().width(18).height(18).color(this.tv().accent); Text(this.exportPickerOpen ? appUiText('正在选择保存位置…', this.appUiLanguage) : appUiText('正在导出…', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted) }.width('100%') }
      if (this.exportNote) { Text(this.exportNote).id('exportNote').fontSize(12).fontColor(this.tv().dangerText).width('100%') }
      Row({ space: SHELF_SHEET_GAP }) {
        Button(appUiText('取消', this.appUiLanguage)).id('exportCancel').layoutWeight(1).height(SHELF_CTA_HEIGHT).fontSize(14).fontColor(this.tv().text).backgroundColor(this.tv().field).enabled(!this.exportBusy && !this.exportPickerOpen).onClick(() => this.closeExportSheet())
        Button(appUiText('导出', this.appUiLanguage)).id('exportConfirm').layoutWeight(1).height(SHELF_CTA_HEIGHT).fontSize(14).fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary).enabled(!this.exportBusy && !this.exportPickerOpen).onClick(() => { this.exportSelected(); })
      }.width('100%')
    }.padding({ left: SHELF_SHEET_PADDING, right: SHELF_SHEET_PADDING, top: SHELF_SHEET_PADDING, bottom: SHELF_SHEET_PADDING_BOTTOM }).width('100%').backgroundColor(this.shelfPanelSurface())
    }.width('100%').height('100%').align(Alignment.TopStart).scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
  }
  private toast(message: string): void { this.getUIContext().getPromptAction().showToast({ message: message, duration: 2500 }); }
  @Builder importPanel() {
    Scroll() {
    Column({ space: SHELF_SHEET_GAP }) {
      Text(appUiText('导入', this.appUiLanguage)).fontSize(18).fontWeight(FontWeight.Bold).fontColor(this.tv().text).width('100%')
      Text(appUiText('已选择 ', this.appUiLanguage) + this.importSelectionCount + appUiText(' 个文件或文件夹', this.appUiLanguage)).fontSize(13).fontColor(this.tv().muted).width('100%')
      Row({ space: 10 }) {
        Checkbox({ name: 'importDirectoryGroups' }).id('importDirectoryGroups').select(this.importGroups).selectedColor(this.tv().accent).onChange((value: boolean): void => { this.importGroups = value; })
        Text(appUiText('同时导入目录分组信息', this.appUiLanguage)).fontSize(15).fontColor(this.tv().text).layoutWeight(1).constraintSize({ minHeight: SHELF_MIN_TOUCH }).onClick(() => { this.importGroups = !this.importGroups; })
      }.width('100%').constraintSize({ minHeight: SHELF_CONTROL_SIZE })
      Text(this.importGroups ? appUiText('所选文件夹保留同名分组；单独选择的书籍按原目录名放入同名文件夹。', this.appUiLanguage) : appUiText('新导入书籍直接放入书架；已有分组不变。', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).lineHeight(19).width('100%')
      Row({ space: SHELF_SHEET_GAP }) {
        Button(appUiText('取消', this.appUiLanguage)).id('importSelectionCancel').layoutWeight(1).height(SHELF_CTA_HEIGHT).fontSize(14).fontColor(this.tv().text).backgroundColor(this.tv().field).onClick(() => { this.cancelImportSelection(); })
        Button(appUiText('导入', this.appUiLanguage)).id('importSelectionConfirm').layoutWeight(1).height(SHELF_CTA_HEIGHT).fontSize(14).fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary).enabled(!this.busy && this.importSelectionCount > 0).onClick(() => { this.confirmImportSelection(); })
      }.width('100%')
    }.padding({ left: SHELF_SHEET_PADDING, right: SHELF_SHEET_PADDING, top: SHELF_SHEET_PADDING, bottom: SHELF_SHEET_PADDING_BOTTOM }).width('100%').backgroundColor(this.shelfPanelSurface())
    }.width('100%').height(LayoutPolicy.wrapContent).align(Alignment.TopStart).scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
  }
  private cancelImportSelection(): void { this.importSheet = false; this.importSources = []; this.importSelectionCount = 0; }
  private async pick(): Promise<void> {
    if (this.busy || !this.ready || this.pickerOpen || this.exportPickerOpen) { return; }
    this.pickerOpen = true; this.updateAutoSyncVisibility();
    try {
      const options = new picker.DocumentSelectOptions(); options.maxSelectNumber = deviceInfo.sdkApiVersion >= 21 ? 10000 : 500;
      options.selectMode = picker.DocumentSelectMode.MIXED;
      options.fileSuffixFilters = ['电子书|' + BOOK_EXTENSIONS.map((ext:string):string=>'.'+ext).join(',')];
      const uris = await new picker.DocumentViewPicker(this.context()).select(options);
      if (!uris.length) { return; }
      const selected=await inspectImportSelections(uris,async(uri:string):Promise<ShelfImportSource|undefined>=>{
        const file=await fs.open(uri,fs.OpenMode.READ_ONLY);let directory=false;
        try{directory=(await fs.stat(file.fd)).isDirectory();}finally{await fs.close(file);}
        if(!directory&&!bookFormatFromName(Library.fileName(uri)))return undefined;
        const source=new ShelfImportSource();source.uri=uri;source.directory=directory;return source;
      },():boolean=>!this.disposed&&this.pickerOpen);
      if(this.disposed)return;
      const sources=selected.sources,failed=selected.failed;
      if (!sources.length) { this.toast(failed > 0 ? '无法读取所选位置，请检查授权或文件类型' : '请选择电子书或书籍文件夹'); return; }
      if (failed > 0) { this.toast(appUiText('有 ', this.appUiLanguage) + failed + ' 个项目无法读取，已保留其余选择'); }
      this.importSources = sources; this.importSelectionCount = sources.length; this.importGroups = false; this.importSheet = true;
    } catch (_) { this.toast(appUiText('无法读取所选位置，请检查授权或重新选择', this.appUiLanguage)); }
    finally { this.pickerOpen = false; this.updateAutoSyncVisibility(); }
  }
  private requestImportCancel(): void {
    if (!this.importProgressActive || this.importProgressFinishing || this.importCancelPending) { return; }
    this.cancelled = true; this.importCancelPending = true; this.importControl?.cancel();this.importLookahead?.cancel();this.importResume?.();
  }
  private async confirmImportSelection(): Promise<void> {
    if (this.busy || !this.importSources.length) { return; }
    const sources = this.importSources.slice(); const grouped = this.importGroups;
    this.cancelImportSelection(); this.busy = true; this.cancelled = false;
    this.importProgressActive = true; this.importProgressTotal = 0; this.importProgressDone = 0;
    this.importCancelPending = false; this.importProgressFinishing = false; this.status = '正在整理导入文件…';
    try {
      const plan: ShelfImportBook[] = []; let failed = 0;
      for(let start=0;start<sources.length&&!this.cancelled&&!this.disposed;start+=IMPORT_PERMISSION_BATCH){
        const chunk=sources.slice(start,start+IMPORT_PERMISSION_BATCH);
        const permissions=await Library.persistSelectedSources(chunk.map((source:ShelfImportSource):string=>source.uri),():boolean=>!this.cancelled&&!this.disposed);
        if(this.cancelled||this.disposed){break;}
        for(let index=0;index<chunk.length;index++){
          if(this.cancelled||this.disposed){break;}
          const source=chunk[index];
          try{
            if(!permissions[index]){this.toast(appUiText('未取得长期访问权限；失效时请重新选择原文件', this.appUiLanguage));}
            if(source.directory){
              const scans=new ShelfImportControl();this.importControl=scans;
              try{for(const uri of await BookTasks.folder(source.uri,scans)){if(this.cancelled||this.disposed){break;}plan.push(importBookPlan(uri,source.uri));}}
              finally{this.importControl=undefined;}
            }else{plan.push(importBookPlan(source.uri));}
          }catch(_){if(!this.cancelled&&!this.disposed){failed++;}}
        }
      }
      if (failed > 0) { this.toast(appUiText('有 ', this.appUiLanguage) + failed + ' 个所选位置无法读取，其他书籍仍可导入'); }
      if(this.disposed)return;
      await this.importPlan(uniqueImportPlan(plan), grouped);
    } catch (_) { this.toast(appUiText('无法整理所选书籍，请检查目录权限', this.appUiLanguage)); }
    finally { this.busy = false; this.status = ''; this.importProgressActive = false; this.importCancelPending = false; this.importProgressFinishing = false; }
  }
  private async importPlan(plan: ShelfImportBook[], grouped: boolean): Promise<void> {
    this.busy = true; this.importProgressActive = true; this.importProgressTotal = plan.length; this.importProgressDone = 0;
    this.importCancelPending = this.cancelled; this.importProgressFinishing = false; let success = 0; let failed = 0; let error = '';let skipped=0;let updated=0;let existing=0;let attempted=0;
    const start = Date.now(); const roots: Set<string> = new Set<string>(); let nextGroups = this.groups.slice(); let groupsChanged = false;
    let lookahead=new ShelfImportLookahead();this.importLookahead=lookahead;let currentIndex=-1;let itemPhase='source';
    let published=0;let lastPublishAt=0;let attachedSuccess=0;let fastSkip=new Set<string>();let proofAt=0;let proofEnd=0;
    const report=(index:number,percent:number,phase:string):void=>{
      if(this.cancelled||currentIndex!==index){return;}itemPhase=phase;if(phase==='source'||phase==='database'){return;}
      const label=phase==='identity'?'校验文件 '+percent+'%':phase==='directory'?'解析漫画目录':phase==='cover'?'准备漫画封面':'解析书籍';
      this.status='正在导入 '+(index+1)+' / '+plan.length+' · '+label;
    };
    const scheduleNext=(index:number):void=>{
      const next=index+1;if(this.cancelled||next>=plan.length){return;}
      const entry=plan[next];if(fastSkip.has(entry.uri)&&Date.now()-proofAt<=REIMPORT_PROOF_MS){return;}if(!bookFormatFromName(Library.fileName(entry.uri))){return;}
      lookahead.schedule(next,(control:ShelfImportControl)=>Library.prefetchBookIdentity(entry.uri,entry.sourceRoot,control),(percent:number,phase:string):void=>report(next,percent,phase));
    };
    // A long selected run of books from the same folder must not rebuild
    // every group's entire membership array for each single finished file.
    let pendingName='';let pendingIds:string[]=[];
    const flushGroup=():void=>{
      if(!pendingIds.length){return;}
      const existing=nextGroups.find((group:BookGroup):boolean=>group.name.toLowerCase()===pendingName.toLowerCase());
      if(existing){nextGroups=assignToGroup(nextGroups,existing.id,groupBookIds(nextGroups,existing.id).concat(pendingIds));groupsChanged=true;}
      else{const check=checkGroupName(pendingName,nextGroups);if(check.valid){nextGroups=createBookGroup(nextGroups,check.name,pendingIds);groupsChanged=true;}else{this.toast(appUiText('原目录名无法建立分组，书籍已保留在书架', this.appUiLanguage));}}
      pendingName='';pendingIds=[];
    };
    // Snapshot only committed rows; reuse the existing sorted/filtered shelf projection.
    // First visible book is immediate; later snapshots are bounded to one per 32
    // additional successful imports and at least two seconds apart.
    const publish=async(force:boolean=false,paint:boolean=true):Promise<void>=>{
      if(!this.foreground||this.disposed||this.folderMotion!=='idle'||this.managing||this.openingReader){return;}
      if(!force&&(success<=published||published>0&&(success-published<32||Date.now()-lastPublishAt<2000))){return;}
      flushGroup();
      if(groupsChanged){
        try{await ReadingDataOrganizationV2.saveGroups(this.groups,nextGroups,[]);this.groups=nextGroups;groupsChanged=false;}
        catch(_){return;}
      }
      if(paint&&await this.reload(true,true)){published=success;lastPublishAt=Date.now();nextGroups=this.groups.slice();}
    };
    try {
      for (let i = 0; i < plan.length && !this.cancelled; i++) {
        if((i>=proofEnd||Date.now()-proofAt>REIMPORT_PROOF_MS)&&(!grouped||!pendingIds.length)){
          const check=new ShelfImportControl();this.importControl=check;fastSkip.clear();proofAt=Date.now();proofEnd=Math.min(plan.length,i+REIMPORT_BATCH_SIZE);
          try{const proven=await Library.unchangedReimports(plan.slice(i,proofEnd),grouped,nextGroups,check);fastSkip=new Set(proven);proofAt=Date.now();}catch(_){/* fail closed to ordinary import */}
          finally{this.importControl=undefined;}
          if(this.cancelled){break;}
        }
        currentIndex=i;itemPhase='source';const entry = plan[i]; const itemStarted = Date.now(); let settled=false; this.status = '正在导入 ' + (i + 1) + ' / ' + plan.length;
        try {
          const control=new ShelfImportControl((percent:number,phase:string):void=>report(i,percent,phase));
          this.importControl=control;
          const hint=await lookahead.take(i);control.check();
          if(fastSkip.has(entry.uri)&&Date.now()-proofAt<=REIMPORT_PROOF_MS){
            fastSkip.delete(entry.uri);skipped++;settled=true;
          }else{
          attempted++;
          // Another source may resolve to the same SHA or change group membership.
          // Invalidate the candidate snapshot before any real import.
          const nextMaySkip=i+1<plan.length&&fastSkip.has(plan[i+1].uri);
          if(fastSkip.size){fastSkip.clear();proofEnd=i+1;}
          const book = await Library.import(entry.uri, false, entry.sourceRoot,control,hint,():void=>{if(!nextMaySkip){scheduleNext(i);}});
          this.importControl=undefined;itemPhase='group';
          if (grouped && entry.sourceRoot) {
            if (!roots.has(entry.sourceRoot)) { await Library.root(entry.sourceRoot); roots.add(entry.sourceRoot); }
            await Library.link(entry.sourceRoot, book.id);
          } else if (grouped && entry.folderName) {
            if(pendingName.toLowerCase()!==entry.folderName.toLowerCase()){flushGroup();pendingName=entry.folderName;}
            pendingIds.push(book.id);
          }
          if(control.outcome==='updated'){updated++;}else if(control.outcome==='existing'){existing++;}
          success++;settled=true;
          console.info('R3IMPORT item=' + (i + 1) + ' elapsedMs=' + (Date.now() - itemStarted));
          }
        } catch (e) { if(!this.cancelled){settled=true;failed++; const message=(e as Error)?.message;const code=(e as BusinessError)?.code;const reason=importFailure(typeof message==='string'?message:'',typeof code==='number'?code:0,itemPhase);error=importFailureLabel(reason.category);console.warn(importFailureLine(i+1,bookFormatFromName(Library.fileName(entry.uri)),reason));} } finally{this.importControl=undefined;}
        if(settled){this.importProgressDone = i + 1;}
        // Finish current book and folder association before showing or opening it.
        if(!this.cancelled&&!this.importReaderRequest){await publish();}
        if(this.cancelled||!this.importReaderRequest){continue;}
        let requested=this.importReaderRequest;this.importReaderRequest=undefined;
        // No import transaction, group commit, or next-source hash may overlap Reader writes.
        lookahead.cancel();await lookahead.drain();this.importLookahead=undefined;
        await publish(true,false);
        if(this.cancelled||this.disposed){break;}
        let canOpen=!groupsChanged;
        if(canOpen&&success>attachedSuccess){
          try{await ReadingDataOrganizationV2.attachVisible(Array.from(roots));attachedSuccess=success;}
          catch(_){canOpen=false;}
          if(canOpen&&this.foreground&&await this.reload(true,true)){published=success;lastPublishAt=Date.now();nextGroups=this.groups.slice();}
        }
        if(this.cancelled||this.disposed){break;}
        if(this.importReaderRequest){requested=this.importReaderRequest;this.importReaderRequest=undefined;}
        if(!canOpen){this.toast(appUiText('当前导入未完成，请稍后打开', this.appUiLanguage));}
        this.importPausedForReader=canOpen;
        if(canOpen){this.status='导入已暂停';}
        try{
          if(canOpen&&this.foreground&&this.route.active()&&this.folderMotion==='idle'){
            const resume=new Promise<void>((done)=>{this.importResume=done;});
            this.open(requested);
            if(!this.openingReader){this.importResume?.();}
            await resume;
            // Reader visibility/exit callbacks enqueue their last progress write first.
            await new Promise<void>((done)=>setTimeout(done,32));
          }
        }finally{this.importResume=undefined;this.importPausedForReader=false;}
        if(this.cancelled||this.disposed){break;}
        fastSkip.clear();proofAt=0;proofEnd=i+1;
        lookahead=new ShelfImportLookahead();this.importLookahead=lookahead;
        scheduleNext(i);
      }
      flushGroup();
      this.importProgressFinishing = true;
      if (groupsChanged) { if (!await this.saveGroups(nextGroups)) { error = '目录分组未保存，书籍仍保留'; } }
      if (success > attachedSuccess) { try { await ReadingDataOrganizationV2.attachVisible(Array.from(roots)); } catch (_) {} }
    } finally {
      this.importProgressFinishing = true;
      this.importReaderRequest=undefined;this.importPausedForReader=false;this.importResume=undefined;
      lookahead.cancel();await lookahead.drain();this.importLookahead=undefined;
      try { if(attempted>0){await this.reload();} } finally {
        this.busy = false; this.status = ''; this.importProgressActive = false;
        this.importCancelPending = false; this.importProgressFinishing = false;
      }
      console.info('R3IMPORT completed count=' + plan.length + ' imported=' + (success-updated-existing) + ' updated=' + updated + ' verifiedExisting=' + existing + ' skipped=' + skipped + ' failed=' + failed + ' elapsedMs=' + (Date.now() - start));
      this.toast(shelfImportResultText(this.cancelled,success,skipped,failed,error,this.appUiLanguage || this.shelfUiLanguage));
    }
  }
  private async importFiles(files: string[], rootUri: string = ''): Promise<void> {
    this.cancelled = false; await this.importPlan(uniqueImportPlan(files.map((uri: string): ShelfImportBook => importBookPlan(uri, rootUri))), !!rootUri);
  }
  private folderSignature(books: Book[]): string { return books.map((book: Book) => book.id + '\u0000' + book.fingerprint + '\u0000' + book.title + '\u0000' + book.author + '\u0000' + book.parserVersion + ':' + shelfChapterCount(book)).sort().join('\n'); }
  private async scanQuietly(root: string): Promise<void> {
    if (!this.foreground || this.disposed) { return; }
    const host=this.hostGeneration,control=new ShelfImportControl();
    this.syncControls.set(root,control);
    const active=():boolean=>this.foreground&&!this.disposed&&!this.cancelled&&!this.openingReader&&
      host===this.hostGeneration&&!this.stoppedRoots.has(root)&&!control.canceled();
    let beforeStamp:ShelfRevisionStamp|undefined;let before='';let baseline=false,complete=false,skipped=0,processed=0;
    try{
      try{beforeStamp=await Library.shelfStamp();}catch(_){}
      if(!active()){return;}
      if(!beforeStamp){before=this.folderSignature(await Library.shelfBooks(root));baseline=true;}
      if(!active()){return;}
      await Library.activate(root);
      if(!active()){return;}
      const files=await BookTasks.folder(root);
      if(!active()){return;}
      // Reuse the existing exact same-source/no-pending/group proof in
      // bounded chunks. Unproven, changed, hidden, or new files still follow
      // the original automatic import/link path; no source or grants ignored.
      const plan=uniqueImportPlan(files.map((uri:string):ShelfImportBook=>importBookPlan(uri,root)));
      let proven=new Set<string>(),proofAt=0,proofEnd=0;
      for(let i=0;i<plan.length&&active();i++){
        if(i>=proofEnd||Date.now()-proofAt>REIMPORT_PROOF_MS){
          proofEnd=Math.min(plan.length,i+REIMPORT_BATCH_SIZE);proven.clear();
          try{proven=new Set(await Library.unchangedReimports(plan.slice(i,proofEnd),true,this.groups,control));}catch(_){}
          proofAt=Date.now();
        }
        if(!active()){break;}
        const uri=plan[i].uri;
        if(proven.has(uri)&&Date.now()-proofAt<=REIMPORT_PROOF_MS){skipped++;continue;}
        // A changed path may share a SHA or alter membership; discard the
        // rest of the old proof. The one committed import must still link.
        proven.clear();proofEnd=i+1;processed++;
        try{const book=await Library.import(uri,true,root,control);await Library.link(root,book.id);}
        catch(_){if(active()){console.warn('Folder sync skipped an unavailable book');}}
      }
      complete=active();
    }finally{
      if(this.syncControls.get(root)===control){this.syncControls.delete(root);}
      // Leaving a folder/reader cancels *work*, not data integrity. Only
      // the authoritative structural clock can prove an interrupted scan
      // made no catalogue changes. Older/unavailable clocks retain the
      // original conservative dirty behavior and full signature fallback.
      let unchanged=false;
      if(beforeStamp){try{unchanged=shelfRevisionSameStructure(beforeStamp,await Library.shelfStamp());}catch(_){}}
      else if(complete&&baseline){try{unchanged=before===this.folderSignature(await Library.shelfBooks(root));}catch(_){}}
      if(!unchanged){this.markRootRefresh();}
      console.info('R3FOLDER scan complete='+(complete?1:0)+' unchanged='+(unchanged?1:0)+' skipped='+skipped+' processed='+processed);
      if(!unchanged&&!this.stoppedRoots.has(root)&&this.foreground&&!this.disposed&&!this.openingReader&&!this.shelfRefreshHeld&&
        this.folderMotion==='idle'&&(this.activeRoot===root||!this.showingFolder())){await this.reload();}
    }
  }
  private async syncFolder(root: string): Promise<void> {
    if (this.syncJobs.has(root)) { return; } this.stoppedRoots.delete(root);
    const job = this.scanQuietly(root); this.syncJobs.set(root, job); this.updateAutoSyncVisibility();
    try { await job; }
    catch (_) { if (this.foreground && this.activeRoot === root) { this.toast(appUiText('文件夹暂时不可用，请重新连接原位置；阅读记录会保留', this.appUiLanguage)); } }
    finally { this.syncJobs.delete(root); this.updateAutoSyncVisibility(); }
  }
  private async stopSync(root: string): Promise<void> {
    this.stoppedRoots.add(root);this.syncControls.get(root)?.cancel();
    const pending = this.syncJobs.get(root); if (pending) { try { await pending; } catch (_) {} }
  }
  private latestShelfBook(book:Book):Book{const source=this.activeSource().getById(book.id),recent=this.rootRecentLatest.get(book.id);return recent&&(!source||(this.recentIdentity(source,recent)&&recent.lastRead>=source.lastRead))?recent:source||recent||book;}
  private open(book: Book): void {
    if (!this.foreground || !this.route.active() || this.openingReader || this.folderMotion !== 'idle') { return; }
    // A retained visual cell may have older read coordinates. Resolve the
    // latest snapshot before opening; cover identity never depends on progress.
    book=this.latestShelfBook(book);
    this.queryController.stopEditing();
    if (book.folderUri) {
      this.openFolderWithMotion(book);
      return;
    }
    if(this.importProgressActive&&!this.importPausedForReader){
      if(this.importProgressFinishing||this.importCancelPending||this.importProgressTotal===0){this.toast(appUiText('请等待当前导入结束', this.appUiLanguage));return;}
      this.importReaderRequest=book;this.toast(appUiText('正在完成当前书籍，随后打开阅读', this.appUiLanguage));return;
    }
    this.openingReader = true; this.updateAutoSyncVisibility();this.syncControls?.forEach((control:ShelfImportControl):void=>control.cancel());
    const previous = Library.current;
    Library.current = book;
    const token = Library.beginReaderOpen(book.id);
    const routeFailed = (): void => {
      Library.cancelReaderOpen(token);
      if (Library.current === book) { Library.current = previous; }
      this.openingReader = false; this.updateAutoSyncVisibility();
      if(this.pendingShelfActivation>=0){this.finishShelfActivation(this.hostGeneration);}
      this.importResume?.();
      if (this.foreground) { this.toast(appUiText('暂时无法打开书籍，请重试', this.appUiLanguage)); }
    };
    try {
      const scope=this.activeGroup?groupFolderUri(this.activeGroup):this.activeRoot;
      if(this.activeRoot&&this.folderDeltaScope===this.activeRoot&&this.folderDeltaStamp&&(book.format==='cbz'||book.format==='zip'||book.format==='pdf')){
        ComicNextBook.prime(this.activeRoot,book.format,this.books,this.folderDeltaStamp);
      }
      this.route.push('Reader',scope&&(book.format==='cbz'||book.format==='zip'||book.format==='pdf')?{comicFolderScope:scope}:{}).catch((_error: Error): void => routeFailed());
    } catch (_) { routeFailed(); }
  }
  private randomReadingAvailable(): boolean {
    return this.foreground && this.route.active() && !this.disposed && this.ready && this.shelfLoaded &&
      this.folderMotion === 'idle' && !this.showingFolder() && !this.managing && !this.searching &&
      !this.openingReader && !this.busy && !this.importProgressActive && !this.shelfSheetVisible() && !this.groupSheet;
  }
  private randomFolderOptions(): RandomScopeOption[] {
    const rows = this.rootSnapshot?.books ?? this.books;
    const options: RandomScopeOption[] = [];
    if (rows.some((book: Book): boolean => !book.folderUri && !!book.id)) {
      options.push(new RandomScopeOption(SHELF_RANDOM_LOOSE_ROOT, '书架散放书籍'));
    }
    const seen: Set<string> = new Set<string>();
    for (const row of rows) {
      if (row.folderUri && !seen.has(row.folderUri)) {
        seen.add(row.folderUri); options.push(new RandomScopeOption(row.folderUri, row.title));
      }
    }
    return options;
  }
  private async openRandomScope(): Promise<void> {
    if (!this.showRandomReading || !this.randomReadingAvailable() || this.randomActionBusy) { return; }
    this.randomActionBusy = true;
    const host = this.hostGeneration;
    try {
      const scope = decodeRandomReadingScope(await Library.readSettingsPreference(SHELF_RANDOM_SCOPE_KEY, 'all'));
      if (host !== this.hostGeneration || !this.randomReadingAvailable()) { return; }
      const options = this.randomFolderOptions();
      this.randomScopeOptions = options;
      this.randomScopeAll = scope.all;
      this.randomScopeDraft = scope.ids.filter((id: string): boolean => options.some((row: RandomScopeOption): boolean => row.id === id));
      this.randomScopeSheet = true;
    } catch (_) { if (host === this.hostGeneration && this.foreground) { this.toast(appUiText('随机阅读范围读取失败，请重试', this.appUiLanguage)); } }
    finally { this.randomActionBusy = false; }
  }
  private chooseRandomScope(id: string): void {
    if (this.randomScopeSaving) { return; }
    if (id === 'all') { this.randomScopeAll = true; this.randomScopeDraft = []; return; }
    if (!this.randomScopeOptions.some((item: RandomScopeOption): boolean => item.id === id)) { return; }
    this.randomScopeAll = false;
    this.randomScopeDraft = this.randomScopeDraft.includes(id) ? this.randomScopeDraft.filter((value: string): boolean => value !== id) : this.randomScopeDraft.concat(id);
  }
  private async saveRandomScope(): Promise<void> {
    if (!this.randomScopeSheet || this.randomScopeSaving || (!this.randomScopeAll && !this.randomScopeDraft.length)) { return; }
    this.randomScopeSaving = true;
    try {
      await Library.saveSettingsPreference(SHELF_RANDOM_SCOPE_KEY, encodeRandomReadingScope(this.randomScopeAll, this.randomScopeDraft));
      this.randomScopeSheet = false;
    } catch (_) { this.toast(appUiText('随机阅读范围未保存，请重试', this.appUiLanguage)); }
    finally { this.randomScopeSaving = false; }
  }
  private async randomReadingIds(scope: RandomReadingScope, active: () => boolean): Promise<string[]> {
    if (!active()) { return []; }
    if (scope.all) {
      return (await Library.shelfSearchSummaries()).filter((book: Book): boolean => !!book.id && !book.folderUri).map((book: Book): string => book.id);
    }
    const known = this.randomFolderOptions();
    const selected = scope.ids.filter((id: string): boolean => known.some((row: RandomScopeOption): boolean => row.id === id));
    const ids: string[] = [];
    const real: string[] = [];
    const loose = this.rootSnapshot?.books ?? this.books;
    for (const id of selected) {
      if (id === SHELF_RANDOM_LOOSE_ROOT) {
        loose.forEach((book: Book): void => { if (!book.folderUri && book.id) { ids.push(book.id); } });
      } else if (groupFolderIdFromUri(id)) {
        ids.push(...groupBookIds(this.groups, groupFolderIdFromUri(id)));
      } else { real.push(id); }
    }
    if (real.length) {
      let members: Map<string, Book[]> | undefined = undefined;
      try { members = await Library.shelfFolderMembers(real, active); } catch (_) {}
      if (!active()) { return []; }
      for (const root of real) {
        if (!active()) { return []; }
        const rows = members?.get(root) ?? await Library.shelfBooks(root);
        rows.forEach((book: Book): void => { if (!book.folderUri && book.id) { ids.push(book.id); } });
      }
    }
    if (!active() || !ids.length) { return []; }
    return (await Library.shelfVisibleBooksByIds(ids)).filter((book: Book): boolean => !!book.id && !book.folderUri).map((book: Book): string => book.id);
  }
  private async openRandomReading(): Promise<void> {
    if (!this.showRandomReading || !this.randomReadingAvailable() || this.randomActionBusy) { return; }
    this.randomActionBusy = true;
    const host = this.hostGeneration;
    const active = (): boolean => host === this.hostGeneration && this.randomReadingAvailable();
    try {
      const scope = decodeRandomReadingScope(await Library.readSettingsPreference(SHELF_RANDOM_SCOPE_KEY, 'all'));
      const ids = await this.randomReadingIds(scope, active);
      if (!active()) { return; }
      const selected = chooseRandomReadingId(ids, this.lastRandomReadId);
      if (!selected) { this.toast(appUiText('所选范围暂无可读书籍，长按重新选择', this.appUiLanguage)); return; }
      const book = await Library.find(selected, true);
      if (!active()) { return; }
      if (book && !book.folderUri) { this.lastRandomReadId = selected; this.open(book); }
      else { this.toast(appUiText('书籍暂时无法读取，请重试', this.appUiLanguage)); }
    } catch (_) { if (active()) { this.toast(appUiText('随机阅读暂时不可用，请重试', this.appUiLanguage)); } }
    finally { this.randomActionBusy = false; }
  }
  private openRecent(): void {
    if (!this.recent.length) { this.toast(appUiText('还没有最近阅读', this.appUiLanguage)); return; }
    this.open(this.recent[0]);
  }
  private openReadingAction(): void {
    if (!this.foreground || !this.route.active() || this.openingReader || this.folderMotion !== 'idle') { return; }
    if (this.showRecentReading !== false) { this.openRecent(); }
  }
  private openListeningAction(): void {
    if (!this.foreground || !this.route.active() || this.openingReader || this.folderMotion !== 'idle') { return; }
    if(this.importProgressActive){this.toast(appUiText('请等待导入结束后打开听书', this.appUiLanguage));return;}
    const session = Speech.sessionBook();
    if (!session || !shelfUsesListeningAction(Speech.activeBookId, session.id)) {
      this.syncReadingAction(); return;
    }
    this.openingReader = true; this.updateAutoSyncVisibility();
    const routeFailed = (): void => {
      this.openingReader = false; this.updateAutoSyncVisibility();
      if(this.pendingShelfActivation>=0){this.finishShelfActivation(this.hostGeneration);}
      if (this.foreground) { this.toast(appUiText('暂时无法打开听书，请重试', this.appUiLanguage)); }
    };
    try {
      const anchor = JSON.stringify({ id: session.id, chapter: session.chapter, paragraph: session.paragraph,
        character: session.character || 0, fingerprint: session.fingerprint, parserVersion: session.parserVersion });
      this.route.push('Player', { playerSpeechAnchor: anchor, fromShelfListening: true }).catch((): void => routeFailed());
    } catch (_) { routeFailed(); }
  }
  private async remove(book: Book): Promise<void> {
    book=this.latestShelfBook(book);
    if (book.folderUri) { await this.removeFolders([book]); return; }
    this.openDeleteSheet(book);
  }
  private toggle(book: Book): void {
    this.getUIContext().animateTo({ curve: curves.springMotion(0.30, 0.90, 0.05) }, (): void => {
      this.selected = this.selected.includes(book.id) ? this.selected.filter((id: string) => id !== book.id) : this.selected.concat(book.id);
    });
  }
  private async removeSelected(): Promise<void> {
    if (!this.selected.length || this.busy) { return; }
    const folders = this.selectedFolderBooks();
    if (canDeleteFolderSelection(this.selected.length, folders.length)) { await this.removeFolders(folders); return; }
    if (this.activeGroup) { await this.leaveSelectedFromFolder(); return; }
    this.openDeleteSheet();
  }
  private deleteCopy(): BatchDeleteCopy {
    const realCount=this.deleteFolderTargets.filter((book:Book):boolean=>!groupFolderIdFromUri(book.folderUri)).length;
    const copy: BatchDeleteCopy = batchDeleteCopy(this.deleteBookTargets.length, this.deleteFolderTargets.length, this.deleteLocal, this.deleteReadingData,realCount, this.appUiLanguage || this.shelfUiLanguage);
    if (this.deleteFolderTargets.some((book: Book) => groupFolderIdFromUri(book.folderUri).length > 0)) {
      copy.note = (this.appUiLanguage || this.shelfUiLanguage) === 'en' ? 'Book folders are dissolved and books return to the shelf. Reading data options apply only to books actually removed; local file options apply only to directly selected books.' : '书籍文件夹会解散，书籍回到书架。阅读数据选项仅适用于实际移出书架的书籍；本地文件选项仅适用于直接选中的书籍。';
    }
    return copy;
  }
  private openDeleteSheet(book: Book | undefined = undefined): void {
    if (this.busy || this.deleteBusy || this.deleteSheet) { return; }
    this.deleteSingleTarget = !!book;
    this.deleteBookTargets = book ? [book] : this.selectedBookRows();
    this.deleteFolderTargets = book ? [] : this.selectedFolderBooks();
    if (this.deleteBookTargets.length + this.deleteFolderTargets.length === 0) { return; }
    this.deleteLocal = false;
    this.deleteReadingData = false;
    this.renameSheet = false;
    this.sortSheet = false;
    this.deleteSheet = true;
  }
  private closeDeleteSheet(): void {
    if (this.deleteBusy) { return; }
    this.deleteSheet = false;
  }
  private deletedFolderCard(folder: Book, count: number, preview: Book[]): Book {
    // Folder cards are synthetic rows; create a new row so the previous Lazy
    // data-source key still describes the genuinely old count/preview.
    const next = new Book();
    next.id = folder.id; next.title = folder.title; next.author = folder.author; next.folderUri = folder.folderUri;
    next.uri = folder.uri; next.sourceRoot = folder.sourceRoot; next.cover = folder.cover; next.fingerprint = folder.fingerprint;
    next.format = folder.format; next.chapters = folder.chapters; next.lastRead = folder.lastRead; next.importedOrder = folder.importedOrder;
    next.bookCount = Math.max(0, count); next.folderPreview = preview;
    return next;
  }
  private publishDeletedBook(book: Book): void {
    this.publishDeletedBooks([book]);
  }
  private publishDeletedBooks(books: Book[]): void {
    if (!books.length) { return; }
    const ids = books.map((book: Book): string => book.id);
    const removed = new Set<string>(ids);
    // Only a successful Library.remove reaches here. Invalidate collectors and
    // thumbnail work started before this commit; the final reload gets a new generation.
    this.reloadGeneration++;
    this.markRootRefresh();
    this.books = this.books.filter((row: Book): boolean => !removed.has(row.id));
    this.groupBooks = this.groupBooks.filter((row: Book): boolean => !removed.has(row.id));
    for (const id of ids) { this.recentProjection?.remove(id); this.rootRecentLatest.delete(id); }
    this.recent = this.recent.filter((row: Book): boolean => !removed.has(row.id));
    this.rootRecent = this.rootRecent.filter((row: Book): boolean => !removed.has(row.id));
    this.selected = this.selected.filter((selectedId: string): boolean => !removed.has(selectedId));
    this.groups = removeFromGroups(this.groups, ids);
    const snapshot = this.rootSnapshot;
    if (snapshot) {
      const previousGroups = snapshot.groups;
      snapshot.groups = removeFromGroups(previousGroups, ids);
      snapshot.groupMembers = snapshot.groupMembers.filter((row: Book): boolean => !removed.has(row.id));
      if (snapshot.searchBooks) { snapshot.searchBooks = snapshot.searchBooks.filter((row: Book): boolean => !removed.has(row.id)); }
      snapshot.recent = snapshot.recent.filter((row: Book): boolean => !removed.has(row.id));
      const affectedReal: Set<string> = new Set<string>();
      snapshot.folderEntries.forEach((members: Book[], uri: string): void => {
        if (members.some((row: Book): boolean => removed.has(row.id))) {
          affectedReal.add(uri); snapshot.folderEntries.set(uri, members.filter((row: Book): boolean => !removed.has(row.id)));
        }
      });
      const backing: Book[] = [];
      for (const row of snapshot.books) {
        if (removed.has(row.id)) { continue; }
        if (!row.folderUri) { backing.push(row); continue; }
        const groupId = groupFolderIdFromUri(row.folderUri);
        const sort = snapshot.folderSorts.get(row.folderUri) || 'title';
        if (groupId) {
          const previous = previousGroups.find((group: BookGroup): boolean => group.id === groupId);
          if (!previous || !previous.bookIds.some((id: string): boolean => removed.has(id))) { backing.push(row); continue; }
          const remaining = snapshot.groups.find((group: BookGroup): boolean => group.id === groupId);
          if (!remaining) { continue; } // existing policy removes empty virtual folders
          const remainingIds = new Set<string>(remaining.bookIds);
          const members = snapshot.groupMembers.filter((member: Book): boolean => remainingIds.has(member.id));
          backing.push(this.deletedFolderCard(row, remaining.bookIds.length, this.sortedPreviewBooks(members, sort).slice(0, 4)));
          continue;
        }
        const cached = snapshot.folderEntries.get(row.folderUri);
        if (this.activeRoot === row.folderUri) {
          backing.push(this.deletedFolderCard(row, this.books.length, this.sortedPreviewBooks(this.books, sort).slice(0, 4)));
        } else if (affectedReal.has(row.folderUri) && cached) {
          backing.push(this.deletedFolderCard(row, cached.length, this.sortedPreviewBooks(cached, sort).slice(0, 4)));
        } else if (row.folderPreview.some((member: Book): boolean => removed.has(member.id))) {
          // The full large-folder list may not be cached. Remove a known
          // stale preview now; the authoritative reload will fill any vacant preview.
          backing.push(this.deletedFolderCard(row, row.bookCount - row.folderPreview.filter((member: Book): boolean => removed.has(member.id)).length, row.folderPreview.filter((member: Book): boolean => !removed.has(member.id))));
        } else { backing.push(row); }
      }
      snapshot.books = backing;
      if (!this.activeRoot) { this.books = snapshot.books; }
    }
    this.filter();
  }
  private async confirmDelete(): Promise<void> {
    if (this.deleteBusy || this.busy || this.deleteBookTargets.length + this.deleteFolderTargets.length === 0) { return; }
    const folders = this.deleteFolderTargets.slice();
    const books = this.deleteBookTargets.slice();
    const removeLocal = this.deleteLocal;
    const clearReadingData = this.deleteReadingData;
    const single = this.deleteSingleTarget;
    this.deleteBusy = true;
    this.busy = true;
    let removed = 0;
    let folderChanged = false;
    let failedLocal = 0;
    let failedRemove = 0;
    const removedIds: string[] = [];
    const failedIds: string[] = [];
    try {
      for (const book of folders) {
        const virtualGroupId: string = groupFolderIdFromUri(book.folderUri);
        if (virtualGroupId) {
          if (!await this.saveGroups(removeGroupFolders(this.groups, [virtualGroupId]), [virtualGroupId])) {
            failedRemove++;
            failedIds.push(book.id);
            continue;
          }
          removed++; folderChanged = true;
          removedIds.push(book.id);
          continue;
        }
        if (book.folderUri) { await this.stopSync(book.folderUri); }
        try {
          const memberIds=await Library.removeRealFolder(book,clearReadingData);
          if(memberIds.length){try{await ReadingDataOrganizationV2.removedBooks(memberIds);}catch(_){}}
          try { await ReadingDataOrganizationV2.physicalChanged(book.folderUri, '', true); } catch (_) {}
          removed++; folderChanged = true;
          removedIds.push(book.id);
          // Removing a folder hides its exclusive members; drop their group memberships with it.
          for (const memberId of memberIds) { removedIds.push(memberId); }
        } catch (_) {
          failedRemove++;
          failedIds.push(book.id);
        }
      }
      const explicitlyRemoved: string[] = [];
      let pendingPublish: Book[] = [];
      let lastPublish = 0;
      for (const book of books) {
        if (removeLocal) {
          let deleted = false;
          try {
            deleted = await Library.deleteLocalBookFile(book);
          } catch (_) {}
          if (!deleted) {
            failedLocal++;
            failedIds.push(book.id);
            continue;
          }
        }
        try {
          await Library.remove(book, clearReadingData);
          explicitlyRemoved.push(book.id);
          removed++;
          removedIds.push(book.id);
          pendingPublish.push(book);
          // First committed book appears immediately; subsequent successes
          // coalesce into bounded batches rather than re-sort/repaint per row.
          const now = Date.now();
          if (explicitlyRemoved.length === 1 || pendingPublish.length >= 16 || now - lastPublish >= 100) {
            if (pendingPublish.length === 1) { this.publishDeletedBook(pendingPublish[0]); }
            else { this.publishDeletedBooks(pendingPublish); }
            pendingPublish = []; lastPublish = now;
          }
        } catch (_) {
          failedRemove++;
          failedIds.push(book.id);
        }
      }
      if (pendingPublish.length === 1) { this.publishDeletedBook(pendingPublish[0]); }
      else if (pendingPublish.length > 1) { this.publishDeletedBooks(pendingPublish); }
      if (explicitlyRemoved.length > 0) { try { await ReadingDataOrganizationV2.removedBooks(explicitlyRemoved); } catch (_) {} }
      if (removedIds.length > 0) { await this.forgetGroups(removedIds, true); }
      if (this.activeGroup && !this.groups.some((group: BookGroup): boolean => group.id === this.activeGroup)) {
        // The last virtual member removes that group under the existing policy.
        // Show the already-pruned backing root before removing its folder layer.
        const snapshot = this.rootSnapshot;
        if (snapshot) {
          const restoreSearch = this.groupReturnSearching;
          const restoreQuery = restoreSearch ? this.groupReturnQuery : '';
          this.prepareRootBacking(snapshot, restoreQuery);
          await this.waitForShelfMotion(16);
          this.restoreRootScroll();
          this.applyShelfSnapshot('', '', snapshot, '', restoreSearch, restoreQuery);
        } else { this.activeGroup = ''; this.groupBooks = []; this.rootTitle = ''; }
        this.clearGroupReturnSearch();
      }
      if (single) {
        this.selected = this.selected.filter((id: string) => !removedIds.includes(id));
      } else {
        this.selected = failedIds; this.managing = failedIds.length > 0;
      }
      this.filter();
      // Folder disconnection/dissolution can expose other books and still needs
      // its original authoritative enumeration before completing.
      if (folderChanged) { try { await this.reload(); } catch (_) {} }
    } finally {
      this.deleteBusy = false;
      this.busy = false;
    }
    this.deleteSheet = false;
    this.toast(deleteResultMessage(removed, failedLocal, failedRemove, this.appUiLanguage || this.shelfUiLanguage) + (failedLocal > 0 ? ((this.appUiLanguage || this.shelfUiLanguage) === 'en' ? '; system deletion permission was unavailable or the original file changed; shelf records kept' : '；系统未授予删除权限或原文件已变化，已保留书架记录') : ''));
    if (!folderChanged && removedIds.length > 0) {
      this.reload().catch((_error: Error): void => {});
    }
  }
  private async forgetGroups(ids: string[], preserveOpenGroup: boolean = false): Promise<void> {
    if (!ids.length) { return; }
    const next = removeFromGroups(this.groups, ids);
    this.groups = next;
    if (!preserveOpenGroup && this.activeGroup && !next.some((group: BookGroup) => group.id === this.activeGroup)) { this.activeGroup = ''; this.groupBooks = []; this.rootTitle = ''; }
    if (!preserveOpenGroup && this.groupReturnGroupId && !next.some((group: BookGroup) => group.id === this.groupReturnGroupId)) { this.clearGroupReturnSearch(); }
    try { await Library.setSetting(BOOK_GROUPS_SETTING, serializeBookGroups(next)); } catch (_) {}
  }
  private openGroupSheet(): void {
    if (!this.selectedBookRows().length || this.busy || this.groupBusy) { return; }
    this.groupName = '';
    this.groupError = '';
    this.groupCreateMode = false;
    this.groupPreviews = [];
    this.groupLoading = true; this.groupPreviewError = false;
    this.groupPreviewGeneration++;
    const generation: number = this.groupPreviewGeneration;
    this.sortSheet = false;
    this.renameSheet = false;
    this.groupCreateSheet = false;
    this.groupSheet = true;
    this.loadGroupPreviews(generation);
  }
  private closeGroupSheet(): void {
    if (this.groupBusy) { return; }
    this.groupPreviewGeneration++;
    this.groupSheet = false;
    this.groupCreateSheet = false;
    this.groupError = '';
    this.groupName = '';
    this.groupCreateMode = false;
    this.groupLoading = false; this.groupPreviewError = false;
    this.groupPreviews = [];
  }
  private groupMove(): GroupMoveCopy {
    return moveGroupCopy(this.selectedBookRows().length, this.selectedFolderBooks().length, this.appUiLanguage || this.shelfUiLanguage);
  }
  private async loadGroupPreviews(generation: number): Promise<void> {
    let previews: GroupPreviewRow[] = []; let failed = false;
    try {
      const groups = this.groups.slice();
      // The 2×2 card never shows any other member. Query at most four
      // identities per group instead of crossing the bridge with the whole shelf.
      const previewGroups: BookGroup[] = groups.map((group: BookGroup): BookGroup => ({ id: group.id, name: group.name, bookIds: groupBookIds(groups, group.id).slice(0, 4) }));
      const ids: string[] = groupedBookIds(previewGroups);
      const found: Book[] = ids.length > 0 ? await Library.shelfVisibleBooksByIds(ids) : [];
      const byId: Map<string, Book> = new Map<string, Book>();
      for (const book of found) { byId.set(book.id, book); }
      for (const group of previewGroups) {
        const covers: Book[] = [];
        for (const id of group.bookIds) {
          const book = byId.get(id);
          if (book) { covers.push(book); }
        }
        previews.push({ id: group.id, name: group.name, covers: covers });
      }
    } catch (_) { failed = true; }
    if (generation !== this.groupPreviewGeneration || !this.groupSheet) { return; }
    this.groupPreviews = previews; this.groupPreviewError = failed;
    this.groupLoading = false;
  }
  private retryGroupPreviews(): void {
    if (!this.groupSheet || this.groupBusy || this.groupLoading) { return; }
    this.groupPreviewError = false; this.groupLoading = true;
    this.loadGroupPreviews(++this.groupPreviewGeneration);
  }
  private beginGroupCreate(): void {
    if (this.groupBusy) { return; }
    this.groupCreateMode = true;
    this.groupCreateSheet = true;
    this.groupName = '';
    this.groupError = '';
  }
  private backToGroupPicker(): void {
    if (this.groupBusy) { return; }
    this.groupCreateMode = false;
    this.groupCreateSheet = false;
    this.groupName = '';
    this.groupError = '';
  }
  private async saveGroups(next: BookGroup[], dissolved: string[] = []): Promise<boolean> {
    const previous = this.groups;
    this.groups = next;
    try {
      await ReadingDataOrganizationV2.saveGroups(previous, next, dissolved);
      return true;
    } catch (_) {
      this.groups = previous;
      return false;
    }
  }
  private async createGroupFromSelection(): Promise<void> {
    if (this.groupBusy || this.busy) { return; }
    const check = checkGroupName(this.groupName, this.groups);
    if (!check.valid) { this.groupError = check.error; return; }
    const selectedIds = this.selectedBookRows().map((book: Book): string => book.id);
    if (!selectedIds.length) { this.groupError = '请选择要移入文件夹的书籍'; return; }
    this.groupBusy = true;
    this.groupError = '';
    try {
      const next = createBookGroup(this.groups, check.name, selectedIds);
      if (!await this.saveGroups(next)) { this.groupError = '文件夹未保存，请重试'; return; }
      this.groupPreviewGeneration++;
      this.groupCreateMode = false;
      this.groupLoading = false;
      this.groupPreviews = [];
      this.groupSheet = false;
      this.groupCreateSheet = false;
      this.groupName = '';
      this.managing = false;
      this.selected = [];
      await this.reload();
      this.toast(appUiText('已移入文件夹「', this.appUiLanguage) + check.name + '」');
    } finally {
      this.groupBusy = false;
    }
  }
  private async assignExistingGroup(groupId: string): Promise<void> {
    if (this.groupBusy || this.busy) { return; }
    const selectedIds = this.selectedBookRows().map((book: Book): string => book.id);
    if (!selectedIds.length) { return; }
    let name = '';
    for (const group of this.groups) {
      if (group.id === groupId) { name = group.name; }
    }
    if (!name) { this.groupError = '文件夹不存在，请重试'; return; }
    this.groupBusy = true;
    this.groupError = '';
    try {
      if (!await this.saveGroups(assignToGroup(this.groups, groupId, selectedIds))) { this.groupError = '文件夹未保存，请重试'; return; }
      this.groupPreviewGeneration++;
      this.groupCreateMode = false;
      this.groupLoading = false;
      this.groupPreviews = [];
      this.groupSheet = false;
      this.groupCreateSheet = false;
      this.managing = false;
      this.selected = [];
      await this.reload();
      this.toast(appUiText('已移入文件夹「', this.appUiLanguage) + name + '」');
    } finally {
      this.groupBusy = false;
    }
  }
  /** 在虚拟书籍文件夹的“移动”选择页里：把已选书移出当前文件夹、放回书架根层（不删书）。 */
  private async removeSelectedFromCurrentGroup(): Promise<void> {
    if (!this.activeGroup || this.groupBusy || this.busy) { return; }
    const selectedIds: string[] = this.selectedBookRows().map((book: Book): string => book.id);
    if (!selectedIds.length) { return; }
    this.groupBusy = true;
    this.groupError = '';
    try {
      if (!await this.saveGroups(removeFromGroups(this.groups, selectedIds))) { this.groupError = '未能移出文件夹，请重试'; return; }
      this.groupPreviewGeneration++;
      this.groupCreateMode = false;
      this.groupLoading = false;
      this.groupPreviews = [];
      this.groupSheet = false;
      this.groupCreateSheet = false;
      this.groupName = '';
      this.managing = false;
      this.selected = [];
      await this.reload();
      this.toast(appUiText('已移出文件夹，放回书架', this.appUiLanguage));
    } finally {
      this.groupBusy = false;
    }
  }
  /** 虚拟文件夹管理栏的“移出文件夹”：仅解除归属，书回到根层。 */
  private async leaveSelectedFromFolder(): Promise<void> {
    if (!this.activeGroup || this.busy || this.groupBusy) { return; }
    const selectedIds: string[] = this.selectedBookRows().map((book: Book): string => book.id);
    if (!selectedIds.length) { return; }
    if (!await this.saveGroups(removeFromGroups(this.groups, selectedIds))) { this.toast(appUiText('未能移出文件夹，请重试', this.appUiLanguage)); return; }
    this.managing = false;
    this.selected = [];
    await this.reload();
    this.toast(appUiText('已移出文件夹，放回书架', this.appUiLanguage));
  }
  private openExportSheet(): void {
    if (!this.selectedBookRows().length || this.busy || this.exportBusy) { return; }
    this.exportApplyRules = true;
    this.exportNote = '';
    this.sortSheet = false;
    this.renameSheet = false;
    this.exportSheet = true;
  }
  private closeExportSheet(): void {
    if (this.exportBusy || this.exportPickerOpen) { return; }
    this.exportSheet = false;
  }
  private async exportSelected(): Promise<void> {
    if (this.exportBusy || this.exportPickerOpen || this.busy || !this.selected.length) { return; }
    const selected=this.selectedBookRows();
    const books = selected.filter((book:Book):boolean=>textBookFormat(book.format)||book.format==='pdf'&&book.pdfTextExtractionAvailable);
    if (!books.length) { this.exportNote = '所选书籍无可导出的文字，原文件可直接分享'; return; }
    this.exportBusy = true;
    this.busy = true;
    this.exportNote = '';
    const applyRules = this.exportApplyRules;
    try {
      // The one standard system Save dialog appears before preparing any source
      // or resolving replacement rules. Names follow the selected shelf titles.
      const targets: BatchBook[] = [];
      for (const book of books) {
        const target = new BatchBook();
        target.id = book.id; target.title = book.title; target.author = book.author;
        target.format = book.format; target.folderUri = '';
        targets.push(target);
      }
      const options = new picker.DocumentSaveOptions();
      options.newFileNames = uniqueExportNames(targets);
      options.fileSuffixChoices = ['文本文件|.txt'];
      options.pickerMode = picker.DocumentPickerMode.DEFAULT;
      // On API23+ request URIs without pre-creating/truncating targets.
      // The worker still checks source aliases and nonempty destinations.
      if (deviceInfo.sdkApiVersion >= 23 && canIUse('SystemCapability.FileManagement.UserFileService.FolderSelection')) {
        options.autoCreateEmptyFile = false;
      }
      this.exportPickerOpen = true;
      console.info('JYEXPORT picker begin count='+targets.length);
      let uris: string[] = [];
      try {
        uris = await new picker.DocumentViewPicker(this.context()).save(options);
      } finally { this.exportPickerOpen = false; this.restoreWindowStyle(); }
      console.info('JYEXPORT picker returned count='+(uris ? uris.length : 0));
      if (!uris || uris.length === 0) {
        this.exportNote = '已取消导出';
        return;
      }
      let exported = 0;
      let failed = selected.length-books.length;
      for (let index = 0; index < books.length; index++) {
        if (index >= uris.length) { failed++; continue; }
        try {
          const prepared = await Library.prepare(books[index].id);
          const rules: BatchRule[] = [];
          if (applyRules) {
            const snapshot = await ReplacementStore.snapshot(prepared.id);
            for (const rule of snapshot.rules) {
              const entry = new BatchRule();
              entry.from = rule.from; entry.to = rule.to;
              rules.push(entry);
            }
          }
          console.info('JYEXPORT submit index='+index);
          await BookExportTasks.write(prepared,rules,uris[index],this.context().cacheDir);
          exported++;
        } catch (_) { failed++; }
      }
      this.exportSheet = false;
      this.toast(exportResultMessage(exported, failed, exportLocationLabel(uris), this.appUiLanguage || this.shelfUiLanguage));
      if (exported > 0) {
        this.managing = false;
        this.selected = [];
        this.filter();
      }
    } catch (_) {
      this.exportNote = '导出未完成，请重试';
    } finally {
      this.exportBusy = false;
      this.busy = false;
    }
  }
  private async shareSelected(): Promise<void> {
    if (this.shareBusy || this.busy) { return; }
    const books = this.selectedBookRows();
    if (!books.length) { this.toast(appUiText('所选项目没有可分享的书籍文件', this.appUiLanguage)); return; }
    this.shareBusy = true;
    try {
      const records: systemShare.SharedRecord[] = [];
      for (const book of books) {
        let shareUri = book.uri;
        try {
          const prepared = await Library.prepare(book.id);
          if (prepared.uri) { shareUri = prepared.uri; }
        } catch (_) {}
        if (!shareUri) { continue; }
        try {
          await fileShare.persistPermission([{ uri: shareUri, operationMode: fileShare.OperationMode.READ_MODE }]);
        } catch (_) {}
        records.push({ utd: uniformTypeDescriptor.UniformDataType.FILE, uri: shareUri, title: book.title || '未命名' });
      }
      if (!records.length) { this.toast(appUiText('所选项目没有可分享的书籍文件', this.appUiLanguage)); return; }
      const data = new systemShare.SharedData(records[0]);
      for (let index = 1; index < records.length; index++) { data.addRecord(records[index]); }
      const controller = new systemShare.ShareController(data);
      await controller.show(this.context(), { selectionMode: records.length > 1 ? systemShare.SelectionMode.BATCH : systemShare.SelectionMode.SINGLE });
    } catch (_) {
      this.toast(appUiText('暂时无法调起系统分享，请重试', this.appUiLanguage));
    } finally {
      this.shareBusy = false;
    }
  }
  private resetShelfMenuPalette(): string {
    const color = '#E6' + this.tv().surface.slice(1).toUpperCase();
    if (this.shelfMenuPalette !== color) {
      this.shelfMenuPalette = color;
      this.shelfMenuMaterialProbed = false;
      this.shelfMenuMaterialReady = false;
      this.shelfMenuMaterial = undefined;
    }
    return color;
  }
  private prepareShelfMenuMaterial(): void {
    const color = this.resetShelfMenuPalette();
    if (this.shelfMenuMaterialProbed) { return; }
    this.shelfMenuMaterialProbed = true;
    // distributionOSApiVersion is available on API 20; apiAvailable and
    // uiMaterial themselves are new in 26.0.0. Do not touch either before guard.
    if (deviceInfo.distributionOSApiVersion < 260000) { return; }
    try {
      if (deviceInfo.apiAvailable('26.0.0')) {
        if (!uiMaterial.isImmersiveMaterialSupported() || uiMaterial.getMaterialInfo().state === uiMaterial.MaterialState.DISABLE) { return; }
        // THICK is the menu material type, not the user's effect intensity.
        // The OS adapts intensity/compute level automatically. Neutral translucent
        // effective-palette tint keeps menu text legible over book covers.
        this.shelfMenuMaterial = new uiMaterial.ImmersiveMaterial({ style: uiMaterial.ImmersiveStyle.THICK, materialColor: color });
        this.shelfMenuMaterialReady = true;
      }
    } catch (_) { /* Keep the existing opaque native menu. */ }
  }
  private requestShelfMenuPage(name: AppRouteName): void {
    if (this.pendingSortSheet || this.sortSheet || !this.foreground || this.disposed || this.showingFolder() || !this.route.active()) { return; }
    // A full destination starts in the item click transaction. Native Menu
    // dismisses itself, and the route owner immediately rejects another push.
    if (name === 'ReadingRecords') { ReadingRecordsWarm.claim(); }
    else { ReadingRecordsWarm.clear(); }
    this.route.push(name).catch((): void => { ReadingRecordsWarm.clear(); });
  }
  private shelfMenuOptions(materialReady: boolean): MenuOptions {
    const options: MenuOptions = { transition: menuRevealTransition(),
      onWillAppear: (): void => ReadingRecordsWarm.prepare(),
      // Only the overlapping embedded sort sheet waits until Menu is gone.
      onDisappear: (): void => {
      ReadingRecordsWarm.cancelUnclaimed();
      this.openSortAfterMenu();
    } };
    if (materialReady && deviceInfo.distributionOSApiVersion >= 260000) {
      if (deviceInfo.apiAvailable('26.0.0')) { options.systemMaterial = this.shelfMenuMaterial; }
    }
    return options;
  }
  @Builder menu() {
    Menu() {
      MenuItem({ content: appUiText('排序', this.appUiLanguage) }).id('shelfSort').onClick(() => this.requestRootSort())
      MenuItem({ content: appUiText('导入', this.appUiLanguage) }).id('shelfImport').enabled(!this.busy && this.ready).onClick(() => this.pick())
      MenuItem({ content: shelfManageLabel(this.managing, this.appUiLanguage || this.shelfUiLanguage) }).id('shelfManage').enabled(!this.busy).onClick(() => { if (this.managing) { this.endManage(); } else { this.changeManagement(true, []); } })
      MenuItem({ content: appUiText('阅读记录', this.appUiLanguage) }).id('shelfReadingRecords').onClick(() => this.requestShelfMenuPage('ReadingRecords'))
      MenuItem({ content: appUiText('个人设置', this.appUiLanguage) }).onClick(() => this.requestShelfMenuPage('Settings'))
    }.fontColor(this.tv().text).backgroundColor(this.tv().surface)
  }
  @Builder bookMenu(book: Book) {
    Menu() {
      MenuItem({ content: book.folderUri ? appUiText('打开文件夹', this.appUiLanguage) : appUiText('开始阅读', this.appUiLanguage) }).onClick(() => this.open(book))
      MenuItem({ content: book.folderUri ? (groupFolderIdFromUri(book.folderUri) ? appUiText('解散文件夹', this.appUiLanguage) : appUiText('删除文件夹', this.appUiLanguage)) : appUiText('删除', this.appUiLanguage) }).onClick(() => this.remove(book))
    }.fontColor(this.tv().text).backgroundColor(this.tv().surface)
  }
  @Builder readingDock() {
    Column({ space: 6 }) {
      if (this.showRandomReading) {
        Button({ type: ButtonType.Circle }) {
          Stack({ alignContent: Alignment.Center }) {
            AppIcon({ name: 'shuffle', iconSize: SHELF_DOCK_ICON_SIZE, tone: 'normal' })
          }.width(SHELF_DOCK_VISUAL_DISC).height(SHELF_DOCK_VISUAL_DISC)
            .backgroundColor(this.tv().surface).border({ width: 0.5, color: this.tv().border }).borderRadius(SHELF_DOCK_VISUAL_DISC / 2)
            .shadow({ radius: 10, color: this.tv().dark ? '#66000000' : '#2b1f2b23', offsetY: 3 }).hitTestBehavior(HitTestMode.None)
        }.id('shelfRandomReading').width(SHELF_DOCK_CIRCLE_SIZE).height(SHELF_DOCK_CIRCLE_SIZE)
          .padding(0).backgroundColor(Color.Transparent).accessibilityText(appUiText('随机阅读', this.appUiLanguage)).accessibilityDescription(appUiText('长按选择文件夹范围', this.appUiLanguage))
          .onClick(() => { this.openRandomReading(); })
          .gesture(LongPressGesture({ repeat: false, duration: 500 }).onAction(() => { this.openRandomScope(); }))
      }
      if (this.dockListening) {
        Button({ type: ButtonType.Circle }) {
          Stack({ alignContent: Alignment.Center }) {
            AppIcon({ name: 'headphones', iconSize: SHELF_DOCK_ICON_SIZE, tone: 'accent' })
          }.width(SHELF_DOCK_VISUAL_DISC).height(SHELF_DOCK_VISUAL_DISC)
            .backgroundColor(this.tv().surface).border({ width: 0.5, color: this.tv().border }).borderRadius(SHELF_DOCK_VISUAL_DISC / 2)
            .shadow({ radius: 10, color: this.tv().dark ? '#66000000' : '#2b1f2b23', offsetY: 3 }).hitTestBehavior(HitTestMode.None)
        }.id('shelfListening')
          .width(SHELF_DOCK_CIRCLE_SIZE).height(SHELF_DOCK_CIRCLE_SIZE)
          .padding(0).backgroundColor(Color.Transparent)
          .accessibilityText(shelfReadingActionLabel(true))
          .onClick(() => { this.openListeningAction(); })
      }
      if (this.showRecentReading && this.rootRecent.length > 0) {
        Button({ type: ButtonType.Circle }) {
          Stack({ alignContent: Alignment.Center }) {
            AppIcon({ name: 'book-open', iconSize: SHELF_DOCK_ICON_SIZE, tone: 'normal' })
          }.width(SHELF_DOCK_VISUAL_DISC).height(SHELF_DOCK_VISUAL_DISC)
            .backgroundColor(this.tv().surface).border({ width: 0.5, color: this.tv().border }).borderRadius(SHELF_DOCK_VISUAL_DISC / 2)
            .shadow({ radius: 10, color: this.tv().dark ? '#66000000' : '#2b1f2b23', offsetY: 3 }).hitTestBehavior(HitTestMode.None)
        }.id('shelfRecentReading')
          .width(SHELF_DOCK_CIRCLE_SIZE).height(SHELF_DOCK_CIRCLE_SIZE)
          .padding(0).backgroundColor(Color.Transparent)
          .accessibilityText(shelfReadingActionLabel(false))
          .onClick(() => { this.openReadingAction(); })
      }
    }.id('shelfReadingDock').padding({ right: SHELF_PAGE_GUTTER, bottom: SHELF_DOCK_PADDING_BOTTOM + this.shelfBottomInset() }).alignItems(HorizontalAlign.Center)
  }
  @Builder miniCover(book: Book) {
    Stack() {
      if (book.cover) { this.shelfMiniCover(book) }
      else if (isDefaultTxtCover(book.format, book.cover, book.folderUri)) {
        TxtCover({ title: book.title, bookId: book.id, compact: true, preview: true })
      } else {
        Image($r('app.media.book_cloth_blue')).id('folderImage_' + book.id).syncLoad(true).autoResize(true).objectFit(ImageFit.Cover).width('100%').height('100%').draggable(false).hitTestBehavior(HitTestMode.None)
        Text(book.title).fontSize(9).minFontSize(5).maxFontSize(9).heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST).maxLines(10).textAlign(TextAlign.Center).wordBreak(WordBreak.BREAK_ALL).fontColor('#f6f4ed').padding({ left: 5, right: 4, top: 5, bottom: 5 }).width('100%').height('100%')
      }
    }.width('100%').height('100%').borderRadius(2).clip(true).hitTestBehavior(HitTestMode.None)
  }
  @Builder folderCover(book: Book) {
    Column({ space: 5 }) {
      ForEach([0, 1], (row: number) => {
        Row({ space: 5 }) {
          ForEach([0, 1], (column: number) => {
            Stack() {
              if (book.folderPreview[row * 2 + column]) { this.miniCover(book.folderPreview[row * 2 + column]) }
            }.id('folderPreview_' + book.id + '_' + (row * 2 + column)).layoutWeight(1).height('100%').backgroundColor(this.tv().field).borderRadius(2)
          })
        }.layoutWeight(1).width('100%')
      })
    }.padding(7).width('100%').height('100%').backgroundColor(this.shelfFolderCard()).border({ width: 1, color: this.tv().border }).borderRadius(6)
  }
  @Builder shelfMiniCover(book: Book) {
    FolderCoverImage({book:book,coverBackground:this.tv().field,mini:true,frames:this.rootFrames})
  }
  @Builder shelfEpubCover(book: Book,recent:boolean=false) {
    FolderCoverImage({book:book,coverBackground:this.tv().field,recent:recent,frames:this.rootFrames})
  }
  @Builder cover(book: Book, folderPage: boolean, selectable: boolean, aspect: number) {
    Stack({ alignContent: Alignment.TopEnd }) {
      Stack({ alignContent: Alignment.BottomStart }) {
        if (book.folderUri) {
          this.folderCover(book)
        }
        else if(book.cover&&folderPage){FolderCoverImage({book:book,coverBackground:this.tv().field,frames:this.folderFrames})}
        else if (book.cover) { this.shelfEpubCover(book,!selectable) }
        else if (isDefaultTxtCover(book.format, book.cover, book.folderUri)) { TxtCover({ title: book.title, bookId: book.id }) }
        else {
          Stack() {
            Image($r('app.media.book_cloth_blue')).syncLoad(true).autoResize(true).width('100%').height('100%').objectFit(ImageFit.Cover).draggable(false).hitTestBehavior(HitTestMode.None)
            Column() {
              Text(book.title).id('coverTitle_' + book.id).fontSize(19).minFontSize(9).maxFontSize(19).heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST).fontWeight(FontWeight.Medium).fontColor('#f6f4ed').maxLines(12).textAlign(TextAlign.Center).wordBreak(WordBreak.BREAK_ALL).width('100%').height('100%')
            }.padding({ left: 16, right: 12, top: 12, bottom: 12 }).height('100%').width('100%')
          }.height('100%').width('100%').backgroundColor('#315579')
        }
      }.id('bookCover_' + book.id).width('100%').aspectRatio(aspect).borderRadius(!selectable ? RECENT_SHELF_COVER_RADIUS : (isDefaultTxtCover(book.format, book.cover, book.folderUri) ? 2 : 6)).clip(true).hitTestBehavior(HitTestMode.None)
        .onAreaChange((_oldValue, newValue) => { if (book.folderUri) { this.rememberFolderArea(book.id, newValue); } })
      if (selectable && this.pageManaging(folderPage)) {
        this.selectMark(book)
      }
    }.width('100%')
  }
  @Builder listBook(book: Book, folderPage: boolean) {
    Row({ space: SHELF_LIST_ROW_GAP }) {
      Column() { this.cover(book, folderPage, true, 0.69) }.width(SHELF_LIST_COVER_WIDTH)
      Column({ space: 4 }) {
        Column() {
          Text(book.title).id('bookTitle_' + book.id).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text).lineHeight(22).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).wordBreak(WordBreak.BREAK_ALL).width('100%')
        }.id('bookTitleFrame_' + book.id).height(44).width('100%').justifyContent(FlexAlign.Center)
        if (!book.folderUri && !isComicFormat(book.format) && shelfModeShowsAuthor(this.shelfType) && book.author) {
          Text(appUiText('作者：', this.appUiLanguage) + book.author).id('bookAuthor_' + book.id).fontSize(12).fontColor(this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
        }
        if (!book.folderUri) {
          Text((folderPage?this.folderProgressRows:this.rootProgressRows).get(book.id)||this.shelfProgressText(book)).id('bookProgress_' + book.id).fontSize(12).fontColor(this.tv().muted).maxLines(1).width('100%')
        } else {
          Text(book.bookCount > 0 ? appUiText('文件夹 · ', this.appUiLanguage) + book.bookCount + appUiText(' 本', this.appUiLanguage, book.bookCount) : appUiText('文件夹', this.appUiLanguage)).id('bookProgress_' + book.id).fontSize(12).fontColor(this.tv().muted).maxLines(1).width('100%')
        }
      }.layoutWeight(1).alignItems(HorizontalAlign.Start).justifyContent(FlexAlign.Center)
    }.id('book_' + book.id).width('100%').padding({ left: 12, right: 12, top: SHELF_LIST_ROW_PADDING_Y, bottom: SHELF_LIST_ROW_PADDING_Y })
      .backgroundColor(this.pageManaging(folderPage) && this.selected.includes(book.id) ? this.tv().accentSoft : this.tv().surface).borderRadius(SHELF_CARD_RADIUS)
      .border({ width: 1, color: this.pageManaging(folderPage) && this.selected.includes(book.id) ? this.tv().accent : this.tv().border }).alignItems(VerticalAlign.Center)
      .onClick(() => { if (this.managing) { this.toggle(book); } else { this.open(book); } })
      .bindContextMenu(this.bookMenu(book), ResponseType.RightClick)
      .gesture(LongPressGesture({ repeat: false, duration: 500 }).onAction(() => { this.beginBookManage(book); }))
  }
  @Builder folderListBook(book: Book, folderPage: boolean) {
    Row({ space: SHELF_LIST_ROW_GAP }) {
      Column() { this.cover(book, folderPage, true, 0.69) }.width(SHELF_LIST_COVER_WIDTH)
      Column({ space: 4 }) {
        Column() {
          Text(book.title).id('bookTitle_' + book.id).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text).lineHeight(22).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).wordBreak(WordBreak.BREAK_ALL).width('100%')
        }.id('bookTitleFrame_' + book.id).height(44).width('100%').justifyContent(FlexAlign.Center)
        Text(book.bookCount > 0 ? appUiText('文件夹 · ', this.appUiLanguage) + book.bookCount + appUiText(' 本', this.appUiLanguage) : appUiText('文件夹', this.appUiLanguage)).id('bookProgress_' + book.id).fontSize(12).fontColor(this.tv().muted).maxLines(1).width('100%')
      }.layoutWeight(1).alignItems(HorizontalAlign.Start).justifyContent(FlexAlign.Center)
    }.id('book_' + book.id).width('100%').padding({ left: 12, right: 12, top: SHELF_LIST_ROW_PADDING_Y, bottom: SHELF_LIST_ROW_PADDING_Y })
      .backgroundColor(this.pageManaging(folderPage) && this.selected.includes(book.id) ? this.tv().accentSoft : this.tv().surface).borderRadius(SHELF_CARD_RADIUS)
      .border({ width: 1, color: this.pageManaging(folderPage) && this.selected.includes(book.id) ? this.tv().accent : this.tv().border }).alignItems(VerticalAlign.Center)
      .onClick(() => { if (this.managing) { this.toggle(book); } else { this.open(book); } })
      .bindContextMenu(this.bookMenu(book), ResponseType.RightClick)
      .gesture(LongPressGesture({ repeat: false, duration: 500 }).onAction(() => { this.beginFolderManage(book); }))
  }
  @Builder folderGridBook(book: Book, folderPage: boolean) {
    Column({ space: shelfGridTitleGap(this.shelfType, folderPage) }) {
      this.cover(book, folderPage, true, shelfGridCoverAspect(this.shelfType, folderPage))
      Column() {
        Text(book.title).id('bookTitle_' + book.id).fontSize(shelfTitleFontSize(this.shelfType)).fontColor(this.tv().text).textAlign(TextAlign.Start).lineHeight(shelfTitleLineHeight(this.shelfType, !folderPage || this.shelfType === 'classic')).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).wordBreak(WordBreak.BREAK_ALL).width('100%')
      }.id('bookTitleFrame_' + book.id).height(shelfTitleFrameHeight(this.shelfType, !folderPage || this.shelfType === 'classic')).width('100%').justifyContent(FlexAlign.Start)
    }.id('book_' + book.id).alignItems(HorizontalAlign.Start)
      .onClick(() => { if (this.managing) { this.toggle(book); } else { this.open(book); } })
      .bindContextMenu(this.bookMenu(book), ResponseType.RightClick)
      .gesture(LongPressGesture({ repeat: false, duration: 500 }).onAction(() => { this.beginFolderManage(book); }))
  }
  private recentBoardWidth(): number { return recentShelfBoardWidth(this.rootRecent.length, this.recentWidth); }
  private recentBoardHeight(): number { return recentShelfBoardHeight(this.recentWidth); }
  private recentBoard(): ShelfBoardStyle { return shelfBoardStyle(this.tv().dark); }
  private recentPlacement(index: number): ShelfPlacement { return recentShelfLayout(this.rootRecent.length, this.recentWidth)[index]; }
  private recentIndex(id:string):number{return Math.max(0,this.rootRecent.findIndex((book:Book):boolean=>book.id===id));}
  @Builder recentShelf() {
    Column({ space: 0 }) {
      Stack({ alignContent: Alignment.Bottom }) {
        Row().id('recentShelfBackdrop').width('100%').height(recentShelfBackdropHeight(this.recentWidth))
          .position({ x: 0, y: 0 })
          .linearGradient({ angle: 180, colors: [[this.recentBoard().backdrop, 0], [this.recentBoard().backdropMid, 0.65], [this.recentBoard().backdropEdge, 1]] })
          .clipShape(new PathShape({ commands: recentShelfBackdropPath(this.recentWidth, this.getUIContext().vp2px(1)) }))
          .hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
        Row().id('recentShelfBoard').width(this.recentBoardWidth()).height(this.recentBoardHeight()).backgroundColor(this.recentBoard().fill).hitTestBehavior(HitTestMode.None)
        ForEach(this.rootRecent.slice(0, RECENT_SHELF_LIMIT), (book: Book) => {
          Column() {
            Stack({ alignContent: recentShelfSideShadeSide(this.recentIndex(book.id)) === 'right' ? Alignment.End : Alignment.Start }) {
              this.cover(book, false, false, RECENT_SHELF_COVER_ASPECT)
              if (recentShelfSideShadeSide(this.recentIndex(book.id)) !== 'none') {
                Row().id('recentBookSideShade_' + book.id).width(recentShelfSideShadeWidth(this.recentPlacement(this.recentIndex(book.id)).width))
                  .height(this.recentPlacement(this.recentIndex(book.id)).width / RECENT_SHELF_COVER_ASPECT)
                  .linearGradient({ direction: recentShelfSideShadeSide(this.recentIndex(book.id)) === 'right' ? GradientDirection.Left : GradientDirection.Right,
                    colors: [[this.tv().dark ? '#72000000' : '#62000000', 0], [this.tv().dark ? '#48000000' : '#38000000', 0.22], [this.tv().dark ? '#1A000000' : '#14000000', 0.55], ['#00000000', 1]] })
                  .hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
              }
            }.width('100%').height(this.recentPlacement(this.recentIndex(book.id)).width / RECENT_SHELF_COVER_ASPECT).borderRadius(RECENT_SHELF_COVER_RADIUS).clip(true)
          }.id('recentBook_' + book.id).width(this.recentPlacement(this.recentIndex(book.id)).width).translate({ x: this.recentPlacement(this.recentIndex(book.id)).x, y: -this.recentBoardHeight() }).zIndex(this.recentPlacement(this.recentIndex(book.id)).z).shadow({ radius: 4, color: this.tv().dark ? '#33000000' : '#15000000', offsetY: 2 }).onClick(() => this.open(this.rootRecent[this.recentIndex(book.id)]||book))
        }, (book: Book) => JSON.stringify([book.id,book.cover,book.cache,book.fingerprint,book.title,book.format]))
      }.id('recentBookStack').width('100%').height(recentShelfCoverFrameWidth(this.rootRecent.length, this.recentWidth) / RECENT_SHELF_COVER_ASPECT + SHELF_RECENT_STACK_EXTRA).onAreaChange((_, area) => { const width = Number(area.width); if (width > 0 && Math.abs(width - this.recentWidth) > 1) { this.recentWidth = width; } })
      Image($r('app.media.recent_shelf_shadow')).id('recentShelfShadow')
        .width(this.recentBoardWidth()).height(recentShelfShadowHeight(this.recentWidth))
        .objectFit(ImageFit.Fill).opacity(this.recentBoard().shadowOpacity).syncLoad(true)
        .draggable(false).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
    }.id('recentReadingShelf').width('100%').alignItems(HorizontalAlign.Center).padding({ top: SHELF_RECENT_PADDING_TOP, bottom: recentShelfBottomPadding(this.recentWidth) }).transition(shelfRevealTransition(-1))
  }
  private shelfPageWidth(folderPage: boolean): number {
    return folderPage && this.folderContentWidth > 0 ? this.folderContentWidth : this.shelfWidth;
  }
  @Builder shelfStatus(folderPage: boolean) {
    Row({ space: 8 }) {
      if (this.pageImportActive(folderPage) && (this.pageImportTotal(folderPage) === 0 || this.pageImportFinishing(folderPage))) {
        LoadingProgress().width(14).height(14).color(this.tv().accent)
      }
      Column({ space: 6 }) {
        Text(appUiText(this.pageImportActive(folderPage) ? this.pageImportLine(folderPage) : this.pageStatus(folderPage), this.appUiLanguage))
          .id('shelfImportStatusText').fontSize(12).fontColor(this.tv().text).maxLines(2).width('100%')
        if (this.pageImportActive(folderPage) && this.pageImportTotal(folderPage) > 0 && !this.pageImportFinishing(folderPage)) {
          Progress({ value: this.pageImportDone(folderPage), total: this.pageImportTotal(folderPage), type: ProgressType.Linear })
            .id('shelfImportProgress').width('100%').height(2).style({ strokeWidth: 2 }).color(this.tv().accent).backgroundColor(this.tv().border)
        }
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      if (this.pageImportActive(folderPage) && !this.pageImportFinishing(folderPage)) {
        Button(this.pageImportCancelPending(folderPage) ? appUiText('正在停止', this.appUiLanguage) : appUiText('取消', this.appUiLanguage)).id('shelfImportCancel').height(44)
          .constraintSize({ minWidth: 44 }).fontSize(12).fontColor(this.tv().muted).backgroundColor(Color.Transparent)
          .padding({ left: 8, right: 8 }).enabled(!this.pageImportCancelPending(folderPage)).onClick(() => this.requestImportCancel())
      }
    }.id('shelfImportStatus').width('100%').padding({ left: 12, right: 4, top: 3, bottom: 3 })
      .constraintSize({ minHeight: 44 }).backgroundColor(this.tv().surface).borderRadius(10).alignItems(VerticalAlign.Center)
      .shadow({ radius: 8, color: this.tv().dark ? '#66000000' : '#221f2b23', offsetY: 3 }).hitTestBehavior(HitTestMode.Transparent)
  }
  private shelfImportOverlayTop(folderPage: boolean): number {
    const recentHeader = !folderPage && !this.pageManaging(false) && !this.pageSearching(false) && shelfModeShowsRecent(this.shelfType);
    return SHELF_CONTROL_SIZE + 2 * (recentHeader ? SHELF_READING_HEADER_PADDING_Y : SHELF_HEADER_PADDING_Y) +
      (this.pageSearching(folderPage) ? SHELF_CONTROL_SIZE + SHELF_SECTION_GAP : 0);
  }
  @Builder nativeShelfListItem(book:Book,folderPage:boolean){
    ListItem(){
      if(book.folderUri){this.folderListBook(book,folderPage)}else{this.listBook(book,folderPage)}
    }.onAreaChange((_,area)=>this.noteSortCellLayout(book,folderPage,area))
  }
  @Builder nativeShelfGridItem(book:Book,folderPage:boolean){
  GridItem() {
    if (book.folderUri) {
      this.folderGridBook(book, folderPage)
    } else {
      Column({ space: shelfGridTitleGap(this.shelfType, folderPage) }) {
        this.cover(book, folderPage, true, shelfGridCoverAspect(this.shelfType, folderPage))
        Column() { Text(book.title).id('bookTitle_' + book.id).fontSize(shelfTitleFontSize(this.shelfType)).fontColor(this.tv().text).textAlign(TextAlign.Start).lineHeight(shelfTitleLineHeight(this.shelfType, !folderPage || this.shelfType === 'classic')).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).wordBreak(WordBreak.BREAK_ALL).width('100%') }.id('bookTitleFrame_' + book.id).height(shelfTitleFrameHeight(this.shelfType, !folderPage || this.shelfType === 'classic')).width('100%').justifyContent(FlexAlign.Start)
      }.id('book_' + book.id).alignItems(HorizontalAlign.Start).onClick(() => { if (this.managing) { this.toggle(book); } else { this.open(book); } })
        .bindContextMenu(this.bookMenu(book), ResponseType.RightClick)
        .gesture(LongPressGesture({ repeat: false, duration: 500 }).onAction(() => { this.beginBookManage(book); }))
    }
  }.onAreaChange((_,area)=>this.noteSortCellLayout(book,folderPage,area))
  }
  private huaweiShelfSyncLabel(): string {
    if (!this.foreground || !this.appActive || !this.hostVisible) { return ''; }
    const en=this.shelfUiLanguage==='en'; const traditional=this.shelfUiLanguage==='zh-Hant';
    if (this.huaweiShelfSyncPhase==='syncing') { return en?'Syncing':traditional?'正在同步':'正在同步'; }
    if (this.huaweiShelfSyncPhase==='loaded') { return en?'Cloud loaded':traditional?'雲端載入已完成':'云端载入已完成'; }
    if (this.huaweiShelfSyncPhase==='complete') { return en?'Sync complete':traditional?'同步已完成':'同步已完成'; }
    return '';
  }

  @Builder shelfPage(folderPage: boolean) {
    Stack({ alignContent: Alignment.TopStart }) {
    Column() {
      if (!this.pageManaging(folderPage)) {
        Row() {
          if (folderPage) { Button({ type: ButtonType.Circle }) { AppIcon({ name: 'chevron-left', iconSize: SHELF_NAV_ICON_SIZE }) }.id('shelfBack').accessibilityText(appUiText('返回书架', this.appUiLanguage)).width(SHELF_CONTROL_SIZE).height(SHELF_CONTROL_SIZE).backgroundColor(Color.Transparent).onClick(() => this.backToShelf()) }
          if (folderPage) {
            Text(this.rootTitle).id('folderTitle').fontSize(18).fontWeight(FontWeight.Bold).fontColor(this.tv().text).maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis }).textAlign(TextAlign.Center).layoutWeight(1)
          } else {
            Text() {
              Span(shelfReadingHoursParts(this.totalReadingMs, this.shelfUiLanguage).prefix).fontSize(14).fontWeight(FontWeight.Normal)
              Span(shelfReadingHoursParts(this.totalReadingMs, this.shelfUiLanguage).amount).fontSize(20).fontWeight(FontWeight.Medium)
              Span(shelfReadingHoursParts(this.totalReadingMs, this.shelfUiLanguage).suffix).fontSize(14).fontWeight(FontWeight.Normal)
              if (this.huaweiShelfSyncLabel()) {
                Span(' · ' + this.huaweiShelfSyncLabel()).fontSize(11).fontWeight(FontWeight.Normal).fontColor(this.tv().muted)
              }
            }.id('shelfTotalReadingTime').accessibilityText(shelfReadingHours(this.totalReadingMs, this.shelfUiLanguage) + (this.huaweiShelfSyncLabel() ? '，' + this.huaweiShelfSyncLabel() : ''))
              .fontColor(this.tv().text).height(SHELF_CONTROL_SIZE).align(Alignment.Start).maxLines(2).layoutWeight(1)

          }
          if (!folderPage) {
            Button({ type: ButtonType.Circle }) { AppIcon({ name: this.pageSearching(folderPage) ? 'x' : 'search', iconSize: SHELF_NAV_ICON_SIZE }) }.id('shelfSearch').width(SHELF_CONTROL_SIZE).height(SHELF_CONTROL_SIZE).backgroundColor(Color.Transparent).accessibilityText(this.pageSearching(folderPage) ? appUiText('关闭搜索', this.appUiLanguage) : appUiText('搜索书架', this.appUiLanguage)).onClick(() => { this.changeSearch(!this.pageSearching(folderPage)); })
            Button({ type: ButtonType.Circle }) { AppIcon({ name: 'menu', iconSize: SHELF_NAV_ICON_SIZE }) }.id('shelfMenu').width(SHELF_CONTROL_SIZE).height(SHELF_CONTROL_SIZE).backgroundColor(Color.Transparent).accessibilityText(appUiText('功能菜单', this.appUiLanguage)).onTouch((event: TouchEvent) => { if (event.type === TouchType.Down) { this.prepareShelfMenuMaterial(); } }).bindMenu(this.menu, this.shelfMenuOptions(this.shelfMenuMaterialReady))
          } else {
            Button({ type: ButtonType.Circle }) { AppIcon({ name: 'menu', iconSize: SHELF_NAV_ICON_SIZE }) }.id('folderSort').width(SHELF_CONTROL_SIZE).height(SHELF_CONTROL_SIZE).backgroundColor(Color.Transparent).accessibilityText(appUiText('书籍排序', this.appUiLanguage)).onClick(() => this.requestFolderSort())
          }
        }.width('100%')
          .onTouch((event:TouchEvent)=>{if(folderPage){this.folderPullTouch(event);}})
          // Native status color snaps; do not feed this opaque header color into the search spring.
          .backgroundColor(this.shelfHeaderBackground(folderPage)).animation({ duration: 0 })
          .padding({ top: !folderPage && !this.pageSearching(false) && shelfModeShowsRecent(this.shelfType) ? SHELF_READING_HEADER_PADDING_Y : SHELF_HEADER_PADDING_Y,
          bottom: !folderPage && !this.pageSearching(false) && shelfModeShowsRecent(this.shelfType) ? SHELF_READING_HEADER_PADDING_Y : SHELF_HEADER_PADDING_Y,
          left: shelfGridGutter(this.shelfType, this.shelfPageWidth(folderPage)), right: shelfGridGutter(this.shelfType, this.shelfPageWidth(folderPage)) })
      } else {
        Row() {
          Button(appUiText('取消', this.appUiLanguage)).id('shelfBatchCancel').width(88).height(SHELF_CONTROL_SIZE).fontSize(13).fontColor(this.tv().text).backgroundColor(this.shelfPageField()).padding({ left: 0, right: 0 }).onClick(() => { this.endManage(); })
          Text(appUiText('已选 ', this.appUiLanguage) + this.selected.length + appUiText(' 本', this.appUiLanguage, this.selected.length)).id('shelfBatchCount').layoutWeight(1).fontSize(16).fontWeight(FontWeight.Bold).fontColor(this.tv().text).textAlign(TextAlign.Center).maxLines(1)
          Button(this.allVisibleSelected() ? appUiText('取消全选', this.appUiLanguage) : appUiText('全选', this.appUiLanguage)).id('shelfSelectAll').width(88).height(SHELF_CONTROL_SIZE).fontSize(13).fontColor(this.allVisibleSelected() ? this.tv().accent : this.tv().text).backgroundColor(this.allVisibleSelected() ? this.tv().accentSoft : this.shelfPageField()).padding({ left: 0, right: 0 }).onClick(() => { this.selectAllVisible(); })
        }.width('100%').padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER, top: SHELF_HEADER_PADDING_Y, bottom: SHELF_HEADER_PADDING_Y }).transition(shelfManageTransition(-1))
      }
      if (this.pageSearching(folderPage)) {
        Row() {
          TextInput({ text: this.pageQuery(), placeholder: appUiText('搜索书名或作者', this.appUiLanguage), controller: this.queryController }).id('shelfQuery').layoutWeight(1).height(SHELF_CONTROL_SIZE).fontSize(14).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.shelfPageField()).borderRadius(SHELF_INSET_RADIUS).padding({ left: 12, right: 12 }).onChange((value: string) => {
            this.query = value; if (this.searchTimer >= 0) { clearTimeout(this.searchTimer); } this.searchTimer = setTimeout(() => { this.searchTimer = -1; if (this.pageSearching(folderPage)) { this.filter(); this.refreshRootSearch(); } }, 180);
          })
        }.width('100%').padding({ left: shelfGridGutter(this.shelfType, this.shelfPageWidth(folderPage)), right: shelfGridGutter(this.shelfType, this.shelfPageWidth(folderPage)), bottom: SHELF_SECTION_GAP }).transition(shelfSearchTransition())
      }
      if (!folderPage && !this.pageManaging(false) && !this.pageSearching(false) && shelfModeShowsRecent(this.shelfType)) { this.recentShelf() }
      if (!folderPage && !this.shelfLoaded && this.shelfLoading && !this.pageBusy(false)) {
        Column({ space: 8 }) {
          LoadingProgress().width(24).height(24).color(this.tv().accent)
          Text(appUiText('正在读取书架…', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted)
        }.layoutWeight(1).width('100%').justifyContent(FlexAlign.Center)
      } else if (!folderPage && this.pageSearching(false) && this.shelfLoaded && !this.pageBusy(false) && this.rootFilteredCount === 0) {
        Column() {
          Text(appUiText('未找到匹配的书籍', this.appUiLanguage)).id('shelfSearchEmpty').fontSize(14).fontColor(this.tv().muted).textAlign(TextAlign.Center)
        }.layoutWeight(1).width('100%').justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
      } else if (this.pageCount(folderPage) === 0 && !this.pageBusy(folderPage)) {
        Column({ space: SHELF_SECTION_GAP }) {
          Blank()
          Text(folderPage ? appUiText('这个文件夹还没有书籍', this.appUiLanguage) : appUiText('一本书，一段安静时光', this.appUiLanguage)).fontSize(21).fontColor(this.tv().muted)
          Text(folderPage && this.activeRoot ? appUiText('进入文件夹时会检查新增书籍', this.appUiLanguage) : folderPage && this.activeGroup ? appUiText('返回书架，选择书籍后移入文件夹', this.appUiLanguage) : appUiText('从右上角菜单导入 TXT / EPUB\n支持同时选择书籍与文件夹', this.appUiLanguage)).fontSize(14).fontColor(this.tv().muted).textAlign(TextAlign.Center).lineHeight(25)
          Button(appUiText('导入', this.appUiLanguage)).id('emptyImport').height(SHELF_CTA_HEIGHT).constraintSize({ minWidth: SHELF_MIN_TOUCH }).fontSize(14).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).onClick(() => { if (!this.folderAnimating) { this.pick(); } }).enabled(this.ready)
          Blank()
        }.layoutWeight(1).width('100%')
          .onTouch((event:TouchEvent)=>{if(folderPage){this.folderPullTouch(event);}})
      } else if (shelfModeUsesList(this.shelfType)) {
        List({ space: SHELF_LIST_SPACE, scroller: folderPage ? this.folderListScroller : this.listScroller }) {
          if((folderPage?this.folderEagerRows:this.rootEagerRows).length){
            ForEach(folderPage?this.folderEagerRows:this.rootEagerRows,(book:Book)=>{this.nativeShelfListItem(book,folderPage)},(book:Book)=>this.shelfVisualKey(book)+':'+this.shelfType)
          }else{
            LazyForEach(folderPage ? this.folderSource : this.rootSource, (book: Book) => {this.nativeShelfListItem(book,folderPage)}, (book: Book) => this.shelfVisualKey(book) + ':' + this.shelfType)
          }
        }.id(folderPage ? 'folderShelfList' : 'rootShelfList').hitTestBehavior(folderPage && this.folderAnimating ? HitTestMode.None : HitTestMode.Default).width('100%').layoutWeight(1).padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER, bottom: 0 }).contentEndOffset(this.shelfTailInset(folderPage)).scrollBar(BarState.Off)
          .syncLoad(true).cachedCount(folderPage ? (this.folderAnimating ? 1 : 4) : 6, true).clip(true)
          .edgeEffect(EdgeEffect.Spring,{alwaysEnabled:false,effectEdge:folderPage?EffectEdge.END:(EffectEdge.START|EffectEdge.END)})
          .onTouch((event:TouchEvent)=>{if(folderPage){this.folderPullTouch(event);}})
          .onScrollFrameBegin((offset:number)=>({offsetRemain:this.folderPullScrollOffset(folderPage,offset)}))
          .onAreaChange((_,area)=>this.noteCoverViewport(folderPage,area))
          .onScrollIndex((start: number,end:number) => { if (!folderPage) { this.rememberRootScroll(start);this.warmRootFrameRange(start,end); } else {this.warmFolderCoverRange(start,end);} })
      } else {
        Grid(folderPage ? this.folderGridScroller : this.gridScroller) {
          if((folderPage?this.folderEagerRows:this.rootEagerRows).length){
            ForEach(folderPage?this.folderEagerRows:this.rootEagerRows,(book:Book)=>{this.nativeShelfGridItem(book,folderPage)},(book:Book)=>this.shelfVisualKey(book)+':'+this.shelfType)
          }else{
            LazyForEach(folderPage ? this.folderSource : this.rootSource, (book: Book) => {this.nativeShelfGridItem(book,folderPage)}, (book: Book) => this.shelfVisualKey(book) + ':' + this.shelfType)
          }
        }.id(folderPage ? 'folderShelfGrid' : 'rootShelfGrid').hitTestBehavior(folderPage && this.folderAnimating ? HitTestMode.None : HitTestMode.Default).columnsTemplate(shelfGridColumns(this.shelfType)).columnsGap(shelfGridGap(this.shelfType, this.shelfPageWidth(folderPage))).rowsGap(shelfGridRowGap(this.shelfType, this.shelfPageWidth(folderPage), !folderPage, folderPage)).syncLoad(true).cachedCount(folderPage ? (this.folderAnimating ? 1 : 2) : 4, true).layoutWeight(1).padding({ left: shelfGridGutter(this.shelfType, this.shelfPageWidth(folderPage)), right: shelfGridGutter(this.shelfType, this.shelfPageWidth(folderPage)), bottom: this.shelfTailInset(folderPage) }).width('100%')
          .clipContent(ContentClipMode.BOUNDARY)
          .clip(true)
          .onTouch((event:TouchEvent)=>{if(folderPage){this.folderPullTouch(event);}})
          .onScrollFrameBegin((offset:number)=>({offsetRemain:this.folderPullScrollOffset(folderPage,offset)}))
          .onAreaChange((_,area)=>this.noteCoverViewport(folderPage,area))
          .onScrollIndex((start: number,end:number) => { if (!folderPage) { this.rememberRootScroll(start);this.warmRootFrameRange(start,end); } else {this.warmFolderCoverRange(start,end);} })
      }
      if (this.pageManaging(folderPage) && this.showsFolderActions()) {
        Row({ space: SHELF_CHIP_GAP }) {
          Text(appUiText('文件夹操作', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).layoutWeight(1)
          Button(appUiText('重命名', this.appUiLanguage)).id('folderRename').height(SHELF_BATCH_ACTION_HEIGHT).constraintSize({ minWidth: SHELF_MIN_TOUCH }).fontSize(14).fontColor(this.tv().text).backgroundColor(this.shelfPageField()).enabled(canRenameFolderSelection(this.selected.length, this.selectedFolderBooks().length) && !this.busy && !this.renameBusy).onClick(() => this.openRename())
          Button(appUiText('删除', this.appUiLanguage)).id('folderDelete').height(SHELF_BATCH_ACTION_HEIGHT).constraintSize({ minWidth: SHELF_MIN_TOUCH }).fontSize(14).fontColor(this.tv().text).backgroundColor(this.shelfPageField()).enabled(!this.busy).onClick(() => { this.removeFolders(this.selectedFolderBooks()); })
        }.id('folderSelectionBar').width('100%').padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER, top: 8, bottom: 12 + this.shelfBottomInset() }).transition(shelfManageTransition(1))
      }
      if (this.pageManaging(folderPage) && this.selected.length > 0 && !this.showsFolderActions()) {
        Row({ space: SHELF_CHIP_GAP }) {
          Button(appUiText('分享', this.appUiLanguage)).id('shelfBatchShare').layoutWeight(1).height(SHELF_BATCH_ACTION_HEIGHT).fontSize(14).fontColor(this.tv().text).backgroundColor(this.shelfPageField()).enabled(!this.busy && !this.shareBusy).onClick(() => { this.shareSelected(); })
          Button(appUiText('移动', this.appUiLanguage)).id('shelfBatchGroup').layoutWeight(1).height(SHELF_BATCH_ACTION_HEIGHT).fontSize(14).fontColor(this.tv().text).backgroundColor(this.shelfPageField()).enabled(!this.busy && !this.groupBusy).accessibilityText(appUiText('移动到文件夹', this.appUiLanguage)).onClick(() => { this.openGroupSheet(); })
          Button(appUiText('导出', this.appUiLanguage)).id('shelfBatchExport').layoutWeight(1).height(SHELF_BATCH_ACTION_HEIGHT).fontSize(14).fontColor(this.tv().text).backgroundColor(this.shelfPageField()).enabled(!this.busy && !this.exportBusy).onClick(() => { this.openExportSheet(); })
          Button(appUiText('删除', this.appUiLanguage)).id('shelfBatchDelete').layoutWeight(1).height(SHELF_BATCH_ACTION_HEIGHT).fontSize(14).fontColor(this.tv().text).backgroundColor(this.shelfPageField()).enabled(!this.busy && !this.deleteBusy).onClick(() => { this.openDeleteSheet(); })
        }.id('shelfBatchBar').width('100%').padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER, top: 8, bottom: 12 + this.shelfBottomInset() }).transition(shelfManageTransition(1))
      }
    }.width('100%').height('100%').backgroundColor(folderPage ? this.folderSurface() : this.tv().bg)
    if (this.pageImportActive(folderPage) || this.pageStatus(folderPage)) {
      Column() { this.shelfStatus(folderPage) }
        .id('shelfImportFloating').width('100%').padding({ left: shelfGridGutter(this.shelfType, this.shelfPageWidth(folderPage)), right: shelfGridGutter(this.shelfType, this.shelfPageWidth(folderPage)) })
        .position({ x: 0, y: this.shelfImportOverlayTop(folderPage) }).hitTestBehavior(HitTestMode.Transparent)
        .transition(shelfRevealTransition(-1))
    }
    }.width('100%').height('100%')
  }
  @Builder folderOverlay() {
    Stack({ alignContent: Alignment.TopStart }) {
      Row().id('folderOverlayScrim').width('100%').height('100%')
        .background(this.folderOverlayScrimColor(), { ignoresLayoutSafeAreaEdges: this.shelfHasTopInset() ? [] : [LayoutSafeAreaEdge.TOP] })
        .opacity(this.folderFrameOpacity).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
      if (!this.folderAnimating && !this.groupSheet && !this.nativeShelfSheetVisible() && !this.folderSortOverlayOpen && this.folderFrameY > 0) {
        Row().id('folderDismissTop').width('100%').height(this.folderFrameY)
          .position({ x: 0, y: 0 }).backgroundColor(Color.Transparent).accessibilityText(appUiText('关闭文件夹', this.appUiLanguage))
          .hitTestBehavior(HitTestMode.Default).onClick(() => this.backToShelf())
      }
      Stack({ alignContent: Alignment.TopStart }) {
        // Fixed target content is clipped by the expanding shell. It is
        // never laid out at the source-cover size or scaled with the shell.
        // TOP_LEFT render fit preserves that clipping during native size
        // animation; the moving origin uses a translation rather than layout.
        Column() { this.shelfPage(true) }
          .id('folderOverlayContent')
          .width(this.folderContentWidth > 0 ? this.folderContentWidth : '100%')
          .height(this.folderContentHeight > 0 ? this.folderContentHeight : '100%')
          .position({ x: 0, y: 0 }).opacity(this.folderContentOpacity)
          .hitTestBehavior(this.groupSheet || this.folderSortOverlayOpen || (this.folderAnimating && this.folderContentOpacity <= 0) ? HitTestMode.None : HitTestMode.Default)
          .accessibilityLevel(this.folderAnimating || this.groupSheet || this.folderSortOverlayOpen ? 'no-hide-descendants' : 'auto')
      }.id('folderOverlayFrame').width(this.folderFrameWidth > 0 ? this.folderFrameWidth : '100%')
        .height(this.folderFrameHeight > 0 ? this.folderFrameHeight : '100%')
        .backgroundColor(this.folderSurface()).borderRadius({ topLeft: this.folderFrameRadius, topRight: this.folderFrameRadius,
          bottomLeft: this.folderFrameY + this.folderFrameHeight >= this.shelfHeight - 1 ? 0 : this.folderFrameRadius,
          bottomRight: this.folderFrameY + this.folderFrameHeight >= this.shelfHeight - 1 ? 0 : this.folderFrameRadius }).clip(true)
        .renderFit(RenderFit.TOP_LEFT)
        .position({ x: 0, y: 0 }).translate({ x: this.folderFrameX, y: this.folderFrameY + this.folderPullOffset }).opacity(this.folderFrameOpacity)

    }.id('folderOverlayLayer').width('100%').height('100%').hitTestBehavior(HitTestMode.Default)
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      // Real layout in the physical status band participates in Router motion.
      // Keep the former shelf/folder coordinate space inside measured top padding.
      if (this.shelfHasTopInset()) {
        Row().id('rootShelfTopBand').width('100%').height(this.shelfTopInset())
          .backgroundColor(this.shelfStatusTop()).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
        if (this.showingFolder()) {
          Row().id('rootShelfFolderTopScrim').width('100%').height(this.shelfTopInset())
            .backgroundColor(this.folderOverlayScrimColor()).opacity(this.folderFrameOpacity).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
        }
        if (this.shelfSheetMaskVisible()) {
          Row().id('rootShelfSheetTopScrim').width('100%').height(this.shelfTopInset())
            .backgroundColor(this.tv().scrim)
            .transition(TransitionEffect.OPACITY.animation({ duration: SHELF_FOLDER_SORT_MS, curve: Curve.FastOutSlowIn }))
            .hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
        }
      }
      Stack({ alignContent: Alignment.TopStart }) {
    Stack({ alignContent: Alignment.BottomEnd }) {
      Stack() {
        Stack({ alignContent: Alignment.BottomEnd }) {
          this.shelfPage(false)
          if (this.rootDockVisible()) { this.readingDock() }
        }.id('rootShelfSafeContent').width('100%').height('100%')
          .backgroundColor(this.shelfBottomBackdrop())
      }.id('rootShelfLayer').width('100%').height('100%')
        .background(this.shelfStatusTop(), { ignoresLayoutSafeAreaEdges: this.shelfHasTopInset() ? [] : [LayoutSafeAreaEdge.TOP] })
        .hitTestBehavior(this.showingFolder() || this.folderAnimating || this.groupSheet ? HitTestMode.None : HitTestMode.Default)
        .accessibilityLevel(this.showingFolder() || this.folderAnimating || this.groupSheet ? 'no-hide-descendants' : 'auto')
      if (this.showingFolder()) { this.folderOverlay() }
      if (this.groupSheet && !this.groupCreateSheet) { this.groupPickerPage() }
      // Embedded native sheets cannot mask the status bar. Both manual folder
      // sorting and native sheets share one animated TOP + content paint.
      // Native sheet modality still owns hit testing (including outside taps).
      if (this.shelfSheetMaskVisible()) {
        Row().id(this.folderSortOverlayOpen ? 'folderSortOverlayScrim' : 'shelfNativeSheetScrim').width('100%').height(this.shelfSheetScrimHeight()).position({x:0,y:0})
          .background(this.tv().scrim, { ignoresLayoutSafeAreaEdges: this.shelfHasTopInset() ? [] : [LayoutSafeAreaEdge.TOP] })
          .transition(TransitionEffect.OPACITY.animation({ duration: SHELF_FOLDER_SORT_MS, curve: Curve.FastOutSlowIn }))
          .hitTestBehavior(this.folderSortOverlayOpen ? HitTestMode.Default : HitTestMode.None)
          .accessibilityLevel(this.folderSortOverlayOpen ? 'auto' : 'no').accessibilityText('\u5173\u95ed\u6392\u5e8f')
          .onClick(() => this.closeFolderSortOverlay())
      }
      // Native sheet extends its own surface over the measured gesture
      // strip only while showing. On exit this paint and the full-height
      // shared scrim fade in the same transaction and with the same easing.
      // No permanent band clips root/folder scrolling.
      if (this.shelfBottomPaintVisible() && this.shelfBottomInset() > 0) {
        Row().id('shelfNativeSheetBottom').width('100%').height(this.shelfBottomInset())
          .backgroundColor(this.shelfPanelSurface()).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
          .transition(TransitionEffect.OPACITY.animation({ duration: SHELF_FOLDER_SORT_MS, curve: Curve.FastOutSlowIn }))
      }
      if (this.folderSortOverlayOpen) {
        Column() { this.sortPanel() }
          .id('folderSortOverlayPanel').width('100%').height(this.folderSortPanelHeight())
          .padding({ bottom: this.shelfBottomInset() }).backgroundColor(this.shelfPanelSurface()).borderRadius({ topLeft: 24, topRight: 24, bottomLeft: 0, bottomRight: 0 }).clip(true)
          .transition(folderSortPanelTransition(this.folderSortPanelTravel()))
      }
      // Stable hosts remain mounted across both pages and the group picker.
      Row().id('randomScopeSheetHost').width(0).height(0).hitTestBehavior(HitTestMode.None)
        .bindSheet($$this.randomScopeSheet, this.randomScopePanel(), { height: '68%', showClose: false, maskColor: Color.Transparent, backgroundColor: this.shelfPanelSurface(), mode: SheetMode.EMBEDDED, onWillAppear: (): void => this.nativeDockedSheetShown('randomScope'), onWillDisappear: (): void => this.nativeDockedSheetClosing('randomScope'), onWillDismiss: (action: DismissSheetAction): void => { if (!this.randomScopeSaving) { this.randomScopeSheet = false; action.dismiss(); } }, onDisappear: (): void => this.nativeDockedSheetHidden('randomScope') })
      Row().id('shelfSortSheetHost').width(0).height(0).hitTestBehavior(HitTestMode.None)
        .bindSheet($$this.sortSheet, this.sortPanel(), { height: SHELF_SORT_SHEET_HEIGHT, showClose: false, maskColor: Color.Transparent, backgroundColor: this.shelfPanelSurface(), mode: SheetMode.EMBEDDED, onWillAppear: (): void => this.sortSheetAppearing(), onWillDisappear: (): void => this.sortSheetWillDisappear(), onDisappear: (): void => this.sortSheetDisappeared() })
      Row().width(0).height(0).hitTestBehavior(HitTestMode.None)
        .bindSheet($$this.renameSheet, this.renamePanel(), { height: SHELF_RENAME_SHEET_HEIGHT, showClose: false, keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_SCROLL, maskColor: Color.Transparent, backgroundColor: this.shelfPanelSurface(), mode: SheetMode.EMBEDDED, onWillAppear: (): void => this.nativeDockedSheetShown('rename'), onWillDisappear: (): void => this.nativeDockedSheetClosing('rename'), onWillDismiss: (action: DismissSheetAction): void => { if (!this.renameBusy) { this.closeRename(); action.dismiss(); } }, onDisappear: (): void => this.nativeDockedSheetHidden('rename') })
      Row().width(0).height(0).hitTestBehavior(HitTestMode.None)
        .bindSheet($$this.deleteSheet, this.deletePanel(), { height: 360, showClose: false, maskColor: Color.Transparent, backgroundColor: this.shelfPanelSurface(), mode: SheetMode.EMBEDDED, onWillAppear: (): void => this.nativeDockedSheetShown('delete'), onWillDisappear: (): void => this.nativeDockedSheetClosing('delete'), onWillDismiss: (action: DismissSheetAction): void => { if (!this.deleteBusy) { this.closeDeleteSheet(); action.dismiss(); } }, onDisappear: (): void => this.nativeDockedSheetHidden('delete') })
      Row().width(0).height(0).hitTestBehavior(HitTestMode.None)
        .bindSheet($$this.exportSheet, this.exportPanel(), { height: SHELF_EXPORT_SHEET_HEIGHT, showClose: false, maskColor: Color.Transparent, backgroundColor: this.shelfPanelSurface(), mode: SheetMode.EMBEDDED, onWillAppear: (): void => this.nativeDockedSheetShown('export'), onWillDisappear: (): void => this.nativeDockedSheetClosing('export'), onWillDismiss: (action: DismissSheetAction): void => { if (!this.exportBusy && !this.exportPickerOpen) { this.closeExportSheet(); action.dismiss(); } }, onDisappear: (): void => this.nativeDockedSheetHidden('export') })
      Row().width(0).height(0).hitTestBehavior(HitTestMode.None)
        .bindSheet($$this.dissolveSheet, this.dissolvePanel(), { height: SheetSize.FIT_CONTENT, showClose: false, maskColor: Color.Transparent, backgroundColor: this.shelfPanelSurface(), mode: SheetMode.EMBEDDED, onWillAppear: (): void => this.nativeDockedSheetShown('dissolve'), onWillDisappear: (): void => this.nativeDockedSheetClosing('dissolve'), onWillDismiss: (action: DismissSheetAction): void => { if (!this.dissolveBusy) { this.closeDissolveSheet(); action.dismiss(); } }, onDisappear: (): void => { this.nativeDockedSheetHidden('dissolve'); if (!this.dissolveSheet && !this.dissolveBusy && !this.realFolderDeleteDialogOpen) { this.closeDissolveSheet(); } } })
      // The new-folder name sheet is reached from the full-page group picker overlay, so its host
      // must live outside the picker/ordinary-content switch above.
      Row().width(0).height(0).hitTestBehavior(HitTestMode.None)
        .bindSheet($$this.groupCreateSheet, this.groupCreatePanel(), { height: SHELF_CREATE_SHEET_HEIGHT, showClose: false, keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_SCROLL, maskColor: Color.Transparent, backgroundColor: this.shelfPanelSurface(), mode: SheetMode.EMBEDDED, onWillAppear: (): void => this.nativeDockedSheetShown('groupCreate'), onWillDisappear: (): void => this.nativeDockedSheetClosing('groupCreate'), onWillDismiss: (action: DismissSheetAction): void => { if (!this.groupBusy) { this.backToGroupPicker(); action.dismiss(); } }, onDisappear: (): void => this.nativeDockedSheetHidden('groupCreate') })
      Row().width(0).height(0).hitTestBehavior(HitTestMode.None)
        .bindSheet($$this.importSheet, this.importPanel(), { height: SheetSize.FIT_CONTENT, showClose: false, maskColor: Color.Transparent, backgroundColor: this.shelfPanelSurface(), mode: SheetMode.EMBEDDED, onWillAppear: (): void => this.nativeDockedSheetShown('import'), onWillDisappear: (): void => this.nativeDockedSheetClosing('import'), onWillDismiss: (action: DismissSheetAction): void => { this.cancelImportSelection(); action.dismiss(); }, onDisappear: (): void => this.nativeDockedSheetHidden('import') })
    }.width('100%').height('100%').backgroundColor(this.tv().bg).clip(false)
      .onAreaChange((_, area) => {
        const width = Number(area.width); const height = Number(area.height); const position = area.globalPosition;
        if (width > 0 && Math.abs(width - this.shelfWidth) > 1) { this.shelfWidth = width; }
        // A sub-vp change can span several physical pixels on a dense phone.
        // Keep the paint anchor exact instead of leaving a stale one-vp seam.
        if (height > 0 && Math.abs(height - this.shelfHeight) > 0.001) { this.shelfHeight = height; }
        if (position && width > 0 && height > 0) {
          this.rootViewport = { x: Number(position.x), y: Number(position.y), width: width, height: height };
          if (this.showingFolder() && !this.folderAnimating) { this.applyFolderTarget(this.rootViewport); }
        }
      })
      }.id('rootShelfRouteSafeFrame').width('100%').height('100%').padding({ top: this.shelfTopInset() }).clip(false)
    }.id('rootShelfFullWindow').width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.shelfNavigationInset >= 0 ? LayoutPolicy.matchParent : '100%')).backgroundColor(this.tv().bg).clip(false)
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.shelfNavigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], WindowStyle.fullWindowLayout() ? [] : (this.shelfHasTopInset() ? [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] : this.shelfNavigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : []))
      .background(this.shelfBottomBackdrop(), { ignoresLayoutSafeAreaEdges: this.shelfNavigationInset >= 0 ? [] : [LayoutSafeAreaEdge.BOTTOM] })
  }
}

@Entry
@Component
struct Index {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @State private pageVisible:boolean=false;
  @StorageProp('readingAppActive') @Watch('invalidateReadingRouteOnBackground') private appActive:boolean=true;
  @State private ownerId:number=0;
  @State private shelfReaderAnchor:string='';
  @State private shelfRefreshHeld:boolean=false;
  @State private shelfReadingReturnEligible:boolean=false;
  private readingRouteChain:boolean=false;
  private shelfReturnId:number=-1;
  private nextId:number=0;
  private stack:NavPathStack=new NavPathStack();
  private rootBack:(()=>boolean)|undefined=undefined;
  private topBack:(()=>void)|undefined=undefined;
  private route:AppRoutePort={
    active:():boolean=>this.isOwner(0),
    push:(name:AppRouteName,params?:AppRouteParams):Promise<void>=>this.boundRoute.push(name,params),
    back:():void=>this.boundRoute.back(), backToIndex:():void=>{},
    setBackHandler:(handler:(()=>boolean)|undefined):void=>{this.rootBack=handler;this.boundRoute.setBackHandler(handler);}
  };
  private boundRoute:AppRoutePort=new BoundAppRoute({
    active:():boolean=>this.isOwner(0),
    push:(name:AppRouteName,params:AppRouteParams):Promise<void>=>this.push(0,name,params),
    pop:():void=>{},popToIndex:():void=>{}
  });
  private topId():number {
    const size=this.stack.size();
    if(size===0)return 0;
    const entry=this.stack.getParamByIndex(size-1) as CentralRouteEntry|undefined;
    return entry?.id||-1;
  }
  private isOwner(id:number):boolean{return this.pageVisible&&this.appActive&&this.ownerId===id&&this.topId()===id;}
  private nativeRoute(name:AppRouteName):boolean{return name==='Reader'||name==='Player'||name==='ReadingRecords'||name==='Listening'||name==='Settings';}
  private async push(id:number,name:AppRouteName,params:AppRouteParams):Promise<void>{
    if(!this.isOwner(id))throw new Error('Route inactive');
    const reading=name==='Reader'||name==='Player';
    if(id===0){this.readingRouteChain=reading;this.shelfReadingReturnEligible=false;}else if(!reading){this.readingRouteChain=false;}
    if(!this.nativeRoute(name)){
      // Explicit bridge only for still-unconverted outer pages.
      await this.getUIContext().getRouter().pushUrl({url:'pages/'+name,params:params});return;
    }
    const shelfListening=id===0&&name==='Player'&&params.fromShelfListening===true;
    const reader=shelfListening?new CentralRouteEntry():undefined;
    if(reader){
      reader.id=++this.nextId;reader.name='Reader';reader.deferredShelfReader=true;
      this.shelfReaderAnchor='';
    }
    const entry=new CentralRouteEntry();entry.id=++this.nextId;entry.name=name;entry.params=params;
    const oldBack=this.topBack;this.ownerId=-1;this.topBack=undefined;
    try{
      // Stage both paths before the next Navigation layout. The Reader body
      // remains dormant until Player supplies its validated source anchor.
      if(reader){this.stack.pushPath({name:'Reader',param:reader},false);}
      await this.stack.pushDestination({name:name,param:entry});
    }
    catch(_){
      if(reader&&this.topId()===reader.id){this.stack.pop(false);}
      if(this.topId()===id){this.ownerId=id;this.topBack=oldBack;}
      throw new Error('Navigation unavailable');
    }
  }
  private activate(id:number,back:()=>void):void{if(this.topId()===id){this.ownerId=id;this.topBack=back;}}
  private hidden(id:number):void{
    if(this.ownerId===id){this.ownerId=-1;this.topBack=undefined;}
    if(this.stack.size()===0){this.ownerId=0;this.topBack=undefined;}
  }
  private pop(id:number):void{if(!this.isOwner(id)||id===0)return;if(this.stack.size()===1){this.shelfReturnId=id;this.shelfRefreshHeld=true;this.shelfReadingReturnEligible=this.readingRouteChain;}this.ownerId=-1;this.topBack=undefined;this.stack.pop();if(this.stack.size()===0)this.ownerId=0;}
  private backToIndex(id:number):void{if(!this.isOwner(id)||id===0)return;this.shelfReturnId=id;this.shelfRefreshHeld=true;this.shelfReadingReturnEligible=this.readingRouteChain;this.ownerId=-1;this.topBack=undefined;this.stack.clear();if(this.stack.size()===0)this.ownerId=0;}
  private settled(id:number):void{if(id===this.shelfReturnId){this.shelfReturnId=-1;this.shelfRefreshHeld=false;}}
  private returnToShelfReader(id:number, raw:string):boolean {
    if(!this.isOwner(id)||this.stack.size()!==2){return false;}
    const player=this.stack.getParamByIndex(1) as CentralRouteEntry|undefined;
    const reader=this.stack.getParamByIndex(0) as CentralRouteEntry|undefined;
    const anchor=parseReaderSpeechAnchor(raw);
    if(player?.name!=='Player'||!player.params.fromShelfListening||reader?.name!=='Reader'||!reader.deferredShelfReader||
      !anchor||Library.current?.id!==anchor.bookId){return false;}
    this.shelfReaderAnchor=raw;
    this.pop(id);
    return true;
  }
  onPageShow():void{this.pageVisible=true;if(this.stack.size()===0)this.ownerId=0;}
  private invalidateReadingRouteOnBackground():void{if(!this.appActive){this.readingRouteChain=false;this.shelfReadingReturnEligible=false;}}
  onPageHide():void{this.pageVisible=false;this.readingRouteChain=false;this.shelfReadingReturnEligible=false;}
  aboutToDisappear():void{this.pageVisible=false;this.route.setBackHandler(undefined);this.topBack=undefined;}
  onBackPress():boolean{
    if(this.stack.size()>0){if(this.topBack)this.topBack();return true;}
    return this.rootBack?this.rootBack():false;
  }
  @Builder centralDestination(name:string,param:Object){
    CentralDestination({name:name,entry:param as CentralRouteEntry,hostVisible:this.pageVisible&&this.appActive,ownerId:this.ownerId,
      shelfReaderAnchor:this.shelfReaderAnchor,
      onOpen:(id:number,name:AppRouteName,params:AppRouteParams):Promise<void>=>this.push(id,name,params),
      onPop:(id:number):void=>this.pop(id),onIndex:(id:number):void=>this.backToIndex(id),
      onReaderReturn:(id:number,anchor:string):boolean=>this.returnToShelfReader(id,anchor),
      onActivate:(id:number,back:()=>void):void=>this.activate(id,back),onHide:(id:number):void=>this.hidden(id),onSettled:(id:number):void=>this.settled(id),
      isOwner:(id:number):boolean=>this.isOwner(id)})
  }
  build(){
    Navigation(this.stack){IndexBody({route:this.route,shelfRefreshHeld:this.shelfRefreshHeld,hostVisible:this.pageVisible&&this.appActive&&this.ownerId===0,shelfReadingReturnEligible:this.shelfReadingReturnEligible,params:{}})}
      .mode(NavigationMode.Stack).hideTitleBar(true).navDestination(this.centralDestination).width('100%').height('100%')
  }
}

import { AppRouteName, AppRouteParams, AppRoutePort, BoundAppRoute, unboundAppRoute } from '../navigation/AppRoutePort';
import { ReplacementRulesBackGate } from './ReplacementRules';
import { SettingsIslandDestination } from '../components/SettingsIslandDestination';
import { SettingsIslandParams, settingsIslandParams, knownSettingsIslandRoute } from '../model/SettingsIslandRoute';
import { common } from '@kit.AbilityKit';
import { pasteboard } from '@kit.BasicServicesKit';
import { picker, fileIo as fs } from '@kit.CoreFileKit';
import { webview } from '@kit.ArkWeb';
import { image } from '@kit.ImageKit';
import { util } from '@kit.ArkTS';
import { Library } from '../service/Library';
import { BOOKMARK_PAGE_SENTENCE_KEY } from '../model/BookmarkPreview';
import { AppAppearance } from '../service/AppAppearance';
import { HuaweiAccount, HuaweiAccountStatus } from '../service/HuaweiAccount';
import { OrphanReadingHistoryCleanup } from '../service/OrphanReadingHistoryCleanup';
import { HuaweiCloudProgressStatus } from '../service/HuaweiCloudProgress';
import { HuaweiAccountReadingSync } from '../service/HuaweiAccountReadingSync';
import { Plugins } from '../service/Plugins';
import { Speech } from '../service/Speech';
import { voiceCatalogDeadline, parseVoiceCatalogSummary, chooseVoiceCatalogSummary, countCatalogVoices, VOICE_CATALOG_EXTRAS_MS, VOICE_CATALOG_SUMMARY_MS } from '../model/VoiceCatalogLoad';
import { CustomVoiceImport } from '../service/CustomVoiceImport';
import { PendingVoiceCatalog, PendingVoiceRow } from '../service/PendingVoiceCatalog';
import { PendingVoiceCatalogStore } from '../service/PendingVoiceCatalogStore';
import { VoiceImportKind, VoiceImportFileOutcome, VOICE_IMPORT_BATCH_LIMIT, runVoiceImportBatch, voiceImportProgress, voiceImportSummary } from '../model/VoiceImportBatch';
import { RemoteSpeechScopeCatalog, RemoteSpeechScopeSnapshot } from '../service/RemoteSpeechScopeCatalog';
import { LocalVoices } from '../service/LocalVoices';
import { AnalysisClient } from '../service/AnalysisClient';
import { WindowStyle } from '../service/WindowStyle';
import { AppIcon } from '../components/AppIcon';
import { PageHeader } from '../components/PageHeader';
import { CENTERED_SELECT_MENU_WIDTH, CENTERED_SELECT_LABEL_WIDTH } from '../components/CenteredSelectOption';
import { READER_FLOATING_SHEET_SIDE } from '../model/ReaderPanelLayout';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';
import { PluginRecord, LoginRequest, PluginAction } from '../model/Listening';
import { ShelfModeInfo, normalizeShelfMode, shelfModeLabel, shelfModeInfo } from '../service/ShelfModes';
import { SHELF_MODE_PREVIEW_HEIGHT, ShelfPreviewShape, ShelfModePreviewLayout, shelfModePreviewLayout } from '../service/ShelfModePreview';
import { PAGE_MOTIONS, PageMotionInfo, normalizePageMotion, pageMotionLabel } from '../model/PageTurn';
import { SCREEN_TIMEOUT_DEFAULT, SCREEN_TIMEOUT_VALUES, normalizeScreenTimeout } from '../model/ScreenTimeout';
import { i18n } from '@kit.LocalizationKit';
import {
  APP_LANGUAGE_PREFERENCE_KEY,
  APP_LANGUAGE_OPTIONS,
  AppLanguageOption,
  DEFAULT_APP_LANGUAGE,
  appLanguageOptionDescription,
  appLanguageOptionPreview,
  appLanguageOptionLabel,
  appLanguageSummary,
  appPreferredLanguageCode,
  localizeText,
  normalizeAppLanguage,
  resolveUiLanguage
} from '../service/AppLanguage';
const SETTINGS_CARD_MAX_WIDTH: number = 480;
class SettingsParams { section: string = ''; }
let lastSettingsNativeLanguage: string = '';
// Process-local display-only copy of the last successful basic preference read.
// No credentials, account status, plugin/voice/model data or remote settings.
class SettingsDisplaySnapshot {
  appLanguage: string = DEFAULT_APP_LANGUAGE;
  systemLanguage: string = 'zh-Hans';
  uiLanguage: string = 'zh-Hans';
  shelf: string = 'classic';
  mix: boolean = false;
  shelfRandomReadingVisible: boolean = true;
  shelfRecentReadingVisible: boolean = true;
  volumePages: boolean = false;
  bookmarkPageSentence: boolean = true;
  screenTimeout: number = SCREEN_TIMEOUT_DEFAULT;
}
let settingsDisplaySnapshot: SettingsDisplaySnapshot | undefined = undefined;
@Component
export struct SettingsContent {
  @Prop @Watch('activeChanged') active: boolean = false;
  @Prop @Watch('onSettingsNavigationShown') navigationShown: boolean = true;
  private settingsReadStarted: boolean = false;
  @Prop params: SettingsIslandParams = new SettingsIslandParams();
  backGate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onExit: () => void = (): void => {};
  onCommitExit: () => void = (): void => {};
  onOpen: (name: string, params: SettingsIslandParams) => void = (_: string, __: SettingsIslandParams): void => {};
  @State section: string = '';
  @State shelf: string = 'classic';
  @State shelfDraft: string = 'classic';
  @State shelfPreviewWidth: number = 120;
  @State appLanguage: string = DEFAULT_APP_LANGUAGE;
  @State systemLanguage: string = 'zh-Hans';
  @State uiLanguage: string = 'zh-Hans';
  @State languageDraft: string = DEFAULT_APP_LANGUAGE;
  @State languageSaving: boolean = false;
  @State appearanceSaving: boolean = false;
  @State huaweiAccountStatus: HuaweiAccountStatus = HuaweiAccount.status();
  @State huaweiAvatarFailedUri: string = '';
  @State huaweiAvatar: image.PixelMap | undefined = undefined;
  private huaweiAvatarUri: string = '';
  private huaweiAvatarGeneration: number = -1;
  @State huaweiAccountBusy: boolean = false;
  @State orphanHistoryClearing: boolean = false;
  private huaweiAccountRestoring: boolean = false;
  private profileLoginRouteIntent: number = 0;
  private profileLoginPendingGeneration: number = -1;
  private profileLoginPendingIntent: number = -1;
  private profileLoginRunning: boolean = false;
  private huaweiRestoreGeneration: number = 0;
  @StorageProp('readingAppActive') @Watch('onAccountAppActive') accountAppActive: boolean = true;
  @StorageProp('huaweiAccountDisplayRevision') @Watch('onHuaweiAccountDisplay') huaweiDisplayRevision: number = 0;
  private huaweiAvatarRevision: number = 0;
  @State huaweiSyncStatus: HuaweiCloudProgressStatus = new HuaweiCloudProgressStatus();
  @State huaweiSyncSwitch: boolean = false;
  @State huaweiSyncBusy: boolean = false;
  @State shelfSaving: boolean = false;
  @State mixSaving: boolean = false;
  @State shelfReadingVisibilitySaving: boolean = false;
  @State volumePagesSaving: boolean = false;
  @State screenTimeoutSaving: boolean = false;
  @State mix: boolean = false;
  @State shelfRandomReadingVisible: boolean = true;
  @State shelfRecentReadingVisible: boolean = true;
  @State pageMotion: string = 'none';
  @State pageMotionSaving: boolean = false;
  @State volumePages: boolean = false;
  @State bookmarkPageSentence: boolean = true;
  @State bookmarkPageSentenceSaving: boolean = false;
  @State hideReadingStatusBar: boolean = true;
  @State hideReadingStatusBarSaving: boolean = false;
  @State screenTimeout: number = SCREEN_TIMEOUT_DEFAULT;
  @State voiceCount: number = -1;
  @StorageProp('yuetingDisplayedVoiceCatalogSummary') displayedVoiceCatalogSummary: string = '';
  @StorageProp('yuetingVoiceCatalogSummary') backgroundVoiceCatalogSummary: string = '';
  @State voiceCatalogPending: boolean = false;
  @State voiceCatalogPartial: boolean = false;
  private voiceSummaryTimer: number = -1;
  private voiceSummaryGeneration: number = 0;
  @State loading: boolean = false;
  @State loadError: string = '';
  @State ready: boolean = false;
  @State preferencesPending: boolean = true;
  private loadGeneration: number = 0;
  @State plugins: PluginRecord[] = [];
  @State pendingVoiceCatalogs: PendingVoiceCatalog[] = [];
  @State pendingVoiceExpanded: string = '';
  @State analysisModel: string = '配置角色分析接口';
  @State status: string = '';
  @State statusError: boolean = false;
  @State busy: boolean = false;
  @State privacyRevokeSaving: boolean = false;
  @State remoteNetworkEnabled: boolean = false;
  @State remoteNetworkReady: boolean = false;
  @State remoteNetworkReadFinished: boolean = false;
  @State remoteNetworkSaveError: boolean = false;
  @State remoteNetworkDisableRetry: boolean = false;
  @State remoteNetworkControlEpoch: number = 0;
  @State remoteNetworkScopesChecked: boolean = false;
  private remoteNetworkIdentity: string = '';
  private remoteNetworkReadGeneration: number = 0;
  @State login: LoginRequest = new LoginRequest();
  @State loginUrl: string = '';
  @State @Watch('onAppearanceThemeChanged') loginVisible: boolean = false;
  @State loginClosing: boolean = false;
  @StorageLink('pluginLoginRequest') @Watch('loginChanged') loginRequest: string = '';
  @StorageLink('pluginLoginError') loginError: string = '';
  @StorageProp('appUiAppearanceMode') appearanceMode: string = 'system';
  @StorageProp('appUiResolvedThemeKey') @Watch('onAppearanceThemeChanged') themeKey: string = APP_UI_THEME_KEY;
  private pageActive: boolean = false;
  @State navigationInset: number = -1;
  private updateNavigationInset(): void { const inset = WindowStyle.cachedStatusBottomInset(); if (inset >= 0) { this.navigationInset = this.getUIContext().px2vp(inset); } }
  private controller: webview.WebviewController | undefined = undefined;
  private pluginActionActive: boolean = false;
  private disposed: boolean = false;
  private communityLinkOpening: boolean = false;
  private communityLinkGeneration: number = 0;
  private scroller: Scroller = new Scroller();
  aboutToAppear(): void {
    this.updateNavigationInset();
    this.section = this.params.section || '';
    this.backGate.handle = (): boolean => this.consumeBack();
    this.seedSettingsDisplay();
    this.seedHuaweiAccountDisplay();
    this.activeChanged();
  }
  /** Cache-only initial render, before the first native pageShow/transition. */
  private seedHuaweiAccountDisplay(): void {
    if (!this.accountAppActive || (this.section !== '' && this.section !== 'account')) { return; }
    this.huaweiAccountStatus = HuaweiAccount.status();
    const generation = HuaweiAccount.sessionGeneration(); const uri = this.huaweiAccountStatus.avatarUri;
    const cached = HuaweiAccount.cachedAvatar(uri, generation) || HuaweiAccount.cachedDisplayAvatar(generation);
    if (cached) { this.huaweiAvatarUri = uri; this.huaweiAvatarGeneration = generation; this.huaweiAvatar = cached; }
  }
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  private pageBacking():string{const t=this.tv();return this.loginVisible?t.surface:t.bg;}
  private onAppearanceThemeChanged(): void {
    if (!this.pageActive || this.disposed) { return; }
    const t = this.tv();
    WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, this.pageBacking());
  }
  private activeChanged(): void {
    if (this.active) { this.showSettingsPage(); }
    else if (this.pageActive) { this.hideSettingsPage(); }
  }
  private hideSettingsPage(): void {
    this.communityLinkGeneration++;
    // Native horizontal OUT can still render this page after onPageHide.
    // Keep its authenticated avatar; EntryAbility background/logout owns release.
    this.pageActive = false; this.settingsReadStarted = false;
    this.loadGeneration++; this.cancelVoiceSummary();
    if (this.loading) { this.loading = false; this.preferencesPending = true; }
  }
  private showSettingsPage(): void {
    if (this.pageActive) { return; }
    this.pageActive = true;
    // Reused/prewarmed Settings ignored profile revisions while hidden to
    // preserve its outgoing frame. Resample the verified in-memory account
    // before the incoming frame, without native profile requests or image IO.
    if (this.accountAppActive && (this.section === '' || this.section === 'account')) {
      this.huaweiAccountStatus = HuaweiAccount.status();
      this.refreshHuaweiAvatar();
    }
    this.updateNavigationInset(); WindowStyle.statusTopInset().then((): void => { if (this.pageActive) { this.updateNavigationInset(); } });
    const storedMotion: string = normalizePageMotion(Library.style.animation);
    const t: AppThemeTokens = this.tv();
    WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, this.pageBacking());
    if (!this.pageMotionSaving) { this.pageMotion = storedMotion; }
    if (!this.hideReadingStatusBarSaving) { this.hideReadingStatusBar = Library.style.hideReadingStatusBar; }
    if (!this.settingsSaving() && !this.busy) { this.seedSettingsDisplay(); }
    this.onSettingsNavigationShown();
  }
  private onSettingsNavigationShown(): void {
    if (!this.pageActive || !this.navigationShown || this.settingsReadStarted) { return; }
    // As with ReadingRecords, preserve the cached first frame and native
    // palette/route ownership; start optional data work after layout is shown.
    this.settingsReadStarted = true;
    if (this.section === 'multiRole') { this.seedVoiceSummary(); this.loadRemoteNetworkPermission(); }
    if (!this.settingsSaving() && !this.busy) { this.load(); }
    this.onAccountAppActive();
  }
  private settingsUsable(): boolean { return this.ready && !this.preferencesPending && !this.loading && !this.loadError && !this.disposed; }
  private settingsSaving(): boolean {
    return this.shelfSaving || this.languageSaving || this.pageMotionSaving || this.volumePagesSaving ||
      this.bookmarkPageSentenceSaving || this.hideReadingStatusBarSaving || this.screenTimeoutSaving || this.mixSaving || this.shelfReadingVisibilitySaving || this.appearanceSaving || this.huaweiAccountBusy || this.profileLoginRunning || this.huaweiSyncBusy || this.privacyRevokeSaving || this.orphanHistoryClearing;
  }
  private seedSettingsDisplay(): void {
    // The first frame may show a previously verified value, but it must never
    // become editable until this instance completes its own fresh strict read.
    this.preferencesPending = true;
    const snapshot = settingsDisplaySnapshot;
    if (!snapshot) { return; }
    this.appLanguage = snapshot.appLanguage; this.languageDraft = snapshot.appLanguage;
    this.systemLanguage = snapshot.systemLanguage; this.uiLanguage = snapshot.uiLanguage;
    this.shelf = snapshot.shelf; this.shelfDraft = snapshot.shelf;
    this.shelfRandomReadingVisible = snapshot.shelfRandomReadingVisible; this.shelfRecentReadingVisible = snapshot.shelfRecentReadingVisible;
    this.mix = snapshot.mix; this.volumePages = snapshot.volumePages; this.screenTimeout = snapshot.screenTimeout; this.bookmarkPageSentence = snapshot.bookmarkPageSentence;
    this.pageMotion = normalizePageMotion(Library.style.animation);
    this.hideReadingStatusBar = Library.style.hideReadingStatusBar;
    this.ready = true;
  }
  private publishSettingsDisplay(): void {
    const snapshot = new SettingsDisplaySnapshot();
    snapshot.appLanguage = this.appLanguage; snapshot.systemLanguage = this.systemLanguage; snapshot.uiLanguage = this.uiLanguage;
    snapshot.shelf = this.shelf; snapshot.mix = this.mix; snapshot.volumePages = this.volumePages;
    snapshot.screenTimeout = this.screenTimeout; snapshot.bookmarkPageSentence = this.section === 'reader' ? this.bookmarkPageSentence : (settingsDisplaySnapshot?.bookmarkPageSentence ?? true);
    snapshot.shelfRandomReadingVisible = this.section === 'other' ? this.shelfRandomReadingVisible : (settingsDisplaySnapshot?.shelfRandomReadingVisible ?? true);
    snapshot.shelfRecentReadingVisible = this.section === 'other' ? this.shelfRecentReadingVisible : (settingsDisplaySnapshot?.shelfRecentReadingVisible ?? true);
    settingsDisplaySnapshot = snapshot;
  }
  private async load(): Promise<void> {
    if (this.loading || this.disposed) { return; }
    const generation = ++this.loadGeneration;
    this.loading = true; this.preferencesPending = true; this.loadError = '';
    if (this.section === 'multiRole') { this.loadVoiceSummary(generation); }
    try {
      // All preference reads must succeed before exposing editable drafts.
      const stored = await Promise.all([
        Library.readSettingsPreference(APP_LANGUAGE_PREFERENCE_KEY, DEFAULT_APP_LANGUAGE),
        Library.readSettingsPreference('shelfType', 'grid'),
        Library.readSettingsPreference('mixAudio', 'false'),
        Library.readSettingsPreference('volumePages', 'false'),
        Library.readSettingsPreference('screenTimeout', String(SCREEN_TIMEOUT_DEFAULT)),
        this.section === 'reader' ? Library.readSettingsPreference(BOOKMARK_PAGE_SENTENCE_KEY, 'true') : Promise.resolve('true'),
        this.section === 'other' ? Library.readSettingsPreference('shelfRandomReadingVisible', 'true') : Promise.resolve('true'),
        this.section === 'other' ? Library.readSettingsPreference('shelfRecentReadingVisible', 'true') : Promise.resolve('true')
      ]);
      if (this.disposed || generation !== this.loadGeneration) { return; }
      const currentLanguage = this.refreshLanguageState(stored[0]); this.languageDraft = currentLanguage;
      this.syncSystemLanguage(currentLanguage);
      const currentShelf = normalizeShelfMode(stored[1]); this.shelf = currentShelf; this.shelfDraft = currentShelf;
      this.mix = stored[2] === 'true'; this.volumePages = stored[3] === 'true';
      this.screenTimeout = normalizeScreenTimeout(stored[4]);
      if (this.section === 'reader') { this.bookmarkPageSentence = stored[5] === 'true'; }
      if (this.section === 'other') {
        this.shelfRandomReadingVisible = stored[6] !== 'false'; this.shelfRecentReadingVisible = stored[7] !== 'false';
      } else {
        // An unrelated page must not overwrite this local preference snapshot.
        this.shelfRandomReadingVisible = settingsDisplaySnapshot?.shelfRandomReadingVisible ?? true;
        this.shelfRecentReadingVisible = settingsDisplaySnapshot?.shelfRecentReadingVisible ?? true;
      }
      this.pageMotion = normalizePageMotion(Library.style.animation);
      this.hideReadingStatusBar = Library.style.hideReadingStatusBar;
      this.publishSettingsDisplay();
      this.preferencesPending = false; this.ready = true;
      // Normalize old valid aliases only after the entire read succeeds.
      if (currentLanguage !== stored[0]) { try { await Library.saveSettingsPreference(APP_LANGUAGE_PREFERENCE_KEY, currentLanguage); } catch (_) {} }
      if (this.disposed || generation !== this.loadGeneration) { return; }
      if (currentShelf !== stored[1]) { try { await Library.saveSettingsPreference('shelfType', currentShelf); } catch (_) {} }
      if (this.disposed || generation !== this.loadGeneration) { return; }
      if (stored[4] !== String(this.screenTimeout)) { try { await Library.saveSettingsPreference('screenTimeout', String(this.screenTimeout)); } catch (_) {} }
      if (this.disposed || generation !== this.loadGeneration) { return; }
      // Base preferences are now real and usable for rendering; do not hide
      // the whole destination while optional voice/plugin metadata is loading.
      this.ready = true;
      if (this.section === 'multiRole') {
        // Optional catalogs do not own the base Settings loading flag.
        this.loading = false;
        voiceCatalogDeadline(AnalysisClient.active(),VOICE_CATALOG_EXTRAS_MS).then((model) => { if (!this.disposed && generation === this.loadGeneration) { this.analysisModel = model.model; } }).catch(() => { if (!this.disposed && generation === this.loadGeneration) { this.analysisModel = this.t('配置角色分析接口'); } });
      } else if (this.section === 'voices') {
        await new Promise<void>((done) => setTimeout(done, 16));
        if (this.disposed || generation !== this.loadGeneration) { return; }
        const pending = await PendingVoiceCatalogStore.list();
        if (!this.disposed && generation === this.loadGeneration) { this.pendingVoiceCatalogs = pending; }
        const records = await voiceCatalogDeadline(Plugins.list(),VOICE_CATALOG_EXTRAS_MS);
        if (!this.disposed && generation === this.loadGeneration) { this.plugins = records; }
      }
    } catch (_) {
      if (!this.disposed && generation === this.loadGeneration) { this.loadError = this.t('请检查本地存储后重试'); }
    } finally {
      if (!this.disposed && generation === this.loadGeneration) { this.loading = false; this.ready = true; }
    }
  }
  private readSystemLanguage(): string { try { return i18n.System.getSystemLanguage(); } catch (_) { return 'zh-Hans'; } }
  private refreshLanguageState(raw: string): string {
    const language: string = normalizeAppLanguage(raw);
    this.appLanguage = language;
    this.systemLanguage = this.readSystemLanguage();
    this.uiLanguage = resolveUiLanguage(language, this.systemLanguage);
    return language;
  }
  private syncSystemLanguage(preference: string): void {
    const preferred = appPreferredLanguageCode(preference);
    if (lastSettingsNativeLanguage === preferred) { return; }
    try {
      if (i18n.System.getAppPreferredLanguage() !== preferred) { i18n.System.setAppPreferredLanguage(preferred); }
      lastSettingsNativeLanguage = preferred;
    } catch (_) {}
  }
  private t(source: string): string { return localizeText(source, this.uiLanguage); }
  private languageSummary(): string { return appLanguageSummary(this.appLanguage, this.uiLanguage, this.systemLanguage); }
  private languageLabel(id: string): string { return appLanguageOptionLabel(id, this.uiLanguage); }
  private languageDescription(id: string): string { return appLanguageOptionDescription(id, this.uiLanguage, this.systemLanguage); }
  private appearanceLabel(mode: string): string {
    return this.t(mode === 'light' ? '浅色' : mode === 'dark' ? '深色' : '跟随系统');
  }
  private appearanceDescription(mode: string): string {
    return this.t(mode === 'light' ? '始终使用浅色应用界面' : mode === 'dark' ? '始终使用深色应用界面' : '根据系统设置自动切换');
  }
  private openAccountPage(): void {
    if (this.profileLoginPendingGeneration >= 0) { this.cancelProfileLoginContinuation(); }
    this.onOpen('Settings', settingsIslandParams('account'));
  }
  private openWebDavSettings(): void {
    if (this.profileLoginPendingGeneration >= 0) { this.cancelProfileLoginContinuation(); }
    this.onOpen('WebDavSettings', settingsIslandParams());
  }
  private openDataStorage(): void {
    if (this.profileLoginPendingGeneration >= 0) { this.cancelProfileLoginContinuation(); }
    this.onOpen('DataStorage', settingsIslandParams());
  }
  private onAccountAppActive(): void {
    if (this.disposed || (this.section !== '' && this.section !== 'account')) { return; }
    // A hidden Settings route may still be retained by the router. Real
    // Ability background invalidates its account and pixels even when hidden.
    if (!this.accountAppActive) {
      this.huaweiAccountStatus = HuaweiAccount.status();
      this.huaweiAvatar = undefined; this.huaweiAvatarUri = ''; this.huaweiAvatarGeneration = -1; this.huaweiAvatarFailedUri = '';
      return;
    }
    if (this.profileLoginPendingGeneration >= 0) { this.continueProfileLogin().catch(() => {}); }
    if (!this.pageActive || this.navigationShown === false || (this.huaweiAccountBusy && !this.huaweiAccountRestoring)) { return; }
    this.huaweiAccountStatus = HuaweiAccount.status();
    this.refreshHuaweiAvatar();
    if (this.section === 'account') { this.refreshHuaweiSync(); }
  }
  private onHuaweiAccountDisplay(): void {
    if (this.disposed || !this.accountAppActive || !this.pageActive || (this.section !== '' && this.section !== 'account')) { return; }
    const wasAuthorized = this.huaweiAccountStatus.phase === 'authorized';
    this.huaweiAccountStatus = HuaweiAccount.status();
    this.refreshHuaweiAvatar();
    if (this.section === 'account' && wasAuthorized !== (this.huaweiAccountStatus.phase === 'authorized')) { this.refreshHuaweiSync(); }
  }
  private huaweiAccountCanLogout(): boolean {
    return this.huaweiAccountStatus.phase === 'authorized' || this.huaweiAccountStatus.phase === 'clearFailed';
  }
  private huaweiAccountTitle(): string {
    const phase = this.huaweiAccountStatus.phase;
    return phase === 'authorized' && this.huaweiAccountStatus.nickname ? this.huaweiAccountStatus.nickname : this.t(phase === 'authorized' || phase === 'clearFailed' ? '华为账号' : '华为账号登录');
  }
  private huaweiAccountSubtitle(): string {
    if (this.huaweiAccountBusy && this.huaweiAccountStatus.phase !== 'authorized') {
      return this.t('正在请求华为账号授权…');
    }
    return this.t(this.huaweiAccountStatus.message || '未登录华为账号');
  }
  private cancelProfileLoginContinuation(): void {
    this.profileLoginRouteIntent++;
    this.profileLoginPendingGeneration = -1; this.profileLoginPendingIntent = -1;
  }
  private profileLoginRouteActive(): boolean {
    return !this.disposed && this.pageActive && this.accountAppActive && this.navigationShown;
  }
  private async continueProfileLogin(): Promise<void> {
    const generation = this.profileLoginPendingGeneration; const intent = this.profileLoginPendingIntent;
    if (generation < 0 || this.profileLoginRunning || !this.profileLoginRouteActive()) { return; }
    if (generation !== HuaweiAccount.sessionGeneration() || intent !== HuaweiAccount.loginIntentGeneration() ||
        HuaweiAccount.status().phase !== 'authorized') { this.cancelProfileLoginContinuation(); return; }
    const route = this.profileLoginRouteIntent;
    this.profileLoginRunning = true;
    try {
      await HuaweiAccount.profileAfterLogin(this.getUIContext().getHostContext() as common.UIAbilityContext, generation,
        (): boolean => this.profileLoginRouteActive() && this.profileLoginRouteIntent === route &&
          this.profileLoginPendingGeneration === generation && intent === HuaweiAccount.loginIntentGeneration());
      if (this.profileLoginRouteIntent !== route || generation !== HuaweiAccount.sessionGeneration() || intent !== HuaweiAccount.loginIntentGeneration()) { return; }
      if (!HuaweiAccount.profileAfterLoginPending(generation)) { this.profileLoginPendingGeneration = -1; this.profileLoginPendingIntent = -1; }
      HuaweiAccount.warmAvatar(this.getUIContext().getHostContext() as common.UIAbilityContext).catch(() => {});
      if (this.profileLoginRouteActive()) { this.huaweiAccountStatus = HuaweiAccount.status(); this.refreshHuaweiAvatar(); }
    } catch (_) {
      if (this.profileLoginRouteIntent === route) { this.cancelProfileLoginContinuation(); }
    } finally {
      this.profileLoginRunning = false;
      // If foreground returned while the silent probe was finishing, resume
      // the still-owned intent now, never from an unrelated route.
      if (this.profileLoginPendingGeneration >= 0 && this.profileLoginRouteActive()) {
        this.continueProfileLogin().catch(() => {});
      }
    }
  }
  private async openHuaweiAccount(): Promise<void> {
    if (this.disposed || this.huaweiAccountBusy || this.settingsSaving() || this.huaweiAccountCanLogout()) { return; }
    const current = HuaweiAccount.status();
    if (current.phase === 'authorized' || current.phase === 'clearFailed') {
      this.huaweiAccountStatus = current;
      return;
    }
    this.huaweiAccountBusy = true;
    this.cancelProfileLoginContinuation(); const route = this.profileLoginRouteIntent;
    try {
      const status = await HuaweiAccount.login(this.getUIContext().getHostContext() as common.UIAbilityContext);
      if (this.disposed) { return; }
      this.huaweiAccountStatus = status;
      if (status.phase === 'authorized' && this.profileLoginRouteIntent === route) {
        this.profileLoginPendingGeneration = HuaweiAccount.sessionGeneration();
        this.profileLoginPendingIntent = HuaweiAccount.loginIntentGeneration();
        this.huaweiAvatarFailedUri = '';
        await this.continueProfileLogin();
      }
      if (!this.disposed && this.huaweiAccountStatus.message) { this.toast(this.t(this.huaweiAccountStatus.message)); }
    } catch (_) {
      if (!this.disposed) {
        this.huaweiAccountStatus = HuaweiAccount.status();
        this.toast(this.t('华为账号授权失败，请稍后重试'));
      }
    } finally { this.huaweiAccountBusy = false; if (!this.disposed) { await this.refreshHuaweiSync(); } }
  }
  private async clearOrphanHistory(): Promise<void> {
    if (this.disposed || !this.pageActive || !this.accountAppActive || this.settingsSaving()) { return; }
    this.orphanHistoryClearing = true;
    const active=():boolean=>!this.disposed&&this.pageActive&&this.accountAppActive;
    try {
      const answer=await this.getUIContext().getPromptAction().showDialog({
        title:this.t('清除缓存？'),
        message:this.t('清除未在书架中的书籍阅读位置、书签、笔记及听书记录。累计阅读时长与无法定位的标注保留。此操作不可撤销。'),
        buttons:[{text:this.t('取消'),color:$r('app.color.app_dialog_cancel')},{text:this.t('确认清除'),color:$r('app.color.app_dialog_positive')}]
      });
      if(answer.index!==1||!active()){return;}
      const result=await OrphanReadingHistoryCleanup.clear(active);
      if(active()){this.toast(this.t(result.listeningFailed?'阅读记录已检查，听书记录清理未完成，请重试。':result.readingBooks>0||result.listeningCleared?'清理完成':'没有可清理的记录'));}
    }catch(_){if(active()){this.toast(this.t('暂时无法清理，请停止朗读后重试。'));}}
    finally{this.orphanHistoryClearing=false;}
  }
  private async logoutHuaweiAccount(): Promise<void> {
    if (this.disposed || this.huaweiAccountBusy || this.settingsSaving() || !this.huaweiAccountCanLogout()) { return; }
    if (this.profileLoginPendingGeneration >= 0) { this.cancelProfileLoginContinuation(); }
    const current = HuaweiAccount.status();
    if (current.phase !== 'authorized' && current.phase !== 'clearFailed') {
      this.huaweiAccountStatus = current;
      return;
    }
    const generation = HuaweiAccount.sessionGeneration();
    this.huaweiAccountBusy = true;
    try {
      const confirm = await this.getUIContext().getPromptAction().showDialog({
        title: this.t('退出页音账号？'),
        message: this.t('仅清除此应用内本地授权及恢复许可，并关闭华为自动同步，不退出系统华为账号，也不删除本地阅读数据。'),
        buttons: [{ text: this.t('取消'), color: $r('app.color.app_dialog_cancel') },
          { text: this.t('退出登录'), color: $r('app.color.app_dialog_positive') }]
      });
      if (confirm.index !== 1 || this.disposed || generation !== HuaweiAccount.sessionGeneration()) { return; }
      // Revoke generation and local account identity synchronously before any
      // awaited cloud setting cleanup, including after this route closes.
      const task = HuaweiAccount.logout();
      this.huaweiAccountStatus = HuaweiAccount.status(); this.huaweiAvatar = undefined; this.huaweiAvatarUri = '';
      const status = await task;
      await HuaweiAccountReadingSync.setEnabled(false);
      if (this.disposed) { return; }
      this.huaweiAccountStatus = status;
      if (status.message) { this.toast(this.t(status.message)); }
    } catch (_) {
      if (!this.disposed) {
        this.huaweiAccountStatus = HuaweiAccount.status();
        this.toast(this.t('退出登录未完成，请重试'));
      }
    } finally { this.huaweiAccountBusy = false; if (!this.disposed) { await this.refreshHuaweiSync(); } }
  }
  private refreshHuaweiAvatar(): void {
    // Do not mutate a route while its outgoing transition is still displayed.
    if (!this.pageActive || this.disposed) { return; }
    const uri = this.huaweiAccountStatus.avatarUri;
    const generation = HuaweiAccount.sessionGeneration();
    if (!this.accountAppActive || this.huaweiAccountStatus.phase !== 'authorized' || !uri) {
      this.huaweiAvatar = undefined; this.huaweiAvatarUri = ''; this.huaweiAvatarGeneration = -1; this.huaweiAvatarFailedUri = ''; return;
    }
    const cached = HuaweiAccount.cachedAvatar(uri, generation) || HuaweiAccount.cachedDisplayAvatar(generation);
    if (cached) {
      if (this.huaweiAvatar === cached && this.huaweiAvatarGeneration === generation) { return; }
      this.huaweiAvatarRevision++;
      this.huaweiAvatarUri = uri; this.huaweiAvatarGeneration = generation; this.huaweiAvatar = cached; this.huaweiAvatarFailedUri = '';
    } else if (this.huaweiAvatarGeneration !== generation) {
      this.huaweiAvatar = undefined; this.huaweiAvatarUri = ''; this.huaweiAvatarFailedUri = '';
    }

  }
  private huaweiPersonalTitle(): string {
    return this.huaweiAccountStatus.phase === 'authorized' ? (this.huaweiAccountStatus.nickname || this.t('华为账号')) : this.t('账号登录');
  }
  private huaweiPersonalSubtitle(): string {
    if (this.huaweiAccountStatus.phase !== 'authorized') { return this.t('华为账号、同步与本地数据'); }
    if (this.huaweiAccountStatus.profilePhase === 'available' || this.huaweiAccountStatus.nickname || this.huaweiAvatar) { return this.t('已授权华为账号'); }
    if (this.huaweiAccountStatus.profilePhase === 'requesting' || this.huaweiAccountRestoring) { return this.t('正在获取头像与昵称…'); }
    return this.t(this.huaweiAccountStatus.profilePhase === 'unavailable' ? '已授权，头像昵称暂不可用' : '已授权，未显示头像昵称');
  }
  private async refreshHuaweiSync(): Promise<void> {
    try {
      const status = await HuaweiAccountReadingSync.status();
      if (!this.disposed) { this.huaweiSyncStatus = status; this.huaweiSyncSwitch = status.enabled; }
    } catch (_) {
      if (!this.disposed) {
        const status = new HuaweiCloudProgressStatus(); status.enabled = this.huaweiSyncStatus.enabled;
        status.message = '同步状态未确认，请重试。'; this.huaweiSyncStatus = status; this.huaweiSyncSwitch = status.enabled;
      }
    }
  }
  // A missing prerequisite is not an inactive control. Offer a real path to
  // resolve it without ever silently enabling cloud transfers.
  private huaweiSyncNeedsLogin(): boolean {
    return this.huaweiSyncStatus.message === '请登录可验证的华为账号。' &&
      this.huaweiAccountStatus.phase !== 'authorized' && this.huaweiAccountStatus.phase !== 'clearFailed';
  }
  private huaweiSyncNeedsWebDav(): boolean {
    return this.huaweiSyncStatus.message === '请先关闭 WebDAV 自动同步。';
  }
  private huaweiSyncActionLabel(): string {
    if (this.huaweiSyncNeedsLogin()) { return '华为账号登录'; }
    if (this.huaweiSyncNeedsWebDav()) { return '管理 WebDAV'; }
    return '检查同步条件';
  }
  private async checkHuaweiSync(): Promise<void> {
    if (this.disposed || !this.pageActive || !this.accountAppActive) { return; }
    if (this.huaweiAccountBusy || this.huaweiSyncBusy) {
      this.toast(this.t('正在请求华为账号授权…')); return;
    }
    const loginRequested = this.huaweiSyncNeedsLogin();
    const webDavRequested = this.huaweiSyncNeedsWebDav();
    this.huaweiSyncBusy = true;
    try { await this.refreshHuaweiSync(); }
    finally { this.huaweiSyncBusy = false; }
    if (this.disposed || !this.pageActive || !this.accountAppActive) { return; }
    // Re-read native authorization so permission recovery can never turn an
    // earlier login CTA into the account-clearing action.
    this.huaweiAccountStatus = HuaweiAccount.status();
    if (this.huaweiSyncStatus.available || this.huaweiSyncStatus.enabled) { return; }
    if (loginRequested && this.huaweiSyncNeedsLogin()) { await this.openHuaweiAccount(); return; }
    if (webDavRequested && this.huaweiSyncNeedsWebDav()) { this.openWebDavSettings(); return; }
    this.toast(this.t(this.huaweiSyncStatus.message || '同步状态未确认，请重试。'));
  }
  private async changeHuaweiSync(value: boolean): Promise<void> {
    if (this.disposed || this.huaweiSyncBusy || this.huaweiAccountBusy || value === this.huaweiSyncStatus.enabled) { return; }
    if (value && !this.huaweiSyncStatus.available) { this.huaweiSyncSwitch = this.huaweiSyncStatus.enabled; return; }
    const accountGeneration = HuaweiAccount.sessionGeneration();
    this.huaweiSyncBusy = true; this.huaweiSyncSwitch = value;
    try {
      if (value) {
        const answer = await this.getUIContext().getPromptAction().showDialog({
          title: this.t('开启华为阅读同步？'),
          message: this.t('书架可见时，同步书籍标识、解析版本、阅读位置与时长、最近阅读时间及随机安装标识（含其他来源恢复的数据）。\n不含原书、正文、标注、设置、路径或凭据。\n与 WebDAV 互斥；还需在系统设置-云空间开启本应用同步。'),
          buttons: [{ text: this.t('取消'), color: $r('app.color.app_dialog_cancel') }, { text: this.t('确认开启'), color: $r('app.color.app_dialog_positive') }]
        });
        if (answer.index !== 1 || this.disposed || accountGeneration !== HuaweiAccount.sessionGeneration()) { return; }
      }
      const status = await HuaweiAccountReadingSync.setEnabled(value);
      if (!this.disposed) { this.huaweiSyncStatus = status; this.huaweiSyncSwitch = status.enabled; }
    } catch (_) { if (!this.disposed) { this.toast(this.t('同步设置未保存，请重试。')); } }
    finally { this.huaweiSyncBusy = false; if (!this.disposed) { await this.refreshHuaweiSync(); } }
  }
  private async openHuaweiCloudSpace(): Promise<void> {
    try {
      await (this.getUIContext().getHostContext() as common.UIAbilityContext).startAbility({ uri: 'hicloud://cloudDrive/getInfo?path=MainActivity' });
    } catch (_) { if (!this.disposed) { this.toast(this.t('请在系统设置-云空间管理本应用同步。')); } }
  }
  private openAppearancePicker(): void {
    this.onOpen('Settings', settingsIslandParams('appearance'));
  }
  private async saveAppearanceMode(mode: string): Promise<void> {
    if (this.disposed || this.settingsSaving() || mode === this.appearanceMode ||
      (mode !== 'system' && mode !== 'light' && mode !== 'dark')) { return; }
    this.appearanceSaving = true;
    try {
      // The appearance service owns persistence and publishes mode/theme
      // together after success. Do not mutate reading style or guess colors.
      await AppAppearance.setMode(this.getUIContext().getHostContext() as common.UIAbilityContext, mode);
    } catch (_) { if (!this.disposed) { this.toast(this.t('外观偏好未保存，请重试')); } }
    finally { this.appearanceSaving = false; }
  }
  private openLanguagePicker(): void {
    this.onOpen('Settings', settingsIslandParams('language'));
  }
  private async confirmAppLanguage(): Promise<void> {
    if (!this.settingsUsable() || this.settingsSaving()) { return; }
    const next: string = normalizeAppLanguage(this.languageDraft);
    this.languageSaving = true;
    try {
      await Library.saveSettingsPreference(APP_LANGUAGE_PREFERENCE_KEY, next);
      this.refreshLanguageState(next);
      this.languageDraft = next;
      this.publishSettingsDisplay();
      this.syncSystemLanguage(next);
      this.toast(this.t('应用语言已保存'));
      if (!this.disposed) { this.onCommitExit(); }
    } catch (_) {
      this.toast(this.t('语言偏好未保存，请重试'));
    } finally {
      this.languageSaving = false;
    }
  }
  private toast(text: string): void { this.getUIContext().getPromptAction().showToast({ message: text }); }
  private async openCommunityQq(): Promise<void> {
    if (this.disposed || !this.pageActive || !this.accountAppActive || this.section !== '' || this.communityLinkOpening) { return; }
    this.communityLinkOpening = true; const generation=this.communityLinkGeneration;
    try {
      const answer=await this.getUIContext().getPromptAction().showDialog({
        title:this.t('确认跳转'), message:this.t('即将打开 QQ 交流群，是否继续？'),
        buttons:[{text:this.t('取消'),color:$r('app.color.app_dialog_cancel')},{text:this.t('确认'),color:$r('app.color.app_dialog_positive')}]
      });
      if(answer.index!==1||this.disposed||!this.pageActive||!this.accountAppActive||this.section!==''||generation!==this.communityLinkGeneration){return;}
      await (this.getUIContext().getHostContext() as common.UIAbilityContext).openLink('https://qun.qq.com/universal-share/share?ac=1&authKey=sKbl8h36AwVd41iHFxFJVrKJKFmV7KbvTzK1WGMpsJXzTXyNXLclJVXnEA2QkUpb&busi_data=eyJncm91cENvZGUiOiIxMDcyNjI3NzEwIiwidG9rZW4iOiIxaTJidUs2ZnQwWm1IM3J4RG5lTUxTSFo4UnB4aHkxTk5WblZvZWFGQzRKakFwUlVmMHM5TG1CNW5nT0VxbjZYIiwidWluIjoiMTUzMzMyMTAyNyJ9&data=Tcu8GS7PycZtjd4u-xWwffLLQ0RPL6kdWAOqleVb_38_pNXd_2eYbDBehBgG_0oYn9UIaKo8feV3ngebRb1f3g&svctype=4&tempid=h5_group_info', { appLinkingOnly: false });
    } catch (_) { if(!this.disposed&&this.pageActive&&generation===this.communityLinkGeneration){this.toast(this.t('暂时无法打开QQ群，可复制群号手动搜索'));} }
    finally{this.communityLinkOpening=false;}
  }
  private async copyCommunityQq(): Promise<void> {
    try { await pasteboard.getSystemPasteboard().setData(pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, '1072627710')); this.toast(this.t('群号已复制')); }
    catch (_) { this.toast(this.t('复制失败，请重试')); }
  }
  private loginChanged(): void {
    if (!this.loginRequest) { this.loginVisible = false; this.loginUrl = ''; this.loginClosing = false; this.controller = undefined; return; }
    // Settings pages share AppStorage. Only the instance whose plugin button
    // started this operation may create its authentication WebView.
    if (this.disposed || this.section !== 'voices' || !this.pluginActionActive) { return; }
    try {
      const login = JSON.parse(this.loginRequest) as LoginRequest;
      if (!this.controller || this.login.requestId !== login.requestId) { this.controller = new webview.WebviewController(); }
      this.login = login; this.loginUrl = login.url; this.loginClosing = false; this.loginVisible = true;
    } catch (_) { this.loginVisible = false; this.controller = undefined; Plugins.cancelLogin(); this.toast(this.t('登录请求无效，请重试')); }
  }
  private cancelPluginLogin(requestId: string): void {
    if (!this.loginVisible || this.login.requestId !== requestId || this.loginClosing) { return; }
    this.loginClosing = true;
    try { Plugins.cancelLogin(requestId); }
    finally { this.loginVisible = false; this.loginUrl = ''; this.loginClosing = false; this.controller = undefined; }
  }
  private completePluginLogin(requestId: string): void {
    if (!this.loginVisible || this.login.requestId !== requestId || this.loginClosing) { return; }
    this.loginClosing = true;
    try { Plugins.finishLogin(this.loginUrl, requestId, true); }
    finally { this.loginClosing = false; }
  }
  aboutToDisappear(): void {
    this.communityLinkGeneration++;
    this.cancelProfileLoginContinuation();
    this.pageActive = false; this.disposed = true; this.loadGeneration++; this.cancelVoiceSummary();
    this.backGate.handle = (): boolean => false;
    if (this.loginVisible) { this.cancelPluginLogin(this.login.requestId); }
  }
  private consumeBack(): boolean {
    if (this.loginVisible) { this.cancelPluginLogin(this.login.requestId); return true; }
    const blocked = this.settingsSaving() || this.busy;
    if (!blocked && this.profileLoginPendingGeneration >= 0) { this.cancelProfileLoginContinuation(); }
    return blocked;
  }
  private requestBack(): void {
    if (!this.consumeBack()) { this.onExit(); }
  }
  private openReplacementRules(): void { this.onOpen('ReplacementRules', settingsIslandParams()); }
  private openShelfStyle(): void { this.onOpen('Settings', settingsIslandParams('shelf')); }
  private openOtherSettings(): void { this.onOpen('Settings', settingsIslandParams('other')); }
  private openMultiRoleSettings(): void { this.onOpen('Settings', settingsIslandParams('multiRole')); }
  private async confirmShelfStyle(): Promise<void> {
    if (!this.settingsUsable() || this.settingsSaving()) { return; }
    const next = normalizeShelfMode(this.shelfDraft); this.shelfSaving = true;
    try {
      await Library.saveSettingsPreference('shelfType', next); this.shelf = next; this.shelfDraft = next; this.publishSettingsDisplay();
      if (!this.disposed) { this.toast(this.t('已切换为') + this.t(shelfModeLabel(next)) + this.t('书架')); this.onCommitExit(); }
    } catch (_) { if (!this.disposed) { this.toast(this.t('书架样式未保存，请重试')); } }
    finally { this.shelfSaving = false; }
  }
  private cancelVoiceSummary(): void {
    this.voiceSummaryGeneration++; this.voiceCatalogPending = false;
    if (this.voiceSummaryTimer >= 0) { clearTimeout(this.voiceSummaryTimer); this.voiceSummaryTimer = -1; }
  }
  private seedVoiceSummary(): boolean {
    const cached = chooseVoiceCatalogSummary(parseVoiceCatalogSummary(this.displayedVoiceCatalogSummary),parseVoiceCatalogSummary(this.backgroundVoiceCatalogSummary)) || Speech.cachedVoiceCatalogSummary();
    if (!cached) { return false; }
    this.voiceCount = cached.count; this.voiceCatalogPartial = cached.partial; this.voiceCatalogPending = false;
    return !cached.partial;
  }
  private async loadVoiceSummary(generation: number): Promise<void> {
    this.cancelVoiceSummary(); const token = this.voiceSummaryGeneration;
    if (this.seedVoiceSummary()) { return; }
    const cached = Speech.cachedVoiceCatalogSummary();
    this.voiceCatalogPending = true; this.voiceCatalogPartial = true;
    const active = (): boolean => !this.disposed && this.pageActive && generation === this.loadGeneration && token === this.voiceSummaryGeneration;
    // The page owns its presentation deadline independently of a potentially
    // older native/shared catalog Promise. A hidden or expired UI never spins.
    this.voiceSummaryTimer = setTimeout((): void => {
      if (!active()) { return; }
      this.voiceSummaryTimer = -1;
      if (!this.seedVoiceSummary()) { if (this.voiceCount < 0) { this.voiceCount = -2; } else { this.voiceCatalogPartial = true; } }
      this.voiceCatalogPending = false;
    },VOICE_CATALOG_SUMMARY_MS);
    try {
      try {
        const local = await Speech.localVoiceCatalog(true);
        if (!active()) { return; }
        if (!cached || countCatalogVoices(local) >= this.voiceCount) { this.voiceCount = countCatalogVoices(local); }
      } catch (_) { if (!active()) { return; } if (this.voiceCount < 0) { this.voiceCount = -2; } }
      const catalog = await voiceCatalogDeadline(Speech.voiceCatalog(true),VOICE_CATALOG_SUMMARY_MS);
      if (!active()) { return; }
      if (!this.seedVoiceSummary()) {
        this.voiceCount = countCatalogVoices(catalog.voices);
        this.voiceCatalogPartial = catalog.systemIncomplete || catalog.extrasIncomplete;
      }
    } catch (_) {
      if (active() && !this.seedVoiceSummary()) { if (this.voiceCount < 0) { this.voiceCount = -2; } else { this.voiceCatalogPartial = true; } }
    } finally {
      if (active()) {
        this.voiceCatalogPending = false;
        if (this.voiceSummaryTimer >= 0) { clearTimeout(this.voiceSummaryTimer); this.voiceSummaryTimer = -1; }
      }
    }
  }
  private voiceSummary(): string {
    // Only report actual loaded voices; detailed partial/retry status belongs
    // on the management page, not this navigation row.
    const displayed = chooseVoiceCatalogSummary(parseVoiceCatalogSummary(this.displayedVoiceCatalogSummary),parseVoiceCatalogSummary(this.backgroundVoiceCatalogSummary));
    const count = displayed ? displayed.count : this.voiceCount;
    if (count >= 0) { return (displayed ? displayed.partial : this.voiceCatalogPartial) ? this.t('已加载') + count + this.t('款音色（目录未完整）') : this.t('共') + count + this.t('款音色已加载'); }
    if (this.loadError || this.voiceCount < -1) { return this.t('音色加载失败，请重试'); }
    return this.t('暂无音色数据');
  }
  private async savePageMotion(index: number): Promise<void> {
    const choice = PAGE_MOTIONS[index];
    if (!this.settingsUsable() || this.settingsSaving() || !choice || choice.id === this.pageMotion) { return; }
    const previous = this.pageMotion;
    this.pageMotion = choice.id;
    this.pageMotionSaving = true;
    try {
      await Library.saveSettingsPreference('animation', choice.id); Library.style.animation = choice.id;
    } catch (_) {
      this.pageMotion = previous;
      this.toast(this.t('设置未保存，请重试'));
    } finally {
      this.pageMotionSaving = false;
    }
  }
  private async saveVolumePages(value: boolean): Promise<void> {
    if (!this.settingsUsable() || this.settingsSaving() || value === this.volumePages) { return; }
    const previous = this.volumePages; this.volumePagesSaving = true; this.volumePages = value;
    try { await Library.saveSettingsPreference('volumePages', String(value)); this.publishSettingsDisplay(); }
    catch (_) { this.volumePages = previous; this.toast(this.t('设置未保存，请重试')); }
    finally { this.volumePagesSaving = false; }
  }
  private async saveHideReadingStatusBar(value: boolean): Promise<void> {
    if (!this.settingsUsable() || this.settingsSaving() || value === this.hideReadingStatusBar) { return; }
    const previous = this.hideReadingStatusBar;
    this.hideReadingStatusBarSaving = true;
    this.hideReadingStatusBar = value;
    try { await Library.saveHideReadingStatusBar(value); }
    catch (_) { this.hideReadingStatusBar = previous; this.toast(this.t('设置未保存，请重试')); }
    finally { this.hideReadingStatusBarSaving = false; }
  }
  private async saveScreenTimeout(index: number): Promise<void> {
    const values = SCREEN_TIMEOUT_VALUES;
    if (!this.settingsUsable() || this.settingsSaving() || index < 0 || index >= values.length || values[index] === this.screenTimeout) { return; }
    const previous = this.screenTimeout; this.screenTimeoutSaving = true; this.screenTimeout = values[index];
    try { await Library.saveSettingsPreference('screenTimeout', String(this.screenTimeout)); this.publishSettingsDisplay(); }
    catch (_) { this.screenTimeout = previous; this.toast(this.t('设置未保存，请重试')); }
    finally { this.screenTimeoutSaving = false; }
  }
  private async saveMixAudio(value: boolean): Promise<void> {
    if (!this.settingsUsable() || this.settingsSaving() || value === this.mix) { return; }
    const previous = this.mix; this.mixSaving = true; this.mix = value;
    try { await Library.saveSettingsPreference('mixAudio', String(value)); this.publishSettingsDisplay(); }
    catch (_) { this.mix = previous; this.toast(this.t('设置未保存，请重试')); }
    finally { this.mixSaving = false; }
  }
  private async saveShelfReadingVisibility(key: string, value: boolean): Promise<void> {
    if (this.section !== 'other' || !this.settingsUsable() || this.settingsSaving() ||
        (key !== 'shelfRandomReadingVisible' && key !== 'shelfRecentReadingVisible')) { return; }
    const random = key === 'shelfRandomReadingVisible';
    const previous = random ? this.shelfRandomReadingVisible : this.shelfRecentReadingVisible;
    if (value === previous) { return; }
    this.shelfReadingVisibilitySaving = true;
    if (random) { this.shelfRandomReadingVisible = value; } else { this.shelfRecentReadingVisible = value; }
    try { await Library.saveSettingsPreference(key, String(value)); this.publishSettingsDisplay(); }
    catch (_) {
      if (random) { this.shelfRandomReadingVisible = previous; } else { this.shelfRecentReadingVisible = previous; }
      this.toast(this.t('设置未保存，请重试'));
    }
    finally { this.shelfReadingVisibilitySaving = false; }
  }
  private async saveBookmarkPageSentence(value: boolean): Promise<void> {
    if (!this.settingsUsable() || this.settingsSaving() || value === this.bookmarkPageSentence) { return; }
    const previous = this.bookmarkPageSentence; this.bookmarkPageSentenceSaving = true; this.bookmarkPageSentence = value;
    try { await Library.saveSettingsPreference(BOOKMARK_PAGE_SENTENCE_KEY, String(value)); this.publishSettingsDisplay(); }
    catch (_) { this.bookmarkPageSentence = previous; this.toast(this.t('设置未保存，请重试')); }
    finally { this.bookmarkPageSentenceSaving = false; }
  }
  private async removePlugin(record: PluginRecord): Promise<void> {
    if (this.busy || !this.settingsUsable()) { return; }
    this.busy = true;
    try {
      const choice = await this.getUIContext().getPromptAction().showDialog({ title: this.t('移除这个插件？'), buttons: [{ text: this.t('取消'), color: $r('app.color.app_dialog_cancel') }, { text: this.t('移除'), color: $r('app.color.app_dialog_danger') }] });
      if (choice.index !== 1) { return; }
      await Speech.stop('plugin-remove');
      await Plugins.remove(record.manifest.id);
      await this.load();
    } catch (e) {
      const message = (e as Error).message || this.t('插件移除失败，请重试');
      this.toast(message);
      await this.load();
    } finally { this.busy = false; }
  }
  private async importVoiceBatch(kind: VoiceImportKind, suffixFilter: string, install: (uri: string) => Promise<number | VoiceImportFileOutcome>): Promise<void> {
    if (this.busy || !this.settingsUsable()) { return; }
    this.busy = true;
    try {
      const options = new picker.DocumentSelectOptions();
      options.maxSelectNumber = VOICE_IMPORT_BATCH_LIMIT; options.fileSuffixFilters = [suffixFilter];
      const uris = await new picker.DocumentViewPicker(this.getUIContext().getHostContext() as common.UIAbilityContext).select(options);
      if (!uris.length || this.disposed) { return; }
      this.statusError = false;
      const report = await runVoiceImportBatch(uris, install, (done: number, total: number): void => {
        if (!this.disposed) { this.status = voiceImportProgress(done, total, this.uiLanguage); }
      }, (): boolean => !this.disposed);
      // Refresh only once after all completed local writes; never load remote
      // catalogs or audition voices from this import operation.
      let refreshFailed = false;
      if (report.importedUnits > 0 || report.sourceUpdated > 0) {
        try { Speech.refreshVoiceConfig(); } catch (_) { refreshFailed = true; }
        if (kind === 'plugin' && !this.disposed) {
          try {
            const records = await Plugins.list();
            if (!this.disposed) { this.plugins = records; }
          } catch (_) { refreshFailed = true; }
        }
      }
      if (kind==='json' && (report.pendingAdded>0 || report.pendingDuplicates>0) && !this.disposed) {
        try { this.pendingVoiceCatalogs=await PendingVoiceCatalogStore.list(); } catch (_) { refreshFailed=true; }
      }
      if (!this.disposed) {
        this.statusError = report.failed > 0 || report.partial > 0 || refreshFailed;
        this.status = voiceImportSummary(report, this.uiLanguage, kind, refreshFailed);
      }
    } catch (_) {
      if (kind === 'json') { console.warn('R3VOICEIMPORT stage=picker'); }
      if (!this.disposed) { this.statusError = true; this.status = this.t('操作失败，请重试'); }
    } finally { this.busy = false; }
  }
  private async importPlugin(): Promise<void> {
    await this.importVoiceBatch('plugin', this.t('轻页插件|.qyplugin'), async (uri: string): Promise<number> => {
      await Plugins.install(uri); return 1;
    });
  }
  private async importLocalModel(): Promise<void> {
    await this.importVoiceBatch('model', '本地离线模型|.zip', async (uri: string): Promise<number> => {
      await LocalVoices.install(uri); return 1;
    });
  }
  private async importVoiceConfigFile(uri: string): Promise<VoiceImportFileOutcome> {
    return await CustomVoiceImport.importFileCompatible(uri, Library.fileName(uri));
  }
  private async importVoices(): Promise<void> {
    await this.importVoiceBatch('json', this.t('音色配置|.json'), (uri: string): Promise<VoiceImportFileOutcome> => this.importVoiceConfigFile(uri));
  }
  private async pluginAction(record: PluginRecord, handler: string): Promise<void> {
    if (this.busy || !this.settingsUsable()) { return; }
    this.busy = true; this.statusError = false; this.pluginActionActive = true; this.status = this.t('正在打开插件操作…');
    try {
      await Plugins.action(record, handler);
      // An arbitrary plugin response can contain account data or a callback.
      // Only show the local operation status, not the raw response.
      this.status = this.t('插件操作已结束'); Speech.refreshVoiceConfig();
    } catch (_) { this.statusError = true; this.status = this.t('操作失败，请重试'); }
    finally { this.busy = false; this.pluginActionActive = false; }
  }
  private huaweiAvatarRenderKey(): string {
    return JSON.stringify([this.huaweiAvatarGeneration, this.huaweiAvatarRevision]);
  }
  @Builder huaweiProfileAvatar(size: number) {
    Stack({ alignContent: Alignment.Center }) {
      if (this.accountAppActive && this.huaweiAccountStatus.phase === 'authorized' && this.huaweiAvatar && this.huaweiAccountStatus.profilePhase !== 'denied' && this.huaweiAvatarGeneration === HuaweiAccount.sessionGeneration()) {
        // A verified decoded image already exists. Do not draw the signed-out
        // glyph behind it during native texture upload or route transitions.
        ForEach([this.huaweiAvatarRenderKey()], (key: string): void => {
          Image(this.huaweiAvatar as image.PixelMap).id('huaweiProfileAvatar').width(size).height(size)
            .objectFit(ImageFit.Cover).borderRadius(size / 2).clip(true).draggable(false).hitTestBehavior(HitTestMode.None)
            .onError(() => { if (key === this.huaweiAvatarRenderKey() && this.accountAppActive && this.huaweiAvatarGeneration === HuaweiAccount.sessionGeneration()) {
              this.huaweiAvatarFailedUri = this.huaweiAvatarUri; this.huaweiAvatar = undefined; this.huaweiAvatarUri = '';
            } })
        }, (key: string): string => key)
      } else {
        AppIcon({ name: 'key-round', iconSize: size > 40 ? 25 : 22, themeKey: this.themeKey })
      }
    }.width(size).height(size).accessibilityLevel('no').hitTestBehavior(HitTestMode.None)
  }
  @Builder accountEntryCard() {
    Row({ space: 12 }) {
      this.huaweiProfileAvatar(56)
      Column({ space: 4 }) {
        Text(this.huaweiPersonalTitle()).fontSize(18).fontWeight(FontWeight.Medium).fontColor(this.tv().text).width('100%').maxLines(2).wordBreak(WordBreak.BREAK_WORD)
        Text(this.huaweiPersonalSubtitle())
          .fontSize(12).fontColor(this.tv().muted).width('100%').maxLines(2)
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      AppIcon({ name: 'chevron-right', iconSize: 16, themeKey: this.themeKey })
    }.id('accountEntry').width('100%').padding({ left: 12, right: 12, top: 12, bottom: 12 }).constraintSize({ minHeight: 64 })
      .backgroundColor(this.tv().surface).borderRadius(16).stateStyles({ normal: { .backgroundColor(this.tv().surface) }, pressed: { .backgroundColor(this.tv().surfaceAlt) } })
      .accessibilityText(this.huaweiPersonalTitle() + '，' + this.huaweiPersonalSubtitle())
      .onClick(() => this.openAccountPage())
  }
  @Builder accountPage() {
    Column() {
      PageHeader({ title: this.t('账号登录'), themeKey: this.themeKey, backLabel: this.t('返回'), onBack: (): void => { this.requestBack(); } })
      Scroll() {
        Column() {
          Column({ space: 10 }) {
            this.huaweiAccountCard()
            this.huaweiProgressSyncCard()
            Row() { this.row('refresh-cw', 'WebDAV同步', '阅读数据备份与同步（不含源文件）', () => this.openWebDavSettings()) }
              .id('webDavEntry').width('100%')
            Row() { this.row('folder', '数据与存储', '查看本地数据与备份', () => this.openDataStorage()) }
              .id('dataStorageEntry').width('100%')
            Row() { this.row('trash-2', '清除缓存', '清理未在书架中的书籍记录', () => this.clearOrphanHistory()) }
              .id('orphanHistoryCleanup').width('100%').enabled(!this.settingsSaving())
          }.width('100%').constraintSize({ maxWidth: SETTINGS_CARD_MAX_WIDTH }).alignItems(HorizontalAlign.Center)
        }.width('100%').alignItems(HorizontalAlign.Center)
      }.layoutWeight(1).width('100%').padding({ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE, top: 8, bottom: 24 }).scrollBar(BarState.Off).align(Alignment.Top)
    }.id('accountPage').width('100%').height('100%').backgroundColor(this.tv().bg)
  }
  private showHuaweiSyncMessage(): boolean {
    return this.huaweiSyncStatus.enabled || (!!this.huaweiSyncStatus.message && this.huaweiSyncStatus.message !== '已关闭。' && this.huaweiSyncStatus.message !== '已关闭');
  }
  @Builder huaweiProgressSyncCard() {
    Column({ space: 4 }) {
      Row({ space: 12 }) {
        Column({ space: 4 }) {
          Text(this.t('华为云进度同步')).fontSize(16).fontColor(this.tv().text).width('100%')
          if (this.showHuaweiSyncMessage()) {
            Text(this.t(this.huaweiSyncStatus.message || '已关闭。')).fontSize(12).fontColor(this.tv().muted).width('100%').wordBreak(WordBreak.BREAK_WORD)
          }
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        if (this.huaweiSyncStatus.available || this.huaweiSyncStatus.enabled) {
          Row() {
            Toggle({ type: ToggleType.Switch, isOn: this.huaweiSyncSwitch }).id('huaweiProgressAutoSync').selectedColor(this.tv().accent)
              .width(40).height(24).responseRegion({ x: -4, y: -12, width: 48, height: 48 })
              .accessibilityText(this.t('华为账号进度自动同步')).enabled(!this.huaweiSyncBusy && !this.huaweiAccountBusy && (this.huaweiSyncStatus.available || this.huaweiSyncStatus.enabled))
              .onChange((value: boolean) => this.changeHuaweiSync(value))
          }.width(48).height(48).justifyContent(FlexAlign.Center)
        } else {
          Button(this.t(this.huaweiSyncActionLabel())).id('huaweiSyncPrerequisite').constraintSize({ minHeight: 44 })
            .fontSize(13).backgroundColor(Color.Transparent).fontColor(this.tv().accent)
            .onClick(() => this.checkHuaweiSync())
        }
      }.width('100%').constraintSize({ minHeight: 48 }).alignItems(VerticalAlign.Center)
      Button(this.t('管理系统云空间同步')).id('huaweiCloudSpaceSettings').constraintSize({ minHeight: 44 }).width('100%')
        .backgroundColor(Color.Transparent).fontColor(this.tv().text).onClick(() => this.openHuaweiCloudSpace())
    }.id('huaweiProgressSyncCard').width('100%').padding({ left: 12, right: 12, top: 10, bottom: 10 })
      .constraintSize({ minHeight: 56 }).backgroundColor(this.tv().surface).borderRadius(16)
  }
  @Builder huaweiAccountCard() {
    Row({ space: 12 }) {
      this.huaweiProfileAvatar(40)
      Column({ space: 4 }) {
        Text(this.huaweiAccountTitle()).fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.tv().text).width('100%').wordBreak(WordBreak.BREAK_WORD)
        Text(this.huaweiAccountSubtitle()).fontSize(12).fontColor(this.tv().muted).width('100%').wordBreak(WordBreak.BREAK_WORD)
        if (this.huaweiAccountStatus.phase !== 'authorized' && this.huaweiAccountStatus.phase !== 'clearFailed') {
          Text(this.t('经系统单独授权后，头像与昵称仅用于个人设置显示，不保存为备份，不影响登录或同步。')).id('huaweiLoginProfileNotice').fontSize(12).fontColor(this.tv().muted).width('100%').wordBreak(WordBreak.BREAK_WORD)
        }
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      if (this.huaweiAccountCanLogout()) {
        Button(this.t('退出登录')).id('huaweiAccountLogout').constraintSize({ minHeight: 44 })
          .fontSize(13).backgroundColor(Color.Transparent).fontColor(this.tv().dangerText)
          .accessibilityText(this.t('退出登录')).enabled(!this.huaweiAccountBusy && !this.settingsSaving())
          .onClick(() => this.logoutHuaweiAccount())
      } else {
        Stack({ alignContent: Alignment.Center }) {
          if (this.huaweiAccountBusy) { LoadingProgress().width(20).height(20).color(this.tv().accent) }
          else { AppIcon({ name: 'chevron-right', iconSize: 16, themeKey: this.themeKey }) }
        }.width(24).height(24)
      }
    }.id('huaweiAccountEntry').width('100%').padding({ left: 12, right: 12, top: 12, bottom: 12 }).constraintSize({ minHeight: 64 })
      .backgroundColor(this.tv().surface).borderRadius(16).stateStyles({ normal: { .backgroundColor(this.tv().surface) }, pressed: { .backgroundColor(this.tv().surfaceAlt) } })
      .accessibilityText(this.huaweiAccountTitle() + '，' + this.huaweiAccountSubtitle() + (this.huaweiAccountCanLogout() ? '' : '，' + this.t('经系统单独授权后，头像与昵称仅用于个人设置显示，不保存为备份，不影响登录或同步。')))
      .enabled(!this.huaweiAccountBusy && !this.settingsSaving()).onClick(this.huaweiAccountCanLogout() ? undefined : () => this.openHuaweiAccount())
  }
  @Builder row(icon: string, title: string, subtitle: string, action: () => void) {
    Row({ space: 12 }) {
      Row() { AppIcon({ name: icon, iconSize: 20, themeKey: this.themeKey }) }.width(36).height(36).backgroundColor(Color.Transparent).justifyContent(FlexAlign.Center)
      Column({ space: 4 }) { Text(this.t(title)).fontSize(16).fontColor(this.tv().text); Text(this.t(subtitle)).fontSize(12).fontColor(this.tv().muted).maxLines(2) }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      AppIcon({ name: 'chevron-right', iconSize: 16, themeKey: this.themeKey })
    }.padding({ left: 12, right: 12, top: 10, bottom: 10 }).width('100%').constraintSize({ minHeight: 56 }).backgroundColor(this.tv().surface).borderRadius(16).stateStyles({ normal: { .backgroundColor(this.tv().surface) }, pressed: { .backgroundColor(this.tv().surfaceAlt) } }).onClick(action)
  }
  @Builder communityLinks() {
    Row({ space: 12 }) {
      Row() { AppIcon({ name: 'list', iconSize: 20, themeKey: this.themeKey }) }.width(36).height(36).justifyContent(FlexAlign.Center)
      Column({ space: 4 }) {
        Text(this.t('问题反馈')).fontSize(16).fontColor(this.tv().text)
        Text('1072627710').fontSize(12).fontColor(this.tv().muted)
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      AppIcon({ name: 'chevron-right', iconSize: 16, themeKey: this.themeKey })
    }.constraintSize({ minHeight: 56 }).padding({ left: 12, right: 12, top: 10, bottom: 10 }).width('100%').backgroundColor(this.tv().surface).borderRadius(16)
      .stateStyles({ normal: { .backgroundColor(this.tv().surface) }, pressed: { .backgroundColor(this.tv().surfaceAlt) } })
      .id('settingsCommunityQqOpen').accessibilityRole(AccessibilityRoleType.BUTTON).accessibilityText(this.t('问题反馈') + ' 1072627710')
      .gesture(GestureGroup(GestureMode.Exclusive,
        LongPressGesture({ repeat: false, duration: 500 }).onAction(() => this.copyCommunityQq()),
        TapGesture({ count: 1 }).onAction(() => this.openCommunityQq())))
  }
  @Builder previewBook(item: ShelfPreviewShape) {
    Row().width(item.width).height(item.height).borderRadius(2).backgroundColor(this.tv().muted)
      .opacity(item.tone === 0 ? 0.48 : (item.tone === 1 ? 0.60 : 0.54))
      .position({ x: item.x, y: item.y }).zIndex(item.z).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
  }
  private shelfPreviewLayout(mode: string): ShelfModePreviewLayout { return shelfModePreviewLayout(mode, this.shelfPreviewWidth); }
  @Builder shelfModePreview(mode: string) {
    Stack({ alignContent: Alignment.Center }) {
      Stack({ alignContent: Alignment.TopStart }) {
        ForEach(this.shelfPreviewLayout(mode).shapes, (item: ShelfPreviewShape) => {
          if (item.kind === 'cover') { this.previewBook(item) }
          else if (item.kind === 'bar') {
            Row().width(item.width).height(item.height).borderRadius(item.height / 2).backgroundColor(this.tv().muted)
              .opacity(item.tone === 0 ? 0.62 : 0.40).position({ x: item.x, y: item.y }).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
          } else if (item.kind === 'ledge') {
            Row().width(item.width).height(item.height).backgroundColor(this.tv().dark ? this.tv().border : this.tv().bg)
              .position({ x: item.x, y: item.y }).zIndex(item.z).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
          } else {
            Row().width(item.width).height(item.height)
              .linearGradient({ angle: 180, colors: [[this.tv().dark ? '#44000000' : '#26000000', 0], ['#00000000', 1]] })
              .position({ x: item.x, y: item.y }).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
          }
        }, (item: ShelfPreviewShape) => item.id + ':' + String(item.x) + ':' + String(item.y) + ':' + String(item.width) + ':' + String(item.height))
      }.width(this.shelfPreviewLayout(mode).width).height(this.shelfPreviewLayout(mode).height).hitTestBehavior(HitTestMode.None)
    }.width('100%').height(SHELF_MODE_PREVIEW_HEIGHT).clip(true).hitTestBehavior(HitTestMode.None).accessibilityLevel('no-hide-descendants')
      .onAreaChange((_, area) => {
        const width = Number(area.width);
        if (width > 0 && Math.abs(width - this.shelfPreviewWidth) > 1) { this.shelfPreviewWidth = width; }
      })
  }
  @Builder shelfModeCard(mode: ShelfModeInfo) {
    Column({ space: 4 }) {
      Text(this.t(mode.label)).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text).width('100%').textAlign(TextAlign.Center).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
      Column() { this.shelfModePreview(mode.id) }.width('100%').height(SHELF_MODE_PREVIEW_HEIGHT)
    }.id('shelfModeCard_' + mode.id).width('100%').padding({ left: 10, right: 10, top: 12, bottom: 8 })
      .backgroundColor(this.shelfDraft === mode.id ? this.tv().accentSoft : this.tv().surfaceAlt)
      .border({ width: 1, color: this.shelfDraft === mode.id ? this.tv().accent : this.tv().border }).borderRadius(14)
      .accessibilityText(this.t(mode.label) + this.t('样式') + (this.shelfDraft === mode.id ? this.t('，已选择') : ''))
      .accessibilitySelected(this.shelfDraft === mode.id)
      .stateStyles({ normal: { .backgroundColor(this.shelfDraft === mode.id ? this.tv().accentSoft : this.tv().surfaceAlt) }, pressed: { .backgroundColor(this.tv().accentSoft) } })
      .enabled(this.settingsUsable() && !this.settingsSaving()).onClick(() => { this.shelfDraft = mode.id; })
  }
  @Builder shelfStylePicker() {
    Column() {
      PageHeader({ title: this.t('偏好书架样式'), themeKey: this.themeKey, backLabel: this.t('返回'), onBack: (): void => { this.requestBack(); } })
      if (!this.ready) {
        this.settingsLoadingState()
      } else if (this.loadError) {
        Column() { this.loadErrorBanner() }.width('100%').layoutWeight(1).padding(20).justifyContent(FlexAlign.Center)
      } else {
        Scroll() {
          Column({ space: 12 }) {
            Row({ space: 12 }) {
              ForEach([shelfModeInfo('list'), shelfModeInfo('simple')], (mode: ShelfModeInfo) => {
                Column() { this.shelfModeCard(mode) }.layoutWeight(1)
              }, (mode: ShelfModeInfo) => mode.id)
            }.width('100%').alignItems(VerticalAlign.Top)
            Row({ space: 12 }) {
              ForEach([shelfModeInfo('classic'), shelfModeInfo('compact')], (mode: ShelfModeInfo) => {
                Column() { this.shelfModeCard(mode) }.layoutWeight(1)
              }, (mode: ShelfModeInfo) => mode.id)
            }.width('100%').alignItems(VerticalAlign.Top)
          }.padding({ left: 20, right: 20, top: 4, bottom: 12 }).width('100%').constraintSize({ maxWidth: SETTINGS_CARD_MAX_WIDTH })
        }.layoutWeight(1).width('100%').scrollBar(BarState.Off).align(Alignment.Top)
        Column() {
          Button(this.t('确定')).id('shelfStyleConfirm').width('100%').height(48).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary).borderRadius(24).shadow({ radius: 12, color: '#18000000', offsetY: 4 }).enabled(this.settingsUsable() && !this.settingsSaving()).onClick(() => { this.confirmShelfStyle(); })
        }.width('100%').padding({ left: 20, right: 20, top: 8, bottom: 24 })
      }
    }.width('100%').height('100%').backgroundColor(this.tv().bg)
  }
  @Builder appearancePicker() {
    Column() {
      PageHeader({ title: this.t('应用外观'), themeKey: this.themeKey, backLabel: this.t('返回'), onBack: (): void => { this.requestBack(); } })
      Scroll() {
        Column({ space: 12 }) {
          ForEach(['system', 'light', 'dark'], (mode: string) => {
            Row({ space: 12 }) {
              Column({ space: 4 }) {
                Text(this.appearanceLabel(mode)).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text).width('100%')
                Text(this.appearanceDescription(mode)).fontSize(12).fontColor(this.tv().muted).width('100%')
              }.layoutWeight(1).alignItems(HorizontalAlign.Start)
              Row() { if (this.appearanceMode === mode) { AppIcon({ name: 'check', iconSize: 14, tone: 'accent', themeKey: this.themeKey }) } }
                .width(22).height(22).justifyContent(FlexAlign.Center).backgroundColor(Color.Transparent)
                .border({ width: 1.5, color: this.appearanceMode === mode ? this.tv().accent : this.tv().muted }).borderRadius(11)
            }.id('appearanceOption_' + mode).width('100%').padding({ left: 12, right: 12, top: 10, bottom: 10 }).constraintSize({ minHeight: 56 })
              .backgroundColor(this.appearanceMode === mode ? this.tv().surface : this.tv().surfaceAlt)
              .border({ width: this.appearanceMode === mode ? 2 : 1, color: this.appearanceMode === mode ? this.tv().accent : this.tv().border }).borderRadius(16)
              .stateStyles({ normal: { .backgroundColor(this.appearanceMode === mode ? this.tv().surface : this.tv().surfaceAlt) }, pressed: { .backgroundColor(this.tv().accentSoft) } })
              .accessibilityText(this.appearanceLabel(mode) + '，' + this.appearanceDescription(mode) + (this.appearanceMode === mode ? this.t('，已选择') : ''))
              .enabled(!this.settingsSaving()).onClick(() => this.saveAppearanceMode(mode))
          }, (mode: string) => mode)
        }.padding({ left: 20, right: 20, top: 4, bottom: 24 }).width('100%')
      }.layoutWeight(1).width('100%').scrollBar(BarState.Off).align(Alignment.TopStart)
    }.id('appearancePanel').width('100%').height('100%').backgroundColor(this.tv().bg)
  }
  @Builder appLanguagePicker() {
    Column() {
      PageHeader({ title: this.t('应用语言'), themeKey: this.themeKey, backLabel: this.t('返回'), onBack: (): void => { this.requestBack(); } })
      if (!this.ready) {
        this.settingsLoadingState()
      } else if (this.loadError) {
        Column() { this.loadErrorBanner() }.width('100%').layoutWeight(1).padding(20).justifyContent(FlexAlign.Center)
      } else {
        Scroll() {
          Column({ space: 12 }) {
            ForEach(APP_LANGUAGE_OPTIONS, (option: AppLanguageOption) => {
              Row({ space: 12 }) {
                Column({ space: 4 }) {
                  Text(this.languageLabel(option.id)).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
                  if (option.id === 'system') {
                    Text(this.languageDescription(option.id)).fontSize(12).fontColor(this.tv().muted).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
                  }
                  Text(appLanguageOptionPreview(option.id, this.systemLanguage)).id('languagePreview_' + option.key).fontSize(13).fontColor(this.tv().muted).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
                }.alignItems(HorizontalAlign.Start).layoutWeight(1)
                Row() { if (this.languageDraft === option.id) { AppIcon({ name: 'check', iconSize: 14, tone: 'accent', themeKey: this.themeKey }) } }
                  .width(22).height(22).borderRadius(11).justifyContent(FlexAlign.Center)
                  .backgroundColor(Color.Transparent)
                  .border({ width: 1.5, color: this.languageDraft === option.id ? this.tv().accent : this.tv().muted })
              }.id('languageOption_' + option.key).width('100%').padding({ left: 12, right: 12, top: 10, bottom: 10 }).constraintSize({ minHeight: 56 })
                .backgroundColor(this.languageDraft === option.id ? this.tv().surface : this.tv().surfaceAlt)
                .border({ width: this.languageDraft === option.id ? 2 : 1, color: this.languageDraft === option.id ? this.tv().primary : this.tv().border }).borderRadius(16)
                .shadow({ radius: 12, color: this.languageDraft === option.id ? '#18000000' : '#0f000000', offsetY: 4 })
                .stateStyles({ normal: { .backgroundColor(this.languageDraft === option.id ? this.tv().surface : this.tv().surfaceAlt) }, pressed: { .backgroundColor(this.tv().accentSoft) } })
                .accessibilityText(this.languageLabel(option.id) + (this.languageDraft === option.id ? this.t('，已选择') : '')).enabled(this.settingsUsable() && !this.settingsSaving()).onClick(() => { this.languageDraft = option.id; })
            }, (option: AppLanguageOption) => option.id)
          }.padding({ left: 20, right: 20, top: 4, bottom: 12 }).width('100%')
        }.layoutWeight(1).width('100%').scrollBar(BarState.Off).align(Alignment.TopStart)
        Column() {
          Button(this.t('应用并保存')).id('languageConfirm').width('100%').height(48).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary).borderRadius(24).shadow({ radius: 12, color: '#18000000', offsetY: 4 }).enabled(this.settingsUsable() && !this.settingsSaving()).onClick(() => { this.confirmAppLanguage(); })
        }.width('100%').padding({ left: 20, right: 20, top: 8, bottom: 24 })
      }
    }.id('languagePanel').width('100%').height('100%').backgroundColor(this.tv().bg)
  }
  @Builder loadErrorBanner() {
    Column({ space: 8 }) {
      Text(this.t('个人设置加载失败')).id('settingsLoadErrorTitle').width('100%').fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.tv().dangerText)
      Text(this.loadError).id('settingsLoadError').width('100%').fontSize(13).fontColor(this.tv().dangerText).lineHeight(20)
      Button(this.t('重试')).id('settingsLoadRetry').height(44).constraintSize({ minWidth: 44 }).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary).borderRadius(22).padding({ left: 22, right: 22 }).enabled(!this.loading).onClick(() => { this.load(); })
    }.id('settingsLoadErrorCard').width('100%').padding(12).backgroundColor(this.tv().dangerSoft).borderRadius(16)
  }
  @Builder settingsLoadingState() {
    Column({ space: 10 }) {
      LoadingProgress().width(28).height(28).color(this.tv().accent)
      Text(this.t('正在读取本地设置')).fontSize(13).fontColor(this.tv().muted)
    }.id('settingsLoadingState').width('100%').layoutWeight(1).justifyContent(FlexAlign.Center)
  }
  private applyRemoteNetworkSnapshot(snapshot: RemoteSpeechScopeSnapshot): void {
    this.remoteNetworkEnabled = snapshot.enabled;
    this.remoteNetworkScopesChecked = snapshot.checked;
    this.remoteNetworkReady = snapshot.ready; this.remoteNetworkReadFinished = true;
    this.remoteNetworkIdentity = snapshot.identity;
  }
  private async loadRemoteNetworkPermission(): Promise<void> {
    if (this.privacyRevokeSaving) { return; }
    const generation = ++this.remoteNetworkReadGeneration;
    this.remoteNetworkReady = false; this.remoteNetworkReadFinished = false;
    try {
      const snapshot = await RemoteSpeechScopeCatalog.status();
      if (this.disposed || !this.pageActive || generation !== this.remoteNetworkReadGeneration) { return; }
      this.applyRemoteNetworkSnapshot(snapshot);
      if (!this.remoteNetworkDisableRetry) { this.remoteNetworkSaveError = false; }
    } catch (_) {
      if (!this.disposed && this.pageActive && generation === this.remoteNetworkReadGeneration) {
        this.remoteNetworkEnabled = false; this.remoteNetworkScopesChecked = false; this.remoteNetworkReadFinished = true;
        this.remoteNetworkIdentity = '';
      }
    }
  }
  private async saveRemoteNetworkPermission(enabled: boolean, retry: boolean = false): Promise<void> {
    if (this.privacyRevokeSaving || this.disposed || !this.pageActive || this.section !== 'multiRole' ||
        (enabled && (!this.remoteNetworkReady || !this.remoteNetworkIdentity)) ||
        (!retry && (enabled ? this.remoteNetworkScopesChecked : !this.remoteNetworkEnabled))) { return; }
    const identity = this.remoteNetworkIdentity;
    this.privacyRevokeSaving = true; this.remoteNetworkSaveError = false; this.remoteNetworkDisableRetry = false;
    this.remoteNetworkReadGeneration++;
    try {
      await RemoteSpeechScopeCatalog.setChecked(enabled, identity);
      const actual = await RemoteSpeechScopeCatalog.status();
      if (!this.disposed) {
        this.applyRemoteNetworkSnapshot(actual);
        if (actual.enabled !== enabled || (enabled && !actual.checked)) {
          this.remoteNetworkSaveError = true; this.remoteNetworkDisableRetry = !enabled;
          if (this.pageActive) { this.toast(this.t('授权范围已变化或保存失败，请检查后重试')); }
        }
      }
    } catch (_) {
      if (!this.disposed) {
        try { this.applyRemoteNetworkSnapshot(await RemoteSpeechScopeCatalog.status()); }
        catch (_) { this.remoteNetworkReady = false; this.remoteNetworkScopesChecked = false; this.remoteNetworkIdentity = ''; }
        this.remoteNetworkSaveError = true; this.remoteNetworkDisableRetry = !enabled;
        if (this.pageActive) { this.toast(this.t('授权范围已变化或保存失败，请检查后重试')); }
      }
    } finally { this.privacyRevokeSaving = false; this.remoteNetworkControlEpoch++; }
  }
  @Builder multiRoleSettingsPanel() {
    Column() {
      PageHeader({ title: this.t('多角色朗读设置'), subtitle: this.t('配置音色、人物档案与分析模型'), themeKey: this.themeKey, backLabel: this.t('返回'), onBack: (): void => { this.requestBack(); } })
      Scroll() {
        Column({ space: 12 }) {
          if (!this.ready) {
            Column({ space: 10 }) {
              LoadingProgress().width(28).height(28).color(this.tv().accent)
              Text(this.t('正在读取本地设置')).fontSize(13).fontColor(this.tv().muted)
            }.id('settingsLoadingState').width('100%').padding({ top: 16, bottom: 16 }).justifyContent(FlexAlign.Center)
          } else if (this.loadError) {
            Column() { this.loadErrorBanner() }.width('100%').justifyContent(FlexAlign.Center)
          } else {
            // The subtitle must read reactive state directly; passing a computed
            // string to a by-value @Builder parameter freezes its first value.
            Row({ space: 12 }) {
              Row() { AppIcon({ name: 'audio-lines', iconSize: 20, themeKey: this.themeKey }) }.width(36).height(36).backgroundColor(Color.Transparent).justifyContent(FlexAlign.Center)
              Column({ space: 4 }) {
                Text(this.t('音色管理')).fontSize(16).fontColor(this.tv().text)
                Text(this.voiceSummary()).fontSize(12).fontColor(this.tv().muted).maxLines(2).id('multiRoleVoiceCount')
              }.alignItems(HorizontalAlign.Start).layoutWeight(1)
              AppIcon({ name: 'chevron-right', iconSize: 16, themeKey: this.themeKey })
            }.id('multiRoleVoiceManager').padding({ left: 12, right: 12, top: 10, bottom: 10 }).width('100%').constraintSize({ minHeight: 56 }).backgroundColor(this.tv().surface).borderRadius(16).stateStyles({ normal: { .backgroundColor(this.tv().surface) }, pressed: { .backgroundColor(this.tv().surfaceAlt) } }).onClick(() => this.onOpen('VoiceManager', settingsIslandParams()))
            Row() { this.row('book-open', '人物档案', '多角色开关与已识别书籍', () => this.onOpen('CastLibrary', settingsIslandParams())) }.id('multiRoleCastLibrary').width('100%')
            Row() { this.row('sparkles', '分析模型', this.analysisModel, () => this.onOpen('AnalysisSettings', settingsIslandParams())) }.id('multiRoleAnalysis').width('100%')
            Row() { this.row('import', '音色导入与插件', '内置音色开箱可用，插件与自定义接口按需导入', () => this.onOpen('Settings', settingsIslandParams('voices'))) }.id('multiRolePlugins').width('100%')
          }
        }.padding({ left: 20, right: 20, top: 8, bottom: 24 }).width('100%')
      }.layoutWeight(1).width('100%').align(Alignment.TopStart).scrollBar(BarState.Off)
    }.id('multiRolePanel').width('100%').height('100%').backgroundColor(this.tv().bg)
  }
  private async removePendingVoiceCatalog(source:string):Promise<void>{
    if(this.busy||!this.settingsUsable())return;this.busy=true;
    try{
      const choice=await this.getUIContext().getPromptAction().showDialog({title:this.pendingLabel('移除待授权目录？','移除待授權目錄？','Remove pending catalog?'),buttons:[{text:this.t('取消'),color:$r('app.color.app_dialog_cancel')},{text:this.t('移除'),color:$r('app.color.app_dialog_danger')}]});
      if(choice.index!==1)return;
      await PendingVoiceCatalogStore.remove(source);
      if(!this.disposed){this.pendingVoiceCatalogs=await PendingVoiceCatalogStore.list();if(this.pendingVoiceExpanded===source)this.pendingVoiceExpanded='';}
    }catch(_){this.toast(this.t('操作失败，请重试'));}finally{this.busy=false;}
  }
  private pendingLabel(zh:string,hant:string,en:string):string {return this.uiLanguage==='en'?en:this.uiLanguage==='zh-Hant'?hant:zh;}
  @Builder pluginManager() {
    Column({ space: 8 }) {
      this.pluginEntry('download', '导入本地离线模型', '选择获授权的 sherpa-onnx VITS / Matcha ZIP，无需登录', () => this.importLocalModel())
      this.pluginEntry('import', '导入朗读插件', '支持 .qyplugin，在线声音按服务方规则使用', () => this.importPlugin())
      this.pluginEntry('audio-lines', '导入音色配置', this.pendingLabel('导入音色 JSON 配置或待授权目录','匯入音色 JSON 設定或待授權目錄','Import voice JSON or pending catalog'), () => this.importVoices())
      if(this.pendingVoiceCatalogs.length>0){
        Text(this.pendingLabel('待授权音色目录（不可朗读）','待授權音色目錄（不可朗讀）','Pending voice catalogs (not playable)')).fontSize(14).fontColor(this.tv().muted).width('100%').margin({top:2})
        ForEach(this.pendingVoiceCatalogs,(doc:PendingVoiceCatalog)=>{
          Column({space:6}){
            Row({space:8}){
              Column({space:3}){
                Text(doc.source+' · '+doc.voiceCount).fontSize(16).fontColor(this.tv().text)
                Text(this.pendingLabel('待官方授权 / 未适配','待官方授權 / 未適配','Awaiting authorized integration')).fontSize(12).fontColor(this.tv().muted)
              }.alignItems(HorizontalAlign.Start).layoutWeight(1).onClick(()=>{this.pendingVoiceExpanded=this.pendingVoiceExpanded===doc.source?'':doc.source;})
              Button(this.pendingVoiceExpanded===doc.source?this.pendingLabel('收起','收合','Hide'):this.pendingLabel('查看','查看','View')).height(44).fontSize(12).backgroundColor(Color.Transparent).fontColor(this.tv().text).onClick(()=>{this.pendingVoiceExpanded=this.pendingVoiceExpanded===doc.source?'':doc.source;})
              Button({type:ButtonType.Circle}){AppIcon({name:'trash-2',iconSize:16,tone:'danger',themeKey:this.themeKey})}.width(44).height(44).padding(0).backgroundColor(Color.Transparent).enabled(!this.busy&&this.settingsUsable()).onClick(()=>this.removePendingVoiceCatalog(doc.source))
            }.width('100%')
            if(this.pendingVoiceExpanded===doc.source){
              ForEach(doc.voices,(row:PendingVoiceRow)=>{
                Column({space:2}){
                  Text(row.name+' · '+row.gender+' '+row.ages.join('/')).fontSize(14).fontColor(this.tv().text)
                  Text(row.description).fontSize(12).fontColor(this.tv().muted)
                  Text(row.originalVoiceId+' · '+row.originalName).fontSize(11).fontColor(this.tv().muted)
                }.alignItems(HorizontalAlign.Start).width('100%').padding({top:4,bottom:4})
              },(row:PendingVoiceRow):string=>row.originalVoiceId)
            }
          }.padding(12).backgroundColor(this.tv().surface).borderRadius(14).width('100%')
        },(doc:PendingVoiceCatalog):string=>doc.source)
      }
      Text(this.t('已安装插件')).fontSize(14).fontColor(this.tv().muted).width('100%').margin({ top: 2 })
      ForEach(this.plugins, (record: PluginRecord) => {
        Column({ space: 8 }) {
          Row() { Column({ space: 2 }) { Text(record.manifest.name).fontSize(16).fontColor(this.tv().text); Text(this.t('版本 ') + record.manifest.version).fontSize(12).fontColor(this.tv().muted) }.alignItems(HorizontalAlign.Start).layoutWeight(1); Button({ type: ButtonType.Circle }) { Row() { AppIcon({ name: 'trash-2', iconSize: 16, tone: 'danger', themeKey: this.themeKey }) }.width(36).height(36).justifyContent(FlexAlign.Center).backgroundColor(Color.Transparent) }.width(44).height(44).padding(0).backgroundColor(Color.Transparent).accessibilityText(this.t('移除这个插件？')).enabled(!this.busy && this.settingsUsable()).onClick(() => { this.removePlugin(record); }) }
          Text(record.manifest.contributes?.tts ? record.manifest.contributes.tts.voices.length + this.t(' 款在线音色') : this.t('多角色配置入口')).fontSize(12).fontColor(this.tv().muted).width('100%')
          Row({ space: 2 }) { ForEach(record.manifest.actions || [], (action: PluginAction) => {
            if (action.id === 'login_huawei' || action.id === 'logout_huawei' || action.id === 'clear_synthesis_cache') { Button(action.label).height(32).constraintSize({ minWidth: 44 }).fontSize(12).backgroundColor(Color.Transparent).fontColor(this.tv().text).padding({ left: 4, right: 4 }).borderRadius(16).margin({ left: 1, right: 1 }).responseRegion({ x: 0, y: -6, width: '100%', height: 44 }).enabled(!this.busy).onClick(() => this.pluginAction(record, action.handler)) }
          }) }.width('100%').justifyContent(FlexAlign.Center)
        }.padding(12).backgroundColor(this.tv().surface).borderRadius(14).width('100%')
      }, (record: PluginRecord) => record.manifest.id)
    }.width('100%')
  }
  @Builder pluginEntry(icon: string, title: string, subtitle: string, action: () => void) {
    Row({ space: 10 }) {
      Row() { AppIcon({ name: icon, iconSize: 18, tone: icon === 'download' ? 'accent' : 'normal', themeKey: this.themeKey }) }.width(32).height(32).backgroundColor(Color.Transparent).justifyContent(FlexAlign.Center)
      Column({ space: 3 }) { Text(this.t(title)).fontSize(15).fontWeight(FontWeight.Medium).fontColor(this.tv().text); Text(this.t(subtitle)).fontSize(12).fontColor(this.tv().muted).maxLines(2) }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      AppIcon({ name: 'chevron-right', iconSize: 16, themeKey: this.themeKey })
    }.padding({ left: 12, right: 12, top: 8, bottom: 8 }).width('100%').backgroundColor(this.tv().surface).borderRadius(14).constraintSize({ minHeight: 56 }).stateStyles({ normal: { .backgroundColor(this.tv().surface) }, pressed: { .backgroundColor(this.tv().surfaceAlt) } }).enabled(!this.busy && this.settingsUsable()).onClick(action)
  }
  private screenTimeoutLabel(value: number): string {
    return value === 0 ? this.t('保持常亮') : value / 60 + this.t(' 分钟');
  }
  // Keep both custom MenuItem builders within this component's UI context.
  @Builder centeredSelectLabel(label: string, index: number, selected: boolean) {
    Row() {
      Text(label).id('centeredSelectLabel_' + index).width(CENTERED_SELECT_LABEL_WIDTH)
        .fontSize(14).fontColor(selected ? this.tv().accent : this.tv().text)
        .fontWeight(selected ? FontWeight.Medium : FontWeight.Normal).textAlign(TextAlign.Center)
    }.width(CENTERED_SELECT_MENU_WIDTH).constraintSize({ minHeight: 44 })
      .padding({ left: 8, right: 8 }).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
      .hitTestBehavior(HitTestMode.None)
  }
  @Builder centeredSelectOption(label: string, index: number, selected: boolean, action: (index: number) => void) {
    MenuItem(() => { this.centeredSelectLabel(label, index, selected) }).id('centeredSelectOption_' + index).width(CENTERED_SELECT_MENU_WIDTH).constraintSize({ minHeight: 44 })
      .borderRadius(selected ? 8 : 0).backgroundColor(selected ? this.tv().accentSoft : this.tv().surface)
      .selected(selected).selectIcon(false).enabled(this.settingsUsable() && !this.settingsSaving()).focusable(true)
      .accessibilityText(label).accessibilitySelected(selected)
      .onChange((checked: boolean) => { if (checked && this.settingsUsable() && !this.settingsSaving()) { action(index); } })
  }
  @Builder pageMotionMenu() {
    Menu() {
      ForEach(PAGE_MOTIONS, (motion: PageMotionInfo, index: number) => {
        this.centeredSelectOption(this.t(motion.label), index, motion.id === this.pageMotion, (index: number): void => { this.savePageMotion(index); })
      }, (motion: PageMotionInfo): string => motion.id)
    }.width(CENTERED_SELECT_MENU_WIDTH + 8).backgroundColor(this.tv().surface)
  }
  @Builder screenTimeoutMenu() {
    Menu() {
      ForEach(SCREEN_TIMEOUT_VALUES, (value: number, index: number) => {
        this.centeredSelectOption(this.screenTimeoutLabel(value), index, value === this.screenTimeout, (index: number): void => { this.saveScreenTimeout(index); })
      }, (value: number): string => value.toString())
    }.width(CENTERED_SELECT_MENU_WIDTH + 8).backgroundColor(this.tv().surface)
  }
  @Builder otherPreferences() {
    Column({ space: 10 }) {
      Row({ space: 12 }) {
        Text(this.t('随机阅读')).fontSize(16).fontColor(this.tv().text).layoutWeight(1)
        Toggle({ type: ToggleType.Switch, isOn: this.shelfRandomReadingVisible }).id('shelfRandomReadingSwitch')
          .selectedColor(this.tv().accent).width(40).height(24).responseRegion({ x: -4, y: -12, width: 48, height: 48 })
          .accessibilityText(this.t('随机阅读')).enabled(this.settingsUsable() && !this.settingsSaving())
          .onChange((value: boolean) => { this.saveShelfReadingVisibility('shelfRandomReadingVisible', value); })
      }.padding({ left: 12, right: 12, top: 10, bottom: 10 }).backgroundColor(this.tv().surface).borderRadius(16).width('100%').constraintSize({ minHeight: 48 }).alignItems(VerticalAlign.Center)
      Row({ space: 12 }) {
        Text(this.t('最近阅读')).fontSize(16).fontColor(this.tv().text).layoutWeight(1)
        Toggle({ type: ToggleType.Switch, isOn: this.shelfRecentReadingVisible }).id('shelfRecentReadingSwitch')
          .selectedColor(this.tv().accent).width(40).height(24).responseRegion({ x: -4, y: -12, width: 48, height: 48 })
          .accessibilityText(this.t('最近阅读')).enabled(this.settingsUsable() && !this.settingsSaving())
          .onChange((value: boolean) => { this.saveShelfReadingVisibility('shelfRecentReadingVisible', value); })
      }.padding({ left: 12, right: 12, top: 10, bottom: 10 }).backgroundColor(this.tv().surface).borderRadius(16).width('100%').constraintSize({ minHeight: 48 }).alignItems(VerticalAlign.Center)
      Row({ space: 12 }) { Text(this.t('与其他应用同时播放')).fontSize(16).fontColor(this.tv().text).layoutWeight(1); Toggle({ type: ToggleType.Switch, isOn: this.mix }).selectedColor(this.tv().accent).width(40).height(24).responseRegion({ x: -4, y: -12, width: 48, height: 48 }).accessibilityText(this.t('与其他应用同时播放')).enabled(this.settingsUsable() && !this.settingsSaving()).onChange((value: boolean) => { this.saveMixAudio(value); }) }.id('mixAudioRow').padding({ left: 12, right: 12, top: 10, bottom: 10 }).backgroundColor(this.tv().surface).borderRadius(16).width('100%').constraintSize({ minHeight: 48 }).alignItems(VerticalAlign.Center)
    }.id('otherSettingsPanel').width('100%')
  }
  @Builder readingPreferences() {
    Column({ space: 12 }) {
      Column() {
        Row() {
          Text(this.t('翻页动画')).fontSize(16).fontColor(this.tv().text).layoutWeight(1)
          Button({ type: ButtonType.Normal }) {
            Row({ space: 6 }) {
              Text(this.t(pageMotionLabel(this.pageMotion))).id('pageMotionValue').fontSize(14).fontColor(this.tv().text).fontWeight(FontWeight.Medium).maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
              Polygon({ width: 10, height: 6 }).points([[0, 0], [10, 0], [5, 6]]).fill(this.tv().text).strokeWidth(0)
                .hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
            }.alignItems(VerticalAlign.Center).hitTestBehavior(HitTestMode.None)
          }.id('pageMotionSelect').height(36).constraintSize({ minWidth: 48, maxWidth: '58%' }).borderRadius(18)
            .padding({ left: 12, right: 12 }).backgroundColor(this.tv().field).responseRegion({ x: 0, y: -6, width: '100%', height: 48 })
            .accessibilityText(this.t('翻页动画') + '：' + this.t(pageMotionLabel(this.pageMotion)))
            .enabled(this.settingsUsable() && !this.settingsSaving())
            .bindMenu(this.pageMotionMenu, { placement: Placement.BottomRight })
        }.id('pageMotionEntry').width('100%').constraintSize({ minHeight: 48 }).alignItems(VerticalAlign.Center)
        Row() { Text(this.t('音量键翻页')).fontSize(16).fontColor(this.tv().text).layoutWeight(1); Toggle({ type: ToggleType.Switch, isOn: this.volumePages }).id('volumePageSwitch').selectedColor(this.tv().accent).width(40).height(24).responseRegion({ x: -4, y: -12, width: 48, height: 48 }).accessibilityText(this.t('音量键翻页')).enabled(this.settingsUsable() && !this.settingsSaving()).onChange((value: boolean) => { this.saveVolumePages(value); }) }.width('100%').constraintSize({ minHeight: 48 }).alignItems(VerticalAlign.Center)
        Row() {
          Text(this.t('书签从本页句首截取')).fontSize(16).fontColor(this.tv().text).layoutWeight(1)
          Toggle({ type: ToggleType.Switch, isOn: this.bookmarkPageSentence }).id('bookmarkPageSentenceSwitch')
            .selectedColor(this.tv().accent).width(40).height(24).responseRegion({ x: -4, y: -12, width: 48, height: 48 })
            .enabled(this.settingsUsable() && !this.settingsSaving())
            .accessibilityText(this.t('书签从本页句首截取'))
            .onChange((value: boolean) => { this.saveBookmarkPageSentence(value); })
        }.width('100%').constraintSize({ minHeight: 48 }).alignItems(VerticalAlign.Center)
        Row() {
          Text(this.t('阅读时隐藏状态栏')).fontSize(16).fontColor(this.tv().text).layoutWeight(1)
          Toggle({ type: ToggleType.Switch, isOn: this.hideReadingStatusBar }).id('hideReadingStatusBarCheckbox')
            .selectedColor(this.tv().accent).width(40).height(24).responseRegion({ x: -4, y: -12, width: 48, height: 48 })
            .enabled(this.settingsUsable() && !this.settingsSaving())
            .accessibilityText(this.t('阅读时隐藏状态栏'))
            .onChange((value: boolean) => { this.saveHideReadingStatusBar(value); })
        }.width('100%').constraintSize({ minHeight: 48 }).alignItems(VerticalAlign.Center)
        Row() {
          Text(this.t('屏幕关闭时长')).fontSize(16).fontColor(this.tv().text).layoutWeight(1)
          Button({ type: ButtonType.Normal }) {
            Row({ space: 6 }) {
              Text(this.screenTimeoutLabel(this.screenTimeout)).id('screenTimeoutValue').fontSize(14).fontColor(this.tv().text).fontWeight(FontWeight.Medium).maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
              Polygon({ width: 10, height: 6 }).points([[0, 0], [10, 0], [5, 6]]).fill(this.tv().text).strokeWidth(0)
                .hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
            }.alignItems(VerticalAlign.Center).hitTestBehavior(HitTestMode.None)
          }.id('screenTimeoutSelect').height(36).constraintSize({ minWidth: 48, maxWidth: '58%' }).borderRadius(18)
            .padding({ left: 12, right: 12 }).backgroundColor(this.tv().field).responseRegion({ x: 0, y: -6, width: '100%', height: 48 })
            .accessibilityText(this.t('屏幕关闭时长') + '：' + this.screenTimeoutLabel(this.screenTimeout))
            .enabled(this.settingsUsable() && !this.settingsSaving())
            .bindMenu(this.screenTimeoutMenu, { placement: Placement.BottomRight })
        }.width('100%').constraintSize({ minHeight: 48 }).alignItems(VerticalAlign.Center)
      }.padding(12).width('100%').backgroundColor(this.tv().surface).borderRadius(16)
    }.width('100%')
  }
  private showAbout(): void {
    this.onOpen('About', settingsIslandParams('', '', this.uiLanguage));
  }

  build() {
    Stack() {
      Stack() {
      if (this.section === 'shelf') { this.shelfStylePicker() }
      else if (this.section === 'multiRole') { this.multiRoleSettingsPanel() }
      else if (this.section === 'language') { this.appLanguagePicker() }
      else if (this.section === 'appearance') { this.appearancePicker() }
      else if (this.section === 'account') { this.accountPage() }
      else {
      Column() {
        PageHeader({ title: this.t(this.section === 'voices' ? '音色导入与插件' : this.section === 'reader' ? '书籍设置' : this.section === 'other' ? '其他设置' : '个人设置'), subtitle: this.t(this.section === 'voices' ? '连接喜欢的声音' : '按你的习惯阅读'), themeKey: this.themeKey, backLabel: this.t('返回'), onBack: (): void => { this.requestBack(); } })
        if (!this.ready) {
          this.settingsLoadingState()
        } else {
          Scroll(this.scroller) {
          Column() {
            Column({ space: 12 }) {
              if (this.loadError) {
                this.loadErrorBanner()
                if (this.section === '') { this.accountEntryCard() }
                Row() { this.row('settings-2', '应用外观', this.appearanceLabel(this.appearanceMode), () => this.openAppearancePicker()) }.id('appearanceFallbackEntry').width('100%')
                Row() { this.row('book-open', '关于', '应用信息、隐私与开源许可', () => this.showAbout()) }.id('settingsAboutFallback').width('100%')
              } else if (this.section === 'voices') { this.pluginManager() }
              else if (this.section === 'reader') { this.readingPreferences() }
              else if (this.section === 'other') { this.otherPreferences() }
              else {
                Column({ space: 10 }) {
                  this.accountEntryCard()
                  Row() { this.row('list', '书架类型', shelfModeLabel(this.shelf) + ' · 点按预览并切换', () => { this.openShelfStyle(); }) }.id('shelfStyleEntry').width('100%')
                  Row() { this.row('sliders-horizontal', '替换规则', '全局文字替换与外部规则导入', () => this.openReplacementRules()) }.id('globalRulesExpand').width('100%')
                  Row() { this.row('audio-lines', '多角色朗读设置', '音色 · 人物档案 · 分析模型 · 插件', () => { this.openMultiRoleSettings(); }) }.id('multiRoleExpand').width('100%')
                  Row({ space: 12 }) {
                    Row() { AppIcon({ name: 'type', iconSize: 20, themeKey: this.themeKey }) }.width(36).height(36).backgroundColor(Color.Transparent).justifyContent(FlexAlign.Center)
                    Column({ space: 4 }) {
                      Text(this.t('应用语言')).fontSize(16).fontColor(this.tv().text)
                      Text(appLanguageSummary(this.appLanguage, this.uiLanguage, this.systemLanguage)).fontSize(12).fontColor(this.tv().muted).maxLines(2)
                    }.alignItems(HorizontalAlign.Start).layoutWeight(1)
                    AppIcon({ name: 'chevron-right', iconSize: 16, themeKey: this.themeKey })
                  }.padding({ left: 12, right: 12, top: 10, bottom: 10 }).width('100%').constraintSize({ minHeight: 56 }).backgroundColor(this.tv().surface).borderRadius(16).stateStyles({ normal: { .backgroundColor(this.tv().surface) }, pressed: { .backgroundColor(this.tv().surfaceAlt) } }).onClick(() => { this.openLanguagePicker(); }).id('appLanguageEntry')
                  Row() { this.row('settings-2', '应用外观', this.appearanceLabel(this.appearanceMode), () => this.openAppearancePicker()) }.id('appearanceEntry').width('100%')
                  Row() { this.row('settings-2', '其他设置', '随机阅读 · 最近阅读 · 同时播放', () => this.openOtherSettings()) }.id('otherSettingsEntry').width('100%')
                  Row() { this.row('book-open', '关于', '应用信息、隐私与开源许可', () => this.showAbout()) }.id('settingsAbout').width('100%')
                  this.communityLinks()
                }.id('personalSettingsList').width('100%').alignItems(HorizontalAlign.Center)
              }
              if (this.status) { Text(this.status).fontSize(12).fontColor(this.statusError ? this.tv().dangerText : this.tv().muted).width('100%').lineHeight(22) }
            }.width('100%').constraintSize({ maxWidth: this.section === 'voices' ? '100%' : SETTINGS_CARD_MAX_WIDTH }).alignItems(HorizontalAlign.Center)
          }.width('100%').padding({ left: this.section === 'voices' ? 20 : READER_FLOATING_SHEET_SIDE, right: this.section === 'voices' ? 20 : READER_FLOATING_SHEET_SIDE, bottom: 24 }).alignItems(HorizontalAlign.Center)
          }.layoutWeight(1).width('100%').align(this.section === 'voices' ? Alignment.TopStart : Alignment.Top).scrollBar(BarState.Off)
        }
      }.width('100%').height('100%').backgroundColor(this.tv().bg)
      }
      }.width('100%').height('100%').padding({ top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0), bottom: Math.max(0, this.navigationInset) }).enabled(!this.loginVisible).accessibilityLevel(this.loginVisible ? 'no-hide-descendants' : 'auto')
      if (this.loginVisible && this.controller !== undefined) {
        ForEach([this.login], (request: LoginRequest) => {
          Column() {
            Row({ space: 8 }) {
              Text(request.title || this.t('登录服务')).fontSize(18).fontColor(this.tv().text).layoutWeight(1)
              Button(this.t('关闭')).height(48).constraintSize({ minWidth: 48 }).backgroundColor(Color.Transparent).fontColor(this.tv().text).enabled(!this.loginClosing).onClick(() => this.cancelPluginLogin(request.requestId))
              Button(this.t('完成')).height(48).constraintSize({ minWidth: 48 }).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).enabled(!this.loginClosing).onClick(() => this.completePluginLogin(request.requestId))
            }.padding(16).width('100%')
            if (this.loginError) { Text(this.loginError).id('pluginLoginError').fontSize(13).fontColor(this.tv().dangerText).padding({ left: 16, right: 16, bottom: 10 }).width('100%') }
            Web({ src: request.url, controller: this.controller as webview.WebviewController, incognitoMode: true }).id('pluginLoginWeb').layoutWeight(1).width('100%').javaScriptAccess(true).domStorageAccess(true).fileAccess(false)
              .onLoadIntercept((event) => {
                if (!this.loginVisible || this.login.requestId !== request.requestId) { return true; }
                const url = event?.data.getRequestUrl() || '';
                return Plugins.loginNavigation(url, request.requestId, event?.data.isMainFrame() === true);
              })
              .onPageEnd((event) => { if (this.loginVisible && this.login.requestId === request.requestId) { this.loginUrl = event?.url || ''; } })
              .onErrorReceive((event) => { if (this.loginVisible && this.login.requestId === request.requestId && event?.request.isMainFrame()) { this.loginError = this.t('登录页面加载失败，请检查网络后重试，或关闭后重新打开'); } })
          }.width('100%').height('100%').padding({ top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0), bottom: Math.max(0, this.navigationInset) }).backgroundColor(this.tv().surface).background(this.tv().surface, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
        }, (request: LoginRequest) => request.requestId)
      }
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.navigationInset >= 0 ? LayoutPolicy.matchParent : '100%')).backgroundColor(this.pageBacking())
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : [])
      .background(this.pageBacking(), { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
  }
}

@Component
struct SettingsSelfDestination {
  @Prop params: SettingsIslandParams = new SettingsIslandParams();
  @Prop hostVisible: boolean = false;
  @State private localVisible: boolean = false;
  private gate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onActivate: (gate: ReplacementRulesBackGate) => void = (_: ReplacementRulesBackGate): void => {};
  onTerminalHide: (gate: ReplacementRulesBackGate) => void = (_: ReplacementRulesBackGate): void => {};
  onPop: (gate: ReplacementRulesBackGate, committed: boolean) => void = (_: ReplacementRulesBackGate, __: boolean): void => {};
  onOpen: (gate: ReplacementRulesBackGate, name: string, params: SettingsIslandParams) => void = (_: ReplacementRulesBackGate, __: string, ___: SettingsIslandParams): void => {};
  private shown(): void { this.localVisible = true; this.onActivate(this.gate); }
  private hidden(): void { this.localVisible = false; this.onTerminalHide(this.gate); }
  private back(): void { if (!this.gate.handle()) { this.onPop(this.gate, false); } }
  build() {
    NavDestination() {
      SettingsContent({ active: this.hostVisible && this.localVisible, params: this.params, backGate: this.gate,
        onExit: (): void => this.back(), onCommitExit: (): void => this.onPop(this.gate, true),
        onOpen: (name: string, params: SettingsIslandParams): void => this.onOpen(this.gate, name, params) })
    }.hideTitleBar(true)
      .onWillShow((): void => this.shown()).onShown((): void => this.shown())
      .onWillHide((): void => { this.localVisible = false; })
      .onHidden((): void => this.hidden()).onDisAppear((): void => this.hidden())
      .onBackPressed((): boolean => { this.back(); return true; })
  }
}
@Component
export struct SettingsIslandHost {
  route: AppRoutePort = unboundAppRoute();
  @Prop hostVisible: boolean = false;
  @Prop navigationShown: boolean = true;
  @Prop params: AppRouteParams = {};
  private rulesPath: NavPathStack = new NavPathStack();
  private rootGate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  private rulesGate: ReplacementRulesBackGate | undefined = undefined;
  private poppingGate: ReplacementRulesBackGate | undefined = undefined;
  @State private rulesRouteOpen: boolean = false;
  @State private initialParams: SettingsIslandParams = new SettingsIslandParams();
  private committedRootExit: boolean = false;
  @StorageProp('appUiResolvedThemeKey') themeKey: string = APP_UI_THEME_KEY;
  private rulesPushing: boolean = false;
  private rulesPopping: boolean = false;
  aboutToAppear(): void {
    this.initialParams = settingsIslandParams(this.params.section || '');
    this.route.setBackHandler((): boolean => this.handleOuterBack());
  }
  aboutToDisappear(): void { this.route.setBackHandler(undefined); }
  private handleOuterBack(): boolean {
    if (this.rulesRouteOpen) { this.requestRulesBack(); return true; }
    return this.committedRootExit ? false : this.rootGate.handle();
  }
  private rootBack(committed: boolean = false): void {
    if (this.rulesRouteOpen || !this.hostVisible) { return; }
    // The central port invokes the registered gate itself. Only an actual
    // successful persistent mutation may bypass the root busy gate, once.
    this.committedRootExit = committed;
    try { this.route.back(); } finally { this.committedRootExit = false; }
  }
  private async openReaderFromIsland(owner: ReplacementRulesBackGate): Promise<void> {
    if (!this.hostVisible || !this.route.active() || !this.rulesRouteOpen || this.rulesPushing || this.rulesPopping || owner !== this.rulesGate) {
      throw new Error('Settings destination no longer owns this route');
    }
    // CastLibrary already owns its async opening gate while preparing the book.
    // The outer host must not consume/pop that inner route or fallback on failure.
    await this.route.push('Reader', { openListening: '1' });
  }
  private openIsland(name: string, params: SettingsIslandParams, owner: ReplacementRulesBackGate): void {
    if (this.rulesPushing || this.rulesPopping || !this.hostVisible || !knownSettingsIslandRoute(name, params)) { return; }
    const nested = this.rulesRouteOpen;
    if (owner !== (nested ? this.rulesGate : this.rootGate) || owner.handle()) { return; }
    this.rulesRouteOpen = true; this.rulesPushing = true;
    try { this.rulesPath.pushPath({ name, param: params }); }
    catch (_) { this.rulesPushing = false; if (!nested) { this.rulesRouteOpen = false; } }
  }
  private activateIsland(gate: ReplacementRulesBackGate): void { this.rulesGate = gate; this.rulesPushing = false; }
  private requestRulesBack(gate?: ReplacementRulesBackGate, committed: boolean = false): void {
    const top = this.rulesGate;
    if (!this.rulesRouteOpen || this.rulesPushing || this.rulesPopping || !top || (gate && gate !== top) || (!committed && top.handle())) { return; }
    this.rulesPopping = true; this.poppingGate = top;
    this.rulesPath.pop();
  }
  private finishIslandHide(gate: ReplacementRulesBackGate): void {
    if (gate === this.poppingGate) { this.rulesPopping = false; this.poppingGate = undefined; }
    if (!this.rulesRouteOpen || this.rulesPath.size() !== 0) { return; }
    this.rulesGate = undefined; this.poppingGate = undefined; this.rulesRouteOpen = false; this.rulesPopping = false; this.rulesPushing = false;
  }
  @Builder rulesDestination(name: string, param: Object) {
    if (name === 'Settings') {
      SettingsSelfDestination({ params: param as SettingsIslandParams, hostVisible: this.hostVisible,
        onActivate: (gate: ReplacementRulesBackGate): void => this.activateIsland(gate),
        onTerminalHide: (gate: ReplacementRulesBackGate): void => this.finishIslandHide(gate),
        onPop: (gate: ReplacementRulesBackGate, committed: boolean): void => this.requestRulesBack(gate, committed),
        onOpen: (gate: ReplacementRulesBackGate, name: string, params: SettingsIslandParams): void => this.openIsland(name, params, gate) })
    } else {
      SettingsIslandDestination({ name, params: param as SettingsIslandParams, hostVisible: this.hostVisible,
        onActivate: (gate: ReplacementRulesBackGate): void => this.activateIsland(gate),
        onTerminalHide: (gate: ReplacementRulesBackGate): void => this.finishIslandHide(gate),
        onPop: (gate: ReplacementRulesBackGate): void => this.requestRulesBack(gate),
        onPopCommitted: (gate: ReplacementRulesBackGate): void => this.requestRulesBack(gate, true),
        onOpen: (gate: ReplacementRulesBackGate, name: string, params: SettingsIslandParams): void => this.openIsland(name, params, gate),
        onOpenReader: (gate: ReplacementRulesBackGate): Promise<void> => this.openReaderFromIsland(gate) })
    }
  }
  build() {
    Navigation(this.rulesPath) {
      SettingsContent({ params: this.initialParams, active: this.hostVisible && !this.rulesRouteOpen, navigationShown: this.navigationShown, backGate: this.rootGate,
        onExit: (): void => this.rootBack(), onCommitExit: (): void => this.rootBack(true),
        onOpen: (name: string, params: SettingsIslandParams): void => this.openIsland(name, params, this.rootGate) })
    }.mode(NavigationMode.Stack).hideTitleBar(true).navDestination(this.rulesDestination)
      .width('100%').height('100%').backgroundColor(appThemeFor(this.themeKey).bg)
  }
}

@Entry
@Component
struct Settings {
  @State private visible: boolean = false;
  @State private params: AppRouteParams = {};
  private route: AppRoutePort = unboundAppRoute();
  aboutToAppear(): void {
    const initial = this.getUIContext().getRouter().getParams() as SettingsParams;
    this.params = { section: initial?.section || '' };
    this.route = new BoundAppRoute({ active: (): boolean => this.visible,
      push: async (name: AppRouteName, params: AppRouteParams): Promise<void> => {
        await this.getUIContext().getRouter().pushUrl({ url: 'pages/' + name, params });
      }, pop: (): void => this.getUIContext().getRouter().back(), popToIndex: (): void => {} });
  }
  onPageShow(): void { this.visible = true; }
  onPageHide(): void { this.visible = false; }
  onBackPress(): boolean { this.route.back(); return true; }
  build() {
    Stack() { SettingsIslandHost({ route: this.route, params: this.params, hostVisible: this.visible }) }.width('100%').height('100%')
  }
}

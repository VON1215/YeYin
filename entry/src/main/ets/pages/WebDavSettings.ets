import { appUiText } from '../service/AppUiText';
import { nativeDialogBackground, nativeDialogBlur } from '../service/NativeDialogAppearance';
import { i18n } from '@kit.LocalizationKit';
import { ReplacementRulesBackGate } from './ReplacementRules';
import { APP_LANGUAGE_PREFERENCE_KEY, DEFAULT_APP_LANGUAGE, resolveUiLanguage } from '../service/AppLanguage';
import { Library } from '../service/Library';
import { backupSummaryText } from '../model/BackupUiSummary';
import { PageHeader } from '../components/PageHeader';
import { AppIcon } from '../components/AppIcon';
import { webDavServerLabel, webDavCompositeFailureKind } from '../model/WebDav';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';
import { BackupSummary } from '../model/ReadingBackup';
import { WebDavSync, WebDavSettings as SavedWebDavSettings, WebDavProfile, WebDavProfilesState } from '../service/WebDavSync';
import { WebDavAutoProgress, WebDavAutoProgressStatus } from '../service/WebDavAutoProgress';
import { WindowStyle } from '../service/WindowStyle';
import { ReadingDataOperations } from '../service/ReadingDataOperations';
import { WebDavAutoReadingData } from '../service/WebDavAutoReadingData';
import { WebDavAutoCompositeV3, WebDavCompositeV3AutoState } from '../service/WebDavAutoCompositeV3';
import { ReadingDataArchive } from '../model/ReadingDataArchive';
import { ReadingDataRestoreResult } from '../service/ReadingDataArchiveService';
import { ProgressAutoProvider, WEBDAV_AUTO_PROGRESS_CONSENT_KEY, WEBDAV_AUTO_READING_DATA_CONSENT_KEY, WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY } from '../service/ProgressAutoProvider';
import { readingDataScopeText, readingDataPreviewText, readingDataResultText, readingDataLabel } from '../model/ReadingDataUi';

import { ReadingDataCompositeV3 } from '../model/ReadingDataCompositeV3';
import { ReadingDataCompositeOperationsV3, CompositeRestoreSelectionV3 } from '../service/ReadingDataCompositeOperationsV3';
import { LocalReadingDataV4 } from '../model/LocalReadingDataV4';
import { ReadingDataSyncOperationsV4, SyncRestoreResultV4 } from '../service/ReadingDataSyncOperationsV4';
import { compositeV3Scope, compositeV3PreviewText, compositeV3ResultText, compositeRestoreBlockText } from '../model/ReadingDataCompositeUiV3';

// Shared body for direct Router and native Navigation destinations.
@Component
export struct WebDavSettingsContent {
  @Prop @Watch('activeChanged') active: boolean = false;
  backGate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onExit: () => void = (): void => {};
  @StorageProp('appUiResolvedThemeKey') @Watch('uiThemeChanged') themeKey: string = APP_UI_THEME_KEY;
  @State endpoint: string = '';
  @State uiLanguage: string = 'zh-Hans';
  @State username: string = '';
  @State password: string = '';
  @State savedEndpoint: string = '';
  @State savedUsername: string = '';
  @State hasPassword: boolean = false;
  @State configLoaded: boolean = false;
  @State profiles: WebDavProfile[] = [];
  @State activeProfileId: string = '';
  @State profileSwitchRevision: number = 0;
  @State editingProfileId: string = '';
  @State profileName: string = '';
  @State editingConfig: boolean = false;
  @State busy: boolean = true;
  private loadingConfiguration: boolean = false;
  @State status: string = '';
  @State statusError: boolean = false;
  @State supported: boolean = WebDavSync.transportSupported();
  @State autoEnabled: boolean = false;
  @State legacyAutoSaved: boolean = false;
  @State autoSwitchValue: boolean = false;
  @State autoReady: boolean = false;
  @State autoBlockedByHuawei: boolean = false;
  @State autoMessage: string = '';
  @State fullEnabled: boolean = false;
  @State fullSaved: boolean = false;
  @State fullReady: boolean = false;
  @State fullMessage: string = '';
  @State legacyRetirement: string = 'none';
    @State compositeAutoEnabled: boolean = false;
  @State compositeAutoSaved: boolean = false;
  @State compositeAutoReady: boolean = false;
  @State compositeAutoState: WebDavCompositeV3AutoState = 'idle';
  @State navigationInset: number = -1;
  private shown: boolean = false;
  private updateNavigationInset(): void {
    const inset = WindowStyle.cachedStatusBottomInset();
    if (inset >= 0) { this.navigationInset = this.getUIContext().px2vp(inset); }
  }
  private refreshNavigationInset(): void {
    this.updateNavigationInset();
    // Palette settlement also captures real physical navigation avoidance.
    WindowStyle.settled().then((): void => { if (this.shown) { this.updateNavigationInset(); } });
  }
  private generation: number = 0;
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  private uiThemeChanged(): void { if (this.shown) { const t = this.tv(); WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg); } }
  aboutToAppear(): void { this.updateNavigationInset(); this.load(); this.backGate.handle = (): boolean => this.consumeBack(); this.activeChanged(); }
  aboutToDisappear(): void { this.shown = false; this.generation++; this.password = ''; this.backGate.handle = (): boolean => false; }
  private activeChanged(): void {
    if (this.shown === this.active) { return; }
    this.shown = this.active;
    if (!this.shown) { return; }
    this.uiThemeChanged(); this.refreshNavigationInset(); this.loadLanguage();
  }
  private consumeBack(): boolean {
    // Initial configuration discovery is local and read-oriented. It must
    // not trap the user on the page; invalidate its late UI callbacks.
    if (this.loadingConfiguration) {
      this.generation++; this.loadingConfiguration = false; this.busy = false;
      return false;
    }
    if (this.busy) { return true; }
    if (this.editingConfig) { this.cancelConfigEdit(); return true; }
    return false;
  }
  private openConfigEdit(profile?: WebDavProfile): void {
    if (this.busy || !this.configLoaded || this.editingConfig) { return; }
    this.editingProfileId = profile?.id || ''; this.profileName = profile?.name || '';
    this.endpoint = profile?.endpoint || ''; this.username = profile?.username || ''; this.password = '';
    this.status = ''; this.statusError = false; this.editingConfig = true;
  }
  private resetConfigEditor(): void {
    this.endpoint = this.savedEndpoint; this.username = this.savedUsername; this.password = '';
    this.editingProfileId = ''; this.profileName = ''; this.editingConfig = false;
  }
  private cancelConfigEdit(): void {
    if (this.busy) { return; }
    this.resetConfigEditor(); this.status = ''; this.statusError = false;
  }
  private profilePasswordRetained(): boolean {
    const profile = this.profiles.find((item: WebDavProfile): boolean => item.id === this.editingProfileId);
    return !!profile && profile.hasPassword && profile.endpoint === this.endpoint && profile.username === this.username;
  }
  private profileSubtitle(profile: WebDavProfile): string {
    const authority = webDavServerLabel(profile.endpoint);
    return 'HTTPS' + (authority ? ' · ' + authority : '') + (profile.username ? ' · ' + profile.username : '');
  }
  private async refreshProfiles(generation: number): Promise<void> {
    const state: WebDavProfilesState = await WebDavSync.profiles();
    const current = await WebDavSync.settings();
    if (generation !== this.generation) { return; }
    this.profiles = state.profiles; this.activeProfileId = state.activeId; this.profileSwitchRevision++;
    this.applySaved(current);
  }
  private refreshProfileSwitches(): void { this.profiles = this.profiles.slice(); this.profileSwitchRevision++; }
  private async activateConfig(profile: WebDavProfile): Promise<void> {
    if (this.busy || this.editingConfig || !this.configLoaded || this.activeProfileId === profile.id) { return; }
    if (!profile.hasPassword) { this.refreshProfileSwitches(); this.openConfigEdit(profile); return; }
    const generation = this.begin();
    let changed = false;
    try {
      const answer = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: this.activeProfileId ? this.v3('切换当前服务器？','切換目前伺服器？','Switch server?') : this.v3('设为当前服务器？','設為目前伺服器？','Set current server?'),
        message: this.v3('仅切换本机配置。原自动同步将关闭，新服务器需重新授权，不会连接服务器。','僅切換本機設定。原自動同步將關閉，新伺服器需重新授權，不會連接伺服器。','Switches local settings only. Previous auto-sync stops; the new server requires separate authorization. No server connection.'),
        buttons: [{ text: this.v3('取消','取消','Cancel'), color: $r('app.color.app_dialog_cancel') }, { text: this.v3('确定','確定','Confirm'), color: $r('app.color.app_dialog_positive') }]
      });
      if (answer.index !== 1 || generation !== this.generation) { return; }
      changed = true; await WebDavSync.activateProfile(profile.id);
      await this.refreshProfiles(generation);
      if (generation === this.generation) { this.status = this.v3('已切换服务器，自动同步需重新开启。','已切換伺服器，自動同步需重新開啟。','Server switched. Re-enable auto-sync separately.'); }
    } catch (_) {
      if (generation === this.generation) { if (changed) { this.configLoaded = false; } this.fail(this.v3('未能确认服务器切换，请重试。','未能確認伺服器切換，請重試。','Could not verify server switch. Retry.')); }
    } finally { await this.refreshAuto(generation); this.finish(generation); this.refreshProfileSwitches(); }
  }
  private async deactivateConfig(profile: WebDavProfile): Promise<void> {
    if (this.busy || this.editingConfig || !this.configLoaded || this.activeProfileId !== profile.id) { return; }
    const generation = this.begin(); let changed = false;
    try {
      const answer = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: this.v3('停用当前服务器？','停用目前伺服器？','Disable current server?'),
        message: this.v3('关闭自动同步并保留本机配置。重新启用后需重新授权。','關閉自動同步並保留本機設定。重新啟用後需重新授權。','Turns off auto-sync and keeps the saved configuration. Reauthorization is needed after enabling again.'),
        buttons: [{ text: this.v3('取消','取消','Cancel'), color: $r('app.color.app_dialog_cancel') }, { text: this.v3('停用','停用','Disable'), color: $r('app.color.app_dialog_positive') }]
      });
      if (answer.index !== 1 || generation !== this.generation) { return; }
      changed = true; await WebDavSync.activateProfile('');
      await this.refreshProfiles(generation);
      if (generation === this.generation) { this.status = this.v3('已停用服务器，配置保留。','已停用伺服器，設定保留。','Server disabled. Configuration saved.'); }
    } catch (_) {
      if (generation === this.generation) { if (changed) { this.configLoaded = false; } this.fail(this.v3('未能确认服务器停用，请重试。','未能確認伺服器停用，請重試。','Could not verify server deactivation. Retry.')); }
    } finally { await this.refreshAuto(generation); this.finish(generation); this.refreshProfileSwitches(); }
  }
  private async changeProfileEnabled(profile: WebDavProfile, enabled: boolean): Promise<void> {
    if (this.busy || this.editingConfig || !this.configLoaded || enabled === (this.activeProfileId === profile.id)) { return; }
    if (enabled) { await this.activateConfig(profile); }
    else { await this.deactivateConfig(profile); }
  }
  private canSync(): boolean {
    return this.supported && !this.busy && this.configLoaded && !this.editingConfig && !!this.activeProfileId && this.hasPassword && !!this.savedEndpoint &&
      this.endpoint === this.savedEndpoint && this.username === this.savedUsername && !this.password;
  }
  private applySaved(s: SavedWebDavSettings): void {
    this.savedEndpoint = s.endpoint; this.savedUsername = s.username; this.hasPassword = s.hasPassword; this.configLoaded = true;
    this.endpoint = s.endpoint; this.username = s.username; this.password = '';
  }
  private fail(message: string): void { this.statusError = true; this.status = message; }
  private begin(): number { this.busy = true; this.status = ''; this.statusError = false; return ++this.generation; }
  private finish(generation: number): void { if (generation === this.generation) { this.busy = false; } }
  private applyAuto(status: WebDavAutoProgressStatus): void {
    this.autoReady = true; this.autoEnabled = status.enabled; this.autoBlockedByHuawei = status.blockedByHuawei;
    this.autoSwitchValue = status.enabled; this.autoMessage = status.message;
  }
  private async refreshAuto(generation: number): Promise<void> {
    try {
      const status = await WebDavAutoProgress.status();
      if (generation === this.generation) { this.applyAuto(status); }
      const legacySaved=!!(await Library.readSettingsPreference(WEBDAV_AUTO_PROGRESS_CONSENT_KEY,''));
      if(generation===this.generation){this.legacyAutoSaved=legacySaved;this.autoSwitchValue=this.autoEnabled||legacySaved;}
      const saved = !!(await Library.readSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, ''));
      const enabled = await WebDavSync.readingDataAutoEnabled();
      if (generation === this.generation) { this.fullSaved = saved; this.fullEnabled = enabled; this.fullReady = true; this.fullMessage = WebDavAutoReadingData.statusMessage(); }
      const compositeSaved=!!(await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY,''));
      const compositeEnabled=await WebDavSync.compositeV3AutoEnabled();
      if(generation===this.generation){this.compositeAutoSaved=compositeSaved;this.compositeAutoEnabled=compositeEnabled;this.compositeAutoReady=true;this.compositeAutoState=WebDavAutoCompositeV3.status();}
    } catch (_) {
      if (generation === this.generation) {
        this.compositeAutoReady=false; this.fullReady = false; this.autoReady = false; this.autoMessage = '无法确认进度自动同步状态，请重新打开此页。';
        this.autoSwitchValue = this.autoEnabled||this.legacyAutoSaved;
      }
    }
  }
  private async changeAutoProgress(value: boolean): Promise<void> {
    if (this.busy || (value && (this.autoEnabled||this.legacyAutoSaved)) || (!value && !this.autoEnabled&&!this.legacyAutoSaved)) { return; }
    if (value && (!this.autoReady || this.autoBlockedByHuawei || this.fullSaved || this.compositeAutoSaved || !this.canSync())) { this.autoSwitchValue = this.autoEnabled||this.legacyAutoSaved; return; }
    const generation = this.begin();
    this.autoSwitchValue = value;
    try {
      if (!value) {
        const status = await WebDavAutoProgress.setEnabled(false);
        if (generation === this.generation) { this.applyAuto(status); }
      } else {
        const status = await WebDavAutoProgress.status();
        if (generation !== this.generation) { return; }
        if (!status.destination || !status.configurationKey) { throw new Error('WebDAV configuration unavailable'); }
        const answer = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
          title: appUiText('开启进度自动同步？', this.uiLanguage),
          message: appUiText('在书架可见或返回书架时，将自动与以下 HTTPS 地址同步书籍内容标识、阅读位置和阅读时长。\n', this.uiLanguage) +
            status.destination + '\n不会发送书签、笔记、引文、常规偏好或原书文件。当前本机进度可能包含此前从其他来源恢复的数据；两个自动同步提供商不能同时开启。JSON 本身未加密，请确认信任此服务器。可随时关闭，阻止后续自动请求。',
          buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('确认开启', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
        });
        if (answer.index !== 1 || generation !== this.generation) { return; }
        const updated = await WebDavAutoProgress.setEnabled(true, status.destination, status.configurationKey);
        if (generation === this.generation) { this.applyAuto(updated); }
      }
    } catch (_) {
      if (generation === this.generation) { this.fail('未能确认自动同步设置变更，请重试。'); }
    } finally {
      if (generation === this.generation) { await this.refreshAuto(generation); }
      this.finish(generation);
    }
  }
  private async load(): Promise<void> {
    if (this.loadingConfiguration) { return; }
    this.loadingConfiguration = true;
    const generation = this.begin();
    try {
      const retired = await ProgressAutoProvider.retireLegacyWebDavConsent();
      if (generation === this.generation) { this.legacyRetirement = retired; }
      await this.refreshProfiles(generation);
    }
    catch (_) { if (generation === this.generation) { this.configLoaded = false; this.fail('无法读取 WebDAV 配置，请重试。'); } }
    finally {
      if (generation === this.generation) { await this.refreshAuto(generation); }
      if (generation === this.generation) { this.loadingConfiguration = false; }
      this.finish(generation);
    }
  }
  private async save(): Promise<void> {
    if (this.busy || !this.editingConfig) { return; }
    const generation = this.begin();
    let saved = false;
    // Password is only a transient input for this selected profile; never read the stored value.
    try {
      const name = this.profileName.trim() || webDavServerLabel(this.endpoint);
      await WebDavSync.saveProfile(this.editingProfileId, name, this.endpoint.trim(), this.username.trim(), this.password);
      saved = true; this.password = '';
      await this.refreshProfiles(generation);
      if (generation === this.generation) {
        this.resetConfigEditor(); this.status = this.activeProfileId ? '已保存到本机，尚未连接服务器。' : '已保存到本机，请启用要使用的服务器。';
      }
    } catch (_) {
      if (generation === this.generation) {
        if (saved) { this.configLoaded = false; this.resetConfigEditor(); this.fail('已保存配置，但未能重新读取，请重试。'); }
        else { this.fail('保存失败，请检查完整 HTTPS 文件地址、用户名及密码。更换地址或用户名时须重新输入密码。'); }
      }
    } finally { await this.refreshAuto(generation); this.finish(generation); }
  }
  private async clear(): Promise<void> {
    if (this.busy || !this.editingConfig || !this.editingProfileId) { return; }
    const id = this.editingProfileId;
    const generation = this.begin(); let removed = false;
    try {
      const answer = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('移除 WebDAV 配置？', this.uiLanguage),
        message: id === this.activeProfileId ? '仅移除当前本机配置及登录凭据，同时关闭自动同步；不删除服务器备份或本机阅读数据。' : '仅移除这条本机配置及登录凭据，不删除服务器备份或本机阅读数据。',
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('移除', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (answer.index !== 1 || generation !== this.generation) { return; }
      await WebDavSync.removeProfile(id); removed = true;
      await this.refreshProfiles(generation);
      if (generation === this.generation) { this.resetConfigEditor(); this.status = '已移除本机 WebDAV 配置。'; }
    } catch (_) { if (generation === this.generation) { if (removed) { this.configLoaded = false; this.resetConfigEditor(); } this.fail('未能确认配置已移除，请重试。'); } }
    finally { await this.refreshAuto(generation); this.finish(generation); }
  }
  private async loadLanguage(): Promise<void> {
    let systemLanguage: string = 'zh-Hans'; let preference: string = DEFAULT_APP_LANGUAGE;
    try { systemLanguage = i18n.System.getSystemLanguage(); } catch (_) {}
    try { preference = await Library.readSettingsPreference(APP_LANGUAGE_PREFERENCE_KEY, DEFAULT_APP_LANGUAGE); } catch (_) {}
    if (this.shown) { this.uiLanguage = resolveUiLanguage(preference, systemLanguage); }
  }
  private summary(s: BackupSummary, applied: boolean = false): string {
    return backupSummaryText(s, this.uiLanguage, applied);
  }
  private async upload(): Promise<void> {
    if (!this.canSync()) { return; }
    const generation = this.begin();
    const endpoint = this.savedEndpoint;
    let token: string = '';
    try {
      const check = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('检查远端备份？', this.uiLanguage), message: appUiText('将使用 WebDAV 登录凭据通过 HTTPS 读取并检查以下远端备份，合并预览后才上传阅读数据。\n', this.uiLanguage) + endpoint,
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('检查', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (check.index !== 1 || generation !== this.generation) { return; }
      const preview = await WebDavSync.prepareUpload(); token = preview.token;
      if (generation !== this.generation) { return; }
      const answer = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: preview.existing ? '合并并上传远端备份？' : '上传阅读数据？',
        message: appUiText('将向以下地址上传 ', this.uiLanguage) + preview.books + ' 本书的进度、时长、' + preview.marks + ' 条书签及 ' + preview.notes +
          ' 条笔记（含所选引文）与内容标识。\n' + endpoint + '\n不上传书籍原文件、路径、账号、密码、密钥、插件或外发授权。JSON 本身未加密，请确认你信任服务器。' +
          (preview.hasSettings ? '\n备份同时包含可迁移常规偏好（书架样式、阅读排版和翻页等），不含字体文件或背景图片。' : '') +
          (preview.existing ? '\n将与远端已有数据合并后上传，保留远端独有书籍、书签与笔记；如检测到其他设备修改，将停止并提示重新确认。' : ''),
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: preview.existing ? '确认合并上传' : '确认上传', color: $r('app.color.app_dialog_positive') }]
      });
      if (answer.index !== 1 || generation !== this.generation) { return; }
      await WebDavSync.upload(token);
      if (generation === this.generation) { this.status = '已上传阅读数据备份。'; }
    } catch (_) { if (generation === this.generation) { this.fail('未能确认上传完成。请检查网络、服务器、凭据与远端文件状态。如远端已有修改，请重新检查后确认。'); } }
    finally { if (token) { WebDavSync.discard(token); } this.finish(generation); }
  }
  private async download(): Promise<void> {
    if (!this.canSync() || !this.autoReady || this.autoBlockedByHuawei || this.compositeAutoSaved) { return; }
    const generation = this.begin();
    const endpoint = this.savedEndpoint;
    let token: string = '';
    try {
      const check = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('下载远端备份？', this.uiLanguage), message: appUiText('将使用保存的 WebDAV 登录凭据从以下地址读取备份，下载仅用于预览，确认后才合并本机数据。\n', this.uiLanguage) + endpoint,
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('下载预览', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (check.index !== 1 || generation !== this.generation) { return; }
      const preview = await WebDavSync.prepareDownload(); token = preview.token;
      if (generation !== this.generation) { return; }
      const answer = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('确认合并阅读数据？', this.uiLanguage), message: this.summary(preview.summary),
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('合并到本机', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (answer.index !== 1 || generation !== this.generation) { return; }
      let restoreSettings: boolean = false;
      if (preview.hasSettings) {
        const choice = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
          title: appUiText('是否同步恢复常规偏好？', this.uiLanguage), message: appUiText('远端备份包含书架样式、阅读排版、翻页等可迁移偏好。选择保留本机设置只合并阅读数据；恢复偏好将替换这些本机选项。不会修改账号、密码、字体文件或外发授权。', this.uiLanguage),
          buttons: [{ text: appUiText('保留本机设置', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('恢复常规偏好', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
        });
        if (generation !== this.generation) { return; }
        restoreSettings = choice.index === 1;
      }
      const result = await WebDavSync.restore(token, restoreSettings);
      if (generation === this.generation) {
        this.statusError = result.settingsStatus === 'failed';
        this.status = '已完成本机阅读数据合并。\n' + this.summary(result.summary, true) +
          (result.settingsStatus === 'failed' ? '\n常规偏好恢复失败，未确认恢复；阅读数据已合并，无需再次导入。' :
            result.settingsStatus === 'restored' ? '\n已恢复常规偏好。' : '\n已保留本机常规偏好。');
      }
    } catch (_) { if (generation === this.generation) { this.fail('下载或合并未完成。请检查服务器、文件格式、网络和凭据后重试。'); } }
    finally { if (token) { WebDavSync.discard(token); } this.finish(generation); }
  }
  private async changeFullAuto(value: boolean): Promise<void> {
    if (this.busy || !this.fullReady || (value && (!this.canSync() || this.autoEnabled || this.legacyAutoSaved || this.autoBlockedByHuawei || this.compositeAutoSaved))) { return; }
    const generation = this.begin();
    try {
      if (!value) { await WebDavSync.setReadingDataAutoConsent(false,'',''); return; }
      const config = await WebDavSync.readingDataConfiguration();
      if (!config.key || !config.destination || generation !== this.generation) { throw new Error('Missing configuration'); }
      const answer = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('开启阅读数据自动同步？', this.uiLanguage), message: appUiText('仅在书架可见且没有听书会话时自动同步至：\n', this.uiLanguage)+config.destination+'\n'+readingDataScopeText(this.uiLanguage)+
          '\n服务器保存普通未加密 JSON。本机数据可能含先前从其他来源恢复的记录，确认你信任该服务器。旧进度授权不会自动升级。关闭可停止后续同步。',
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('确认开启', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (answer.index !== 1 || generation !== this.generation || !this.shown) { return; }
      await WebDavSync.setReadingDataAutoConsent(true,config.destination,config.key);
    } catch (_) { if (generation === this.generation) { this.fail('未确认自动同步设置。请先关闭其他自动同步并检查配置。'); } }
    finally { if (generation === this.generation) { await this.refreshAuto(generation); } this.finish(generation); }
  }
  private async uploadComplete(): Promise<void> {
    if (!this.canSync()) { return; }
    const generation = this.begin(); const active = (): boolean => generation === this.generation && this.shown;
    let token = '';
    try {
      const c = await WebDavSync.readingDataConfiguration();
      if (!c.key || !c.destination) { throw new Error('Missing configuration'); }
      const first = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('读取远端备份？', this.uiLanguage), message: appUiText('使用已保存的 WebDAV 凭据读取指定备份，预览合并，不上传：\n', this.uiLanguage)+c.destination,
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('读取预览', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (first.index !== 1 || !active()) { return; }
      const local = await ReadingDataOperations.snapshot(active);
      const preview = await WebDavSync.prepareReadingDataUpload(local,c.key,c.destination,active,false); token = preview.token;
      if (!active()) { return; }
      const second = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('合并并上传阅读数据？', this.uiLanguage), message: c.destination+'\n'+readingDataScopeText(this.uiLanguage)+
          '\n书籍 '+preview.books+'，分组 '+preview.groups+'，书签 '+preview.marks+'，笔记 '+preview.notes+'，规则 '+preview.rules+'，偏好 '+preview.preferences+
          '\n已与远端数据合并，未加密 JSON 可能含私人笔记。远端已变更时停止，不覆盖。确认信任该目的地。',
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('确认上传', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (second.index !== 1 || !active()) { return; }
      const result = await WebDavSync.commitReadingDataUpload(token,c.key,c.destination,active,false);
      if (active()) { this.status = result.uploaded ? '阅读数据已上传。' : '远端已包含合并结果，无需重复上传。'; }
    } catch (_) { if (active()) { this.fail('上传未确认完成。检查网络、备份格式或冲突后重新预览。'); } }
    finally { if (token) { WebDavSync.discard(token); } this.finish(generation); }
  }
  private async downloadComplete(): Promise<void> {
    if (!this.canSync() || this.autoBlockedByHuawei || !this.autoReady || this.compositeAutoSaved) { return; }
    const generation = this.begin(); const active = (): boolean => generation === this.generation && this.shown;
    let token = '';
    try {
      if (!ReadingDataOperations.idle()) { this.fail('请先停止听书，再恢复数据。'); return; }
      const c = await WebDavSync.readingDataConfiguration();
      if (!c.key || !c.destination) { throw new Error('Missing configuration'); }
      const first = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('下载阅读数据？', this.uiLanguage), message: appUiText('使用已保存的 WebDAV 凭据从下列地址读取，预览后确认合并：\n', this.uiLanguage)+c.destination,
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('读取预览', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (first.index !== 1 || !active()) { return; }
      const downloaded = await WebDavSync.readReadingDataDownload(c.key,c.destination,active); token = downloaded.token;
      const preview = await ReadingDataOperations.preview(downloaded.archive,false,active);
      const answer = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('确认合并阅读数据？', this.uiLanguage), message: readingDataPreviewText(preview,this.uiLanguage)+'\n'+readingDataScopeText(this.uiLanguage),
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('确认合并', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (answer.index !== 1 || !active()) { return; }
      let preferences = false;
      if (downloaded.archive.preferences.length) {
        const choice = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(), title: appUiText('同时恢复可移植偏好？', this.uiLanguage), message: appUiText('仅合并可移植偏好，不更改账号、权限或设备文件。', this.uiLanguage),
          buttons: [{ text: appUiText('保留本机', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('恢复偏好', this.uiLanguage), color: $r('app.color.app_dialog_positive') }] });
        if (!active()) { return; } preferences = choice.index === 1;
      }
      const result = await WebDavSync.applyReadingDataDownload<ReadingDataRestoreResult>(token,c.key,c.destination,active,
        (archive: ReadingDataArchive, guard: () => boolean): Promise<ReadingDataRestoreResult> => ReadingDataOperations.restore(archive,preferences,guard));
      if (active()) { this.statusError = !result.complete; this.status = readingDataResultText(result,this.uiLanguage); }
    } catch (_) { if (active()) { this.fail('下载或合并未完成。请检查备份及冲突。'); } }
    finally { if (token) { WebDavSync.discard(token); } this.finish(generation); }
  }
  private v3(simplified:string,traditional:string,english:string):string { return readingDataLabel(this.uiLanguage,simplified,traditional,english); }
  private async chooseV3(archive:ReadingDataCompositeV3,active:()=>boolean):Promise<CompositeRestoreSelectionV3> {
    const result=new CompositeRestoreSelectionV3();
    if(archive.listening){
      const answer=await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title:this.v3('恢复最近听书记录？','恢復最近聽書記錄？','Restore latest listening record?'),
        message:this.v3('合并位置与时长，不自动播放。','合併位置與時長，不自動播放。','Merge position and time without autoplay.'),
        buttons:[{text:this.v3('保留本机','保留本機','Keep local'),color:$r('app.color.app_dialog_cancel')},{text:this.v3('合并','合併','Merge'),color:$r('app.color.app_dialog_positive')}]
      });
      if(!active()){throw new Error('Canceled');}result.listening=answer.index===1;
    }
    if(archive.reading.preferences.length||archive.systemVoices||archive.toc||archive.shelfSort){
      const answer=await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title:this.v3('恢复可移植偏好？','恢復可移植偏好？','Restore portable preferences?'),
        message:this.v3('恢复阅读、系统音色、目录、排序偏好；不含账号、文件、第三方配置/授权。','恢復閱讀、系統音色、目錄、排序偏好；不含帳號、檔案、第三方設定/授權。','Restore reading, system voice, TOC and sort preferences; excludes accounts, files and third-party settings/permissions.'),
        buttons:[{text:this.v3('保留本机','保留本機','Keep local'),color:$r('app.color.app_dialog_cancel')},{text:this.v3('恢复偏好','恢復偏好','Restore preferences'),color:$r('app.color.app_dialog_positive')}]
      });
      if(!active()){throw new Error('Canceled');}
      result.preferences=answer.index===1;result.systemVoices=result.preferences;result.toc=result.preferences;result.shelfSort=result.preferences;
    }
    return result;
  }

  private legacyRetirementText(): string {
    if (this.legacyRetirement === 'failed') { return this.v3('自动同步授权清理未完成，请重新打开此页重试。','自動同步授權清理未完成，請重新開啟此頁重試。','Automatic sync authorization paused. Reopen this page to retry.'); }
    if (this.legacyRetirement === 'reauthorize') { return this.v3('自动同步已暂停，请确认同步范围。备份保留。','自動同步已暫停，請確認同步範圍。備份保留。','Automatic sync paused. Data remains; confirm the sync scope.'); }
    if (this.legacyRetirement === 'retired') { return this.v3('自动同步已暂停，远端备份保留。','自動同步已暫停，遠端備份保留。','Automatic sync paused; remote backups remain.'); }
    return '';
  }
  private compositeAutoText():string {
    if(!this.compositeAutoReady){return this.v3('同步状态待确认','同步狀態待確認','Sync status unconfirmed.');}
    if(this.compositeAutoSaved&&!this.compositeAutoEnabled){return this.v3('授权已暂停，关闭后可重新确认。','授權已暫停，關閉後可重新確認。','Authorization paused. Turn it off before reconfirming.');}
    if(!this.compositeAutoEnabled){return this.v3('未开启，在书架闲置时同步。','未開啟，在書架閒置時同步。','Off; sync on the idle shelf.');}
    if(this.compositeAutoState==='running'){return this.v3('正在同步…','正在同步…','Syncing…');}
    if(this.compositeAutoState==='partial'){return this.v3('部分同步完成，返回书架重试。','部分同步完成，返回書架重試。','Partial sync. Retry on the shelf.');}
    if(this.compositeAutoState==='failed'){return this.v3('同步失败，检查网络、配置或冲突。','同步失敗，檢查網路、設定或衝突。','Sync failed. Check network, settings, conflicts or unresolved annotation safety.');}
    if(this.compositeAutoState==='success'){return this.v3('同步完成。','同步完成。','Sync complete.');}
    return this.v3('已授权，书架闲置且无听书时同步。','已授權，書架閒置且無聽書時同步。','Authorized; sync on idle shelf without listening.');
  }
  private async changeCompositeAuto(value:boolean):Promise<void>{
    if(this.busy||!this.compositeAutoReady||(value&&(this.legacyRetirement==='failed'||!this.canSync()||this.autoEnabled||this.legacyAutoSaved||this.fullSaved||this.autoBlockedByHuawei))){return;}
    const generation=this.begin();
    try{
      if(!value){await WebDavSync.setCompositeV3AutoConsent(false);return;}
      const c=await WebDavSync.compositeV3Configuration();
      if(!c.key||!c.destination||generation!==this.generation){throw new Error('Missing synchronization configuration');}
      const answer=await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title:this.v3('开启自动同步？','開啟自動同步？','Enable auto sync?'),
        message:c.destination+'\n'+compositeV3Scope(this.uiLanguage)+'\n'+this.v3(
          '书架闲置且未听书时合并上传。未加密 JSON，可能含私人笔记及外部恢复数据；仅用可信服务器。与其他自动同步互斥，可随时关闭。',
          '書架閒置且未聽書時合併上傳。未加密 JSON，可能含私人筆記及外部恢復資料；僅用可信伺服器。與其他自動同步互斥，可隨時關閉。',
          'Merge/upload on idle shelf without listening. Unencrypted JSON may include private or restored data. Trust the server; exclusive with other auto sync. Turn off anytime.'),
        buttons:[{text:this.v3('取消','取消','Cancel'),color:$r('app.color.app_dialog_cancel')},{text:this.v3('确认开启','確認開啟','Enable'),color:$r('app.color.app_dialog_positive')}]
      });
      if(answer.index!==1||generation!==this.generation||!this.shown){return;}
      await WebDavSync.setCompositeV3AutoConsent(true,c.destination,c.key);
    }catch(_){if(generation===this.generation){this.fail(this.v3('未确认自动同步设置；请检查配置及其他授权。','未確認自動同步設定；請檢查設定及其他授權。','Automatic sync setting not confirmed. Check configuration and competing grants.'));}}
    finally{if(generation===this.generation){await this.refreshAuto(generation);}this.finish(generation);}
  }
  private compositeUploadFailure(message: string, stage: string): string {
    const kind = webDavCompositeFailureKind(message, stage);
    if (kind === 'auth') { return this.v3('服务器拒绝访问，请检查账号、密码及写入权限。','伺服器拒絕存取，請檢查帳號、密碼及寫入權限。','Access denied. Check credentials and write permissions.'); }
    if (kind === 'conflict') { return this.v3('远端备份已变化或被锁定，请重新预览。','遠端備份已變更或被鎖定，請重新預覽。','Remote changed or locked. Preview again.'); }
    if (kind === 'method') { return this.v3('服务器不支持所需的 WebDAV 请求。','伺服器不支援所需的 WebDAV 請求。','Server does not support the required WebDAV request.'); }
    if (kind === 'quota') { return this.v3('服务器存储空间不足，请检查配额。','伺服器儲存空間不足，請檢查配額。','Server storage quota exceeded.'); }
    if (kind === 'redirect') { return this.v3('服务器要求重定向，请填写最终 HTTPS 文件地址。','伺服器要求重新導向，請填寫最終 HTTPS 檔案地址。','Use the final HTTPS file URL without redirects.'); }
    if (kind === 'validator') { return this.v3('服务器无法安全校验远端版本，未覆盖备份。','伺服器無法安全校驗遠端版本，未覆蓋備份。','Server lacks a safe version validator. Backup not overwritten.'); }
    if (kind === 'config') { return this.v3('请检查并保存当前 WebDAV 服务器配置。','請檢查並儲存目前 WebDAV 伺服器設定。','Check and save the active WebDAV server.'); }
    if (kind === 'snapshot') { return this.v3('本机备份数据准备失败，未上传。','本機備份資料準備失敗，未上傳。','Local backup preparation failed. Nothing uploaded.'); }
    if (kind === 'network') { return this.v3('无法连接或安全读取服务器，请检查网络和 HTTPS 地址。','無法連線或安全讀取伺服器，請檢查網路和 HTTPS 地址。','Check the network and HTTPS file address.'); }
    if (kind === 'unknown-write') { return this.v3('上传结果未确认，请重新读取远端备份后再试。','上傳結果未確認，請重新讀取遠端備份後再試。','Upload unconfirmed. Read remote backup before retrying.'); }
    return this.v3('远端备份格式、校验或合并冲突，未上传。','遠端備份格式、校驗或合併衝突，未上傳。','Remote backup format, validation or merge conflict. Nothing uploaded.');
  }
  private async uploadCompositeV3():Promise<void> {
    if(!this.canSync()){return;}
    const generation=this.begin();const active=():boolean=>generation===this.generation&&this.shown&&ReadingDataCompositeOperationsV3.idle();let token='';let stage='config';
    try{
      if(!active()){this.fail(this.v3('请先停止听书。','請先停止聽書。','Stop listening first.'));return;}
      const config=await WebDavSync.compositeV3Configuration();if(!config.key||!config.destination){throw new Error('Missing configuration');}
      const first=await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title:this.v3('读取远端备份？','讀取遠端備份？','Read remote backup?'),
        message:this.v3('使用已保存凭据读取预览，不上传：','使用已儲存憑證讀取預覽，不上傳：','Read-only preview with saved credentials; no upload:')+'\n'+config.destination,
        buttons:[{text:this.v3('取消','取消','Cancel'),color:$r('app.color.app_dialog_cancel')},{text:this.v3('读取预览','讀取預覽','Read preview'),color:$r('app.color.app_dialog_positive')}]
      });
      if(first.index!==1||!active()){return;}
      stage='snapshot';const local=await ReadingDataSyncOperationsV4.snapshot(active);
      stage='read';const preview=await WebDavSync.prepareCompositeV3Upload(local,config.key,config.destination,active);token=preview.token;
      if(!active()){return;}
      const answer=await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title:this.v3('确认上传完整数据？','確認上傳完整資料？','Confirm full data upload?'),
        message:config.destination+'\n'+compositeV3Scope(this.uiLanguage)+'\n'+this.v3('合并后大小：','合併後大小：','Merged size: ')+preview.bytes+' B · '+
          this.v3('未加密 JSON，可能含私人笔记。信任服务器；远端变更不覆盖。','未加密 JSON，可能含私人筆記。信任伺服器；遠端變更不覆蓋。','Unencrypted JSON may contain private notes. Trust server; no overwrite if remote changes.'),
        buttons:[{text:this.v3('取消','取消','Cancel'),color:$r('app.color.app_dialog_cancel')},{text:this.v3('确认上传','確認上傳','Confirm upload'),color:$r('app.color.app_dialog_positive')}]
      });
      if(answer.index!==1||!active()){return;}
      stage='write';const uploaded=await WebDavSync.commitCompositeV3Upload(token,config.key,config.destination,active);
      if(active()){this.status=uploaded?this.v3('完整数据已上传。','完整資料已上傳。','Complete data uploaded.'):this.v3('远端已一致，无需重复上传。','遠端已一致，無需重複上傳。','Remote already matches; no upload needed.');}
    }catch(e){if(generation===this.generation&&this.shown){this.fail(this.compositeUploadFailure((e as Error).message,stage));}}
    finally{if(token){WebDavSync.discard(token);}this.finish(generation);}
  }
  private async downloadCompositeV3():Promise<void> {
    if(!this.canSync()){return;}
    const generation=this.begin();const active=():boolean=>generation===this.generation&&this.shown&&ReadingDataCompositeOperationsV3.idle();let token='';
    try{
      const block=await ReadingDataCompositeOperationsV3.restoreBlockReason();
      if(block!=='ready'){this.fail(compositeRestoreBlockText(block,this.uiLanguage));return;}
      const config=await WebDavSync.compositeV3Configuration();if(!config.key||!config.destination){throw new Error('Missing configuration');}
      const first=await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title:this.v3('读取远端备份？','讀取遠端備份？','Read remote backup?'),
        message:config.destination+'\n'+this.v3('仅预览，确认前不修改本机。','僅預覽，確認前不修改本機。','Preview only; confirm before local changes.'),
        buttons:[{text:this.v3('取消','取消','Cancel'),color:$r('app.color.app_dialog_cancel')},{text:this.v3('读取预览','讀取預覽','Read preview'),color:$r('app.color.app_dialog_positive')}]
      });
      if(first.index!==1||!active()){return;}
      const download=await WebDavSync.readCompositeV3Download(config.key,config.destination,active);token=download.token;
      const selection=await this.chooseV3(download.archive.portable,active);
      const preview=await ReadingDataSyncOperationsV4.preview(download.archive,selection,active);
      const answer=await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title:this.v3('确认合并完整数据？','確認合併完整資料？','Confirm complete data merge?'),
        message:compositeV3PreviewText(preview.portable,this.uiLanguage,preview.unresolvedChanges>0),
        buttons:[{text:this.v3('取消','取消','Cancel'),color:$r('app.color.app_dialog_cancel')},{text:this.v3('确认合并','確認合併','Confirm merge'),color:$r('app.color.app_dialog_positive')}]
      });
      if(answer.index!==1||!active()){return;}
      const result=await WebDavSync.applyCompositeV3Download<SyncRestoreResultV4>(token,config.key,config.destination,active,
        (archive:LocalReadingDataV4,guard:()=>boolean):Promise<SyncRestoreResultV4>=>ReadingDataSyncOperationsV4.restoreLocked(archive,selection,guard));
      if(active()){this.statusError=!result.complete;this.status=compositeV3ResultText(result.portable,this.uiLanguage)+(result.unresolvedFailed?'\n'+this.v3('未定位标注未合并，保留本机数据。','未定位標註未合併，保留本機資料。','Unresolved annotations not merged; local data kept.'):'');}
    }catch(_){if(generation===this.generation){this.fail(this.v3('下载或合并未完成；检查文件、网络或冲突。','下載或合併未完成；檢查檔案、網路或衝突。','Download or merge unfinished. Check file, network or conflicts.'));}}
    finally{if(token){WebDavSync.discard(token);}this.finish(generation);}
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      Column() {
        PageHeader({ title: appUiText('WebDAV 同步', this.uiLanguage), trailing: (): void => { this.configTrailing(); }, onBack: (): void => this.back() })
        Scroll() {
          Column({ space: 12 }) {
            if (this.editingConfig) {
            Column({ space: 8 }) {
              Text(this.editingProfileId ? this.v3('编辑服务器','編輯伺服器','Edit server') : this.v3('新增服务器','新增伺服器','Add server')).fontSize(18).fontWeight(FontWeight.Medium).fontColor(this.tv().text).width('100%')
              Text(this.v3('保存配置不联网；同步需授权。','儲存設定不連網；同步需授權。','Saving settings is offline; syncing requires permission.')).fontSize(14).fontColor(this.tv().muted).lineHeight(22).width('100%')
              Text(this.v3('配置名称','設定名稱','Configuration name')).fontSize(14).fontColor(this.tv().text).width('100%')
              TextInput({ text: this.profileName, placeholder: this.v3('留空使用服务器域名','留空使用伺服器網域','Default: server domain') }).id('webDavProfileName').height(48).fontSize(15).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).enabled(!this.busy).onChange((v: string) => this.profileName = v)
              Text(appUiText('HTTPS 备份文件地址（含目录和文件名）', this.uiLanguage)).fontSize(14).fontColor(this.tv().text).width('100%')
              TextInput({ text: this.endpoint, placeholder: 'https://example.invalid/dav/reading-backup.json' }).id('webDavEndpoint').fontSize(14).height(48).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).enabled(!this.busy).onChange((v: string) => this.endpoint = v)
              Text(appUiText('用户名', this.uiLanguage)).fontSize(14).fontColor(this.tv().text).width('100%')
              TextInput({ text: this.username, placeholder: appUiText('WebDAV 用户名', this.uiLanguage) }).id('webDavUsername').height(48).fontSize(15).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).enabled(!this.busy).onChange((v: string) => this.username = v)
              Text(appUiText('密码或应用专用密码', this.uiLanguage)).fontSize(14).fontColor(this.tv().text).width('100%')
              TextInput({ text: this.password, placeholder: this.profilePasswordRetained() ? appUiText('已保存，留空保留现有密码', this.uiLanguage) : appUiText('输入密码', this.uiLanguage) }).id('webDavPassword').height(48).fontSize(15).type(InputType.Password).showPasswordIcon(false).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).enabled(!this.busy).onChange((v: string) => this.password = v)
              Row({ space: 8 }) {
                Button(this.v3('取消','取消','Cancel')).id('webDavCancelEdit').layoutWeight(1).height(48).backgroundColor(Color.Transparent).fontColor(this.tv().text).enabled(!this.busy).onClick(() => this.cancelConfigEdit())
                Button(appUiText('保存本机配置', this.uiLanguage)).id('webDavSave').layoutWeight(1).height(48).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).enabled(!this.busy).onClick(() => this.save())
              }.width('100%')
              if (this.editingProfileId) {
                Button(appUiText('移除本机配置', this.uiLanguage)).id('webDavClear').width('100%').height(44).backgroundColor(Color.Transparent).fontColor(this.tv().dangerText).enabled(!this.busy).onClick(() => this.clear())
              }
            }.id('webDavConfigEditor').padding(16).width('100%').backgroundColor(this.tv().surface).borderRadius(14)
            } else if (this.configLoaded && this.profiles.length > 0) {
              Text(this.v3('已保存配置','已儲存設定','Saved configurations')).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.tv().muted).width('100%')
              Column({ space: 8 }) {
                ForEach(this.profiles, (profile: WebDavProfile) => {
                  Row() {
                    Column({ space: 4 }) {
                      Text(profile.name || webDavServerLabel(profile.endpoint) || 'WebDAV').id('webDavServerName_' + profile.id).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
                      Text(this.profileSubtitle(profile)).id('webDavServerAccount_' + profile.id).fontSize(13).fontColor(this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
                      if (profile.id === this.activeProfileId) {
                        Text(this.v3('当前使用','目前使用','Current')).id('webDavCurrent_' + profile.id).fontSize(11).fontColor(this.tv().accent).fontWeight(FontWeight.Medium)
                      } else if (!profile.hasPassword) {
                        Text(this.v3('待完善','待完善','Incomplete')).fontSize(11).fontColor(this.tv().muted)
                      }
                    }.alignItems(HorizontalAlign.Start).layoutWeight(1).constraintSize({ minHeight: 44 }).justifyContent(FlexAlign.Center)
                    Row() {
                      Toggle({ type: ToggleType.Switch, isOn: profile.id === this.activeProfileId }).id('webDavEnable_' + profile.id).selectedColor(this.tv().accent).width(32).height(20).margin(0).responseRegion({ x: -6, y: -12, width: 44, height: 44 }).enabled(!this.busy).accessibilityText(this.v3('启用服务器','啟用伺服器','Enable server') + ' ' + profile.name).onChange((value: boolean) => this.changeProfileEnabled(profile, value))
                    }.width(44).height(44).alignItems(VerticalAlign.Center).justifyContent(FlexAlign.Center)
                    Button({ type: ButtonType.Circle }) { AppIcon({ name: 'square-pen', iconSize: 18 }) }.id('webDavEdit_' + profile.id).width(44).height(44).backgroundColor(Color.Transparent).enabled(!this.busy).accessibilityText(this.v3('编辑服务器配置','編輯伺服器設定','Edit server configuration') + ' ' + profile.name).onClick(() => this.openConfigEdit(profile))
                  }.id('webDavSavedConfig_' + profile.id).width('100%').padding({ left: 12, right: 8, top: 6, bottom: 6 }).alignItems(VerticalAlign.Center).backgroundColor(profile.id === this.activeProfileId ? this.tv().accentSoft : this.tv().surface).borderRadius(14)
                }, (profile: WebDavProfile) => profile.id + ':' + this.profileSwitchRevision)
              }.width('100%')
            } else if (this.configLoaded) {
              Column({ space: 8 }) {
                Text(this.v3('暂无服务器','暫無伺服器','No servers configured')).id('webDavEmpty').fontSize(13).fontColor(this.tv().muted).textAlign(TextAlign.Center).width('100%')
                Button(this.v3('新增服务器','新增伺服器','Add server')).id('webDavEmptyAdd').width('100%').height(48)
                  .backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).enabled(!this.busy).onClick(() => this.openConfigEdit())
              }.width('100%').padding(16).backgroundColor(this.tv().surface).borderRadius(14)
            } else if (!this.busy) {
              Button(this.v3('重试读取配置','重試讀取設定','Retry loading settings')).id('webDavRetryConfig').width('100%').height(44).backgroundColor(this.tv().surface).fontColor(this.tv().accent).onClick(() => this.load())
            }
            if (!this.editingConfig) {
              Column({ space: 8 }) {
                Text(this.v3('完整数据同步','完整資料同步','Complete data sync')).fontSize(18).fontWeight(FontWeight.Medium).fontColor(this.tv().text).width('100%')
                Text(this.v3('书架、阅读与听书记录、书签、笔记及设置。\n不含原书、路径、凭据；服务器备份未加密。','書架、閱讀與聽書記錄、書籤、筆記及設定。\n不含原書、路徑、憑證；伺服器備份未加密。','Shelf, reading/listening records, bookmarks, notes and settings.\nNo original books, paths or credentials. Server backups are unencrypted.')).fontSize(14).fontColor(this.tv().muted).lineHeight(22).width('100%')
                if (!this.supported) {
                  Text(this.v3('安全同步需 API 23 或更高版本。','安全同步需 API 23 或更高版本。','Secure sync requires API 23 or later.')).id('webDavUnsupported').fontSize(14).fontColor(this.tv().dangerText).lineHeight(22).width('100%')
                } else if (!this.hasPassword || this.savedEndpoint !== this.endpoint || this.savedUsername !== this.username || this.password) {
                  Text(this.activeProfileId ? appUiText('请先保存完整配置。', this.uiLanguage) : appUiText('请先启用要使用的服务器。', this.uiLanguage)).fontSize(14).fontColor(this.tv().muted).width('100%')
                }
                if (this.autoBlockedByHuawei) { Text(this.v3('恢复前先关闭华为自动同步；重新开启需确认。','恢復前先關閉華為自動同步；重新開啟需確認。','Turn off Huawei auto sync before restoring; reconfirm when re-enabling.')).fontSize(14).fontColor(this.tv().muted).lineHeight(22).width('100%') }
                Row({ space: 12 }) {
                  Text(this.v3('自动同步','自動同步','Automatic sync')).fontSize(16).fontColor(this.tv().text).layoutWeight(1)
                  Toggle({type:ToggleType.Switch,isOn:this.compositeAutoSaved||this.compositeAutoEnabled}).id('webDavAutoCompositeV3').selectedColor(this.tv().accent).width(40).height(24).responseRegion({x:-4,y:-12,width:48,height:48}).enabled(!this.busy&&this.compositeAutoReady&&(this.compositeAutoSaved||(this.legacyRetirement!=='failed'&&!this.autoEnabled&&!this.legacyAutoSaved&&!this.fullSaved&&!this.autoBlockedByHuawei&&this.canSync()))).onChange((value:boolean)=>this.changeCompositeAuto(value))
                }.width('100%').constraintSize({minHeight:48}).alignItems(VerticalAlign.Center)
                Text(this.compositeAutoText()).id('webDavAutoCompositeV3Status').fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
                if (this.legacyRetirement !== 'none'&&!this.compositeAutoEnabled) { Text(this.legacyRetirementText()).id('webDavLegacyRetirementNotice').fontSize(13).fontColor(this.legacyRetirement === 'failed' ? this.tv().dangerText : this.tv().muted).lineHeight(21).width('100%') }
                Button(this.v3('上传完整数据','上傳完整資料','Upload complete data')).id('webDavCompositeV3Upload').width('100%').height(48).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).enabled(this.canSync()).onClick(()=>this.uploadCompositeV3())
                Button(this.v3('下载并预览合并','下載並預覽合併','Download and preview merge')).id('webDavCompositeV3Download').width('100%').height(48).backgroundColor(Color.Transparent).fontColor(this.tv().text).enabled(this.canSync()&&this.autoReady&&!this.autoBlockedByHuawei&&!this.autoEnabled&&!this.legacyAutoSaved&&!this.fullSaved&&!this.compositeAutoSaved).onClick(()=>this.downloadCompositeV3())
              }.padding(16).width('100%').backgroundColor(this.tv().surface).borderRadius(14)
            }
            if (this.busy) {
              Row({ space: 8 }) { LoadingProgress().width(24).height(24).color(this.tv().accent); Text(appUiText('处理中…', this.uiLanguage)).fontSize(14).fontColor(this.tv().muted) }.width('100%').justifyContent(FlexAlign.Center)
            }
            if (this.status) { Text(this.status).id('webDavStatus').fontSize(14).fontColor(this.statusError ? this.tv().dangerText : this.tv().text).lineHeight(22).padding(12).width('100%').backgroundColor(this.statusError ? this.tv().dangerSoft : this.tv().surface).borderRadius(12) }
          }.padding({ left: 16, right: 16, bottom: 20 }).width('100%')
        }.width('100%').layoutWeight(1).align(Alignment.TopStart).scrollBar(BarState.Off)
      }.width('100%').height('100%').backgroundColor(this.tv().bg).padding({ top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0), bottom: Math.max(0, this.navigationInset) })
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.navigationInset >= 0 ? LayoutPolicy.matchParent : '100%')).backgroundColor(this.tv().bg)
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : [])
      .background(this.tv().bg, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
  }
  @Builder configTrailing() {
    if (!this.editingConfig) {
      Button({ type: ButtonType.Circle }) { AppIcon({ name: 'plus', iconSize: 18 }) }.id('webDavAdd').width(44).height(44).backgroundColor(Color.Transparent).enabled(!this.busy && this.configLoaded).accessibilityText(this.v3('新增服务器','新增伺服器','Add server')).onClick(() => this.openConfigEdit())
    }
  }
  private back(): void { if (!this.consumeBack()) { this.password = ''; this.onExit(); } }
}

// Compatibility Router entry; native NavDestination mounts the same body.
@Entry
@Component
struct WebDavSettings {
  @State visible: boolean = false;
  private gate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onPageShow(): void { this.visible = true; }
  onPageHide(): void { this.visible = false; }
  onBackPress(): boolean { return this.gate.handle(); }
  private requestBack(): void { if (!this.gate.handle()) { this.getUIContext().getRouter().back(); } }
  build() {
    Stack() { WebDavSettingsContent({ active: this.visible, backGate: this.gate, onExit: (): void => this.requestBack() }) }.width('100%').height('100%')
  }
}

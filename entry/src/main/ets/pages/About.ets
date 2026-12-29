import { ReplacementRulesBackGate } from './ReplacementRules';
import { bundleManager, common } from '@kit.AbilityKit';
import { privacyManager } from '@kit.AppGalleryKit';
import { DrawableDescriptor } from '@kit.ArkUI';
import { i18n } from '@kit.LocalizationKit';
import { util } from '@kit.ArkTS';
import { AppIcon } from '../components/AppIcon';
import { PageHeader } from '../components/PageHeader';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';
import { ABOUT_LICENSES, AboutLicense, AboutLicenseChunk, aboutLicense, aboutLicenseChunks } from '../model/AboutCatalog';
import { ListSource } from '../model/Books';
import { APP_LANGUAGE_PREFERENCE_KEY, DEFAULT_APP_LANGUAGE, localizeText, resolveUiLanguage } from '../service/AppLanguage';
import { Library } from '../service/Library';
import { RemoteSpeechScopeCatalog } from '../service/RemoteSpeechScopeCatalog';
import { RemoteSpeechGrant } from '../service/RemoteSpeechConsent';
import { WindowStyle } from '../service/WindowStyle';


export class AboutParams { section: string = ''; licenseId: string = ''; uiLanguage: string = ''; }

@Component
export struct AboutContent {
  @Prop @Watch('activeChanged') active: boolean = false;
  @Prop params: AboutParams = new AboutParams();
  backGate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onExit: () => void = (): void => {};
  onOpen: (params: AboutParams) => void = (_: AboutParams): void => {};
  @StorageProp('appUiResolvedThemeKey') @Watch('uiThemeChanged') themeKey: string = APP_UI_THEME_KEY;
  @State uiLanguage: string = 'zh-Hans';
  @State section: string = '';
  @State version: string = '';
  @State versionLoading: boolean = true;
  @State licenseTitle: string = '';
  @State licenseKind: string = '';
  @State licenseLoading: boolean = false;
  @State licenseError: boolean = false;
  @State privacyRemoteRecipients: string[] = [];
  private privacyRecipientGeneration: number = 0;

  @State appIcon: DrawableDescriptor | undefined = undefined;
  @State navigationInset: number = -1;
  private pageShown: boolean = false;
  private updateNavigationInset(): void {
    const inset = WindowStyle.cachedStatusBottomInset();
    if (inset >= 0) { this.navigationInset = this.getUIContext().px2vp(inset); }
  }
  private refreshNavigationInset(): void {
    this.updateNavigationInset();
    // Palette settlement also captures real physical navigation avoidance.
    WindowStyle.settled().then((): void => { if (this.pageShown) { this.updateNavigationInset(); } });
  }
  private disposed: boolean = false;
  private openingPrivacyPolicy: boolean = false;
  private licenseId: string = '';
  private source: ListSource<AboutLicenseChunk> = new ListSource<AboutLicenseChunk>();
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  private t(value: string): string { return localizeText(value, this.uiLanguage); }
  private context(): common.UIAbilityContext { return this.getUIContext().getHostContext() as common.UIAbilityContext; }
  private uiThemeChanged(): void { if (this.pageShown) { const t = this.tv(); WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg); } }
  aboutToAppear(): void { this.updateNavigationInset();
    const params = this.params;
    this.backGate.handle = (): boolean => false;
    this.section = params?.section === 'privacy' || params?.section === 'licenses' || params?.section === 'license' ? params.section : '';
    this.licenseId = params?.licenseId || '';
    if (params?.uiLanguage === 'zh-Hans' || params?.uiLanguage === 'zh-Hant' || params?.uiLanguage === 'en') { this.uiLanguage = params.uiLanguage; }
    this.loadLanguage();
    if (!this.section) {
      try { this.appIcon = this.context().resourceManager.getDrawableDescriptor($r('app.media.layered_image').id); } catch (_) {}
      this.loadVersion();
    } else if (this.section === 'license') { this.loadLicense(); }
    this.activeChanged();
  }
  aboutToDisappear(): void { this.disposed = true; this.pageShown = false; this.backGate.handle = (): boolean => false; }
  private activeChanged(): void {
    if (this.pageShown === this.active) { return; }
    this.pageShown = this.active;
    if (this.pageShown) { this.uiThemeChanged(); this.refreshNavigationInset(); if (this.section === 'privacy') { this.loadPrivacyRecipients(); } }
  }
  private async loadPrivacyRecipients(): Promise<void> {
    const generation = ++this.privacyRecipientGeneration;
    try {
      const snapshot = await RemoteSpeechScopeCatalog.status();
      if (!this.disposed && this.pageShown && generation === this.privacyRecipientGeneration) {
        const recipients: string[] = [];
        if (snapshot.ready) {
          snapshot.scopes.forEach((scope: RemoteSpeechGrant): void => {
            const purpose = scope.purpose === 'analysis' ? '联网分析' : (scope.purpose === 'tts' ? '远程音色' : '其他联网授权');
            const value = purpose + '|' + scope.origin;
            if (!recipients.includes(value)) { recipients.push(value); }
          });
        }
        this.privacyRemoteRecipients = recipients;
      }
    } catch (_) {
      if (!this.disposed && generation === this.privacyRecipientGeneration) { this.privacyRemoteRecipients = []; }
    }
  }
  private requestBack(): void { this.onExit(); }
  private toast(text: string): void { this.getUIContext().getPromptAction().showToast({ message: text }); }
  private async loadLanguage(): Promise<void> {
    let sys: string = 'zh-Hans';
    try { sys = i18n.System.getSystemLanguage(); } catch (_) {}
    let pref: string = DEFAULT_APP_LANGUAGE;
    try { pref = await Library.readSettingsPreference(APP_LANGUAGE_PREFERENCE_KEY, DEFAULT_APP_LANGUAGE); } catch (_) {}
    if (!this.disposed) { this.uiLanguage = resolveUiLanguage(pref, sys); }
  }
  private async loadVersion(): Promise<void> {
    try {
      const info = await bundleManager.getBundleInfoForSelf(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT);
      if (!this.disposed) { this.version = info.versionName; }
    } catch (_) {}
    finally { if (!this.disposed) { this.versionLoading = false; } }
  }
  private async loadLicense(): Promise<void> {
    const item = aboutLicense(this.licenseId);
    if (!item) { this.licenseError = true; return; }
    this.licenseTitle = item.name; this.licenseKind = item.license;
    this.licenseLoading = true; this.licenseError = false;
    try {
      const bytes = await this.context().resourceManager.getRawFileContent(item.path);
      const text = util.TextDecoder.create('utf-8').decodeToString(bytes);
      if (!this.disposed) { this.source.replace(aboutLicenseChunks(text)); }
    } catch (_) { if (!this.disposed) { this.licenseError = true; } }
    finally { if (!this.disposed) { this.licenseLoading = false; } }
  }
  private open(section: string, licenseId: string = ''): void {
    this.onOpen({ section, licenseId, uiLanguage: this.uiLanguage } as AboutParams);
  }
  // AGC hosting FAQ: query the current privacy statement on demand. Keep the
  // known hosted statement as a fallback for unlisted / unsupported installations.
  private hostedPrivacyUrl(): string {
    const fallback: string = 'https://agreement-drcn.hispace.dbankcloud.cn/index.html?lang=zh&agreementId=2114601557117952448';
    try {
      if (canIUse('SystemCapability.AppGalleryService.PrivacyManager')) {
        const info = privacyManager.getAppPrivacyMgmtInfo();
        if (info.type === privacyManager.AppPrivacyMgmtType.FULL_MODE) {
          for (const link of info.privacyInfo) {
            if (link.type === privacyManager.AppPrivacyLinkType.PRIVACY_STATEMENT_LINK && typeof link.url === 'string' &&
              link.url.trim() === link.url &&
              /^https:\/\/agreement-drcn\.hispace\.dbankcloud\.cn\/index\.html\?(lang=[A-Za-z-]{2,16}&agreementId=[0-9]{1,32}|agreementId=[0-9]{1,32}(&lang=[A-Za-z-]{2,16})?)$/.test(link.url)) {
              return link.url;
            }
          }
        }
      }
    } catch (_) {}
    return fallback;
  }

  private async openHostedPrivacyPolicy(): Promise<void> {
    if (this.disposed || !this.pageShown || this.section !== 'privacy' || this.openingPrivacyPolicy) { return; }
    this.openingPrivacyPolicy = true;
    try {
      await this.context().openLink(this.hostedPrivacyUrl(), { appLinkingOnly: false });
    } catch (_) {
      if (!this.disposed && this.pageShown) { this.toast(this.t('无法打开隐私政策')); }
    } finally { this.openingPrivacyPolicy = false; }
  }

  @Builder privacyDataPage() {
    Column() {
      PageHeader({ title: this.t('隐私与数据说明'), themeKey: this.themeKey, backLabel: this.t('返回'), onBack: (): void => { this.requestBack(); } })
      Scroll() {
        Column({ space: 12 }) {
          Row({ space: 12 }) {
            Text(this.t('隐私政策')).fontSize(16).fontColor(this.tv().text).layoutWeight(1)
            AppIcon({ name: 'chevron-right', iconSize: 16, themeKey: this.themeKey })
          }.id('hostedPrivacyPolicyEntry').width('100%').constraintSize({ minHeight: 56 }).padding({ left: 16, right: 16 })
            .backgroundColor(this.tv().surface).borderRadius(16)
            .accessibilityRole(AccessibilityRoleType.BUTTON).accessibilityText(this.t('隐私政策'))
            .stateStyles({ normal: { .backgroundColor(this.tv().surface) }, pressed: { .backgroundColor(this.tv().surfaceAlt) } })
            .onClick(() => { this.openHostedPrivacyPolicy(); })
          Column({ space: 8 }) {
            Text(this.t('本地阅读与数据')).fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.tv().text).width('100%')
            Text(this.t('本地阅读通过系统文件选择器访问你授权的书籍，在设备上保存书架、阅读进度、书签、笔记和设置。删除书籍时，可分别选择是否同时删除本地文件及阅读进度、书签和笔记。')).fontSize(14).fontColor(this.tv().text).lineHeight(23).width('100%')
            Text(this.t('读取授权的 TXT、EPUB、MOBI、AZW3、PDF、ZIP、CBZ 文件；必要的解压资源和缓存保存在本机。')).fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
            Text(this.t('长按插图或漫画图片可保存原图。保存到图库须经系统单次授权，保存到文件由系统选择器授权；应用不索取图库全局读写权限。')).fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
          }.padding(16).width('100%').backgroundColor(this.tv().surface).borderRadius(16)
          Column({ space: 8 }) {
            Text(this.t('本地词典、网络分析与远程音色')).fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.tv().text).width('100%')
            Text(this.t('长按选中文字仅自动查询设备内置中英词典，不联网发送选中文字。使用网络分析或远程音色时，相关分析文字、待合成句子及必要请求参数会发送至你选择且授权的服务端点。每种用途均需明确授权，服务方的数据处理规则请先确认。系统音色与本地离线音色不会因合成而向远程语音服务发送正文。')).fontSize(14).fontColor(this.tv().text).lineHeight(23).width('100%')
            Text(this.t('“允许联网功能”默认开启。远程分析和语音服务仍需按确切地址授权。新增或变更服务后，可在个人设置 → 多角色朗读设置中关闭再开启开关，授权当前配置的服务。关闭可停止后续联网分析和远程语音，并撤回相关授权。')).fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
            Text(this.t('HTTP兼容仅限单独授权的固定来源，朗读文字明文直连，可能被查看或篡改；可在音色管理撤销。')).fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
            if (this.privacyRemoteRecipients.length > 0) {
              Text(this.t('本机当前已知的服务地址')).fontSize(13).fontWeight(FontWeight.Medium).fontColor(this.tv().text).width('100%')
              ForEach(this.privacyRemoteRecipients, (recipient: string) => {
                Text(this.t(recipient.split('|')[0]) + ' · ' + recipient.split('|')[1]).fontSize(12).fontColor(this.tv().muted).width('100%')
              }, (recipient: string) => recipient)
            }
          }.padding(16).width('100%').backgroundColor(this.tv().surface).borderRadius(16)
          Column({ space: 8 }) {
            Text(this.t('插件及资源下载')).fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.tv().text).width('100%')
            Text(this.t('网络插件可能向其声明并获准的服务发送请求，登录由相应第三方提供，取消登录不影响本地阅读。字体或模型下载会访问相应资源来源。')).fontSize(14).fontColor(this.tv().text).lineHeight(23).width('100%')
            Text(this.t('华为账号通过系统服务授权；账号授权不代表开启同步。应用内不持久化保存登录凭据，仅保存主动授权后的本地恢复许可，以及系统直接返回账号标识时生成的不可逆摘要，用于验证是否同一账号。无法确认同一账号时，旧华为云自动同步许可不再使用。')).fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
            Text(this.t('使用朗读（含系统与离线音色）、试听及AI人物分析等生成合成功能前，需完成华为账号登录。账号状态由系统核验；阅听不单独获取手机号或身份证件，退出登录或授权失效后停止相关功能。基本阅读无需登录。')).fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
            Text(this.t('头像与昵称由系统单独授权，仅用于本次账号资料显示，不加入备份或同步；清除本地授权后立即不再显示。')).fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
            Text(this.t('华为云空间阅读同步默认关闭。服务开通后，经独立授权并打开系统云空间同步开关，在同一华为账号的设备间同步书籍标识、解析版本、阅读位置、最近阅读时间、阅读时长、随机安装标识及去重键（含恢复的阅读数据）；不上传原书、正文、标注、设置、路径或凭据。')).fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
            Text(this.t('WebDAV 默认手动同步。你自行配置服务器；完整同步含书架、阅读与听书数据、书签笔记及引文、规则和偏好。下载后需确认合并，设置另行选择恢复。JSON 备份未加密，本机文件路径、插件和认证凭据不作为备份内容。华为账号授权与WebDAV同步相互独立。')).fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
            Text(this.t('明确授权后，书架闲置且无听书会话时自动同步上述完整数据。请确认信任服务器。关闭自动同步或更换服务器、账号、密码会停止后续自动请求。')).fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
            Text(this.t('华为云空间与WebDAV的自动同步互斥；切换前须关闭原服务并重新确认，手动恢复前须关闭自动同步。关闭自动同步会停止后续请求，不会删除已发送的数据。云端数据可在相应服务管理或删除，不会因此删除本机书籍或阅读记录。')).fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
            Text(this.t('待匹配及未定位历史标注纳入完整备份。WebDAV 同步须经授权；导入对应原书后可恢复已匹配记录。')).fontSize(13).fontColor(this.tv().muted).lineHeight(21).width('100%')
          }.padding(16).width('100%').backgroundColor(this.tv().surface).borderRadius(16)
        }.padding({ left: 20, right: 20, top: 8, bottom: 24 }).width('100%')
      }.layoutWeight(1).width('100%').scrollBar(BarState.Off).align(Alignment.TopStart)
    }.id('privacyDataPage').width('100%').height('100%').backgroundColor(this.tv().bg)
  }

  @Builder aboutPage() {
    Column() {
      PageHeader({ title: this.t('关于'), themeKey: this.themeKey, backLabel: this.t('返回'), onBack: (): void => { this.requestBack(); } })
      Scroll() {
        Column({ space: 16 }) {
          Column({ space: 8 }) {
            if (this.appIcon) {
              Image(this.appIcon).id('aboutIcon').width(88).height(88).objectFit(ImageFit.Contain).borderRadius(20).clip(true).accessibilityLevel('no')
            } else {
              Stack() {
                Image($r('app.media.background')).width('100%').height('100%').objectFit(ImageFit.Cover)
                Image($r('app.media.foreground')).width('100%').height('100%').objectFit(ImageFit.Contain)
              }.id('aboutIconFallback').width(88).height(88).borderRadius(20).clip(true).accessibilityLevel('no')
            }
            Text(this.t('阅听')).id('aboutTitle').fontSize(24).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
            Text(this.version ? this.t('版本 ') + this.version : (this.versionLoading ? this.t('正在读取版本') : this.t('版本信息暂不可用')))
              .id('aboutVersion').fontSize(13).fontColor(this.tv().muted)
          }.width('100%').alignItems(HorizontalAlign.Center).padding({ top: 24, bottom: 16 })
          Column() {
            Row({ space: 12 }) {
              Text(this.t('隐私与数据说明')).fontSize(16).fontColor(this.tv().text).layoutWeight(1)
              AppIcon({ name: 'chevron-right', iconSize: 16, themeKey: this.themeKey })
            }.id('aboutPrivacyDataEntry').width('100%').constraintSize({ minHeight: 56 }).padding({ left: 16, right: 16 })
              .borderRadius(12).accessibilityRole(AccessibilityRoleType.BUTTON).accessibilityText(this.t('隐私与数据说明'))
              .stateStyles({ normal: { .backgroundColor(Color.Transparent) }, pressed: { .backgroundColor(this.tv().surfaceAlt) } }).onClick(() => this.open('privacy'))
            Divider().color(this.tv().border).margin({ left: 16, right: 16 })
            Row({ space: 12 }) {
              Text(this.t('开源许可')).fontSize(16).fontColor(this.tv().text).layoutWeight(1)
              AppIcon({ name: 'chevron-right', iconSize: 16, themeKey: this.themeKey })
            }.id('aboutLicensesEntry').width('100%').constraintSize({ minHeight: 56 }).padding({ left: 16, right: 16 })
              .borderRadius(12).accessibilityRole(AccessibilityRoleType.BUTTON).accessibilityText(this.t('开源许可'))
              .stateStyles({ normal: { .backgroundColor(Color.Transparent) }, pressed: { .backgroundColor(this.tv().surfaceAlt) } }).onClick(() => this.open('licenses'))
          }.width('100%').backgroundColor(this.tv().surface).borderRadius(16).clip(true)
          Text(this.t('本地电子书、PDF 与漫画阅读\n小说听书、阅读记录、书签和笔记\n阅读数据备份与同步')).id('aboutDescription').fontSize(13).lineHeight(21).fontColor(this.tv().muted).textAlign(TextAlign.Center).width('100%')
        }.width('100%').padding({ left: 20, right: 20, bottom: 24 })
      }.layoutWeight(1).width('100%').align(Alignment.TopStart).scrollBar(BarState.Off)
    }.id('aboutPage').width('100%').height('100%').backgroundColor(this.tv().bg)
  }
  @Builder licensesPage() {
    Column() {
      PageHeader({ title: this.t('开源许可'), themeKey: this.themeKey, backLabel: this.t('返回'), onBack: (): void => { this.requestBack(); } })
      Scroll() {
        Column({ space: 8 }) {
          ForEach(ABOUT_LICENSES, (item: AboutLicense) => {
            Row({ space: 12 }) {
              Column({ space: 4 }) {
                Text(item.name).fontSize(16).fontColor(this.tv().text).width('100%')
                Text(this.t(item.license)).fontSize(13).fontColor(this.tv().muted).width('100%')
              }.layoutWeight(1)
              AppIcon({ name: 'chevron-right', iconSize: 16, themeKey: this.themeKey })
            }.id('aboutLicense_' + item.id).width('100%').constraintSize({ minHeight: 56 }).padding(12).backgroundColor(this.tv().surface)
              .borderRadius(14).accessibilityRole(AccessibilityRoleType.BUTTON).accessibilityText(item.name + ' ' + this.t(item.license))
              .stateStyles({ normal: { .backgroundColor(this.tv().surface) }, pressed: { .backgroundColor(this.tv().surfaceAlt) } }).onClick(() => this.open('license', item.id))
          }, (item: AboutLicense): string => item.id)
        }.width('100%').padding({ left: 20, right: 20, bottom: 24 })
      }.layoutWeight(1).width('100%').align(Alignment.TopStart).scrollBar(BarState.Off)
    }.id('aboutLicensesPage').width('100%').height('100%').backgroundColor(this.tv().bg)
  }
  @Builder licensePage() {
    Column() {
      PageHeader({ title: this.licenseTitle || this.t('开源许可'), subtitle: this.t(this.licenseKind), themeKey: this.themeKey,
        backLabel: this.t('返回'), onBack: (): void => { this.requestBack(); } })
      if (this.licenseLoading) {
        Column({ space: 8 }) { LoadingProgress().width(24).height(24).color(this.tv().accent); Text(this.t('正在加载许可')).fontSize(14).fontColor(this.tv().muted) }
          .width('100%').layoutWeight(1).justifyContent(FlexAlign.Center)
      } else if (this.licenseError) {
        Text(this.t('许可内容读取失败')).fontSize(14).fontColor(this.tv().dangerText).width('100%').textAlign(TextAlign.Center).padding(20)
      } else {
        List() {
          LazyForEach(this.source, (part: AboutLicenseChunk) => {
            ListItem() { Text(part.text).fontSize(13).fontColor(this.tv().text).lineHeight(21).width('100%').wordBreak(WordBreak.BREAK_ALL) }
          }, (part: AboutLicenseChunk): string => part.key)
        }.layoutWeight(1).width('100%').padding({ left: 20, right: 20, bottom: 24 }).scrollBar(BarState.Auto)
      }
    }.id('aboutLicensePage').width('100%').height('100%').backgroundColor(this.tv().bg)
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      Column() {
      if (this.section === 'privacy') { this.privacyDataPage() }
      else if (this.section === 'licenses') { this.licensesPage() }
      else if (this.section === 'license') { this.licensePage() }
      else { this.aboutPage() }
      }.width('100%').height('100%').padding({ top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0), bottom: Math.max(0, this.navigationInset) })
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.navigationInset >= 0 ? LayoutPolicy.matchParent : '100%')).backgroundColor(this.tv().bg)
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : [])
      .background(this.tv().bg, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
  }
}

// Keep the direct Router entry for all existing non-island callers/deep links.
@Entry
@Component
struct About {
  @State visible: boolean = false;
  @State params: AboutParams = new AboutParams();
  private gate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  aboutToAppear(): void { this.params = this.getUIContext().getRouter().getParams() as AboutParams || new AboutParams(); }
  onPageShow(): void { this.visible = true; }
  onPageHide(): void { this.visible = false; }
  onBackPress(): boolean { return this.gate.handle(); }
  private requestBack(): void { if (!this.gate.handle()) { this.getUIContext().getRouter().back(); } }
  private open(params: AboutParams): void { this.getUIContext().getRouter().pushUrl({ url: 'pages/About', params }); }
  build() {
    Stack() { AboutContent({ active: this.visible, params: this.params, backGate: this.gate, onExit: (): void => this.requestBack(), onOpen: (params: AboutParams): void => this.open(params) }) }.width('100%').height('100%')
  }
}

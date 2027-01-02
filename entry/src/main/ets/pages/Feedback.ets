import { webview } from '@kit.ArkWeb';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { PageHeader } from '../components/PageHeader';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';
import { feedbackFormUrl, feedbackNavigationAllowed } from '../model/FeedbackForm';
import { localizeText } from '../service/AppLanguage';
import { WindowStyle } from '../service/WindowStyle';

// A real Feishu public form, not a native imitation or a proxy. No app data
// or credentials are supplied; its own server is the only submission authority.
@Component
export struct FeedbackContent {
  @Prop @Watch('activeChanged') active: boolean = false;
  @Prop uiLanguage: string = 'zh-Hans';
  onExit: () => void = (): void => {};
  @StorageProp('appUiResolvedThemeKey') @Watch('themeChanged') themeKey: string = APP_UI_THEME_KEY;
  @State private pageShown: boolean = false;
  @State private generation: number = 0;
  @State private failed: boolean = false;
  @State private navigationInset: number = -1;
  private controller: webview.WebviewController = new webview.WebviewController();
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  private t(value: string): string { return localizeText(value, this.uiLanguage); }
  private current(generation: number): boolean { return this.active && this.pageShown && this.generation === generation; }
  private updateNavigationInset(): void {
    const inset = WindowStyle.cachedStatusBottomInset();
    if (inset >= 0) { this.navigationInset = this.getUIContext().px2vp(inset); }
  }
  private themeChanged(): void {
    if (!this.pageShown) { return; }
    const t = this.tv();
    WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg);
  }
  aboutToAppear(): void { this.updateNavigationInset(); this.activeChanged(); }
  aboutToDisappear(): void { this.stop(); }
  private stop(): void {
    this.pageShown = false; this.generation++;
    try { this.controller.stop(); } catch (_) {}
  }
  private activeChanged(): void {
    if (this.active === this.pageShown) { return; }
    if (!this.active) { this.stop(); return; }
    this.controller = new webview.WebviewController();
    this.failed = false; this.generation++;
    this.pageShown = true;
    this.themeChanged(); this.updateNavigationInset();
    WindowStyle.settled().then((): void => { if (this.pageShown) { this.updateNavigationInset(); } });
  }
  private blocked(url: string, mainFrame: boolean, generation: number, source: string): boolean {
    if (!this.current(generation)) { return true; }
    const blocked = !feedbackNavigationAllowed(url, mainFrame);
    if (mainFrame) { this.feedbackDiagnostic(source, url, blocked ? -1 : 0); }
    if (blocked && mainFrame) { this.failed = true; }
    return blocked;
  }
  private feedbackDiagnostic(source: string, url: string, code: number): void {
    // Do not record guest tokens, feedback text or arbitrary URL parameters.
    const base = url.split(/[?#]/)[0];
    const chosen = feedbackFormUrl();
    const safePath = base === chosen.split(/[?#]/)[0] ? 'public-form' : base.replace(/[A-Za-z0-9_-]{16,}/g, '[redacted]').slice(0, 180);
    hilog.error(0x000F, 'YeYinFeedback', '%{public}s', 'source=' + source + ' route=' + safePath + ' code=' + code);
  }
  private unavailable(generation: number): void { if (this.current(generation)) { this.failed = true; } }
  private retry(): void {
    if (!this.pageShown || !feedbackFormUrl()) { return; }
    try { this.controller.stop(); } catch (_) {}
    this.controller = new webview.WebviewController();
    this.failed = false; this.generation++;
  }
  build() {
    Column() {
      PageHeader({ title: this.t('问题反馈'), themeKey: this.themeKey, backLabel: this.t('返回'), onBack: (): void => this.onExit() })
      if (feedbackFormUrl() && this.pageShown) {
        Text(this.t('请勿填写书籍正文、账号、密钥及其他敏感信息。反馈由飞书表单接收。'))
          .fontSize(13).fontColor(this.tv().muted).lineHeight(20).width('100%').padding({ left: 16, right: 16, top: 6, bottom: 8 })
        if (this.failed) {
          Column({ space: 12 }) {
            Text(this.t('反馈页面暂不可用，请检查网络后重试。')).fontSize(14).fontColor(this.tv().muted).textAlign(TextAlign.Center)
            Button(this.t('重试')).id('feedbackRetry').height(44).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).onClick(() => this.retry())
          }.layoutWeight(1).width('100%').padding(16).justifyContent(FlexAlign.Center)
        } else {
          ForEach([this.generation], (generation: number) => {
            Web({ src: feedbackFormUrl(), controller: this.controller, incognitoMode: true })
              .id('feedbackFormWeb').layoutWeight(1).width('100%')
              .javaScriptAccess(true).domStorageAccess(true).fileAccess(false).mixedMode(MixedMode.None)
              .geolocationAccess(false).multiWindowAccess(false).allowWindowOpenMethod(false)
              .darkMode(this.tv().dark ? WebDarkMode.On : WebDarkMode.Off)
              .onLoadIntercept((event) => {
                return this.blocked(event?.data.getRequestUrl() || '', event?.data.isMainFrame() !== false, generation, 'intercept');
              })
              .onOverrideUrlLoading((request) => {
                return this.blocked(request.getRequestUrl(), request.isMainFrame(), generation, 'override');
              })
              .onPageBegin((event) => {
                if (this.current(generation) && this.blocked(event?.url || '', true, generation, 'begin')) {
                  try { this.controller.stop(); } catch (_) {}
                }
              })
              .onErrorReceive((event) => { if (event?.request.isMainFrame()) { this.feedbackDiagnostic('error', event.request.getRequestUrl(), event.error.getErrorCode()); this.unavailable(generation); } })
              .onHttpErrorReceive((event) => { if (event?.request.isMainFrame()) { this.feedbackDiagnostic('http', event.request.getRequestUrl(), event.response.getResponseCode()); this.unavailable(generation); } })
              .onSslErrorEventReceive((event) => { if (event) { this.feedbackDiagnostic('ssl', '', Number(event.error)); event.handler.handleCancel(); } this.unavailable(generation); })
              .onPermissionRequest((event) => { event?.request.deny(); })
              .onScreenCaptureRequest((event) => { event?.handler.deny(); })
              .onShowFileSelector((event) => { event?.result.handleFileList([]); return true; })
              .onHttpAuthRequest((event) => { this.feedbackDiagnostic('http-auth', '', -1); event?.handler.cancel(); this.unavailable(generation); return true; })
              .onClientAuthenticationRequest((event) => { this.feedbackDiagnostic('client-auth', '', -1); event?.handler.cancel(); this.unavailable(generation); })
              .onDownloadStart(() => { this.unavailable(generation); })
          }, (generation: number): string => String(generation))
        }
      }
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.navigationInset >= 0 ? LayoutPolicy.matchParent : '100%'))
      .backgroundColor(this.tv().bg)
      .padding({ top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0), bottom: Math.max(0, this.navigationInset) })
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : [])
      .background(this.tv().bg, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
  }
}

import { appUiText } from '../service/AppUiText';
import { nativeDialogBackground, nativeDialogBlur } from '../service/NativeDialogAppearance';
import { Cast } from '../model/Listening';
import { ReplacementRulesBackGate } from './ReplacementRules';
import { Library } from '../service/Library';
import { Speech } from '../service/Speech';
import { AnalysisClient } from '../service/AnalysisClient';
import { WindowStyle } from '../service/WindowStyle';
import { AppIcon } from '../components/AppIcon';
import { PageHeader } from '../components/PageHeader';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';
class CastBook { id: string = ''; cast: Cast = new Cast(); }
@Component
export struct CastLibraryContent {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @Prop @Watch('activeChanged') active: boolean = false;
  backGate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onExit: () => void = (): void => {};
  onOpenAnalysis: () => void = (): void => {};
  onOpenReader: () => Promise<void> = async (): Promise<void> => { throw new Error('No reader route host'); };
  @State model: string = '尚未配置';
  @State books: CastBook[] = [];
  @State loading: boolean = true;
  @State loadError: string = '';
  @State modelError: string = '';
  @StorageProp('appUiResolvedThemeKey') @Watch('uiThemeChanged') themeKey: string = APP_UI_THEME_KEY;
  private opening: boolean = false;
  private clearing: boolean = false;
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
  private uiThemeChanged(): void { if (this.pageShown) { const t: AppThemeTokens = this.tv(); WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg); } }
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  aboutToAppear(): void { this.updateNavigationInset(); this.backGate.handle = (): boolean => this.consumeBack(); this.activeChanged(); }
  aboutToDisappear(): void { this.pageShown = false; this.backGate.handle = (): boolean => false; }
  private activeChanged(): void {
    if (this.pageShown === this.active) { return; }
    this.pageShown = this.active;
    if (!this.pageShown) { return; }
    const t: AppThemeTokens = this.tv(); WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg); this.refreshNavigationInset(); this.load();
  }
  private consumeBack(): boolean { return this.opening || this.clearing; }
  private openAnalysis(): void { if (!this.consumeBack()) { this.onOpenAnalysis(); } }
  private async load(): Promise<void> {
    this.loading = true; this.loadError = ''; this.modelError = '';
    try {
      try {
        const profiles = await AnalysisClient.profiles();
        const selected = profiles.length ? await AnalysisClient.selected() : undefined;
        this.model = selected ? selected.model : (profiles.length ? '未启用' : '尚未配置');
      } catch (_) { this.model = '读取失败，请检查'; this.modelError = '识别模型读取失败，请重试或进入分析模型检查'; }
      const items: CastBook[] = []; for (const id of JSON.parse(await Library.setting('castBooks', '[]')) as string[]) { const cast = await Speech.cast(id); if (!cast.updated) { continue; } const item = new CastBook(); item.id = id; item.cast = cast; items.push(item); } this.books = items.sort((a: CastBook, b: CastBook) => b.cast.updated - a.cast.updated);
    } catch (_) { this.loadError = '人物档案加载失败，请重试'; }
    finally { this.loading = false; }
  }
  // 统一听书入口：人物档案进入 Reader，并由 Reader 一次性路由参数自动打开紧凑 ListeningPanel。
  // 旧 pages/Listening 已退役（仅保留路由注册兼容），不得从这里回退。
  private async open(item: CastBook): Promise<void> {
    if (this.opening) { return; }
    this.opening = true;
    try {
      const book = await Library.prepare(item.id);
      Library.current = book;
      try {
        await this.onOpenReader();
      } catch (_) {
        this.getUIContext().getPromptAction().showToast({ message: appUiText('打开阅读页失败，请重试', this.appUiLanguage) });
      }
    } catch (_) {
      this.getUIContext().getPromptAction().showToast({ message: appUiText('请先重新连接这本书的原文件', this.appUiLanguage) });
    } finally {
      this.opening = false;
    }
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      Column() {
        PageHeader({ title: appUiText('多角色朗读', this.appUiLanguage), subtitle: appUiText('人物档案与声音方案', this.appUiLanguage), onBack: (): void => { if (!this.consumeBack()) { this.onExit(); } } })
        Column({ space: 8 }) {
          Column({ space: 8 }) {
            Row({ space: 8 }) { AppIcon({ name: 'sparkles', iconSize: 16 }); Text(appUiText('分析模型 · ', this.appUiLanguage) + this.model).fontSize(14).fontColor(this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1); AppIcon({ name: 'chevron-right', iconSize: 16 }) }.id('castModelRow').width('100%').constraintSize({ minHeight: 44 }).alignItems(VerticalAlign.Center).onClick(() => this.openAnalysis())
            if (this.modelError) { Row({ space: 8 }) { Text(this.modelError).id('castModelError').fontSize(12).fontColor(this.tv().dangerText).lineHeight(20).layoutWeight(1); Button(appUiText('重试', this.appUiLanguage)).id('castModelRetry').height(44).constraintSize({ minWidth: 44 }).fontSize(13).backgroundColor(Color.Transparent).fontColor(this.tv().text).onClick(() => this.load()) }.width('100%').alignItems(VerticalAlign.Center) }
          }.id('castSettingsCard').padding(12).width('100%').backgroundColor(this.tv().surface).borderRadius(16)
          if (!this.loading && !this.loadError) { Row() { Text(appUiText('已识别书籍', this.appUiLanguage)).fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.tv().text); Blank(); Text(this.books.length + appUiText(' 本', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted) }.width('100%').padding({ left: 2, right: 2, top: 2 }) }
          if (this.loading) {
            Column({ space: 10 }) { LoadingProgress().width(28).height(28).color(this.tv().accent); Text(appUiText('正在加载人物档案', this.appUiLanguage)).fontSize(13).fontColor(this.tv().muted) }.id('castLoading').width('100%').layoutWeight(1).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
          } else if (this.loadError) {
            Column({ space: 12 }) {
              Text(this.loadError).id('castLoadError').fontSize(14).fontColor(this.tv().dangerText).textAlign(TextAlign.Center).lineHeight(22)
              Button(appUiText('重试', this.appUiLanguage)).id('castRetry').height(44).constraintSize({ minWidth: 44 }).fontSize(14).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).onClick(() => this.load())
            }.width('100%').layoutWeight(1).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
          } else {
            List({ space: 8 }) {
            ForEach(this.books, (item: CastBook) => {
              ListItem() { Row({ space: 8 }) {
                Row({ space: 10 }) {
                  Row() { AppIcon({ name: 'book-open', iconSize: 19 }) }.width(34).height(38).justifyContent(FlexAlign.Center).backgroundColor(Color.Transparent)
                  Column({ space: 4 }) { Text(item.cast.title || appUiText('本地书籍', this.appUiLanguage)).fontSize(16).fontColor(this.tv().text).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }); Text(item.cast.roles.length + appUiText(' 位角色', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted) }.alignItems(HorizontalAlign.Start).layoutWeight(1)
                }.layoutWeight(1).constraintSize({ minHeight: 48 }).alignItems(VerticalAlign.Center).onClick(() => this.open(item))
                Button({ type: ButtonType.Circle }) { AppIcon({ name: 'trash-2', iconSize: 16, tone: this.tv().dark ? 'danger' : 'normal' }) }.id('castDelete_' + item.id).width(44).height(44).backgroundColor(this.tv().dark ? Color.Transparent : this.tv().surface).border({ width: this.tv().dark ? 0 : 0.5, color: this.tv().border }).accessibilityText(appUiText('清除本书人物档案', this.appUiLanguage)).onClick(async () => {
                  if (this.clearing) { return; }
                  this.clearing = true;
                  try {
                    const result = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(), title: appUiText('清除本书人物档案？', this.appUiLanguage), message: appUiText('会清除角色音色分配及已分析章节，阅读进度和笔记保留。', this.appUiLanguage), buttons: [{ text: appUiText('取消', this.appUiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('清除', this.appUiLanguage), color: $r('app.color.app_dialog_danger') }] });
                    if (result.index === 1) { await Speech.clearCast(item.id); await this.load(); }
                  } catch (_) { this.getUIContext().getPromptAction().showToast({ message: appUiText('清除失败，请重试', this.appUiLanguage) }); }
                  finally { this.clearing = false; }
                })
              }.padding({ left: 10, right: 6, top: 6, bottom: 6 }).width('100%').backgroundColor(this.tv().surface).borderRadius(14) }
            }, (item: CastBook) => item.id)
            if (!this.books.length) { ListItem() { Column({ space: 12 }) { Text(appUiText('在阅读页点击“听书”，分析本章后\n这里会保存这本书的人物档案。', this.appUiLanguage)).fontSize(14).fontColor(this.tv().muted).lineHeight(24).textAlign(TextAlign.Center); Button(appUiText('配置分析模型', this.appUiLanguage)).id('castEmptyAction').height(44).constraintSize({ minWidth: 44 }).fontSize(14).backgroundColor(this.tv().surface).fontColor(this.tv().text).onClick(() => this.openAnalysis()) }.padding({ top: 24, bottom: 24 }).width('100%').alignItems(HorizontalAlign.Center) } }
            }.id('castBooksList').layoutWeight(1).width('100%').padding({ left: 6, right: 6 }).scrollBar(BarState.Off)
          }
        }.width('100%').layoutWeight(1).padding({ left: 20, right: 20, bottom: 24 })
      }.width('100%').height('100%').backgroundColor(this.tv().bg).padding({ top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0), bottom: Math.max(0, this.navigationInset) })
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.navigationInset >= 0 ? LayoutPolicy.matchParent : '100%')).backgroundColor(this.tv().bg)
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : [])
      .background(this.tv().bg, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
  }
}

@Entry
@Component
struct CastLibrary {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @State visible: boolean = false;
  private gate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onPageShow(): void { this.visible = true; }
  onPageHide(): void { this.visible = false; }
  onBackPress(): boolean { return this.gate.handle(); }
  private requestBack(): void { if (!this.gate.handle()) { this.getUIContext().getRouter().back(); } }
  build() {
    Stack() {
      CastLibraryContent({ active: this.visible, backGate: this.gate, onExit: (): void => this.requestBack(),
        onOpenAnalysis: (): void => { this.getUIContext().getRouter().pushUrl({ url: 'pages/AnalysisSettings' }); },
        onOpenReader: async (): Promise<void> => { await this.getUIContext().getRouter().pushUrl({ url: 'pages/Reader', params: { openListening: '1' } }); } })
    }.width('100%').height('100%')
  }
}

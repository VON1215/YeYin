import { appUiText } from '../service/AppUiText';
import { common } from '@kit.AbilityKit';
import { picker } from '@kit.CoreFileKit';
import { ReplacementRule, normalizeRules, restoreRemovedRule } from '../service/Replacements';
import { ReplacementStore } from '../service/ReplacementStore';
import { ListSource } from '../model/Books';
import { Speech } from '../service/Speech';
import { Library } from '../service/Library';
import { WindowStyle } from '../service/WindowStyle';
import { PageHeader } from '../components/PageHeader';
import { AppIcon } from '../components/AppIcon';
import { settingsSectionTransition, settingsBackdropTransition } from '../components/SettingsMotion';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';

// One body for Router compatibility and the staged native Navigation destination.
export class ReplacementRulesBackGate {
  handle: () => boolean = (): boolean => false;
}
@Component
export struct ReplacementRulesContent {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @Prop @Watch('activeChanged') active: boolean = false;
  backGate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onExit: () => void = (): void => {};
  @State rules: ReplacementRule[] = [];
  private rulesSource: ListSource<ReplacementRule> = new ListSource<ReplacementRule>();
  @State from: string = '';
  @State to: string = '';
  @State editing: string = '';
  @State showEditor: boolean = false;
  @State busy: boolean = false;
  @State status: string = '';
  @State statusError: boolean = false;
  @State undoVisible: boolean = false;
  @State undoFrom: string = '';
  @State undoTo: string = '';
  @State undoIndex: number = 0;
  @StorageProp('appUiResolvedThemeKey') @Watch('uiThemeChanged') themeKey: string = APP_UI_THEME_KEY;
  private fromController: TextInputController = new TextInputController();
  private toController: TextInputController = new TextInputController();
  private undoGeneration: number = 0;
  private pageShown: boolean = false;
  @State navigationInset: number = -1;
  private updateNavigationInset(): void { const inset = WindowStyle.cachedStatusBottomInset(); if (inset >= 0) { this.navigationInset = this.getUIContext().px2vp(inset); } }
  private uiThemeChanged(): void { this.applyPageWindowStyle(); }
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  private editorSurface(): string { return this.themeKey === APP_UI_THEME_KEY ? this.tv().surface : this.tv().bg; }
  aboutToAppear(): void { this.updateNavigationInset(); this.backGate.handle = (): boolean => this.consumeBack(); this.activeChanged(); }
  aboutToDisappear(): void { this.pageShown = false; this.backGate.handle = (): boolean => false; this.undoGeneration++; }
  private activeChanged(): void {
    if (this.pageShown === this.active) { return; }
    this.pageShown = this.active;
    if (!this.pageShown) { return; }
    this.updateNavigationInset(); WindowStyle.statusTopInset().then((): void => { if (this.pageShown) { this.updateNavigationInset(); } }); this.applyPageWindowStyle(); this.load();
  }
  private applyPageWindowStyle(): void {
    if (!this.pageShown) { return; }
    const t: AppThemeTokens = this.tv();
    // Root and single in-app scrim own both system inset colors. The native
    // bars remain transparent with stable backing throughout the editor.
    WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg);
  }
  private publishRules(rules: ReplacementRule[]): void {
    if (rules.length === this.rules.length && rules.every((rule: ReplacementRule, index: number): boolean => rule.from === this.rules[index].from && rule.to === this.rules[index].to)) { return; }
    this.rulesSource.replace(rules); this.rules = rules;
  }
  private async load(): Promise<void> { try { this.publishRules(await ReplacementStore.globals()); } catch (e) { this.statusError = true; this.status = (e as Error).message; } }
  private consumeBack(): boolean { if (this.busy) { return true; } if (this.showEditor) { this.showEditor = false; return true; } return false; }
  private edit(rule?: ReplacementRule): void { this.editing = rule?.from || ''; this.from = rule?.from || ''; this.to = rule?.to || ''; this.status = ''; this.statusError = false; this.showEditor = true; }
  private async save(): Promise<void> {
    if (this.busy || !this.from.length) { return; } this.busy = true; this.statusError = false; this.fromController.stopEditing(); this.toController.stopEditing();
    try {
      const rule = new ReplacementRule(); rule.from = this.from; rule.to = this.to;
      const previous = this.rules.findIndex((item: ReplacementRule) => item.from === (this.editing || rule.from));
      const position = previous < 0 ? this.rules.length : this.rules.slice(0, previous).filter((item: ReplacementRule) => item.from !== rule.from).length;
      const next = this.rules.filter((item: ReplacementRule) => item.from !== this.editing && item.from !== rule.from); next.splice(position, 0, rule); normalizeRules(next);
      await ReplacementStore.saveGlobal(next); this.publishRules(next); await Speech.refreshGlobalReplacements(); this.showEditor = false; this.statusError = false; this.status = '已保存'; this.undoVisible = false; this.undoGeneration++;
    } catch (e) { this.statusError = true; this.status = (e as Error).message; } finally { this.busy = false; }
  }
  private async remove(from: string): Promise<void> {
    if (this.busy) { return; } this.busy = true; this.statusError = false;
    const index = this.rules.findIndex((item: ReplacementRule) => item.from === from);
    const removed = index >= 0 ? this.rules[index] : undefined;
    if (!removed) { this.busy = false; return; }
    try {
      const next = this.rules.filter((item: ReplacementRule) => item.from !== from);
      await ReplacementStore.saveGlobal(next); this.publishRules(next); await Speech.refreshGlobalReplacements();
      this.status = '已删除'; this.undoFrom = removed.from; this.undoTo = removed.to; this.undoIndex = index; this.undoVisible = true;
      const generation = ++this.undoGeneration;
      setTimeout((): void => { if (generation === this.undoGeneration) { this.undoVisible = false; } }, 6000);
    }
    catch (e) { this.statusError = true; this.status = (e as Error).message; } finally { this.busy = false; }
  }
  private async undoRemove(): Promise<void> {
    if (this.busy || !this.undoVisible || !this.undoFrom) { return; } this.busy = true; this.statusError = false;
    try {
      const removed = new ReplacementRule(); removed.from = this.undoFrom; removed.to = this.undoTo;
      const next = restoreRemovedRule(this.rules, removed, this.undoIndex);
      await ReplacementStore.saveGlobal(next); this.publishRules(next); await Speech.refreshGlobalReplacements();
      this.undoVisible = false; this.undoGeneration++; this.status = '已撤销删除';
    } catch (e) { this.statusError = true; this.status = (e as Error).message; } finally { this.busy = false; }
  }
  private async importRules(): Promise<void> {
    if (this.busy) { return; } this.busy = true; this.statusError = false;
    try {
      const options = new picker.DocumentSelectOptions(); options.maxSelectNumber = 1; options.fileSuffixFilters = ['文字替换规则|.json,.txt'];
      const uris = await new picker.DocumentViewPicker(this.getUIContext().getHostContext() as common.UIAbilityContext).select(options);
      if (uris.length) { this.publishRules(await ReplacementStore.importFile(uris[0])); await Speech.refreshGlobalReplacements(); this.status = '已合并导入'; this.undoVisible = false; this.undoGeneration++; }
    } catch (e) { this.statusError = true; this.status = (e as Error).message; } finally { this.busy = false; }
  }
  @Builder editor() {
    Column({ space: 8 }) {
      Row({ space: 8 }) {
        Text(this.editing ? appUiText('编辑规则', this.appUiLanguage) : appUiText('添加规则', this.appUiLanguage)).fontSize(18).fontWeight(FontWeight.Medium).fontColor(this.tv().text).layoutWeight(1)
        Button(appUiText('保存', this.appUiLanguage)).id('globalRuleSave').height(44).fontColor(this.tv().onPrimary).fontSize(14).backgroundColor(this.tv().primary).enabled(!this.busy && this.from.length > 0).onClick(() => this.save())
        Button({ type: ButtonType.Circle }) { AppIcon({ name: 'x', iconSize: 18 }) }.id('globalRuleClose').width(44).height(44).backgroundColor(Color.Transparent).accessibilityText(appUiText('关闭规则编辑', this.appUiLanguage)).enabled(!this.busy).onClick(() => { if (!this.busy) { this.showEditor = false; } })
      }.width('100%')
      Scroll() {
        Column({ space: 8 }) {
      Row({ space: 8 }) {
        Column({ space: 8 }) {
          Text(appUiText('原文', this.appUiLanguage)).fontSize(13).fontColor(this.tv().muted).width('100%')
          TextInput({ text: this.from, placeholder: appUiText('需要替换的文字', this.appUiLanguage), controller: this.fromController }).id('globalRuleFrom').height(44).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).maxLength(200).enterKeyType(EnterKeyType.Next).onSubmit(() => this.getUIContext().getFocusController().requestFocus('globalRuleTo')).onChange((value: string) => this.from = value)
        }.layoutWeight(1)
        Column({ space: 8 }) {
          Text(appUiText('替换为', this.appUiLanguage)).fontSize(13).fontColor(this.tv().muted).width('100%')
          TextInput({ text: this.to, placeholder: appUiText('留空表示隐藏', this.appUiLanguage), controller: this.toController }).id('globalRuleTo').height(44).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).maxLength(200).enterKeyType(EnterKeyType.Done).onSubmit(() => this.save()).onChange((value: string) => this.to = value)
        }.layoutWeight(1)
      }.width('100%')
      if (this.status) { Text(this.status).fontSize(12).fontColor(this.statusError ? this.tv().dangerText : this.tv().muted).width('100%') }
        }.width('100%')
      }.layoutWeight(1).width('100%').align(Alignment.TopStart).scrollBar(BarState.Off)
    }.padding(12).width('100%').height('100%').backgroundColor(this.editorSurface())
  }

  build() {
    Stack() {
      Stack() {
      Column() {
        PageHeader({ title: appUiText('替换规则', this.appUiLanguage), onBack: (): void => { this.onExit(); } }) {
          Button(appUiText('导入', this.appUiLanguage)).id('globalRulesImport').height(44).fontSize(14).backgroundColor(Color.Transparent).fontColor(this.tv().text).enabled(!this.busy).onClick(() => this.importRules())
        }
        Text(appUiText('默认关闭，可在书籍内更多-本书替换规则中勾选启用。同名规则以书籍内设置为准。', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).lineHeight(20).width('100%').padding({ left: 16, right: 16, bottom: 8 })
        if (this.status || this.undoVisible) {
          Row({ space: 8 }) {
            if (this.status) { Text(this.status).id('globalRulesStatus').fontSize(12).fontColor(this.statusError ? this.tv().dangerText : this.tv().muted).layoutWeight(1) }
            if (this.undoVisible) { Button(appUiText('撤销', this.appUiLanguage)).id('globalRuleUndo').height(44).fontSize(13).backgroundColor(Color.Transparent).fontColor(this.tv().text).enabled(!this.busy).accessibilityText(appUiText('撤销删除规则', this.appUiLanguage)).onClick(() => this.undoRemove()) }
          }.width('100%').constraintSize({ minHeight: 44 }).padding({ left: 16, right: 16, bottom: 4 }).alignItems(VerticalAlign.Center).transition(settingsSectionTransition())
        }
        List({ space: 8 }) {
          LazyForEach(this.rulesSource, (rule: ReplacementRule, index: number) => {
            ListItem() {
              Row({ space: 8 }) {
                Text(rule.from + ' → ' + (rule.to || appUiText('隐藏', this.appUiLanguage))).id('globalRule_' + index).layoutWeight(1).fontSize(15).fontColor(this.tv().text).lineHeight(23).maxLines(4).textOverflow({ overflow: TextOverflow.Ellipsis }).wordBreak(WordBreak.BREAK_ALL).accessibilityText(rule.from + ' → ' + (rule.to || appUiText('隐藏', this.appUiLanguage)))
                Button(appUiText('编辑', this.appUiLanguage)).id('globalRuleEdit_' + index).fontSize(14).height(44).constraintSize({ minWidth: 44 }).backgroundColor(Color.Transparent).fontColor(this.tv().text).enabled(!this.busy).onClick(() => this.edit(rule))
                Button(appUiText('删除', this.appUiLanguage)).id('globalRuleDelete_' + index).fontSize(14).height(44).constraintSize({ minWidth: 44 }).backgroundColor(Color.Transparent).fontColor(this.tv().dangerText).enabled(!this.busy).onClick(() => this.remove(rule.from))
              }.padding({ left: 12, right: 8, top: 6, bottom: 6 }).width('100%').backgroundColor(this.tv().surface).borderRadius(14)
            }
          }, (rule: ReplacementRule, index: number) => JSON.stringify(rule) + ':' + index)
          if (!this.rules.length) { ListItem() { Text(appUiText('还没有全局替换规则', this.appUiLanguage)).fontSize(14).fontColor(this.tv().muted).padding({ top: 24, bottom: 16 }).width('100%').textAlign(TextAlign.Center) } }
        }.id('globalRulesList').cachedCount(4).layoutWeight(1).width('100%').padding({ left: 16, right: 16, top: 4 }).scrollBar(BarState.Off)
        Column() {
          Button(appUiText('添加规则', this.appUiLanguage)).id('globalRuleAdd').height(48).width('100%').fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary).borderRadius(24).enabled(!this.busy).onClick(() => this.edit())
        }.width('100%').padding({ left: 16, right: 16, bottom: 16 })
      }.id('globalRulesPage').width('100%').height('100%').backgroundColor(this.tv().bg)
      if (this.showEditor) {
        Row().id('globalRulesScrim').width('100%').height('100%')
          .background(this.tv().scrim, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP] })
          .hitTestBehavior(HitTestMode.None).accessibilityLevel('no').transition(settingsBackdropTransition())
      }
      Row().width(0).height(0).hitTestBehavior(HitTestMode.None)
        .bindSheet($$this.showEditor, this.editor(), { height: '52%', showClose: false, keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE, backgroundColor: this.editorSurface(), maskColor: Color.Transparent, mode: SheetMode.EMBEDDED, onWillDismiss: (action: DismissSheetAction): void => { if (!this.busy) { action.dismiss(); } } })
    }.width('100%').height('100%').padding({ top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0), bottom: Math.max(0, this.navigationInset) })
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.navigationInset >= 0 ? LayoutPolicy.matchParent : '100%')).backgroundColor(this.tv().bg)
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : [])
      .background(this.tv().bg, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
  }
}

// Compatibility entry for any existing direct Router route; same actual content.
@Entry
@Component
struct ReplacementRules {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @State visible: boolean = false;
  private gate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onPageShow(): void { this.visible = true; }
  onPageHide(): void { this.visible = false; }
  onBackPress(): boolean { return this.gate.handle(); }
  private requestBack(): void { if (!this.gate.handle()) { this.getUIContext().getRouter().back(); } }
  build() {
    Stack() { ReplacementRulesContent({ active: this.visible, backGate: this.gate, onExit: (): void => this.requestBack() }) }.width('100%').height('100%')
  }
}

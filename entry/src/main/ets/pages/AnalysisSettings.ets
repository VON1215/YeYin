import { appUiText } from '../service/AppUiText';
import { nativeDialogBackground, nativeDialogBlur } from '../service/NativeDialogAppearance';
import { AnalysisProfile, ANALYSIS_THINKING_DEFAULT, analysisThinkingOrDefault, analysisRequestHeaders } from '../model/Analysis';
import { ReplacementRulesBackGate } from './ReplacementRules';
import { AnalysisClient } from '../service/AnalysisClient';
import { listeningActionError } from '../model/ListeningActionError';
import { SecureStore } from '../service/SecureStore';
import { Library } from '../service/Library';
import { WindowStyle } from '../service/WindowStyle';
import { PageHeader } from '../components/PageHeader';
import { AppIcon } from '../components/AppIcon';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';

export class AnalysisRouteParams {
  analysisNew: boolean = false;
  analysisEditId: string = '';
}

@Component
export struct AnalysisSettingsContent {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @Prop @Watch('activeChanged') active: boolean = false;
  @Prop params: AnalysisRouteParams = new AnalysisRouteParams();
  backGate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onExit: () => void = (): void => {};
  onCommitExit: () => void = (): void => {};
  onOpenEditor: (params: AnalysisRouteParams) => void = (_params: AnalysisRouteParams): void => {};
  @State profiles: AnalysisProfile[] = [];
  @State activeId: string = '';
  @State activationRevision: number = 0;
  @State editingId: string = '';
  @State creating: boolean = false;
  @State profileId: string = '';
  @State profileName: string = '';
  @State provider: string = 'deepseek';
  @State base: string = 'https://api.deepseek.com';
  @State model: string = '';
  @State credential: string = '';
  @State keyVisible: boolean = false;
  @State keyStored: boolean = false;
  @State keyDetached: boolean = false;
  @State saving: boolean = false;
  @State thinking: string = ANALYSIS_THINKING_DEFAULT;
  @State models: string[] = [];
  @State busy: boolean = false;
  @State status: string = '';
  @State statusError: boolean = false;
  @State loading: boolean = true;
  @State loadError: string = '';
  @State isEditor: boolean = false;
  @StorageProp('appUiResolvedThemeKey') @Watch('uiThemeChanged') themeKey: string = APP_UI_THEME_KEY;
  private scroller: Scroller = new Scroller();
  private editorLoaded: boolean = false;
  private disposed: boolean = false;
  private storedKey: string = '';
  private selectionGeneration: number = 0;
  private generationLoginEpoch: number = 0;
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
  aboutToAppear(): void { this.updateNavigationInset();
    const params = this.params;
    if (params && params.analysisNew) {
      this.isEditor = true;
      this.creating = true;
      this.editingId = '';
    } else if (params && params.analysisEditId) {
      this.isEditor = true;
      this.creating = false;
      this.editingId = params.analysisEditId;
    } else {
      this.isEditor = false;
      this.creating = false;
      this.editingId = '';
    }
    this.backGate.handle = (): boolean => this.consumeBack(); this.activeChanged();
  }
  aboutToDisappear(): void {
    this.pageShown = false; this.disposed = true; this.selectionGeneration++;
    this.credential = ''; this.storedKey = ''; this.keyVisible = false; this.backGate.handle = (): boolean => false;
  }
  private consumeBack(): boolean { return this.busy || this.saving; }
  private activeChanged(): void {
    if (this.pageShown === this.active) { return; }
    this.pageShown = this.active;
    if (!this.pageShown) { this.generationLoginEpoch++; return; }
    const t: AppThemeTokens = this.tv();
    WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg); this.refreshNavigationInset();
    if (!this.isEditor) { this.load(); return; }
    if (!this.editorLoaded) { this.editorLoaded = true; this.load(); }
  }
  private async load(): Promise<void> {
    this.loading = true; this.loadError = '';
    try {
      const profiles = await AnalysisClient.profiles(); if (this.disposed) { return; }
      let currentId: string = '';
      try { const current = await AnalysisClient.active(); currentId = current.id; } catch (_) {}
      if (this.disposed) { return; }
      this.profiles = profiles; this.activeId = currentId;
      if (this.isEditor) {
        if (this.creating) {
          this.reset();
          this.creating = true;
        } else {
          const target: AnalysisProfile | undefined = this.profiles.find((p: AnalysisProfile): boolean => p.id === this.editingId);
          if (target) { await this.select(target); }
          else { this.loadError = '要编辑的分析配置不存在，请返回重试'; }
        }
      }
    } catch (_) { this.loadError = '分析配置加载失败，请重试'; }
    finally { this.loading = false; }
  }
  private reset(): void { this.selectionGeneration++; this.profileId = ''; this.profileName = 'DeepSeek'; this.provider = 'deepseek'; this.base = 'https://api.deepseek.com'; this.model = ''; this.models = []; this.credential = ''; this.keyVisible = false; this.keyStored = false; this.keyDetached = false; this.storedKey = ''; this.thinking = ANALYSIS_THINKING_DEFAULT; this.status = ''; this.statusError = false; this.creating = false; this.editingId = ''; }
  private async select(p: AnalysisProfile): Promise<void> {
    const token = ++this.selectionGeneration;
    this.profileId = p.id;
    this.profileName = p.name;
    this.provider = p.provider;
    this.base = p.baseUrl;
    this.model = p.model;
    this.thinking = analysisThinkingOrDefault(p.thinking);
    this.models = p.model ? [p.model] : [];
    this.status = ''; this.statusError = false;
    this.credential = '';
    this.keyVisible = false;
    this.keyStored = false;
    this.keyDetached = false;
    this.storedKey = '';
    try {
      const saved: string = await SecureStore.get('analysis:' + p.id);
      if (token === this.selectionGeneration) { this.storedKey = saved ? saved.trim() : ''; this.keyStored = this.storedKey.length > 0; }
    } catch (e) { if (token === this.selectionGeneration) { this.statusError = true; this.status = (e as Error).message; } }
  }
  private openNew(): void {
    if (this.consumeBack()) { return; } const params = new AnalysisRouteParams(); params.analysisNew = true; this.onOpenEditor(params);
  }
  private openEdit(p: AnalysisProfile): void {
    if (this.consumeBack()) { return; }
    const params = new AnalysisRouteParams(); params.analysisEditId = p.id; this.onOpenEditor(params);
  }
  private async changeActive(profile: AnalysisProfile, enabled: boolean): Promise<void> {
    if (this.disposed || this.busy || this.saving || this.loading || this.loadError ||
      enabled === (this.activeId === profile.id)) { return; }
    this.saving = true;
    try {
      const next = await AnalysisClient.setActive(profile.id, enabled);
      if (!this.disposed) { this.activeId = next; }
    } catch (_) {
      if (!this.disposed) {
        this.getUIContext().getPromptAction().showToast({ message: appUiText('分析模型启用状态保存失败，请重试', this.appUiLanguage) });
        await this.load(); this.activationRevision++;
      }
    } finally { this.saving = false; }
  }
  private profile(): AnalysisProfile { const p = new AnalysisProfile(); p.id = this.profileId; p.name = this.profileName; p.provider = this.provider; p.baseUrl = this.base; p.model = this.model; p.thinking = this.thinking; return p; }
  private keyPlaceholder(): string {
    if (this.creating) { return '输入密钥'; }
    if (this.keyDetached) { return '接口已变更，请重新输入密钥'; }
    return this.keyStored ? '已保存（留空不修改）' : '未保存密钥（可留空或输入）';
  }
  private keyChangeMessage(): string { return '接口类型或服务地址已变更，请重新输入 API Key'; }
  private detachKey(): void { this.credential = ''; this.keyVisible = false; this.storedKey = ''; this.keyDetached = true; }
  private resolveCredential(): string {
    const typed: string = this.credential.trim();
    if (typed) { return typed; }
    if (!this.creating && !this.keyDetached && this.storedKey) { return this.storedKey; }
    if (!this.creating && this.keyDetached && this.keyStored) { throw new Error(this.keyChangeMessage()); }
    return '';
  }
  private preset(provider: string): void {
    if (provider === this.provider) { return; }
    this.detachKey();
    this.provider = provider;
    if (provider === 'deepseek') { this.base = 'https://api.deepseek.com'; this.model = ''; this.profileName = 'DeepSeek'; }
    else if (provider === 'openai') { this.base = 'https://api.openai.com/v1'; this.model = ''; this.profileName = 'OpenAI'; }
    else { this.profileName = this.profileName || '自定义'; }
    this.models = []; this.status = ''; this.statusError = false;
  }
  private async refresh(): Promise<void> {
    if (this.busy || this.saving) { return; }
    this.busy = true; this.status = ''; this.statusError = false;
    const generation = this.selectionGeneration; const loginEpoch = this.generationLoginEpoch;
    const active = (): boolean => this.pageShown && !this.disposed && generation === this.selectionGeneration && loginEpoch === this.generationLoginEpoch;
    try {
      const key = this.resolveCredential(); const p = this.profile();
      const current = (): boolean => active() && this.base === p.baseUrl && this.provider === p.provider && this.resolveCredential() === key;
      const models = await AnalysisClient.models(p,key,current);
      if (current()) { this.models = models; this.status = '已获取 ' + this.models.length + ' 个模型'; }
    }
    catch (e) { if (active()) { this.statusError = true; this.status = (e as Error).message; } }
    finally { this.busy = false; }
  }
  private async runTest(): Promise<void> {
    if (this.busy || this.saving) { return; }
    this.busy = true; this.status = ''; this.statusError = false;
    const generation = this.selectionGeneration; const loginEpoch = this.generationLoginEpoch;
    const active = (): boolean => this.pageShown && !this.disposed && generation === this.selectionGeneration && loginEpoch === this.generationLoginEpoch;
    try {
      if (!active()) { return; }
      const key = this.resolveCredential(); const p = this.profile();
      const current = (): boolean => active() && this.base === p.baseUrl && this.provider === p.provider && this.model === p.model && this.thinking === p.thinking && this.resolveCredential() === key;
      const result = await AnalysisClient.test(p,key,current);
      if (current()) { this.status = result; }
    }
    catch (e) { if (active()) { this.statusError = true; this.status = listeningActionError(e as Error, 'analysis'); } }
    finally { this.busy = false; }
  }
  private async save(): Promise<void> {
    if (this.busy || this.saving) { return; }
    this.saving = true; this.status = ''; this.statusError = false;
    try {
      const key = this.resolveCredential();
      const p = this.profile();
      analysisRequestHeaders(AnalysisClient.endpoint(p.baseUrl,'models'),key);
      const activate = this.creating;
      await AnalysisClient.save(p, key, activate);
      this.profileId = p.id; if (activate) { this.activeId = p.id; } this.creating = false; this.editingId = '';
      this.getUIContext().getPromptAction().showToast({ message: activate ? '配置已保存并启用' : '配置已保存' });
      this.onCommitExit();
    }
    catch (e) { this.statusError = true; this.status = (e as Error).message; }
    finally { this.saving = false; }
  }
  @Builder field(label: string) { Text(appUiText(label, this.appUiLanguage)).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.tv().muted).width('100%') }
  @Builder trailing() {
    Button({ type: ButtonType.Circle }) { AppIcon({ name: 'plus', iconSize: 18 }) }.id('analysisNew').width(44).height(44).backgroundColor(Color.Transparent).enabled(!this.busy && !this.loading && !this.loadError).accessibilityText(appUiText('添加配置', this.appUiLanguage)).onClick(() => this.openNew())
  }
  @Builder editorForm(targetId: string) {
    Column({ space: 8 }) {
      Row() {
        Text(targetId ? appUiText('编辑配置', this.appUiLanguage) : appUiText('新增配置', this.appUiLanguage)).id('analysisEditorTitle').fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text).layoutWeight(1)
        Text(targetId ? appUiText('修改后保存', this.appUiLanguage) : appUiText('填写后保存并启用', this.appUiLanguage)).id('analysisEditorHint').fontSize(12).fontColor(this.tv().muted)
      }.width('100%').alignItems(VerticalAlign.Center)
      this.field('接口类型')
      Select([{ value: appUiText('自定义兼容接口', this.appUiLanguage) }, { value: appUiText('DeepSeek 官方接口', this.appUiLanguage) }, { value: appUiText('OpenAI 官方接口', this.appUiLanguage) }]).id('analysisProviderSelect').value(appUiText(this.provider === 'deepseek' ? 'DeepSeek 官方接口' : this.provider === 'openai' ? 'OpenAI 官方接口' : '自定义兼容接口', this.appUiLanguage)).selected(['custom', 'deepseek', 'openai'].indexOf(this.provider)).height(44).width('100%').backgroundColor(this.tv().field).fontColor(this.tv().text).enabled(!this.busy).onSelect((index: number) => this.preset(['custom', 'deepseek', 'openai'][index]))
      this.field('配置名称')
      TextInput({ text: this.profileName, placeholder: appUiText('给这个模型起个名字', this.appUiLanguage) }).id('analysisName').height(48).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).onChange((v: string) => this.profileName = v)
      this.field('服务地址')
      TextInput({ text: this.base, placeholder: 'https://api.example.com/v1' }).id('analysisBase').height(48).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).enabled(!this.busy).onChange((v: string) => { if (this.base !== v) { this.base = v; this.model = ''; this.models = []; this.detachKey(); } })
      this.field('API Key')
      Row() {
        TextInput({ text: this.credential, placeholder: appUiText(this.keyPlaceholder(), this.appUiLanguage) }).id('analysisKey').height(48).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).layoutWeight(1).type(this.creating && this.keyVisible ? InputType.Normal : InputType.Password).showPasswordIcon(false).enabled(!this.busy).onChange((v: string) => this.credential = v)
        if (this.creating) { Button({ type: ButtonType.Circle }) { AppIcon({ name: this.keyVisible ? 'eye-off' : 'eye', iconSize: 18 }) }.id('analysisKeyVisibility').width(44).height(44).backgroundColor(Color.Transparent).accessibilityText(this.keyVisible ? appUiText('隐藏 API Key', this.appUiLanguage) : appUiText('显示 API Key', this.appUiLanguage)).onClick(() => this.keyVisible = !this.keyVisible) }
      }.backgroundColor(this.tv().field).borderRadius(14).width('100%')
      if (!this.creating && this.keyDetached && this.keyStored) { Text(appUiText(this.keyChangeMessage(), this.appUiLanguage)).id('analysisKeyHint').fontSize(12).fontColor(this.tv().dangerText).lineHeight(20).width('100%') }
      Divider().color(this.tv().border).margin({ top: 4, bottom: 4 })
      Row() { Text(appUiText('模型', this.appUiLanguage)).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.tv().muted).layoutWeight(1); Button() { Row({ space: 5 }) { AppIcon({ name: 'refresh-cw', iconSize: 15 }); Text(appUiText('刷新列表', this.appUiLanguage)).fontSize(14).fontColor(this.tv().text) } }.id('analysisRefresh').height(44).padding({ left: 8, right: 8 }).backgroundColor(Color.Transparent).enabled(!this.busy).accessibilityText(appUiText('刷新模型列表', this.appUiLanguage)).onClick(() => this.refresh()) }.width('100%')
      Select(this.models.map((id: string): SelectOption => ({ value: id }))).id('analysisModelSelect').value(this.model || appUiText(this.busy ? '正在获取模型…' : '刷新列表后选择模型', this.appUiLanguage)).selected(this.models.indexOf(this.model)).height(48).backgroundColor(this.tv().field).fontColor(this.tv().text).width('100%').enabled(this.models.length > 0 && !this.busy).onSelect((_: number, id: string) => this.model = id)
      if (this.provider === 'deepseek') {
        this.field('思考强度')
        Row({ space: 4 }) { ForEach(['off', 'low', 'high', 'max'], (effort: string, index: number) => {
          Button([appUiText('关闭', this.appUiLanguage), appUiText('低', this.appUiLanguage), appUiText('高', this.appUiLanguage), appUiText('最高', this.appUiLanguage)][index], { type: ButtonType.Normal }).fontSize(14).fontColor(this.thinking === effort ? this.tv().onPrimary : this.tv().muted).layoutWeight(1).padding({ top: 10, bottom: 10 }).borderRadius(22).constraintSize({ minHeight: 44 }).backgroundColor(this.thinking === effort ? this.tv().primary : Color.Transparent).onClick(() => this.thinking = effort)
        }) }.width('100%').padding(4).backgroundColor(this.tv().field).borderRadius(26)
      }
      if (this.status) { Text(this.status).id('analysisStatus').fontSize(13).fontColor(this.statusError ? this.tv().dangerText : this.tv().muted).lineHeight(22).width('100%') }
      Row({ space: 8 }) {
        Button(this.busy ? appUiText('测试中…', this.appUiLanguage) : appUiText('测试角色识别', this.appUiLanguage)).id('analysisTest').layoutWeight(1).height(48).fontSize(15).backgroundColor(Color.Transparent).fontColor(this.tv().text).enabled(!this.busy && !this.saving).onClick(() => this.runTest())
        Button(this.saving ? appUiText('保存中…', this.appUiLanguage) : (this.creating ? appUiText('保存并启用', this.appUiLanguage) : appUiText('保存', this.appUiLanguage))).id('analysisSave').layoutWeight(1).height(48).fontSize(15).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).enabled(!this.busy && !this.saving).onClick(() => this.save())
      }.width('100%')
      Text(appUiText('测试只发送内置示例。分析书籍时，仅发送你主动选择的章节；密钥保存在系统安全存储。', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).lineHeight(22)
      if (targetId) { Button(appUiText('删除此配置', this.appUiLanguage)).id('analysisDelete').height(44).fontSize(14).fontColor(this.tv().dangerText).backgroundColor(Color.Transparent).accessibilityText(appUiText('删除此分析配置', this.appUiLanguage)).enabled(!this.busy).onClick(async () => {
        if (this.busy || this.saving) { return; }
        this.busy = true;
        try {
          const result = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(), title: appUiText('删除此分析配置？', this.appUiLanguage), message: appUiText('会从本机删除该配置的地址、模型与密钥，已识别的人物档案保留。', this.appUiLanguage), buttons: [{ text: appUiText('取消', this.appUiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('删除', this.appUiLanguage), color: $r('app.color.app_dialog_danger') }] });
        if (result.index !== 1) { return; }
          await AnalysisClient.remove(targetId); this.profileId = ''; this.credential = ''; this.editingId = ''; this.getUIContext().getPromptAction().showToast({ message: appUiText('配置已删除', this.appUiLanguage) }); this.onCommitExit(); }
        catch (e) { this.statusError = true; this.status = (e as Error).message; }
        finally { this.busy = false; }
      }) }
    }.id('analysisEditor').width('100%')
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      Column() {
        PageHeader({ title: appUiText('分析模型', this.appUiLanguage), subtitle: appUiText('识别人物，让对话有不同的声音', this.appUiLanguage), trailing: (): void => { if (!this.isEditor) { this.trailing(); } }, onBack: (): void => { if (!this.consumeBack()) { this.onExit(); } } })
        Scroll(this.scroller) {
          Column({ space: 8 }) {
            if (this.loading && (this.isEditor || this.profiles.length === 0)) {
              Column({ space: 8 }) {
                LoadingProgress().width(28).height(28).color(this.tv().accent)
                Text(appUiText('正在加载配置', this.appUiLanguage)).fontSize(14).fontColor(this.tv().muted)
              }.id('analysisLoading').width('100%').padding({ top: 24, bottom: 24 }).backgroundColor(this.tv().surface).borderRadius(14).alignItems(HorizontalAlign.Center)
            } else if (this.loadError) {
              Column({ space: 8 }) {
                Text(this.loadError).id('analysisLoadError').fontSize(14).fontColor(this.tv().dangerText).lineHeight(22).width('100%').textAlign(TextAlign.Center)
                Button(appUiText('重试', this.appUiLanguage)).id('analysisRetry').height(44).fontSize(14).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).accessibilityText(appUiText('重试加载分析配置', this.appUiLanguage)).onClick(() => this.load())
              }.width('100%').padding({ left: 16, right: 16, top: 20, bottom: 20 }).backgroundColor(this.tv().surface).borderRadius(14).alignItems(HorizontalAlign.Center)
            } else if (this.isEditor) {
              Column() { this.editorForm(this.creating ? '' : this.editingId) }.width('100%').padding(12).backgroundColor(this.tv().surface).borderRadius(14)
            } else {
              if (this.profiles.length > 0) {
                this.field('已保存配置')
                Column({ space: 8 }) { ForEach(this.profiles, (p: AnalysisProfile) => {
                  Column() {
                    Row({ space: 8 }) {
                      Column({ space: 4 }) {
                        Text(p.name).id('analysisCardName_' + p.id).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
                        Text(p.model || appUiText('未配置模型', this.appUiLanguage)).id('analysisCardModel_' + p.id).fontSize(13).fontColor(this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
                        if (p.id === this.activeId) { Text(appUiText('当前使用', this.appUiLanguage)).id('analysisCurrent_' + p.id).fontSize(11).fontColor(this.tv().accent).fontWeight(FontWeight.Medium) }
                      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
                      Toggle({ type: ToggleType.Switch, isOn: p.id === this.activeId }).id('analysisActive_' + p.id)
                        .selectedColor(this.tv().accent).width(32).height(20).margin(0)
                        .responseRegion({ x: -6, y: -12, width: 44, height: 44 })
                        .enabled(!this.busy && !this.saving && !this.loading && !this.loadError)
                        .accessibilityText(appUiText('启用配置 ', this.appUiLanguage) + p.name)
                        .onChange((enabled: boolean) => this.changeActive(p, enabled))
                      Button({ type: ButtonType.Circle }) { AppIcon({ name: 'square-pen', iconSize: 18 }) }.id('analysisEdit_' + p.id).width(44).height(44).backgroundColor(Color.Transparent).enabled(!this.busy && !this.saving && !this.loading).accessibilityText(appUiText('编辑配置 ', this.appUiLanguage) + p.name).onClick(() => this.openEdit(p))
                    }.width('100%').padding({ left: 12, right: 8, top: 6, bottom: 6 }).alignItems(VerticalAlign.Center)
                  }.id('analysisProfile_' + p.id).width('100%').backgroundColor(p.id === this.activeId ? this.tv().accentSoft : this.tv().surface).borderRadius(14)
                }, (p: AnalysisProfile) => p.id + ':' + p.name + ':' + p.model + ':' + (p.id === this.activeId ? 'active' : 'idle') + ':' + this.activationRevision) }.width('100%')
              } else {
                Text(appUiText('还没有分析配置，点右上角 + 添加模型', this.appUiLanguage)).id('analysisEmptyHint').fontSize(13).fontColor(this.tv().muted).width('100%').textAlign(TextAlign.Center).padding({ top: 24, bottom: 24 })
              }
            }
          }.padding({ left: 16, right: 16, bottom: 16 }).width('100%')
        }.layoutWeight(1).width('100%').align(Alignment.TopStart).scrollBar(BarState.Off)
      }.width('100%').height('100%').backgroundColor(this.tv().bg).padding({ top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0), bottom: Math.max(0, this.navigationInset) })
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.navigationInset >= 0 ? LayoutPolicy.matchParent : '100%')).backgroundColor(this.tv().bg)
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : [])
      .background(this.tv().bg, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
  }
}

@Entry
@Component
struct AnalysisSettings {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @State visible: boolean = false;
  @State params: AnalysisRouteParams = new AnalysisRouteParams();
  private gate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  aboutToAppear(): void {
    const previous = this.getUIContext().getRouter().getParams() as AnalysisRouteParams;
    const params = new AnalysisRouteParams();
    if (previous) { params.analysisNew = previous.analysisNew === true; params.analysisEditId = previous.analysisEditId || ''; }
    this.params = params;
  }
  onPageShow(): void { this.visible = true; }
  onPageHide(): void { this.visible = false; }
  onBackPress(): boolean { return this.gate.handle(); }
  private requestBack(): void { if (!this.gate.handle()) { this.getUIContext().getRouter().back(); } }
  build() {
    Stack() {
      AnalysisSettingsContent({ active: this.visible, params: this.params, backGate: this.gate, onExit: (): void => this.requestBack(),
        onCommitExit: (): void => { this.getUIContext().getRouter().back(); },
        onOpenEditor: (params: AnalysisRouteParams): void => { this.getUIContext().getRouter().pushUrl({ url: 'pages/AnalysisSettings', params: params }); } })
    }.width('100%').height('100%')
  }
}

import { appUiText } from '../service/AppUiText';
import { AppRoutePort, AppRouteName, AppRouteParams, BoundAppRoute, unboundAppRoute } from '../navigation/AppRoutePort';
import { SpeechConsentCard } from '../components/SpeechConsentCard';
import { listeningActionError } from '../model/ListeningActionError';
import { chooseNarratorGenderVoice, narratorVoiceGender, narratorVoiceSelectionError } from '../service/ListeningRows';
import { Book } from '../model/Books';
import { Voice, Role, Cast } from '../model/Listening';
import { Library } from '../service/Library';
import { Speech } from '../service/Speech';
import { requestGenerationLogin } from '../components/GenerationLoginAction';
import { voiceCatalogDeadline, VOICE_CATALOG_LOCAL_MS } from '../model/VoiceCatalogLoad';
import { WindowStyle } from '../service/WindowStyle';
import { settingsBackdropTransition } from '../components/SettingsMotion';
import { AppIcon } from '../components/AppIcon';
import { PageHeader } from '../components/PageHeader';
import { ColorWheel } from '../components/ColorWheel';
import { LISTENING_HIGHLIGHT_CARD_ROW_GAP, LISTENING_HIGHLIGHT_CARD_VERTICAL_PADDING } from '../model/ListeningPanelLayout';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor, ensureThemeContrast } from '../model/AppTheme';

// 已退役（N73 P1-1）：仅保留历史路由注册兼容，不再有任何生产入口；人物档案统一进入 Reader + 紧凑 ListeningPanel。
@Component
export struct ListeningBody {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  route: AppRoutePort = unboundAppRoute();
  @Prop @Watch('onHostVisibleChanged') hostVisible: boolean = true;
  @Prop params: AppRouteParams = {};
  @State book: Book = new Book();
  @State cast: Cast = new Cast();
  @State voices: Voice[] = [];
  @State voiceCatalogPending: boolean = false;
  @State voiceCatalogPartial: boolean = false;
  private voiceLoadGeneration: number = 0;
  private previewLoginEpoch: number = 0;
  private importedPreviewLease:number=0;
  @State playing: boolean = false;
  @State previewId: string = '';
  @State previewPlaying: boolean = false;
  @State status: string = '';
  @State previewHint: string = '';
  @State analyzing: boolean = false;
  @State savingRole: boolean = false;
  @State previewConsentPending: boolean = false;
  @State consentMessage: string = '';
  private consentResolve: ((allowed: boolean) => void) | undefined = undefined;
  private consentFromSheet: boolean = false;
  @State @Watch('speechSheetChanged') voiceSheet: boolean = false;
  @State activeRole: number = 0;
  @State roleName: string = '';
  @State roleGender: string = '';
  @State roleAge: string = '';
  @State roleSpeed: number = 1;
  @State voiceQuery: string = '';
  @State selectedVoice: string = '';
  private voiceChosen: boolean = false;
  @State highlightColor: string = '#dce6c9';
  @State colorSheet: boolean = false;
  @StorageProp('appUiResolvedThemeKey') @Watch('sheetStyle') themeKey: string = APP_UI_THEME_KEY;
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  private sheetSurface(): string { const t = this.tv(); return t.dark ? t.bg : t.surface; }
  private sheetCardSurface(): string { const t = this.tv(); return t.dark ? t.surface : t.surfaceAlt; }
  private mainScroller: Scroller = new Scroller();
  private voiceScroller: Scroller = new Scroller();
  private pageShown: boolean = false;
  private speechStateObserver: ((status: string, playing: boolean) => void) | undefined = undefined;
  @State navigationInset: number = -1;
  aboutToAppear(): void {
    if (Library.current) { this.book = Library.current; }
    this.playing = Speech.playing && Speech.activeBookId === this.book.id;
    this.route.setBackHandler((): boolean => this.consumeBack()); this.onHostVisibleChanged();
  }
  aboutToDisappear(): void { this.hidePage(); this.route.setBackHandler(undefined); }
  private onHostVisibleChanged(): void {
    if (this.hostVisible && !this.pageShown) { this.showPage(); }
    else if (!this.hostVisible && this.pageShown) { this.hidePage(); }
  }
  private showPage(): void {
    this.pageShown = true; this.updateNavigationInset();
    this.previewHint = '';
    this.playing = Speech.playing && Speech.activeBookId === this.book.id;
    this.previewPlaying = Speech.playing && !Speech.activeBookId;
    if (Speech.status) { this.status = Speech.status.replace('AI生成角色分析', '角色分析'); } else if (!this.playing) { this.status = ''; }
    this.sheetStyle(); this.refreshNavigationInset(); if (this.book.id) { this.load(); }
    this.speechStateObserver = (status: string, playing: boolean): void => { if (!this.pageShown) { return; } this.playing = playing && Speech.activeBookId === this.book.id; this.previewPlaying = playing && !Speech.activeBookId; if (!Speech.activeBookId) { this.previewHint = ''; } if (status) { this.status = status.replace('AI生成角色分析', '角色分析'); } };
    Speech.onChange = this.speechStateObserver;
  }
  private hidePage(): void { if (!this.pageShown) { return; } this.pageShown = false; this.voiceLoadGeneration++; this.voiceCatalogPending = false; this.finishRemoteSpeech(false); if (Speech.onChange === this.speechStateObserver) { Speech.onChange = undefined; } this.speechStateObserver = undefined; if(this.importedPreviewLease){const lease=this.importedPreviewLease;this.importedPreviewLease=0;Speech.stopPreview(lease).catch(()=>{});this.previewPlaying=false;} if (this.previewPlaying && !Speech.activeBookId) { Speech.stop('preview-page-hide'); this.previewPlaying = false; } }
  private async load(): Promise<void> {
    const id = this.book.id; const generation = ++this.voiceLoadGeneration;
    const active = (): boolean => this.pageShown && this.book.id === id && this.voiceLoadGeneration === generation;
    this.voiceCatalogPending = true; this.voiceCatalogPartial = false;
    const priorHighlight = this.highlightColor;
    voiceCatalogDeadline(Library.setting('speechHighlight','#dce6c9'),VOICE_CATALOG_LOCAL_MS).then((highlight: string): void => { if (active() && this.highlightColor === priorHighlight) { this.highlightColor = highlight; } }).catch(() => {});
    try {
      const cast = await voiceCatalogDeadline(Speech.cast(id),VOICE_CATALOG_LOCAL_MS);
      if (!active()) { return; } this.cast = cast;
      try { const local = await Speech.localVoiceCatalog(); if (!active()) { return; } this.voices = local; }
      catch (_) { if (!active()) { return; } }
      const catalog = await Speech.voiceCatalog(); if (!active()) { return; }
      this.voices = catalog.voices; this.voiceCatalogPartial = catalog.systemIncomplete || catalog.extrasIncomplete;
    } catch (_) { if (active()) { this.voiceCatalogPartial = true; } }
    finally { if (active()) { this.voiceCatalogPending = false; } }
  }
  private speechSheetChanged(): void {
    this.previewLoginEpoch++;
    if(this.importedPreviewLease){const lease=this.importedPreviewLease;this.importedPreviewLease=0;Speech.stopPreview(lease).catch(()=>{});this.previewPlaying=false;}
    if (!this.voiceSheet && this.consentFromSheet) { this.finishRemoteSpeech(false); }
  }
  private bottomInset():number { return Math.max(0,this.navigationInset); }
  private updateNavigationInset():void {
    const inset=WindowStyle.cachedStatusBottomInset();
    if(inset>=0){this.navigationInset=this.getUIContext().px2vp(inset);}
  }
  private refreshNavigationInset():void {
    WindowStyle.settled().then(()=>{if(this.pageShown){this.updateNavigationInset();}});
  }
  private sheetStyle(): void {
    if (!this.pageShown) { return; }
    const theme = this.tv();
    WindowStyle.apply('#00000000', theme.statusInk, '#00000000', theme.statusInk, true, theme.bg);
  }
  @Builder highlightPicker() { ColorWheel({ themeKey: this.themeKey, initialColor: this.highlightColor, onCancel: (): void => { this.colorSheet = false; }, onSave: (color: string): void => { Library.setSetting('speechHighlight', color).then(() => { this.highlightColor = color; this.colorSheet = false; }); } }) }
  private voiceName(id: string): string { if (!id) { return '未分配音色'; } return this.voices.find((voice: Voice) => voice.id === id)?.name || '音色已失效，请重新分配'; }
  private edit(index: number): void {
    const role = this.cast.roles[index]; this.activeRole = index; this.roleName = role.name; this.roleGender = role.gender; this.roleAge = role.age;
    this.selectedVoice = role.voice; this.voiceChosen=false; this.roleSpeed = role.speed || 1; this.voiceQuery = ''; this.voiceSheet = true;
  }
  private changeRoleGender(value: string): void {
    this.roleGender = value;
    if (this.cast.roles[this.activeRole]?.name !== '旁白') { return; }
    const previous = this.selectedVoice || this.cast.roles[this.activeRole]?.voice || '';
    this.selectedVoice = chooseNarratorGenderVoice(value, previous, this.voices);
    const error = narratorVoiceSelectionError(value, this.voices.find((voice: Voice) => voice.id === this.selectedVoice));
    if (error) { this.getUIContext().getPromptAction().showToast({ message: error }); }
  }

  private selectRoleVoice(voice: Voice): void {
    if (this.cast.roles[this.activeRole]?.name === '旁白') { this.roleGender = narratorVoiceGender(voice); }
    this.selectedVoice = voice.id; this.voiceChosen = true;
  }

  private async confirmRemoteSpeech(message: string): Promise<boolean> {
    if (!this.pageShown || this.consentResolve || !message) { return false; }
    this.consentFromSheet=this.voiceSheet;
    return await new Promise<boolean>((resolve: (allowed: boolean) => void): void => {
      this.consentResolve=resolve;this.consentMessage=message;
    });
  }
  private finishRemoteSpeech(allowed: boolean): void {
    const resolve=this.consentResolve;this.consentResolve=undefined;this.consentMessage='';this.consentFromSheet=false;
    if (resolve) { resolve(allowed && this.pageShown); }
  }
  private consumeBack(): boolean {
    if (this.consentResolve) { this.finishRemoteSpeech(false);return true; }
    if (this.voiceSheet) { this.voiceSheet = false; return true; }
    if (this.colorSheet) { this.colorSheet = false; return true; }
    return false;
  }
  private async analyzeCurrentChapter(): Promise<void> {
    if (!this.pageShown || this.analyzing || this.playing || this.savingRole || this.previewConsentPending) { return; }
    this.analyzing=true;this.status='';
    const id=this.book.id;const chapter=this.book.chapter;const generation=this.voiceLoadGeneration;
    const active=():boolean=>this.pageShown&&this.book.id===id&&this.book.chapter===chapter&&this.voiceLoadGeneration===generation;
    try {
      if (!active()) { return; }
      const cast=await Speech.analyzeWithConsent(this.book,(text: string): void=>{if(active()){this.status=text.replace('AI生成角色分析','角色分析');}},
        (message: string): Promise<boolean>=>active()?this.confirmRemoteSpeech(message):Promise.resolve(false),active);
      if (!cast || !active()) { return; }
      this.cast=cast;if (!this.status) { this.status='本章角色分析完成，可逐个分配音色'; }
    } catch (e) { if (active()) { this.status=listeningActionError(e as Error,'analysis'); } }
    finally { this.analyzing=false; }
  }
  private async saveRole(): Promise<void> {
    if (!this.pageShown || this.savingRole || this.analyzing || this.previewConsentPending) { return; }
    const name=this.roleName.trim();if(!name||name.length>40){this.status='角色名须为 1～40 个字符';return;}
    const roleIndex=this.activeRole;
    if (roleIndex!==0&&name==='旁白'){this.status='旁白已存在';return;}
    if (this.cast.roles.some((item: Role,index: number): boolean=>item.name===name&&index!==roleIndex)){this.status='角色名称不能重复';return;}
    const voice=this.voices.find((item: Voice): boolean=>item.id===this.selectedVoice), old=this.cast.roles[roleIndex];
    if (old?.name === '旁白' && (this.roleGender === '男' || this.roleGender === '女')) {
      const error = narratorVoiceSelectionError(this.roleGender, voice);
      if (error) { this.getUIContext().getPromptAction().showToast({ message: error }); return; }
    }
    if (!voice || !old) { this.status='请选择可用音色';return; }
    const role=new Role();role.name=name;role.gender=this.roleGender.trim();role.age=this.roleAge;role.traits=old.traits;role.voice=this.selectedVoice;role.speed=this.roleSpeed;role.voiceSelection='manual';
    this.savingRole=true;
    try {
      if ((role.voice!==old.voice || this.voiceChosen) && !await Speech.requestVoiceConsent(voice,(message: string): Promise<boolean>=>this.confirmRemoteSpeech(message),():boolean=>this.pageShown&&roleIndex===this.activeRole)) { return; }
      if (!this.pageShown || roleIndex!==this.activeRole) { return; }
      await Speech.renameRole(this.book,old.name,name);
      this.cast.roles=this.cast.roles.map((item: Role,index: number): Role=>index===roleIndex?role:item);
      await Speech.saveCast(this.book.id,this.cast);this.voiceSheet=false;
    } catch (e) { if (this.pageShown) { this.status=listeningActionError(e as Error,'save'); } }
    finally { this.savingRole=false; }
  }
  private async previewVoice(voice: Voice, speed: number, owner: string): Promise<void> {
    if (!this.pageShown || this.previewConsentPending || this.savingRole || this.analyzing) { return; }
    const blocked = Speech.previewBlockedMessage();
    if (blocked) { this.previewPlaying = false; this.previewHint = blocked; this.status = blocked; this.getUIContext().getPromptAction().showToast({ message: blocked }); return; }
    this.previewHint = '';
    if (this.previewPlaying && this.previewId === owner) { if(this.importedPreviewLease){const lease=this.importedPreviewLease;this.importedPreviewLease=0;await Speech.stopPreview(lease);this.previewPlaying=false;}else{await Speech.stop('preview-toggle');} return; }
    if (!this.pageShown) { return; }
    const generation=this.voiceLoadGeneration;const sheet=this.voiceSheet;const loginEpoch=this.previewLoginEpoch;
    const active=():boolean=>this.pageShown&&this.voiceLoadGeneration===generation&&this.voiceSheet===sheet&&loginEpoch===this.previewLoginEpoch;
    this.previewConsentPending=true;
    try {
      if (!await requestGenerationLogin(this.getUIContext(), active, (message: string): void => { this.getUIContext().getPromptAction().showToast({ message }); })) { return; }
      if (!active()) { return; }
      // Match the explicit plugin audition in VoiceManager; no additional consent UI.
      if (voice.provider === 'plugin' && !await Speech.requestVoiceConsent(voice, async (): Promise<boolean> => false, active)) { return; }
      if (!active()) { return; }
      this.previewId = owner; this.previewPlaying = true;
      if((voice.provider==='openai'||voice.provider==='legacy-tts')&&voice.id.startsWith('custom:')&&voice.endpoint.toLowerCase().startsWith('https://')){
        const lease=Speech.newPreviewLease();this.importedPreviewLease=lease;this.previewConsentPending=false;
        try{await Speech.previewImportedSample(voice,speed,active,owner,lease);}finally{if(this.importedPreviewLease===lease){this.importedPreviewLease=0;this.previewPlaying=false;}}
      }else{await Speech.preview(voice, speed, owner);}
    } catch (e) { if (active()) { this.previewPlaying = false; this.getUIContext().getPromptAction().showToast({ message: listeningActionError(e as Error,'preview') }); } }
    finally { this.previewConsentPending=false; }
  }
  @Builder previewButton(voiceId: string, speed: number, owner: string) {
    Button({ type: ButtonType.Circle }) { Stack() { AppIcon({ themeKey: this.themeKey, name: this.previewId === owner && this.previewPlaying ? 'pause' : 'play', iconSize: 16, tone: this.previewId === owner && this.previewPlaying ? 'accent' : 'normal' }) }.width(36).height(36) }.id('rolePreview_' + owner).width(44).height(44).padding(0).backgroundColor(Color.Transparent).accessibilityText(this.previewId === owner && this.previewPlaying ? appUiText('停止试听 ', this.appUiLanguage) + owner : appUiText('试听 ', this.appUiLanguage) + owner + appUiText('，AI生成', this.appUiLanguage)).onClick(() => { const voice = this.voices.find((item: Voice) => item.id === voiceId); if (voice) { this.previewVoice(voice, speed, owner); } })
  }
  @Builder voicePicker() {
    Column({ space: 10 }) {
      if (this.consentMessage && this.consentFromSheet) {
        SpeechConsentCard({ message: this.consentMessage, themeKey: this.themeKey, onDecision: (allowed: boolean): void => this.finishRemoteSpeech(allowed) })
      } else {
      Row({ space: 10 }) { Text(appUiText('角色音色与语速', this.appUiLanguage)).fontSize(20).fontWeight(FontWeight.Medium).layoutWeight(1)
        if (this.previewPlaying) { Text(appUiText('AI生成', this.appUiLanguage)).id('legacyVoicePickerAiAudioLabel').fontSize(12).fontWeight(FontWeight.Medium).fontColor(this.tv().text).flexShrink(0) }
        Button(appUiText('保存', this.appUiLanguage)).height(44).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).onClick(() => this.saveRole()); Button({ type: ButtonType.Circle }) { Stack() { AppIcon({ themeKey: this.themeKey, name: 'x', iconSize: 18 }) }.width(36).height(36) }.width(44).height(44).padding(0).backgroundColor(Color.Transparent).onClick(() => this.voiceSheet = false) }.width('100%')
      Row({ space: 12 }) {
        TextInput({ text: this.roleName, placeholder: appUiText('角色名', this.appUiLanguage) }).layoutWeight(1).height(44).enabled(this.activeRole !== 0).onChange((value: string) => this.roleName = value)
        Select([{ value: appUiText('未知', this.appUiLanguage) }, { value: appUiText('女', this.appUiLanguage) }, { value: appUiText('男', this.appUiLanguage) }]).height(44).value(appUiText(this.roleGender || '未知', this.appUiLanguage)).onSelect((index: number, _: string) => this.changeRoleGender(['未知', '女', '男'][index] || '未知'))
      }
      Row() { Text(appUiText('人物年龄', this.appUiLanguage)).fontSize(14).layoutWeight(1); Select([{ value: appUiText('未知', this.appUiLanguage) }, { value: appUiText('儿童', this.appUiLanguage) }, { value: appUiText('少年', this.appUiLanguage) }, { value: appUiText('青年', this.appUiLanguage) }, { value: appUiText('中年', this.appUiLanguage) }, { value: appUiText('老年', this.appUiLanguage) }]).height(44).value(appUiText(this.roleAge || '未知', this.appUiLanguage)).onSelect((index: number, _: string) => this.roleAge = ['未知', '儿童', '少年', '青年', '中年', '老年'][index] || '未知') }.width('100%')
      Row({ space: 14 }) {
        Text(appUiText('语速 ', this.appUiLanguage) + this.roleSpeed.toFixed(1) + '×').fontSize(15).width(85)
        Slider({ value: this.roleSpeed, min: 0.5, max: 2, step: 0.1 }).layoutWeight(1).height(44).selectedColor(this.tv().accent).onChange((value: number) => this.roleSpeed = Math.round(value * 10) / 10)
        this.previewButton(this.selectedVoice, this.roleSpeed, 'picker:selected')
      }.width('100%')
      TextInput({ text: this.voiceQuery, placeholder: appUiText('搜索音色或来源', this.appUiLanguage) }).height(44).backgroundColor(this.tv().field).fontColor(this.tv().text).placeholderColor(this.tv().muted).onChange((value: string) => this.voiceQuery = value)
      List({ scroller: this.voiceScroller }) {
        ForEach(this.voices.filter((voice: Voice) => voice.name.toLowerCase().includes(this.voiceQuery.toLowerCase())), (voice: Voice) => {
          ListItem() { Row({ space: 12 }) {
            Text(this.selectedVoice === voice.id ? '●' : '○').fontSize(20).fontColor(this.selectedVoice === voice.id ? this.tv().accent : this.tv().icon)
            Text(voice.name).fontSize(15).fontColor(this.tv().text).layoutWeight(1).maxLines(2).onClick(() => this.selectRoleVoice(voice))
            this.previewButton(voice.id, this.roleSpeed, 'picker:' + voice.id)
          }.padding({ top: 6, bottom: 6 }).width('100%').backgroundColor(this.selectedVoice === voice.id ? this.tv().accentSoft : this.sheetCardSurface()).borderRadius(14) }.onClick(() => this.selectRoleVoice(voice))
        }, (voice: Voice) => voice.id)
      }.layoutWeight(1).width('100%')
      }
    }.padding(16).width('100%').height('100%').backgroundColor(this.sheetSurface())
  }

  @Builder activeAudioTrailing() {
    if (this.previewPlaying && !this.voiceSheet) {
      Text(appUiText('AI生成', this.appUiLanguage)).id('legacyListeningAiAudioLabel').fontSize(12).fontWeight(FontWeight.Medium).fontColor(this.tv().text).flexShrink(0)
    }
  }
  build() {
    Stack({ alignContent: Alignment.Bottom }) {
    Column() {
      PageHeader({ themeKey: this.themeKey, title: appUiText('本书人物', this.appUiLanguage), subtitle: this.book.title, trailing: (): void => { this.activeAudioTrailing(); }, onBack: (): void => { this.route.back(); } })
      if (this.consentMessage && !this.consentFromSheet) {
        Column() { SpeechConsentCard({ message: this.consentMessage, themeKey: this.themeKey, onDecision: (allowed: boolean): void => this.finishRemoteSpeech(allowed) }) }.width('100%').layoutWeight(1)
      } else {
      Scroll(this.mainScroller) {
        Column({ space: 10 }) {
          Column({ space: LISTENING_HIGHLIGHT_CARD_ROW_GAP }) {
            Text(appUiText('朗读高亮', this.appUiLanguage)).fontSize(14).fontColor(this.tv().text).width('100%')
            Row() {
              ForEach(['#dce6c9', '#f4dfad', '#d5e6f3', '#efd6e0'], (color: string) => {
                Stack() {
              Row().width(24).height(24).backgroundColor(color).borderRadius(12).border({ width: this.highlightColor === color ? 2 : 0, color: ensureThemeContrast(this.tv().primary, color, 3.1) })
              }.width(44).height(44).accessibilityText(appUiText('朗读高亮颜色 ', this.appUiLanguage) + color + (this.highlightColor === color ? appUiText('，已选中', this.appUiLanguage) : '')).onClick(() => { this.highlightColor = color; Library.setSetting('speechHighlight', color); })
              })
              Stack() {
                Row().width(26).height(26).borderRadius(13).clip(true).sweepGradient({ center: ['50%', '50%'], end: 360, colors: [['#ff6b6b', 0], ['#ffd96b', 0.17], ['#80c97c', 0.34], ['#6bc9d9', 0.5], ['#8c8ee8', 0.67], ['#d18acb', 0.84], ['#ff6b6b', 1]] })
                Circle().width(12).height(12).fill(this.highlightColor).stroke('#ffffff').strokeWidth(2)
              }.id('legacySpeechHighlightColor').width(44).height(44).accessibilityText(appUiText('自定义朗读高亮颜色', this.appUiLanguage)).onClick(() => this.colorSheet = true)
                .bindSheet($$this.colorSheet, this.highlightPicker(), { height: 530, showClose: false, maskColor: Color.Transparent, mode: SheetMode.EMBEDDED, backgroundColor: this.sheetSurface() })
            }.width('100%').justifyContent(FlexAlign.SpaceBetween)
          }.id('legacySpeechHighlights').width('100%').padding({ left: 10, right: 10, top: LISTENING_HIGHLIGHT_CARD_VERTICAL_PADDING, bottom: LISTENING_HIGHLIGHT_CARD_VERTICAL_PADDING }).backgroundColor(this.tv().surface).borderRadius(14)
          if (this.voiceCatalogPending) { Text(appUiText('正在更新音色', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).width('100%') }
          else if (this.voiceCatalogPartial) { Button(appUiText('部分音色加载失败，重新加载', this.appUiLanguage)).height(44).fontSize(13).backgroundColor(Color.Transparent).fontColor(this.tv().text).onClick(() => this.load()) }
          if (this.previewHint || this.status) { Text(this.previewHint || this.status).fontSize(13).fontColor(this.tv().muted).width('100%').lineHeight(22) }
          Row() { Text(appUiText('人物 · ', this.appUiLanguage) + this.cast.roles.length).fontSize(15).fontColor(this.tv().muted).layoutWeight(1); Button(this.analyzing ? appUiText('正在分析…', this.appUiLanguage) : appUiText('分析角色', this.appUiLanguage)).height(44).fontSize(12).backgroundColor(this.tv().surface).fontColor(this.tv().text).enabled(!this.analyzing && !this.playing && !this.savingRole && !this.previewConsentPending).onClick(() => this.analyzeCurrentChapter()) }.width('100%')
          ForEach(this.cast.roles, (role: Role, index: number) => {
            Row({ space: 8 }) {
              Text((role.name === '旁白' ? appUiText('旁白', this.appUiLanguage) : role.name).substring(0, 1)).fontSize(16).fontColor(this.tv().text).textAlign(TextAlign.Center).width(32).height(32).backgroundColor(role.gender.includes('女') ? (this.tv().dark ? '#472c38' : '#f2e5e9') : (this.tv().dark ? '#303d2d' : '#e6edde')).borderRadius(16)
              Column({ space: 4 }) {
                Text(role.name === '旁白' ? appUiText('旁白', this.appUiLanguage) : role.name).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
                if (role.gender || role.age) { Text([role.gender, role.age].filter((v: string) => !!v && v !== '未知').map((v: string): string => appUiText(v, this.appUiLanguage)).join(' · ')).fontSize(12).fontColor(this.tv().text) }
                Text(this.voiceName(role.voice)).fontSize(13).fontColor(this.tv().text).maxLines(2)
                Text(role.speed.toFixed(1) + appUiText('× · 点击更换音色与语速', this.appUiLanguage)).fontSize(11).fontColor(this.tv().text)
              }.alignItems(HorizontalAlign.Start).layoutWeight(1).constraintSize({ minHeight: 44 }).onClick(() => this.edit(index))
              this.previewButton(role.voice, role.speed, 'role:' + role.name)
            }.padding(10).width('100%').backgroundColor(this.tv().surface).borderRadius(14)
          }, (role: Role) => role.name + ':' + role.voice + ':' + role.speed)
          Text(appUiText('音色与语速仅用于本书。未分析章节用旁白，联网分析需授权。', this.appUiLanguage)).id('legacyListeningExplanation').fontSize(12).fontColor(this.tv().muted).lineHeight(23).width('100%')
          Button(appUiText('管理音色与模型', this.appUiLanguage)).height(44).backgroundColor(this.tv().surface).fontColor(this.tv().text).onClick(() => { this.route.push('Settings').catch((): void => {}); })
        }.padding({ left: 16, right: 16, bottom: 16 }).width('100%')
      }.layoutWeight(1).width('100%').align(Alignment.TopStart).scrollBar(BarState.Off)
      }
    }.width('100%').height('100%').padding({ top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0), bottom: this.bottomInset() }).backgroundColor(this.tv().bg)
      if (this.voiceSheet || this.colorSheet) {
        Row().id('legacyListeningScrim').width('100%').height('100%')
          .background(this.tv().scrim, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP] })
          .hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
          .transition(settingsBackdropTransition())
      }
      if (this.bottomInset()>0) {
        Row().width('100%').height(this.bottomInset()).backgroundColor(this.tv().bg)
          .hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
      }
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.navigationInset >= 0 ? LayoutPolicy.matchParent : '100%'))
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : [])
      .backgroundColor(this.tv().bg)
      .background(this.tv().bg, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
      .bindSheet($$this.voiceSheet, this.voicePicker(), { height: '90%', showClose: false, maskColor: Color.Transparent, mode: SheetMode.EMBEDDED, backgroundColor: this.sheetSurface() })
  }
}

@Entry
@Component
struct Listening {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @State private pageVisible: boolean = false;
  @StorageProp('readingAppActive') private appActive: boolean = true;
  private route: AppRoutePort = new BoundAppRoute({
    active: (): boolean => this.pageVisible && this.appActive,
    push: async (name: AppRouteName, params: AppRouteParams): Promise<void> => {
      await this.getUIContext().getRouter().pushUrl({ url: 'pages/' + name, params: params });
    },
    pop: (): void => this.getUIContext().getRouter().back(),
    popToIndex: (): void => this.getUIContext().getRouter().back({ url: 'pages/Index' })
  });
  onPageShow(): void { this.pageVisible = true; }
  onPageHide(): void { this.pageVisible = false; }
  aboutToDisappear(): void { this.pageVisible = false; this.route.setBackHandler(undefined); }
  onBackPress(): boolean { this.route.back(); return true; }
  build() { Stack() { ListeningBody({ route: this.route, hostVisible: this.pageVisible && this.appActive, params: {} }) }.width('100%').height('100%') }
}

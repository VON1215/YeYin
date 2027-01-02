import { appUiText } from '../service/AppUiText';
import { detachedSwipeProgress, detachedSwipeScale, detachedSwipeShift, liquidBridgePath } from '../model/DetachedSwipeMotion';
import { nativeDialogBackground, nativeDialogBlur } from '../service/NativeDialogAppearance';
import { LengthMetrics } from '@kit.ArkUI';
import { SpeechConsentCard } from './SpeechConsentCard';
import { listeningActionError } from '../model/ListeningActionError';
import { Book } from '../model/Books';
import { Voice, Role, Cast, RoleAlias } from '../model/Listening';
import { Library } from '../service/Library';
import { Speech } from '../service/Speech';
import { requestGenerationLogin } from './GenerationLoginAction';
import { voiceCatalogDeadline, VOICE_CATALOG_LOCAL_MS } from '../model/VoiceCatalogLoad';
import { VoiceListSource } from '../service/VoiceListSource';
import { ListeningListRow, listeningRoleRows, normalizeListeningRoleOrder, moveListeningRoleOrder, parseListeningRoleOrder, listeningVoiceRows, isListeningCustomVoice, listeningVoiceFeature, chooseNarratorGenderVoice, narratorVoiceGender, narratorVoiceSelectionError } from '../service/ListeningRows';
import { AppIcon } from './AppIcon';
import { settingsSectionTransition } from './SettingsMotion';
import { ColorWheel } from './ColorWheel';
import { COLOR_WHEEL_PADDING, LISTENING_HIGHLIGHT_CUSTOM_CORE, LISTENING_HIGHLIGHT_CUSTOM_DOT, LISTENING_HIGHLIGHT_DOT, LISTENING_HIGHLIGHT_CARD_ROW_GAP, LISTENING_HIGHLIGHT_CARD_VERTICAL_PADDING } from '../model/ListeningPanelLayout';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor, ensureThemeContrast } from '../model/AppTheme';

@Component
export struct ListeningPanel {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @Prop book: Book = new Book();
  @Prop floatingCard: boolean = false;
  onClose: () => void = (): void => {};
  onOpenSettings: () => void = (): void => {};
  onHighlightColor: (color: string) => void = (_color: string): void => {};
  onColorPanel: (open: boolean) => void = (_open: boolean): void => {};
  onBackHandler: (handler: () => boolean) => void = (_handler: () => boolean): void => {};
  onClearBackHandler: () => void = (): void => {};
  @State cast: Cast = new Cast();
  @State voices: Voice[] = [];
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
  @State ready: boolean = false;
  @State voiceCatalogPending: boolean = false;
  @State voiceCatalogPartial: boolean = false;
  private voiceLoadGeneration: number = 0;
  @State view: string = 'list';
  @State activeRole: number = 0;
  private draftRoleIdentity: string = '';
  @State roleName: string = '';
  @State roleGender: string = '';
  @State roleAge: string = '';
  @State roleTraits: string[] = [];
  @State roleTraitsExpanded: boolean = false;
  @State aliasDraft: string = '';
  @State mergeTarget: string = '';
  @State aliasError: string = '';
  private readonly traitChoices: string[] = ['温柔', '亲切', '活泼', '开朗', '沉稳', '冷静', '冷淡', '严肃', '坚定', '急躁', '幽默', '威严', '稚嫩', '清亮', '低沉'];
  @State roleSpeed: number = 1;
  @State voiceQuery: string = '';

  @State selectedVoice: string = '';
  @State highlightColor: string = '#dce6c9';
  @State editError: string = '';
  @State voiceBackToRole: boolean = false;
  @State colorSaving: boolean = false;
  @StorageProp('appUiResolvedThemeKey') themeKey: string = APP_UI_THEME_KEY;
  private stateUnsubscribe: (() => void) | undefined = undefined;
  private disposed: boolean = false;
  private previewSeq: number = 0;
  private previewLease: number = 0;
  private roleScroller: ListScroller = new ListScroller();
  @State private roleSwipeHeights: Map<string, number> = new Map<string, number>();
  @State private roleSwipeProgress: Map<string, number> = new Map<string, number>();
  private roleOrder: string[] = [];
  private roleSortSource: VoiceListSource<string> = new VoiceListSource<string>();
  @State roleSortBusy: boolean = false;
  private roleListFirst: number = 0;
  private roleReturnIndex: number = 0;
  private roleReturnIdentity: string = '';
  private roleReturnOffset: number = 0;
  private roleRestorePending: boolean = false;
  private roleSource: VoiceListSource<ListeningListRow<Role>> = new VoiceListSource<ListeningListRow<Role>>();
  private voiceSourceRows: VoiceListSource<ListeningListRow<Voice>> = new VoiceListSource<ListeningListRow<Voice>>();
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  private panelSurface(): string { return this.tv().dark && !this.floatingCard ? this.tv().bg : this.tv().surface; }
  private nestedCardSurface(): string { return this.tv().dark && !this.floatingCard ? this.tv().surface : this.tv().surfaceAlt; }
  private roleListSurface(): string { return this.tv().dark ? this.tv().surface : this.tv().bg; }
  private roleCardSurface(): string { return this.tv().dark ? this.tv().surfaceAlt : this.tv().surface; }

  aboutToAppear(): void {
    this.disposed = false;
    this.playing = Speech.playing && Speech.activeBookId === this.book.id;
    this.previewPlaying = false;
    this.previewId = '';
    this.status = Speech.status.replace('AI生成角色分析', '角色分析');
    this.onBackHandler((): boolean => this.handleBack());
    this.bindSpeechState();
    this.roleSource.replace(listeningRoleRows(this.cast.roles, this.voices, this.roleOrder));
    this.refreshVoiceSources();
    if (this.book.id) { this.load(); }
  }

  aboutToDisappear(): void {
    this.disposed = true; this.voiceLoadGeneration++; this.voiceCatalogPending = false;
    this.finishRemoteSpeech(false);
    this.onClearBackHandler();
    if (this.stateUnsubscribe) { this.stateUnsubscribe(); this.stateUnsubscribe = undefined; }
    this.stopPreviewIfNeeded();
  }

  private bindSpeechState(): void {
    this.stateUnsubscribe = Speech.subscribeState((status: string, playing: boolean): void => {
      this.playing = playing && Speech.activeBookId === this.book.id;
      if (!Speech.activeBookId) { this.previewHint = ''; }
      this.status = status.replace('AI生成角色分析', '角色分析');
    });
  }

  private publishCatalogVoices(voices: Voice[]): void {
    this.voices = voices;
    // Visible lazy rows must invalidate when their voice metadata arrives later.
    // Assigning a non-observed Map did not update already-created role builders.
    this.roleSource.replace(listeningRoleRows(this.cast.roles, this.voices, this.roleOrder)); this.refreshVoiceSources();
  }
  private async load(): Promise<void> {
    const id = this.book.id; const generation = ++this.voiceLoadGeneration;
    const active = (): boolean => !this.disposed && this.book.id === id && this.voiceLoadGeneration === generation;
    this.voiceCatalogPending = true; this.voiceCatalogPartial = false;
    const priorHighlight = this.highlightColor;
    voiceCatalogDeadline(Library.setting('speechHighlight','#dce6c9'),VOICE_CATALOG_LOCAL_MS).then((highlight: string): void => { if (active() && this.highlightColor === priorHighlight) { this.highlightColor = highlight; } }).catch(() => {});
    try {
      const orderRead = voiceCatalogDeadline(Library.readSettingsPreference('roleDisplayOrder:' + id, '[]'), VOICE_CATALOG_LOCAL_MS)
        .then((raw: string): string[] => parseListeningRoleOrder(raw)).catch((): string[] => []);
      const cast = await voiceCatalogDeadline(Speech.cast(id),VOICE_CATALOG_LOCAL_MS);
      const order = await orderRead;
      if (!active()) { return; }
      this.roleOrder = order;
      this.cast = cast; this.roleSource.replace(listeningRoleRows(cast.roles, this.voices, this.roleOrder));
      try { const local = await Speech.localVoiceCatalog(); if (!active()) { return; } this.publishCatalogVoices(local); this.ready = true; }
      catch (_) { if (!active()) { return; } }
      const catalog = await Speech.voiceCatalog(); if (!active()) { return; }
      this.publishCatalogVoices(catalog.voices); this.ready = true; this.voiceCatalogPartial = catalog.systemIncomplete || catalog.extrasIncomplete;
    } catch (_) { if (active()) { this.voiceCatalogPartial = true; } }
    finally { if (active()) { this.voiceCatalogPending = false; } }
  }

  private stopPreviewIfNeeded(): void {
    // N113: preview owns a separate channel; stopping it must never stop or pause narration.
    this.previewSeq++;
    this.previewConsentPending=false;
    const lease = this.previewLease;
    this.previewLease = 0;
    this.previewPlaying = false;
    this.previewId = '';
    if (lease) { Speech.stopPreview(lease).catch(() => {}); }
  }

  private closePanel(): void {
    if (this.disposed || this.roleSortBusy || (this.savingRole && !this.consentResolve)) { return; }
    this.finishRemoteSpeech(false);
    if (this.view === 'color') { this.onColorPanel(false); }
    this.stopPreviewIfNeeded();
    this.onClose();
  }

  private openSettings(): void {
    if (this.disposed || this.view !== 'list' || this.savingRole) { return; }
    this.finishRemoteSpeech(false);
    this.stopPreviewIfNeeded();
    this.onOpenSettings();
  }

  private goBack(): void {
    if (this.consentResolve) { this.finishRemoteSpeech(false); return; }
    if (this.disposed || this.savingRole || this.roleSortBusy) { return; }
    this.stopPreviewIfNeeded();
    if (this.view === 'color') { this.onColorPanel(false); }
    if (this.view === 'voice' && this.voiceBackToRole) {
      this.editError = '';
      this.view = 'role';
      return;
    }
    if (this.view === 'aliases') { this.aliasError = ''; this.view = 'role'; return; }
    this.editError = '';
    this.view = 'list';
  }

  private handleBack(): boolean {
    if (this.consentResolve) { this.finishRemoteSpeech(false); return true; }
    if (this.savingRole || this.roleSortBusy) { return true; }
    if (this.view === 'list') { return false; }
    this.goBack();
    return true;
  }

  private async chooseHighlightColor(color: string): Promise<void> {
    this.highlightColor = color;
    try {
      await Library.setSetting('speechHighlight', color);
      this.onHighlightColor(color);
    } catch (e) {
      const message = (e as Error).message;
      this.status = message;
      this.getUIContext().getPromptAction().showToast({ message: appUiText('颜色保存失败：', this.appUiLanguage) + message });
    }
  }

  private async saveHighlightColor(color: string): Promise<void> {
    if (this.colorSaving) { return; }
    this.colorSaving = true;
    try {
      await Library.setSetting('speechHighlight', color);
      if (this.disposed) { return; }
      this.highlightColor = color;
      this.onHighlightColor(color);
      this.view = 'list';
      this.onColorPanel(false);
    } catch (e) {
      const detail = (e as Error).message;
      this.getUIContext().getPromptAction().showToast({ message: detail ? '颜色保存失败：' + detail : '颜色保存失败，请重试' });
    } finally {
      this.colorSaving = false;
    }
  }

  private voiceName(id: string): string {
    if (!id) { return appUiText('未分配音色', this.appUiLanguage); }
    return this.voices.find((voice: Voice) => voice.id === id)?.name || appUiText(this.voiceCatalogPending ? '音色正在更新' : this.voiceCatalogPartial ? '音色信息未完整' : '音色已失效，请重新分配', this.appUiLanguage);
  }

  private isCustomVoice(voice: Voice): boolean {
    return isListeningCustomVoice(voice);
  }

  private voiceDescription(voice: Voice): string {
    const feature = listeningVoiceFeature(voice);
    return !voice.description || feature === '系统离线' ? appUiText(feature, this.appUiLanguage) : feature;
  }

  private roleVoiceFeature(voiceId: string, role?: Role): string {
    if (!voiceId) {
      const reason=role?.voiceMatchReason;
      const message=reason==='catalog'?'音色信息未完整':reason==='no-online'?'暂无可用在线音色':reason==='no-match'?'无符合角色条件的音色':reason==='unavailable'?'匹配音色暂不可用':'暂无适配音色';
      const traits:string[]=role&&Array.isArray(role.traits)?role.traits.slice(0,2):[];
      return traits.length?appUiText('角色：', this.appUiLanguage)+traits.join('、')+' · '+appUiText(message, this.appUiLanguage):appUiText(message, this.appUiLanguage);
    }
    const voice = this.voices.find((item: Voice) => item.id === voiceId);
    return voice ? this.voiceDescription(voice) : appUiText('暂无特点描述', this.appUiLanguage);
  }

  private voiceSource(voice: Voice): string {
    if (voice.group) { return voice.group; }
    return this.isCustomVoice(voice) ? '自定义音色' : '内置音色';
  }

  private refreshVoiceSources(): void {
    this.voiceSourceRows.replace(listeningVoiceRows(this.voices, this.voiceQuery));
  }
  /** Role names are unique within a book and are the existing dialogue identity.
   * Never trust a recycled LazyForEach row's old ordinal after a catalog reload. */
  private roleIndexByIdentity(identity: string): number {
    if (!identity) { return -1; }
    let found = -1;
    for (let i = 0; i < this.cast.roles.length; i++) {
      if (this.cast.roles[i].name !== identity) { continue; }
      if (found >= 0) { return -1; }
      found = i;
    }
    return found;
  }
  private loadDraft(index: number): boolean {
    const role = this.cast.roles[index];
    if (!role) { return false; }
    this.activeRole = index; this.draftRoleIdentity = role.name;
    this.roleName = role.name;
    this.roleGender = role.gender;
    this.roleAge = role.age;
    this.roleTraits = (role.traits || []).slice();
    this.roleTraitsExpanded = false;
    this.selectedVoice = role.voice;
    this.roleSpeed = role.speed || 1;
    this.voiceQuery = '';
    this.refreshVoiceSources();
    this.editError = '';
    return true;
  }

  private changeRoleGender(value: string): void {
    this.roleGender = value;
    if (this.draftRoleIdentity !== '旁白') { return; }
    this.stopPreviewIfNeeded();
    const previous = this.selectedVoice || this.cast.roles[this.roleIndexByIdentity('旁白')]?.voice || '';
    this.selectedVoice = chooseNarratorGenderVoice(value, previous, this.voices);
    this.editError = narratorVoiceSelectionError(value, this.voices.find((voice: Voice) => voice.id === this.selectedVoice));
  }

  private selectRoleVoice(voice: Voice): void {
    if (this.draftRoleIdentity === '旁白') {
      this.stopPreviewIfNeeded();
      this.roleGender = narratorVoiceGender(voice);
      this.editError = '';
    }
    this.selectedVoice = voice.id;
  }

  private roleListIdentity(index: number): string {
    const row = this.roleSource.getData(index);
    return row ? (row.kind === 'role' ? 'role:' + (row.value?.name || '') : row.kind) : '';
  }

  private captureRoleListPosition(): void {
    if (this.view !== 'list' || this.roleRestorePending) { return; }
    const index = Math.max(0, this.roleListFirst);
    this.roleReturnIndex = index;
    this.roleReturnIdentity = this.roleListIdentity(index);
    this.roleReturnOffset = 0;
    try {
      const rect = this.roleScroller.getItemRect(index);
      if (Number.isFinite(rect.y) && rect.height > 0) {
        this.roleReturnOffset = Math.max(0, Math.min(rect.height, -rect.y));
      }
    } catch (_) {}
    this.roleRestorePending = true;
  }

  private roleListInitialIndex(): number {
    if (!this.roleReturnIdentity) { return 0; }
    if (this.roleListIdentity(this.roleReturnIndex) === this.roleReturnIdentity) { return this.roleReturnIndex; }
    for (let i = 0; i < this.roleSource.totalCount(); i++) {
      if (this.roleListIdentity(i) === this.roleReturnIdentity) { return i; }
    }
    return Math.max(0, Math.min(this.roleReturnIndex, this.roleSource.totalCount() - 1));
  }

  private restoreRoleListPosition(): void {
    if (this.disposed || this.view !== 'list' || !this.roleRestorePending || !this.roleSource.totalCount()) { return; }
    const index = this.roleListInitialIndex();
    try {
      const rect = this.roleScroller.getItemRect(index);
      if (!Number.isFinite(rect.y) || rect.height <= 0) { return; }
      // Remount at the previous visible role, then restore its partial offset.
      this.roleRestorePending = false;
      this.roleScroller.scrollToIndex(index, false, ScrollAlign.START,
        { extraOffset: LengthMetrics.vp(Math.min(this.roleReturnOffset, Math.max(0, rect.height - 1))) });
    } catch (_) { this.roleRestorePending = true; }
  }

  private roleListScrollIndex(index: number): void {
    if (this.view !== 'list' || this.disposed || index < 0) { return; }
    this.roleListFirst = index;
    if (this.roleRestorePending) { this.restoreRoleListPosition(); }
  }


  private openRoleSort(): void {
    if (this.disposed || this.view !== 'list' || !this.ready || this.analyzing || this.savingRole ||
        this.previewConsentPending || this.consentResolve || this.cast.roles.length < 2) { return; }
    this.captureRoleListPosition();
    this.stopPreviewIfNeeded();
    this.roleSortSource.replace(normalizeListeningRoleOrder(this.cast.roles, this.roleOrder));
    this.view = 'sort';
  }

  private async moveRoleCard(from: number, to: number): Promise<void> {
    if (this.disposed || this.view !== 'sort' || this.roleSortBusy) { return; }
    const current = normalizeListeningRoleOrder(this.cast.roles, this.roleOrder);
    const next = moveListeningRoleOrder(current, from, to);
    if (next.every((name: string, index: number): boolean => name === current[index])) { return; }
    const id = this.book.id;
    this.roleSortBusy = true;
    try {
      // Only save the order; never replace the cast or interrupt narration.
      await Library.setSetting('roleDisplayOrder:' + id, JSON.stringify(next));
      if (this.disposed || this.book.id !== id) { return; }
      this.roleOrder = next;
      this.roleSortSource.move(from, to);
      this.roleSource.replace(listeningRoleRows(this.cast.roles, this.voices, this.roleOrder));
    } catch (_) {
      if (!this.disposed) {
        this.roleSortSource.replace(current);
        this.getUIContext().getPromptAction().showToast({ message: appUiText('排序保存失败，请重试', this.appUiLanguage) });
      }
    } finally { this.roleSortBusy = false; }
  }

  private startEdit(identity: string, openVoice: boolean): void {
    if (this.disposed || this.view !== 'list' || this.analyzing || this.savingRole || this.consentResolve) { return; }
    const index = this.roleIndexByIdentity(identity);
    if (index < 0 || !this.loadDraft(index)) { return; }
    this.captureRoleListPosition();
    this.stopPreviewIfNeeded();
    this.voiceBackToRole = false;
    this.view = openVoice ? 'voice' : 'role';
  }

  private openVoiceFromEditor(): void {
    if (this.disposed || this.view !== 'role' || this.savingRole || this.consentResolve) { return; }
    this.stopPreviewIfNeeded();
    this.voiceBackToRole = true;
    this.voiceQuery = '';
    this.refreshVoiceSources();
    this.editError = '';
    this.view = 'voice';
  }

  private aliasesFor(name: string): string[] {
    return (this.cast.aliases || []).filter((item: RoleAlias): boolean => item.target === name).map((item: RoleAlias): string => item.alias);
  }
  private mergeOptions(): string[] {
    return this.cast.roles.filter((role: Role): boolean => role.name !== '旁白' && role.name !== this.draftRoleIdentity).map((role: Role): string => role.name);
  }
  private openAliases(): void {
    if (this.disposed || this.savingRole || this.analyzing || this.view !== 'role' ||
        this.draftRoleIdentity === '旁白' || this.roleIndexByIdentity(this.draftRoleIdentity) < 0) { return; }
    this.stopPreviewIfNeeded();
    this.aliasDraft = this.aliasesFor(this.draftRoleIdentity).join('、');
    this.mergeTarget = '';
    this.aliasError = '';
    this.view = 'aliases';
  }
  private async saveAliases(): Promise<void> {
    if (this.disposed || this.savingRole || this.analyzing || this.view !== 'aliases') { return; }
    const name = this.draftRoleIdentity;
    const id = this.book.id;
    const aliases = this.aliasDraft.split(/[、,，;；\n]+/).map((value: string): string => value.trim()).filter((value: string): boolean => !!value);
    this.savingRole = true;
    this.aliasError = '';
    try {
      const cast = await Speech.setRoleAliases(this.book, name, aliases);
      if (this.disposed || this.book.id !== id || this.draftRoleIdentity !== name) { return; }
      this.cast = cast;
      this.roleSource.replace(listeningRoleRows(this.cast.roles, this.voices, this.roleOrder));
      this.view = 'role';
    } catch (error) {
      if (!this.disposed) { this.aliasError = (error as Error).message || '别名保存失败，请重试'; }
    } finally { this.savingRole = false; }
  }
  private async mergeIntoRole(): Promise<void> {
    if (this.disposed || this.savingRole || this.analyzing || this.view !== 'aliases' || !this.mergeOptions().includes(this.mergeTarget)) { return; }
    const source = this.draftRoleIdentity;
    const target = this.mergeTarget;
    const id = this.book.id;
    this.savingRole = true;
    this.aliasError = '';
    try {
      const answer = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('确认合并人物', this.appUiLanguage), message: appUiText('将「{source}」合并到「{target}」，保留目标人物的音色与语速。', this.appUiLanguage).replace('{source}', source).replace('{target}', target),
        buttons: [{ text: appUiText('取消', this.appUiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('合并', this.appUiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (answer.index !== 1 || this.disposed || this.book.id !== id || this.view !== 'aliases') { return; }
      const cast = await Speech.mergeRoles(this.book, source, target);
      if (this.disposed || this.book.id !== id) { return; }
      this.cast = cast;
      this.roleOrder = this.roleOrder.filter((name: string): boolean => name !== source);
      try { await Library.setSetting('roleDisplayOrder:' + id, JSON.stringify(this.roleOrder)); }
      catch (_) { if (!this.disposed) { this.getUIContext().getPromptAction().showToast({ message: appUiText('人物已合并，排序保存失败', this.appUiLanguage) }); } }
      if (this.disposed || this.book.id !== id) { return; }
      this.roleSource.replace(listeningRoleRows(this.cast.roles, this.voices, this.roleOrder));
      this.status = '人物已合并';
      this.view = 'list';
    } catch (error) {
      if (!this.disposed) { this.aliasError = (error as Error).message || '合并失败，请重试'; }
    } finally { this.savingRole = false; }
  }
  private toggleRoleTrait(trait: string): void {
    if (this.roleTraits.includes(trait)) { this.roleTraits = this.roleTraits.filter((value: string): boolean => value !== trait); }
    else if (this.roleTraits.length < 4) { this.roleTraits = this.roleTraits.concat(trait); }
    else { this.getUIContext().getPromptAction().showToast({ message: appUiText('最多选择四个人物特点', this.appUiLanguage) }); }
  }

  private failEdit(message: string): void {
    this.editError = message;
    this.status = '';
  }

  private async confirmRemoteSpeech(message: string): Promise<boolean> {
    if (this.disposed || this.consentResolve || !message) { return false; }
    return await new Promise<boolean>((resolve: (allowed: boolean) => void): void => {
      this.consentResolve=resolve;this.consentMessage=message;
    });
  }
  private finishRemoteSpeech(allowed: boolean): void {
    const resolve=this.consentResolve;this.consentResolve=undefined;this.consentMessage='';
    if (resolve) { resolve(allowed && !this.disposed); }
  }
  private async analyzeCurrentChapter(): Promise<void> {
    if (this.disposed || this.analyzing || this.savingRole || this.previewConsentPending || this.playing || !this.ready) { return; }
    this.analyzing=true;this.status='';
    const id=this.book.id;const chapter=this.book.chapter;const generation=this.previewSeq;
    const active=():boolean=>!this.disposed&&this.book.id===id&&this.book.chapter===chapter&&this.previewSeq===generation;
    try {
      if (!active()) { return; }
      const cast=await Speech.analyzeWithConsent(this.book,(text: string): void => { if (active()) { this.status=text.replace('AI生成角色分析', '角色分析'); } },
        (message: string): Promise<boolean> => active() ? this.confirmRemoteSpeech(message) : Promise.resolve(false),active);
      if (!cast || !active()) { return; }
      this.cast=cast;this.roleSource.replace(listeningRoleRows(this.cast.roles, this.voices, this.roleOrder));
      if (!this.status) { this.status='本章角色分析完成，可逐个分配音色'; }
    } catch (e) { if (active()) { this.status=listeningActionError(e as Error,'analysis'); } }
    finally { this.analyzing=false; }
  }
  private async saveRole(): Promise<void> {
    if (this.savingRole || this.analyzing || this.previewConsentPending || this.disposed || !this.ready ||
        (this.view !== 'role' && this.view !== 'voice')) { return; }
    const draftIdentity = this.draftRoleIdentity;
    const roleIndex = this.roleIndexByIdentity(draftIdentity);
    const draftView = this.view;
    if (roleIndex < 0) { this.failEdit('角色已更新，请重新打开设置'); return; }
    const name = this.roleName.trim();
    if (!name || name.length > 40) { this.failEdit('角色名须为 1～40 个字符'); return; }
    if (roleIndex !== 0 && name === '旁白') { this.failEdit('旁白已存在'); return; }
    if (this.cast.roles.some((item: Role, index: number) => item.name === name && index !== roleIndex)) {
      this.failEdit('角色名称不能重复');
      return;
    }
    const voice = this.voices.find((item: Voice) => item.id === this.selectedVoice);
    if (draftIdentity === '旁白' && (this.roleGender === '男' || this.roleGender === '女')) {
      const error = narratorVoiceSelectionError(this.roleGender, voice);
      if (error) { this.failEdit(error); return; }
    }
    const oldRole=this.cast.roles[roleIndex]; if (!oldRole) { return; }
    if (!voice && (draftIdentity === '旁白' || draftView === 'voice' || this.selectedVoice !== oldRole.voice)) { this.failEdit('请选择可用音色'); return; }
    const oldSnapshot=JSON.stringify(oldRole);
    const oldName=oldRole.name;
    const role = new Role();
    role.name = name;
    role.gender = this.roleGender.trim();
    role.age = this.roleAge;
    role.traits = draftIdentity === '旁白' || !Array.isArray(this.roleTraits) ? oldRole.traits : this.roleTraits.slice();
    role.voice = this.selectedVoice;
    role.manualIdentity = true;
    role.voiceSelection = voice && (draftIdentity === '旁白' || draftView === 'voice' || role.voice !== oldRole.voice || this.roleSpeed !== oldRole.speed) ? 'manual' : (oldRole.voice ? oldRole.voiceSelection || 'legacy' : 'auto');
    role.voiceMatchReason = oldRole.voiceMatchReason;
    role.automaticAssignmentVersion = oldRole.automaticAssignmentVersion;
    role.speed = this.roleSpeed;
    this.savingRole=true;
    try {
      if (voice && (role.voice !== oldRole.voice || this.view === 'voice') && !await Speech.requestVoiceConsent(voice,(message: string): Promise<boolean> => this.confirmRemoteSpeech(message),():boolean=>!this.disposed&&this.view===draftView&&this.draftRoleIdentity===draftIdentity)) { return; }
      if (this.disposed || this.view!==draftView || this.draftRoleIdentity!==draftIdentity) { return; }
      if (this.roleIndexByIdentity(draftIdentity)!==roleIndex || JSON.stringify(this.cast.roles[roleIndex])!==oldSnapshot) {
        this.failEdit('角色已更新，请重新打开设置'); return;
      }
      const updatedCast = await Speech.saveRoleEdit(this.book, oldName, role);
      if (this.disposed || this.view !== draftView || this.draftRoleIdentity !== draftIdentity) { return; }
      this.cast = updatedCast;
      if (oldName !== name && this.roleOrder.includes(oldName)) {
        const nextOrder = this.roleOrder.map((identity: string): string => identity === oldName ? name : identity);
        try { await Library.setSetting('roleDisplayOrder:' + this.book.id, JSON.stringify(nextOrder)); }
        catch (_) { this.getUIContext().getPromptAction().showToast({ message: appUiText('人物已保存，排序保存失败', this.appUiLanguage) }); }
        this.roleOrder = nextOrder;
      }
      this.roleSource.replace(listeningRoleRows(this.cast.roles, this.voices, this.roleOrder));
      this.stopPreviewIfNeeded();
      this.editError = '';
      this.voiceQuery = '';
      this.status = '角色设置已保存';
      this.view = 'list';
    } catch (e) {
      if (!this.disposed) { this.failEdit(listeningActionError(e as Error,'save')); }
    } finally { this.savingRole=false; }
  }

  private async previewVoice(voice: Voice, speed: number, owner: string): Promise<void> {
    if (this.previewConsentPending || this.savingRole || this.analyzing || this.disposed) { return; }
    this.previewHint = '';
    this.status = '';
    if (this.previewPlaying && this.previewId === owner) {
      this.previewSeq++;
      this.previewPlaying = false;
      this.previewId = '';
      const lease = this.previewLease;
      this.previewLease = 0;
      if (lease) { await Speech.stopPreview(lease); }
      return;
    }
    if (this.disposed) { return; }
    this.stopPreviewIfNeeded();
    const seq = ++this.previewSeq;
    this.previewConsentPending=true;
    const active=():boolean=>!this.disposed&&this.previewSeq===seq;
    try {
      if (!await requestGenerationLogin(this.getUIContext(), active, (message: string): void => { this.getUIContext().getPromptAction().showToast({ message }); })) { return; }
      if (!active()) { return; }
      // Match the explicit plugin audition in VoiceManager; no additional consent UI.
      if (voice.provider === 'plugin' && !await Speech.requestVoiceConsent(voice, async (): Promise<boolean> => false, active)) { return; }
      if (!active()) { return; }
      this.previewConsentPending=false;
      const lease = Speech.newPreviewLease();
      this.previewLease = lease;
      this.previewId = owner;
      this.previewPlaying = true;
      if((voice.provider==='openai'||voice.provider==='legacy-tts')&&voice.id.startsWith('custom:')&&/^https:\/\//i.test(voice.endpoint)){await Speech.previewImportedSample(voice,speed,active,owner,lease);}else{await Speech.previewConcurrent(voice, speed, owner, lease);}
    } catch (e) {
      if (!this.disposed && this.previewSeq === seq) { this.getUIContext().getPromptAction().showToast({ message: listeningActionError(e as Error,'preview') }); }
    } finally {
      if (this.previewSeq === seq) {
        this.previewConsentPending=false;
        this.previewLease = 0;
        this.previewPlaying = false;
        this.previewId = '';
      }
    }
  }

  @Builder previewButton(voiceId: string, speed: number, owner: string, compact: boolean) {
    Button({ type: compact ? ButtonType.Normal : ButtonType.Circle }) {
      Stack({ alignContent: Alignment.Center }) { AppIcon({ themeKey: this.themeKey, name: this.previewId === owner && this.previewPlaying ? 'pause' : 'play', iconSize: 16, tone: this.previewId === owner && this.previewPlaying ? 'accent' : 'normal' }) }.width(36).height(compact ? 24 : 36)
    }
    .id('rolePreview_' + owner)
    .width(44)
    .height(compact ? 24 : 44)
    .borderRadius(compact ? 12 : 22)
    .responseRegion({ x: 0, y: 0, width: 44, height: compact ? 24 : 44 })
    .padding(0).backgroundColor(Color.Transparent)
    .hitTestBehavior(compact ? HitTestMode.BLOCK_HIERARCHY : HitTestMode.Default)
    .accessibilityText(this.previewId === owner && this.previewPlaying ? appUiText('停止试听 ', this.appUiLanguage) + owner : appUiText('试听 ', this.appUiLanguage) + owner + appUiText('，AI生成', this.appUiLanguage))
    .onClick(() => {
      const voice = this.voices.find((item: Voice) => item.id === voiceId);
      if (voice) { this.previewVoice(voice, speed, owner); }
    })
  }

  @Builder panelHeader(title: string, subtitle: string, backId: string) {
    Row({ space: 8 }) {
      if (backId) {
        Button({ type: ButtonType.Circle }) {
          Stack() { AppIcon({ themeKey: this.themeKey, name: 'chevron-left', iconSize: 18 }) }.width(36).height(36)
        }
        .id(backId)
        .width(44)
        .height(44)
        .padding(0).backgroundColor(Color.Transparent)
        .onClick(() => this.goBack())
      }
      Column({ space: 2 }) {
        Text(appUiText(title, this.appUiLanguage)).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text).maxLines(1).width('100%')
        if (subtitle || this.previewPlaying) {
          Row({ space: 6 }) {
            if (subtitle) {
              Text(subtitle).fontSize(12).fontColor(this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
            }
            // Parent Reader/Player already designates narration. Only this
            // panel's independent audition receives its own active identifier.
            if (this.previewPlaying) {
              Text(appUiText('AI生成', this.appUiLanguage)).id('listeningAiAudioLabel').fontSize(12).fontWeight(FontWeight.Medium).fontColor(this.tv().text).flexShrink(0)
            }
          }.width('100%').alignItems(VerticalAlign.Center)
        }
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      Button({ type: ButtonType.Circle }) {
        Stack() { AppIcon({ themeKey: this.themeKey, name: 'x', iconSize: 18 }) }.width(36).height(36)
      }
      .id('listeningPanelClose')
      .width(44)
      .height(44)
      .padding(0).backgroundColor(Color.Transparent)
      .accessibilityText(appUiText('关闭听书与人物面板', this.appUiLanguage))
      .onClick(() => this.closePanel())
    }.width('100%').height(48)
  }

  @Builder highlightRow() {
    Column({ space: LISTENING_HIGHLIGHT_CARD_ROW_GAP }) {
      Row({ space: 8 }) {
        Text(appUiText('朗读高亮', this.appUiLanguage)).fontSize(15).fontWeight(FontWeight.Medium).fontColor(this.tv().text).layoutWeight(1)
      }.width('100%').alignItems(VerticalAlign.Center)
      Row({ space: 8 }) {
        ForEach(['#dce6c9', '#f4dfad', '#d5e6f3', '#efd6e0'], (color: string, index: number) => {
          Stack({ alignContent: Alignment.Center }) {
            Row()
              .id('speechHighlightDot_' + index)
              .width(LISTENING_HIGHLIGHT_DOT)
              .height(LISTENING_HIGHLIGHT_DOT)
              .backgroundColor(color)
              .borderRadius(LISTENING_HIGHLIGHT_DOT / 2)
              .border({ width: this.highlightColor === color ? 2 : 0, color: ensureThemeContrast(this.tv().primary, color, 3.1) })
          }
          .id('speechHighlightSwatch_' + index)
          .width(44)
          .height(44)
          .accessibilityText(appUiText('朗读高亮颜色 ', this.appUiLanguage) + color + (this.highlightColor === color ? appUiText('，已选中', this.appUiLanguage) : ''))
          .onClick(() => this.chooseHighlightColor(color))
        })
        Stack() {
          Row()
            .id('speechHighlightCustomDot')
            .width(LISTENING_HIGHLIGHT_CUSTOM_DOT)
            .height(LISTENING_HIGHLIGHT_CUSTOM_DOT)
            .borderRadius(LISTENING_HIGHLIGHT_CUSTOM_DOT / 2)
            .clip(true)
            .sweepGradient({ center: ['50%', '50%'], end: 360, colors: [['#ff6b6b', 0], ['#ffd96b', 0.17], ['#80c97c', 0.34], ['#6bc9d9', 0.5], ['#8c8ee8', 0.67], ['#d18acb', 0.84], ['#ff6b6b', 1]] })
          Stack({ alignContent: Alignment.Center }) {
            Circle().width(LISTENING_HIGHLIGHT_CUSTOM_CORE).height(LISTENING_HIGHLIGHT_CUSTOM_CORE).fill(this.highlightColor).stroke('#ffffff').strokeWidth(2)
          }.id('speechHighlightCustomCore').width(LISTENING_HIGHLIGHT_CUSTOM_CORE).height(LISTENING_HIGHLIGHT_CUSTOM_CORE)
        }
        .id('speechHighlightColor')
        .width(44)
        .height(44)
        .accessibilityText(appUiText('自定义朗读高亮颜色', this.appUiLanguage))
        .onClick(() => { this.captureRoleListPosition(); this.stopPreviewIfNeeded(); this.editError = ''; this.view = 'color'; this.onColorPanel(true); })
      }.width('100%').justifyContent(FlexAlign.SpaceBetween).alignItems(VerticalAlign.Center)
    }.id('speechHighlights').width('100%').padding({ left: 12, right: 10, top: LISTENING_HIGHLIGHT_CARD_VERTICAL_PADDING, bottom: LISTENING_HIGHLIGHT_CARD_VERTICAL_PADDING }).backgroundColor(this.roleCardSurface()).borderRadius(14)
  }

  private canRemoveRole(name: string): boolean {
    return name !== '旁白' && !!name && this.roleIndexByIdentity(name) >= 0 && this.view === 'list' && this.ready &&
      !this.disposed && !this.savingRole && !this.analyzing && !this.roleSortBusy && !this.previewConsentPending && !this.consentResolve;
  }
  private async deleteRole(name: string): Promise<void> {
    if (!this.canRemoveRole(name)) { return; }
    const id = this.book.id;
    this.savingRole = true;
    try {
      try { this.roleScroller.closeAllSwipeActions(); } catch (_) {}
      const choice = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('删除「{name}」？', this.appUiLanguage).replace('{name}', name), message: appUiText('该人物已分析的对白将由旁白朗读。', this.appUiLanguage),
        buttons: [{ text: appUiText('取消', this.appUiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('删除', this.appUiLanguage), color: $r('app.color.app_dialog_danger') }]
      });
      if (choice.index !== 1 || this.disposed || this.book.id !== id || this.view !== 'list' || this.roleIndexByIdentity(name) < 0) { return; }
      this.stopPreviewIfNeeded();
      this.captureRoleListPosition();
      const cast = await Speech.removeRole(this.book, name);
      if (this.disposed || this.book.id !== id || this.view !== 'list') { return; }
      this.cast = cast;
      this.roleOrder = this.roleOrder.filter((identity: string): boolean => identity !== name);
      try { await Library.setSetting('roleDisplayOrder:' + id, JSON.stringify(this.roleOrder)); }
      catch (_) { if (!this.disposed) { this.getUIContext().getPromptAction().showToast({ message: appUiText('人物已删除，排序保存失败', this.appUiLanguage) }); } }
      if (this.disposed || this.book.id !== id || this.view !== 'list') { return; }
      this.roleSource.replace(listeningRoleRows(this.cast.roles, this.voices, this.roleOrder));
      this.restoreRoleListPosition();
    } catch (_) {
      if (!this.disposed) { this.roleRestorePending = false; this.getUIContext().getPromptAction().showToast({ message: appUiText('人物删除失败，请重试', this.appUiLanguage) }); }
    } finally { this.savingRole = false; }
  }
  private captureRoleSwipeHeight(name: string, height: number): void {
    if (this.disposed || !name || name === '旁白' || !Number.isFinite(height) || height <= 0) { return; }
    const measured = Math.max(48, Math.round(height));
    if (this.roleSwipeHeights.get(name) === measured) { return; }
    const next = new Map<string, number>(this.roleSwipeHeights);
    next.set(name, measured);
    this.roleSwipeHeights = next;
  }
  private roleSwipeHeight(name: string): number {
    return this.roleSwipeHeights.get(name) || 56;
  }
  private trackRoleSwipe(id: string, offset: number): void {
    if (this.themeKey !== APP_UI_THEME_KEY || !id) { return; }
    const value = detachedSwipeProgress(offset);
    if ((this.roleSwipeProgress.get(id) || 0) === value) { return; }
    const next = new Map<string, number>(this.roleSwipeProgress);
    if (value > 0) { next.set(id, value); } else { next.delete(id); }
    this.roleSwipeProgress = next;
  }
  private roleSwipeActionProgress(id: string): number {
    return this.themeKey === APP_UI_THEME_KEY ? (this.roleSwipeProgress.get(id) || 0) : 1;
  }
  @Builder roleDeleteAction(name: string) {
    Stack({ alignContent: Alignment.Center }) {
      if (this.themeKey === APP_UI_THEME_KEY && liquidBridgePath(this.roleSwipeActionProgress(name), this.roleSwipeHeight(name), 18, this.getUIContext().vp2px(1))) {
        Path({ width: 72, height: this.roleSwipeHeight(name) }).commands(liquidBridgePath(this.roleSwipeActionProgress(name), this.roleSwipeHeight(name), 18, this.getUIContext().vp2px(1)))
          .fill(this.tv().surface).strokeWidth(0).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
      }
      Button({ type: ButtonType.Circle }) {
        if (this.themeKey === APP_UI_THEME_KEY) { SymbolGlyph($r('sys.symbol.trash_fill')).fontSize(20).fontColor([this.tv().icon]) } else { AppIcon({ name: 'trash-2', iconSize: 20, themeKey: this.themeKey }) }
      }.id('listeningDeleteRole_' + name).width(44).height(44).padding(0)
        .backgroundColor(this.tv().dark ? this.tv().surfaceAlt : this.tv().surface)
        .scale({ x: detachedSwipeScale(this.roleSwipeActionProgress(name)), y: detachedSwipeScale(this.roleSwipeActionProgress(name)) }).translate({ x: detachedSwipeShift(this.roleSwipeActionProgress(name)) })
        .accessibilityText(appUiText('删除人物 ', this.appUiLanguage) + name).enabled(this.canRemoveRole(name)).onClick(() => this.deleteRole(name))
    }.width(this.themeKey === APP_UI_THEME_KEY ? 72 : 64).height(this.roleSwipeHeight(name)).clip(true)
  }

  private roleDemographicsText(role: Role): string {
    const gender = (role.gender || '').trim() || '未知';
    const age = (role.age || '').trim() || '未知';
    return gender === '未知' && age === '未知' ? appUiText('未知', this.appUiLanguage) : appUiText(gender, this.appUiLanguage) + ' ' + appUiText(age, this.appUiLanguage);
  }

  @Builder roleRow(role: Role, index: number) {
    Row({ space: 9 }) {
      Text((role.name === '旁白' ? appUiText('旁白', this.appUiLanguage) : role.name).substring(0, 1)).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text).textAlign(TextAlign.Center)
        .width(32).height(32).backgroundColor(role.gender.includes('女') ? (this.tv().dark ? '#472c38' : '#f2e5e9') : (this.tv().dark ? '#303d2d' : '#e6edde'))
        .borderRadius(16)
      Column({ space: 1 }) {
        Row({ space: 4 }) {
          Row() {
            Text(role.name === '旁白' ? appUiText('旁白', this.appUiLanguage) : role.name).id('roleName_' + index).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
              .textAlign(TextAlign.Start).constraintSize({ maxWidth: '100%' })
          }.constraintSize({ minWidth: 44 }).layoutWeight(2).justifyContent(FlexAlign.Start)
          Text(this.voiceName(role.voice)).id('roleVoiceName_' + index).fontSize(12).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
            .textAlign(TextAlign.Center).layoutWeight(5)
          // Demographics are an explicit edit target, not part of the audition
          // hit region. The compact preview owns only the second row.
          Text(this.roleDemographicsText(role))
            .id('roleDemographics_' + index).fontSize(12).fontColor(this.tv().text)
            .constraintSize({ minWidth: 44 }).textAlign(TextAlign.Center).layoutWeight(2).hitTestBehavior(HitTestMode.BLOCK_HIERARCHY)
            .onClick(() => this.startEdit(role.name, false))
        }.id('roleHeading_' + index).width('100%').constraintSize({ minHeight: 20 }).alignItems(VerticalAlign.Center)
        Row({ space: 6 }) {
          Text(this.roleVoiceFeature(role.voice,role)).id('roleVoiceFeature_' + index).fontSize(12).fontColor(this.tv().text)
            .lineHeight(17).textAlign(TextAlign.Start).layoutWeight(1)
          Row({ space: 2 }) {
            Text(role.speed.toFixed(1) + '×').id('roleSpeedMeta_' + index).fontSize(12).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
              .width(38).textAlign(TextAlign.Center).maxLines(1)
            this.previewButton(role.voice, role.speed, 'role:' + role.name, true)
          }.id('roleVoiceActions_' + index).alignItems(VerticalAlign.Center)
        }.id('roleDetail_' + index).width('100%').alignItems(VerticalAlign.Center)
      }.layoutWeight(1).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Start)
    }.id('roleRow_' + index).width('100%').alignItems(VerticalAlign.Center)
      .padding({ left: 10, right: 8, top: 5, bottom: 5 }).backgroundColor(this.roleCardSurface()).borderRadius(18)
      .onAreaChange((_: Area, area: Area) => this.captureRoleSwipeHeight(role.name, Number(area.height)))
      .onClick(() => this.startEdit(role.name, false))
  }

  @Builder listView() {
    // R3-7: one native List owns the viewport. Roles are lazy items rather
    // than eager children in a Scroll; no nested scroll competes for gestures.
    Column({ space: 0 }) {
      this.panelHeader('听书与人物', this.book.title, '')
      List({ space: 8, scroller: this.roleScroller, initialIndex: this.roleListInitialIndex() }) {
        LazyForEach(this.roleSource, (row: ListeningListRow<Role>) => {
          if (row.kind === 'role' && row.value && row.value.name !== '旁白') {
            // A native ListItem owns a direct end builder (right-hand action,
            // activated by a leftward swipe), rather than a conditional
            // SwipeActionItem object shared with nonswipe header/footer rows.
            ListItem() { this.roleRow(row.value, row.index) }
              .swipeAction({ end: () => { this.roleDeleteAction(row.value?.name || ''); }, edgeEffect: SwipeEdgeEffect.Spring, onOffsetChange: (offset: number) => this.trackRoleSwipe(row.value?.name || '', offset) })
          } else {
          ListItem() {
            if (row.kind === 'header') {
              Column({ space: 10 }) {
                this.highlightRow()
          if (this.previewHint || this.status) {
            Text(appUiText(this.previewHint || this.status, this.appUiLanguage)).fontSize(13).fontColor(this.tv().dangerText).width('100%').lineHeight(22)
          }
          Row() {
            Text(appUiText('人物 · ', this.appUiLanguage) + this.cast.roles.length).fontSize(15).fontWeight(FontWeight.Medium).fontColor(this.tv().muted).layoutWeight(1)
            Button({ type: ButtonType.Circle }) {
              Stack() { AppIcon({ themeKey: this.themeKey, name: 'list', iconSize: 18 }) }.width(36).height(36)
            }.id('listeningRoleSort').width(44).height(44).padding(0).backgroundColor(Color.Transparent)
              .accessibilityText(appUiText('人物排序', this.appUiLanguage))
              .enabled(this.ready && this.cast.roles.length > 1 && !this.analyzing && !this.savingRole && !this.previewConsentPending)
              .onClick(() => this.openRoleSort())
            Button(this.analyzing ? appUiText('正在分析…', this.appUiLanguage) : appUiText('分析角色', this.appUiLanguage))
              .id('listeningAnalyze')
              .height(44)
              .fontSize(13)
              .backgroundColor(this.roleCardSurface())
              .fontColor(this.tv().text)
              .padding({ left: 12, right: 12 })
              .enabled(this.ready && !this.analyzing && !this.playing && !this.savingRole && !this.previewConsentPending)
              .onClick(() => this.analyzeCurrentChapter())
          }.width('100%').padding({ left: 2, right: 2 })
          if (this.voiceCatalogPending) {
            Text(this.ready ? appUiText('正在更新其他音色', this.appUiLanguage) : appUiText('正在加载角色与音色', this.appUiLanguage)).fontSize(13).fontColor(this.tv().muted).width('100%')
          } else if (this.voiceCatalogPartial) {
            Button(appUiText('部分音色加载失败，重新加载', this.appUiLanguage)).id('listeningCatalogRetry').height(44).fontSize(13).backgroundColor(Color.Transparent).fontColor(this.tv().text).onClick(() => this.load())
          }
              }.width('100%')
            } else if (row.kind === 'role' && row.value) {
              this.roleRow(row.value, row.index)
            } else if (row.kind === 'footer') {
              Column({ space: 10 }) {
          Button(appUiText('管理音色与模型', this.appUiLanguage))
            .id('listeningManageVoices')
            .width('100%')
            .height(44)
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .backgroundColor(this.roleCardSurface())
            .fontColor(this.tv().text)
            .onClick(() => this.openSettings())
              }.padding({ bottom: 8 }).width('100%')
            }
          }
          }
        }, (row: ListeningListRow<Role>) => row.key)
      }.layoutWeight(1).width('100%').cachedCount(2).scrollBar(BarState.Off).margin({ top: 4 })
        .onAreaChange(() => this.restoreRoleListPosition()).onScrollIndex((start: number) => this.roleListScrollIndex(start))
    }.width('100%').height('100%').padding({ left: 16, right: 16, top: 4, bottom: 12 }).backgroundColor(this.roleListSurface())
  }

  @Builder roleSortView() {
    Column({ space: 0 }) {
      this.panelHeader('人物排序', '', 'listeningSortBack')
      List({ space: 8 }) {
        LazyForEach(this.roleSortSource, (name: string) => {
          ListItem() {
            Row({ space: 8 }) {
              AppIcon({ themeKey: this.themeKey, name: 'menu', iconSize: 18 })
              Text(name === '旁白' ? appUiText('旁白', this.appUiLanguage) : name).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text).layoutWeight(1).maxLines(2)
            }.width('100%').constraintSize({ minHeight: 50 }).padding({ left: 14, right: 14, top: 8, bottom: 8 })
              .backgroundColor(this.nestedCardSurface()).borderRadius(18)
          }
        }, (name: string) => name).onMove(this.roleSortBusy ? undefined : (from: number, to: number): void => {
          this.moveRoleCard(from, to);
        })
      }.id('listeningRoleSortList').layoutWeight(1).width('100%').cachedCount(2).scrollBar(BarState.Off).maintainVisibleContentPosition(true)
      Button(appUiText('完成', this.appUiLanguage)).id('listeningRoleSortDone').width('100%').height(44).fontSize(15)
        .backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).enabled(!this.roleSortBusy).onClick(() => this.goBack())
    }.width('100%').height('100%').padding({ left: 16, right: 16, top: 4, bottom: 12 }).backgroundColor(this.panelSurface())
  }

  @Builder voiceRow(voice: Voice) {
    Row({ space: 8 }) {
      Text(this.selectedVoice === voice.id ? '●' : '○').fontSize(18).fontColor(this.selectedVoice === voice.id ? this.tv().accent : this.tv().icon).width(22).textAlign(TextAlign.Center)
      Column({ space: 2 }) {
        Row({ space: 6 }) {
          Text(voice.name).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.tv().text).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
          if (this.isCustomVoice(voice)) {
            Text(appUiText('自定义', this.appUiLanguage)).fontSize(11).fontColor(this.tv().muted).backgroundColor(this.tv().surfaceAlt).borderRadius(8).padding({ left: 6, right: 6, top: 1, bottom: 1 })
          }
        }.width('100%')
        Text(appUiText(this.voiceSource(voice), this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).maxLines(1)
        Text(this.voiceDescription(voice)).id('voiceDescription_' + voice.id).fontSize(12).fontColor(this.tv().muted).lineHeight(18).maxLines(2).width('100%')
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      this.previewButton(voice.id, this.roleSpeed, 'picker:' + voice.id, false)
    }
    .constraintSize({ minHeight: 56 })
    .padding({ left: 10, right: 8, top: 6, bottom: 6 })
    .width('100%')
    .backgroundColor(this.selectedVoice === voice.id ? this.tv().accentSoft : this.nestedCardSurface())
    .borderRadius(16)
    .onClick(() => this.selectRoleVoice(voice))
  }

  @Builder voiceView() {
    Column({ space: 0 }) {
      this.panelHeader('选择音色', this.roleName ? appUiText('为「', this.appUiLanguage) + this.roleName + appUiText('」选择声音', this.appUiLanguage) : appUiText('选择角色音色', this.appUiLanguage), 'listeningVoiceBack')
      TextInput({ text: this.voiceQuery, placeholder: appUiText('搜索音色、来源或特点', this.appUiLanguage) })
        .id('listeningVoiceSearch')
        .height(44)
        .fontSize(14)
        .backgroundColor(this.tv().field)
        .borderRadius(14)
        .margin({ top: 8, bottom: 10 })
        .onChange((value: string) => { this.voiceQuery = value; this.refreshVoiceSources(); })
      if (this.editError) {
        Text(appUiText(this.editError, this.appUiLanguage)).fontSize(13).fontColor(this.tv().dangerText).width('100%').margin({ bottom: 8 })
      }
      List({ space: 8, scroller: this.roleScroller, initialIndex: this.roleListInitialIndex() }) {
        LazyForEach(this.voiceSourceRows, (row: ListeningListRow<Voice>) => {
          ListItem() {
            if (row.kind === 'voice' && row.value) {
              this.voiceRow(row.value)
            } else if (row.kind === 'empty') {
              Text(appUiText('没有匹配的音色，可到音色管理中添加自定义音色。', this.appUiLanguage)).id('listeningVoiceEmpty').fontSize(13).fontColor(this.tv().muted).width('100%').padding({ top: 24, bottom: 24 }).textAlign(TextAlign.Center)
            }
          }
        }, (row: ListeningListRow<Voice>) => row.key)
      }.layoutWeight(1).width('100%').padding({ bottom: 18 }).cachedCount(2).scrollBar(BarState.Off)
      Row({ space: 10 }) {
        Button(appUiText('取消', this.appUiLanguage)).id('listeningVoiceCancel').layoutWeight(1).height(48).fontSize(15).backgroundColor(this.tv().field).fontColor(this.tv().text).onClick(() => this.goBack())
        Button(appUiText('保存音色', this.appUiLanguage)).id('listeningVoiceSave').layoutWeight(1).height(48).fontSize(15).fontWeight(FontWeight.Medium).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).enabled(this.ready && !this.savingRole && !this.previewConsentPending).onClick(() => this.saveRole())
      }.width('100%').padding({ top: 8 })
    }.width('100%').height('100%').padding({ left: 16, right: 16, top: 4, bottom: 12 }).backgroundColor(this.panelSurface())
  }

  @Builder aliasView() {
    Column({ space: 0 }) {
      this.panelHeader('人物别名', this.draftRoleIdentity, 'listeningAliasBack')
      Scroll() {
        Column({ space: 12 }) {
          TextArea({ text: this.aliasDraft, placeholder: appUiText('输入别名，用顿号分隔', this.appUiLanguage) })
            .id('listeningAliasInput').height(90).fontSize(15).fontColor(this.tv().text).placeholderColor(this.tv().muted)
            .backgroundColor(this.tv().field).borderRadius(14).enabled(!this.savingRole)
            .onChange((value: string) => this.aliasDraft = value)
          Button(appUiText('保存别名', this.appUiLanguage)).id('listeningAliasSave').height(44).width('100%').fontSize(15)
            .backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).enabled(!this.savingRole).onClick(() => this.saveAliases())
          if (this.mergeOptions().length > 0) {
            Text(appUiText('合并到其他人物', this.appUiLanguage)).fontSize(15).fontColor(this.tv().text).fontWeight(FontWeight.Medium).width('100%')
            Select(this.mergeOptions().map((name: string): SelectOption => ({ value: name })))
              .id('listeningMergeTarget').width('100%').height(44).value(this.mergeTarget || '选择目标人物')
              .backgroundColor(this.tv().field).fontColor(this.tv().text).enabled(!this.savingRole)
              .onSelect((_: number, value: string) => this.mergeTarget = value)
            Button(appUiText('合并人物', this.appUiLanguage)).id('listeningMergeRole').height(44).width('100%').fontSize(15)
              .backgroundColor(this.nestedCardSurface()).fontColor(this.tv().text).enabled(!!this.mergeTarget && !this.savingRole)
              .onClick(() => this.mergeIntoRole())
          }
          if (this.aliasError) { Text(appUiText(this.aliasError, this.appUiLanguage)).id('listeningAliasError').fontSize(13).fontColor(this.tv().dangerText).width('100%') }
        }.width('100%').padding({ top: 8, bottom: 16 })
      }.layoutWeight(1).width('100%').scrollBar(BarState.Off)
    }.height('100%').width('100%').padding({ left: 16, right: 16, top: 4, bottom: 12 }).backgroundColor(this.panelSurface())
  }

  @Builder roleEditor() {
    Column({ space: 0 }) {
      this.panelHeader('角色设置', appUiText('音色、语速与自定义', this.appUiLanguage), 'listeningRoleBack')
      Scroll() {
        Column({ space: 12 }) {
          Row({ space: 10 }) {
            TextInput({ text: this.roleName, placeholder: appUiText('角色名（1–40 字）', this.appUiLanguage) })
              .id('listeningRoleName')
              .layoutWeight(1)
              .height(44)
              .fontSize(15)
              .backgroundColor(this.tv().field)
              .borderRadius(14)
              .enabled(this.activeRole !== 0)
              .onChange((value: string) => this.roleName = value)
            Select([{ value: appUiText('未知', this.appUiLanguage) }, { value: appUiText('女', this.appUiLanguage) }, { value: appUiText('男', this.appUiLanguage) }])
              .id('listeningRoleGender')
              .height(44)
              .value(appUiText(this.roleGender || '未知', this.appUiLanguage))
              .onSelect((index: number, _: string) => this.changeRoleGender(['未知', '女', '男'][index] || '未知'))
          }.width('100%')
          Row({ space: 10 }) {
            Text(appUiText('人物年龄', this.appUiLanguage)).fontSize(14).fontColor(this.tv().text).layoutWeight(1)
            Select([{ value: appUiText('未知', this.appUiLanguage) }, { value: appUiText('儿童', this.appUiLanguage) }, { value: appUiText('少年', this.appUiLanguage) }, { value: appUiText('青年', this.appUiLanguage) }, { value: appUiText('中年', this.appUiLanguage) }, { value: appUiText('老年', this.appUiLanguage) }, { value: appUiText('成人', this.appUiLanguage) }])
              .id('listeningRoleAge')
              .height(44)
              .value(appUiText(this.roleAge || '未知', this.appUiLanguage))
              .onSelect((index: number, _: string) => this.roleAge = ['未知', '儿童', '少年', '青年', '中年', '老年', '成人'][index] || '未知')
          }.width('100%').padding({ left: 10, right: 8, top: 6, bottom: 6 }).backgroundColor(this.nestedCardSurface()).borderRadius(14)
          if (this.draftRoleIdentity !== '旁白') {
            Row({ space: 8 }) {
              Text(appUiText('人物别名', this.appUiLanguage)).fontSize(14).fontColor(this.tv().text)
              Text(this.aliasesFor(this.draftRoleIdentity).join('、') || appUiText('未设置', this.appUiLanguage)).fontSize(13).fontColor(this.tv().muted)
                .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1).textAlign(TextAlign.End)
              AppIcon({ themeKey: this.themeKey, name: 'chevron-right', iconSize: 16 })
            }.id('listeningRoleAliases').width('100%').constraintSize({ minHeight: 44 }).padding({ left: 10, right: 10 }).backgroundColor(this.nestedCardSurface()).borderRadius(14)
              .onClick(() => this.openAliases())
            Column({ space: 7 }) {
              Row({ space: 8 }) {
                Text(appUiText('人物特点', this.appUiLanguage)).fontSize(14).fontColor(this.tv().text)
                Text(this.roleTraits.join('、')).fontSize(13).fontColor(this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1).textAlign(TextAlign.End)
                AppIcon({ themeKey: this.themeKey, name: this.roleTraitsExpanded ? 'chevron-down' : 'chevron-right', iconSize: 16 })
              }.id('listeningRoleTraitsToggle').width('100%').constraintSize({ minHeight: 44 })
                .accessibilityText(appUiText('人物特点', this.appUiLanguage) + (this.roleTraitsExpanded ? appUiText('，已展开', this.appUiLanguage) : appUiText('，已折叠', this.appUiLanguage)))
                .onClick(() => this.roleTraitsExpanded = !this.roleTraitsExpanded)
              if (this.roleTraitsExpanded) {
                Flex({ wrap: FlexWrap.Wrap }) {
                ForEach(this.traitChoices, (trait: string) => {
                  Button(trait).id('listeningRoleTrait_' + trait).height(36).fontSize(13)
                    .backgroundColor(this.roleTraits.includes(trait) ? this.tv().accentSoft : this.tv().field)
                    .fontColor(this.roleTraits.includes(trait) ? this.tv().accent : this.tv().text)
                    .border({ width: 1, color: this.roleTraits.includes(trait) ? this.tv().accent : this.tv().border })
                    .margin({ right: 6, bottom: 6 }).padding({ left: 12, right: 12 })
                    .accessibilityText(trait + (this.roleTraits.includes(trait) ? appUiText('，已选择', this.appUiLanguage) : appUiText('，未选择', this.appUiLanguage)))
                    .onClick(() => this.toggleRoleTrait(trait))
                }, (trait: string) => trait)
                }.width('100%')
              }
            }.width('100%').padding({ left: 10, right: 8, top: 0, bottom: 0 }).backgroundColor(this.nestedCardSurface()).borderRadius(14)
          }
          Column({ space: 8 }) {
            Row({ space: 10 }) {
              Text(appUiText('语速 ', this.appUiLanguage) + this.roleSpeed.toFixed(1) + '×').fontSize(14).fontColor(this.tv().text).width(88)
              Slider({ value: this.roleSpeed, min: 0.5, max: 2, step: 0.1 })
                .id('listeningRoleSpeed')
                .height(44)
                .layoutWeight(1)
                .selectedColor(this.tv().accent)
                .onChange((value: number) => this.roleSpeed = Math.round(value * 10) / 10)
              this.previewButton(this.selectedVoice, this.roleSpeed, 'picker:selected', false)
            }.width('100%')
          }.padding({ left: 10, right: 8, top: 6, bottom: 6 }).backgroundColor(this.nestedCardSurface()).borderRadius(14)
          Row({ space: 8 }) {
            Column({ space: 2 }) {
              Text(appUiText('当前音色', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted)
              Text(this.voiceName(this.selectedVoice)).fontSize(14).fontWeight(FontWeight.Medium).fontColor(this.tv().text).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
            }.alignItems(HorizontalAlign.Start).layoutWeight(1)
            Button(appUiText('更换音色', this.appUiLanguage))
              .id('listeningRoleVoice')
              .height(44)
              .fontSize(13)
              .backgroundColor(this.tv().field)
              .fontColor(this.tv().text)
              .borderRadius(12)
              .onClick(() => this.openVoiceFromEditor())
          }.width('100%').padding({ left: 10, right: 8, top: 6, bottom: 6 }).backgroundColor(this.nestedCardSurface()).borderRadius(14)
          if (this.editError) {
            Text(this.editError).id('listeningRoleError').fontSize(13).fontColor(this.tv().dangerText).width('100%').lineHeight(22)
          }
          Text(appUiText('改名会更新本书角色与朗读段落。', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted).lineHeight(19).width('100%')
        }.padding({ top: 8, bottom: 16 }).width('100%')
      }.layoutWeight(1).width('100%').align(Alignment.TopStart).scrollBar(BarState.Off)
      Row({ space: 10 }) {
        Button(appUiText('取消', this.appUiLanguage)).id('listeningRoleCancel').layoutWeight(1).height(48).fontSize(15).backgroundColor(this.tv().field).fontColor(this.tv().text).onClick(() => this.goBack())
        Button(appUiText('保存角色设置', this.appUiLanguage)).id('listeningRoleSave').layoutWeight(1.4).height(48).fontSize(15).fontWeight(FontWeight.Medium).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).enabled(this.ready && !this.savingRole && !this.previewConsentPending).onClick(() => this.saveRole())
      }.width('100%').padding({ top: 8 })
    }.width('100%').height('100%').padding({ left: 16, right: 16, top: 4, bottom: 12 }).backgroundColor(this.panelSurface())
  }

  @Builder colorView() {
    Scroll() {
      ColorWheel({
        themeKey: this.themeKey,
        initialColor: this.highlightColor,
        outerInset: Math.max(0, Math.min(16, Library.style.horizontalMargin - COLOR_WHEEL_PADDING)),
        onCancel: (): void => { this.view = 'list'; this.onColorPanel(false); },
        onSave: (color: string): void => { this.saveHighlightColor(color); }
      })
    }
    .id('highlightColorSheet')
    .width('100%').height('100%')
    .scrollBar(BarState.Off)
    .padding({
      left: Math.max(0, Math.min(16, Library.style.horizontalMargin - COLOR_WHEEL_PADDING)),
      right: Math.max(0, Math.min(16, Library.style.horizontalMargin - COLOR_WHEEL_PADDING)),
      top: 6,
      bottom: 8
    })
    .backgroundColor(this.panelSurface())
  }

  build() {
    Column() {
      if (this.consentMessage) {
        SpeechConsentCard({ message: this.consentMessage, themeKey: this.themeKey, onDecision: (allowed: boolean): void => this.finishRemoteSpeech(allowed) })
      } else if (this.view === 'sort') {
        Column() { this.roleSortView() }.width('100%').height('100%').transition(settingsSectionTransition())
      } else if (this.view === 'voice') {
        Column() { this.voiceView() }.width('100%').height('100%').transition(settingsSectionTransition())
      } else if (this.view === 'aliases') {
        Column() { this.aliasView() }.width('100%').height('100%').transition(settingsSectionTransition())
      } else if (this.view === 'role') {
        Column() { this.roleEditor() }.width('100%').height('100%').transition(settingsSectionTransition())
      } else if (this.view === 'color') {
        Column() { this.colorView() }.width('100%').height('100%').transition(settingsSectionTransition())
      } else {
        Column() { this.listView() }.width('100%').height('100%').transition(settingsSectionTransition())
      }
    }.id('listeningPanelRoot').width('100%').height('100%')
  }
}

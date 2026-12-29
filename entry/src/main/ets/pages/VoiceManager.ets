import { ReplacementRulesBackGate } from './ReplacementRules';
import { SpeechConsentCard } from '../components/SpeechConsentCard';
import { listeningActionError } from '../model/ListeningActionError';
import { automaticFailureTail } from '../service/VoiceManagement';
import { Voice } from '../model/Voice';
import { ImportedVoiceFile } from '../model/ImportedVoiceFile';
import { PluginRecord } from '../model/Listening';
import { Speech } from '../service/Speech';
import { requestGenerationLogin } from '../components/GenerationLoginAction';
import { VoiceLibrary } from '../service/VoiceLibrary';
import { CustomVoiceImport } from '../service/CustomVoiceImport';
import { Plugins } from '../service/Plugins';
import { HttpVoiceConsent } from '../service/HttpVoiceConsent';
import { voiceCatalogDeadline, VOICE_CATALOG_EXTRAS_MS } from '../model/VoiceCatalogLoad';
import { deviceInfo } from '@kit.BasicServicesKit';
import { isLegacyHttpVoice } from '../service/LegacyVoiceConfig';
import { LocalVoices } from '../service/LocalVoices';
import { LocalModel } from '../service/LocalModelFormat';
import { voiceSourceBasename } from '../service/VoiceSourceFilename';
import { VoiceListSource } from '../service/VoiceListSource';
import { moveVoiceTo, voiceSortHint, voiceSubtitle } from '../service/VoiceManagement';
import { SecureStore } from '../service/SecureStore';
import { Library } from '../service/Library';
import { WindowStyle } from '../service/WindowStyle';
import { settingsBackdropTransition } from '../components/SettingsMotion';
import { AppIcon } from '../components/AppIcon';
import { PageHeader } from '../components/PageHeader';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';

const VOICE_PAGE_GUTTER: number = 16;
const VOICE_CARD_RADIUS: number = 14;
const VOICE_CARD_GAP: number = 8;

type VoiceRemovalKind = 'json' | 'plugin' | 'model';

class VoiceRemovalEntry {
  kind: VoiceRemovalKind;
  id: string;
  name: string;
  detail: string;
  directory: string;

  constructor(kind: VoiceRemovalKind, id: string, name: string, detail: string, directory: string = '') {
    this.kind = kind;
    this.id = id;
    this.name = name;
    this.detail = detail;
    this.directory = directory;
  }

  key(): string { return this.kind + ':' + this.id; }
}

@Component
export struct VoiceManagerContent {
  @Prop @Watch('activeChanged') active: boolean = false;
  backGate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onExit: () => void = (): void => {};
  onOpenPlugins: () => void = (): void => {};
  @State voices: Voice[] = [];
  @State private voiceCardValues: Map<string, Voice> = new Map<string, Voice>();
  @State removalVisible: boolean = false;
  @State removalBusy: boolean = false;
  @State removalLoading: boolean = false;
  @State removalLoadFailed: boolean = false;
  @State removalCount: number = 0;
  @State removalUnknownCount: number = 0;
  @State removalMultiSelect: boolean = false;
  @State removalSelected: string[] = [];
  private removalEntries: VoiceRemovalEntry[] = [];
  private removalSource: VoiceListSource<VoiceRemovalEntry> = new VoiceListSource<VoiceRemovalEntry>();
  private removalLoadGeneration: number = 0;
  private removalOpenTimer: number = -1;
  @State disabledIds: string[] = [];
  @State httpAuthorizedIds: string[] = [];
  @State httpConsentBusy: boolean = false;
  @State search: string = '';
  @State group: string = '全部';
  @State groups: string[] = ['全部'];
  @State batch: boolean = false;
  @State sorting: boolean = false;
  @State orderBusy: boolean = false;
  @State batchBusy: boolean = false;
  @State selected: string[] = [];
  @State previewId: string = '';
  @State previewPlaying: boolean = false;
  @State editVisible: boolean = false;
  @State editId: string = '';
  @State editName: string = '';
  @State editGender: string = '未知';
  @State editAges: string[] = [];
  @State editDescription: string = '';
  @State editSpeed: number = 1;
  @State editEndpoint: string = '';
  @State editModel: string = '';
  @State editVoiceId: string = '';
  @State editKey: string = '';
  @State custom: boolean = false;
  @State loading: boolean = true;
  @State catalogPending: boolean = false;
  @State catalogPartial: boolean = false;
  private voiceLoadGeneration: number = 0;
  @State loadError: string = '';
  @State editError: string = '';
  @State editSaving: boolean = false;
  @StorageProp('appUiResolvedThemeKey') @Watch('uiThemeChanged') themeKey: string = APP_UI_THEME_KEY;
  private source: VoiceListSource<Voice> = new VoiceListSource<Voice>();
  private scroller: Scroller = new Scroller();
  private edited: Voice = new Voice();
  private pageShown: boolean = false;
  private stopAutoDisabledWatch?:()=>void;
  @State navigationInset: number = -1;
  private previewSeq: number = 0;
  private previewConsentPending: boolean = false;
  @State consentMessage: string = '';
  private consentResolve: ((allowed: boolean) => void) | undefined = undefined;
  private removing: boolean = false;
  private editOpening: boolean = false;
  private uiThemeChanged(): void { this.sheetStyle(this.editVisible); }
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  private showPage(): void { this.pageShown = true; this.updateNavigationInset();this.stopAutoDisabledWatch=VoiceLibrary.subscribeAutoDisabled((id:string):void=>this.onAutoDisabled(id)); this.sheetStyle(this.editVisible); this.refreshNavigationInset(); this.load(); }
  private hidePage(): void { this.pageShown = false;this.stopAutoDisabledWatch?.();this.stopAutoDisabledWatch=undefined; this.clearRemovalOpenTimer(); this.removalVisible = false; this.removalLoadGeneration++; this.cancelVoiceCatalogLoad(); this.finishRemoteSpeech(false); this.previewConsentPending=false; this.previewSeq++; if (this.previewId || this.previewPlaying) { this.previewPlaying = false; this.previewId = ''; Speech.stopPreview().catch(() => {}); } }
  private consumeBack(): boolean { if (this.consentResolve) { this.finishRemoteSpeech(false); return true; } if (this.httpConsentBusy || this.removalBusy) { return true; } if (this.removalOpenTimer >= 0) { this.clearRemovalOpenTimer(); return true; } if (this.removalVisible) { this.removalVisible = false; return true; } if (this.editVisible) { if (!this.editSaving) { this.editVisible = false; } return true; } if (this.batch || this.sorting) { this.batch = false; this.sorting = false; this.selected = [];this.updateVoiceRows(); return true; } return false; }
  aboutToAppear(): void { this.updateNavigationInset(); this.backGate.handle = (): boolean => this.consumeBack(); this.activeChanged(); }
  aboutToDisappear(): void { if (this.pageShown) { this.hidePage(); } this.backGate.handle = (): boolean => false; }
  private activeChanged(): void { if (this.active && !this.pageShown) { this.showPage(); } else if (!this.active && this.pageShown) { this.hidePage(); } }
  private requestBack(): void { if (!this.consumeBack()) { this.onExit(); } }
  private toast(text: string): void { this.getUIContext().getPromptAction().showToast({ message: text }); }
  private bottomInset():number { return Math.max(0,this.navigationInset); }
  private updateNavigationInset():void {
    const inset=WindowStyle.cachedStatusBottomInset();
    if(inset>=0){this.navigationInset=this.getUIContext().px2vp(inset);}
  }
  private refreshNavigationInset():void {
    WindowStyle.settled().then(()=>{if(this.pageShown){this.updateNavigationInset();}});
  }
  private sheetStyle(open: boolean): void {
    if (!this.pageShown) { return; }
    const t: AppThemeTokens = this.tv();
    WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg);
  }
  private cancelVoiceCatalogLoad(): void { this.voiceLoadGeneration++; this.loading = false; this.catalogPending = false; }
  private publishVoiceCatalog(voices: Voice[], partial: boolean = true): void {
    this.voices = voices;
    const cardValues = new Map<string, Voice>();
    for (const voice of voices) { cardValues.set(voice.id, voice); }
    // Materialized LazyForEach rows observe the labels even when the same ID
    // and row position survive an edit.
    this.voiceCardValues = cardValues;
    this.disabledIds = voices.filter((voice: Voice) => !voice.enabled).map((voice: Voice) => voice.id);
      this.groups = ['全部'].concat(Array.from(new Set(this.voices.map((voice: Voice) => voice.group || '自定义'))));
    if (!this.groups.includes(this.group)) { this.group = this.groups[0]; }
    this.updateVoiceRows();
    Speech.publishDisplayedVoiceCatalog(voices,partial);
  }
  private onAutoDisabled(id:string):void {
    if(!this.pageShown)return;
    const pending=this.catalogPending;
    this.publishVoiceCatalog(this.voices.map((voice:Voice):Voice=>{
      if(voice.id!==id)return voice;
      const changed=JSON.parse(JSON.stringify(voice)) as Voice;changed.enabled=false;changed.autoDisabled=true;return changed;
    }),this.catalogPartial);
    if(pending){this.cancelVoiceCatalogLoad();this.load();}
  }
  private cardVoice(voice: Voice): Voice { return this.voiceCardValues.get(voice.id) || voice; }
  private async load(): Promise<void> {
    if (!this.pageShown) { return; }
    const generation = ++this.voiceLoadGeneration;
    const active = (): boolean => this.pageShown && generation === this.voiceLoadGeneration;
    this.loading = this.voices.length === 0; this.catalogPending = true; this.catalogPartial = false; this.loadError = ''; this.httpAuthorizedIds = [];
    // Start the bounded full catalogue in parallel with local first paint;
    // both share the same native/local discovery jobs.
    const full = Speech.voiceCatalog(true);full.catch(() => {});
    try {
      if (!this.voices.length) {
        try { const local = await Speech.localVoiceCatalog(true); if (!active()) { return; } this.publishVoiceCatalog(local); this.loading = false; }
        catch (_) { if (!active()) { return; } }
      }
      const catalog = await full;
      if (!active()) { return; }
      this.catalogPartial = catalog.systemIncomplete || catalog.extrasIncomplete;this.publishVoiceCatalog(catalog.voices,this.catalogPartial);
      const authorized = catalog.voices.some((voice: Voice): boolean => isLegacyHttpVoice(voice)) ? await this.readHttpAuthorizations(catalog.voices) : [];
      if (!active()) { return; }
      this.httpAuthorizedIds = authorized;
    } catch (_) {
      if (!active()) { return; }
      if (this.voices.length) { this.catalogPartial = true; }
      else { this.loadError = '音色加载失败，请重试'; }
    } finally { if (active()) { this.loading = false; this.catalogPending = false; } }
  }
  private filtered(): Voice[] { const rows=this.voices.filter((voice: Voice) => (this.group === '全部' || (voice.group || '自定义') === this.group) && (voice.name + voice.description + voice.group).toLowerCase().includes(this.search.toLowerCase())); return this.sorting?rows:automaticFailureTail(rows); }
  private filter(): void { this.source.replace(this.filtered()); }
  private updateVoiceRows(): void {
    this.source.reconcile(this.filtered(), (voice: Voice): string => voice.id,
      (previous: Voice, next: Voice): boolean => JSON.stringify(previous) === JSON.stringify(next));
  }
  private async confirmRemoteSpeech(message: string): Promise<boolean> {
    if (!this.pageShown || this.consentResolve || !message) { return false; }
    return await new Promise<boolean>((resolve: (allowed: boolean) => void): void => {
      this.consentResolve=resolve;this.consentMessage=message;
    });
  }
  private finishRemoteSpeech(allowed: boolean): void {
    const resolve=this.consentResolve;this.consentResolve=undefined;this.consentMessage='';
    if (resolve) { resolve(allowed && this.pageShown); }
  }
  private async readHttpAuthorizations(voices: Voice[]): Promise<string[]> {
    const generation=this.voiceLoadGeneration;let stopped=false;
    try{return await voiceCatalogDeadline(HttpVoiceConsent.statusBatch(voices,():boolean=>
      !stopped&&this.pageShown&&generation===this.voiceLoadGeneration),VOICE_CATALOG_EXTRAS_MS);}
    catch(_){stopped=true;return [];}
  }
  private httpSupported(): boolean { return deviceInfo.sdkApiVersion >= 26; }
  private httpAllowed(voice: Voice): boolean { return !isLegacyHttpVoice(voice) || (this.httpSupported() && this.httpAuthorizedIds.includes(voice.id)); }
  private async canUseHttpVoice(voice: Voice): Promise<boolean> {
    if (!isLegacyHttpVoice(voice)) { return true; }
    if (!this.httpSupported()) { return false; }
    try { if (await HttpVoiceConsent.status(voice)) { return true; } } catch (_) {}
    this.httpAuthorizedIds = this.httpAuthorizedIds.filter((id: string): boolean => id !== voice.id);
    return false;
  }
  private async manageHttpConsent(voice: Voice): Promise<void> {
    if (this.httpConsentBusy || this.catalogPending || this.catalogPartial || !this.pageShown || !this.httpSupported() || !isLegacyHttpVoice(voice)) { return; }
    const generation = this.voiceLoadGeneration;
    const active = (): boolean => this.pageShown && generation === this.voiceLoadGeneration;
    const expectedRevoke = this.httpAllowed(voice);
    this.httpConsentBusy = true;
    try {
      const source = HttpVoiceConsent.source(voice);
      if (!source) { this.toast('HTTP服务地址无效'); return; }
      // Snapshot exactly the currently imported, visible rows of this source.
      // Future imports/configuration edits are not covered by this decision.
      const rows = this.voices.filter((item: Voice): boolean => !item.hidden && isLegacyHttpVoice(item) && HttpVoiceConsent.source(item) === source)
        .map((item: Voice): Voice => JSON.parse(JSON.stringify(item)) as Voice);
      if (!rows.length || !rows.some((item: Voice): boolean => item.id === voice.id)) { return; }
      const revoke = await HttpVoiceConsent.status(voice);
      if (!active()) { return; }
      if (revoke !== expectedRevoke) { this.toast('授权状态已变化，请重试'); await this.load(); return; }
      if (revoke) {
        // Revocation is direct and source-scoped. The transport gate is authoritative.
        this.httpAuthorizedIds = this.httpAuthorizedIds.filter((id: string): boolean => !rows.some((item: Voice): boolean => item.id === id));
        await HttpVoiceConsent.revoke(rows); Speech.refreshVoiceConfig();
        if (this.previewId && rows.some((item: Voice): boolean => item.id === this.previewId)) {
          this.previewSeq++; this.previewPlaying = false; this.previewId = '';
          await Speech.stopPreview();
        }
        if (active()) { this.toast('已撤销此来源HTTP授权'); }
      } else {
        const allowed = await this.confirmRemoteSpeech('HTTP未加密，朗读文字可能被查看或篡改。\n仅授权此服务：'+source+'\n本次包含 '+rows.length+' 款已导入音色；授权后可手动启用。');
        if (!allowed || !active()) { return; }
        await HttpVoiceConsent.authorize(rows); Speech.refreshVoiceConfig();
        if (active()) { this.toast('已授权此来源，请启用所需音色'); }
      }
      if (active()) { await this.load(); }
    } catch (_) {
      Speech.refreshVoiceConfig();
      if (active()) { this.toast('HTTP授权未完成，请重试'); await this.load(); }
    } finally { this.httpConsentBusy = false; }
  }
  private async preview(voice: Voice): Promise<void> {
    if (this.previewConsentPending || this.httpConsentBusy) { return; }
    if (this.previewId === voice.id && this.previewPlaying) {
      this.previewSeq++;
      this.previewId = ''; this.previewPlaying = false;
      await Speech.stopPreview();
      return;
    }
    const seq = ++this.previewSeq; const generation = this.voiceLoadGeneration;
    const active = (): boolean => this.pageShown && this.previewSeq===seq && generation===this.voiceLoadGeneration;
    this.previewConsentPending = true;
    try {
      // An unauthorized HTTP source is locally blocked, without needlessly
      // invoking system login. Recheck after the login await for revocation.
      const http = isLegacyHttpVoice(voice);
      if (http && !await this.canUseHttpVoice(voice)) { if(active()){this.toast('请先授权此HTTP服务');} return; }
      if (!active()) { return; }
      if (!await requestGenerationLogin(this.getUIContext(), active, (message: string): void => this.toast(message))) { return; }
      if (http && !await this.canUseHttpVoice(voice)) { if(active()){this.toast('请先授权此HTTP服务');} return; }
      if (!active()) { return; }
      this.previewConsentPending = false;
      this.previewId = voice.id; this.previewPlaying = true;
      await Speech.previewConcurrent(voice, voice.speed);
    }
    catch (e) { if (active()) { this.toast(listeningActionError(e as Error,'preview')); } }
    finally { if (this.previewSeq === seq) { this.previewConsentPending = false; this.previewId = ''; this.previewPlaying = false; } }
  }
  private async dropVoice(from: number, to: number): Promise<void> { await this.moveVoiceAt(from, to); }
  private async moveVoiceBy(voice: Voice, direction: number): Promise<void> {
    if (!this.canMove(voice, direction)) { return; }
    const from = this.filtered().findIndex((item: Voice) => item.id === voice.id);
    await this.moveVoiceAt(from, from + direction);
  }
  private canMove(voice: Voice, direction: number): boolean {
    if (this.batch || this.orderBusy || this.catalogPending || this.catalogPartial) { return false; }
    const visible = this.filtered();
    const index = visible.findIndex((item: Voice) => item.id === voice.id);
    return index >= 0 && index + direction >= 0 && index + direction < visible.length;
  }
  private async moveVoiceAt(from: number, to: number): Promise<void> {
    if (this.batch || this.orderBusy || this.catalogPending || this.catalogPartial) { return; }
    const visible: string[] = this.filtered().map((voice: Voice) => voice.id);
    if (from === to || from < 0 || to < 0 || from >= visible.length || to >= visible.length) { return; }
    const nextOrder = moveVoiceTo(this.voices.map((voice: Voice) => voice.id), visible[from], to, visible);
    const byId: Map<string, Voice> = new Map();
    this.voices.forEach((voice: Voice) => byId.set(voice.id, voice));
    const reordered: Voice[] = [];
    nextOrder.forEach((id: string) => { const voice = byId.get(id); if (voice) { reordered.push(voice); } });
    if (reordered.length !== this.voices.length) { return; }
    const previous: Voice[] = this.voices;
    this.voices = reordered;
    this.source.move(from, to);
    this.orderBusy = true;
    try { await VoiceLibrary.saveOrder(nextOrder); }
    catch (e) { this.voices = previous; this.filter(); this.toast((e as Error).message); }
    finally { this.orderBusy = false; }
  }
  private async setEnabled(voice: Voice, value: boolean): Promise<void> {
    if (this.catalogPending || this.httpConsentBusy) { return; }
    if (value && isLegacyHttpVoice(voice)) {
      const generation = this.voiceLoadGeneration;
      if (!await this.canUseHttpVoice(voice) || !this.pageShown || generation !== this.voiceLoadGeneration) { if(this.pageShown){this.toast('请先授权此HTTP服务');this.filter();} return; }
    }
    const previousEnabled: boolean = voice.enabled; const previousFailure=voice.autoDisabled;
    const previousDisabled: string[] = this.disabledIds.slice();
    voice.enabled = value; if(value)voice.autoDisabled=undefined;
    this.disabledIds = value ? this.disabledIds.filter((id: string) => id !== voice.id) : Array.from(new Set(this.disabledIds.concat(voice.id)));
    try { await VoiceLibrary.save(voice); }
    catch (e) {
      voice.enabled = previousEnabled;voice.autoDisabled=previousFailure;
      this.disabledIds = previousDisabled;
      this.filter();
      this.toast((e as Error).message || '音色开关未保存，请重试');
      return;
    }
    Speech.refreshVoiceConfig();
    this.publishVoiceCatalog(this.voices,this.catalogPartial);
  }
  private async requestLocalModelRemoval(id: string): Promise<void> {
    if (this.removing || this.batchBusy || this.catalogPending || !this.pageShown) { return; }
    this.removing = true;
    try {
      const model = (await LocalVoices.models()).find((entry: LocalModel): boolean => entry.id === id);
      if (!model || !this.pageShown) { if (this.pageShown) { this.toast('本地模型已移除'); } return; }
      const result = await this.getUIContext().getPromptAction().showDialog({ title: '删除“' + model.name + '”？', message: '将删除应用内模型文件及 ' + model.speakers + ' 款音色，不会删除原始 ZIP。角色档案保留，当前朗读和试听将停止。', buttons: [{ text: '取消', color: $r('app.color.app_dialog_cancel') }, { text: '删除模型', color: $r('app.color.app_dialog_danger') }] });
      if (result.index !== 1 || !this.pageShown) { return; }
      await Speech.stop('local-model-remove');
      this.previewSeq++; this.previewPlaying = false; this.previewId = '';
      await Speech.stopPreview();
      await LocalVoices.remove(id);
      Speech.refreshVoiceConfig();
      if (this.pageShown) { await this.load(); this.toast('本地模型已删除'); }
    } catch (e) {
      if (this.pageShown) { this.toast((e as Error).message || '删除本地模型失败，请重试'); }
    } finally { this.removing = false; }
  }
  private async remove(voice: Voice): Promise<void> {
    if (this.removing || this.batchBusy || this.catalogPending) { return; }
    if (voice.provider === 'local') { await this.requestLocalModelRemoval(voice.model); return; }
    this.removing = true;
    try {
      const result = await this.getUIContext().getPromptAction().showDialog({ title: '移除“' + voice.name + '”？', message: '从音色列表中移除。已保存的角色档案会保留，可从菜单恢复音色。', buttons: [{ text: '取消', color: $r('app.color.app_dialog_cancel') }, { text: '移除', color: $r('app.color.app_dialog_danger') }] });
      if (result.index !== 1) { return; }
      const previousHidden: boolean = voice.hidden;
      voice.hidden = true;
      try { await VoiceLibrary.save(voice); }
      catch (e) {
        voice.hidden = previousHidden;
        this.filter();
        this.toast((e as Error).message || '移除音色失败，请重试');
        return;
      }
      if (this.previewId === voice.id) {
        this.previewSeq++;
        this.previewId = ''; this.previewPlaying = false;
        try { await Speech.stopPreview(); }
        catch (_) { this.toast('音色已移除，但试听未能停止'); }
      }
      Speech.refreshVoiceConfig();
      await this.load();
    } catch (e) {
      this.toast((e as Error).message || '移除音色失败，请重试');
    } finally { this.removing = false; }
  }
  private async restoreRemoved(): Promise<void> {
    if (this.catalogPending) { return; }
    try {
      const installed = await voiceCatalogDeadline(LocalVoices.list(), VOICE_CATALOG_EXTRAS_MS).catch((): Voice[] => []);
      const restored = await VoiceLibrary.restore(installed.map((voice: Voice): string => voice.id));
      if (!restored) { this.toast('没有可恢复的已移出音色'); return; }
      Speech.refreshVoiceConfig();
      await this.load();
      if (!this.loadError) { this.toast('已恢复音色'); }
    } catch (e) {
      await this.load();
      this.toast((e as Error).message || '恢复已移除音色失败，请重试');
    }
  }
  private clearRemovalOpenTimer(): void {
    if (this.removalOpenTimer >= 0) { clearTimeout(this.removalOpenTimer); this.removalOpenTimer = -1; }
  }
  private requestRemovalPanel(): void {
    if (!this.pageShown || this.removing || this.batchBusy || this.httpConsentBusy ||
      this.editVisible || this.removalVisible || this.removalOpenTimer >= 0) { return; }
    // Fall back on versions where the native menu omits its disappear event.
    this.removalOpenTimer = setTimeout((): void => this.openRemovalAfterMenu(), 240);
  }
  private openRemovalAfterMenu(): void {
    if (this.removalOpenTimer < 0) { return; }
    this.clearRemovalOpenTimer();
    if (!this.pageShown || this.removing || this.editVisible || this.removalVisible) { return; }
    this.removalSelected = [];
    this.removalMultiSelect = false;
    this.removalEntries = [];
    this.removalCount = 0;
    this.removalUnknownCount = 0;
    this.removalSource.replace([]);
    this.removalVisible = true;
    this.loadRemovalEntries();
  }
  private async loadRemovalEntries(): Promise<void> {
    const generation = ++this.removalLoadGeneration;
    this.removalLoading = true;
    let unknownCount = 0;
    const results = await Promise.allSettled([
      VoiceLibrary.importedFiles().then((files: ImportedVoiceFile[]): VoiceRemovalEntry[] => {
        unknownCount = files.filter((file: ImportedVoiceFile): boolean => !file.known)
          .reduce((count: number, file: ImportedVoiceFile): number => count + file.voiceIds.length, 0);
        return files.filter((file: ImportedVoiceFile): boolean => file.known).map((file: ImportedVoiceFile): VoiceRemovalEntry =>
          new VoiceRemovalEntry('json', file.id, file.name, 'JSON 配置 · ' + file.voiceIds.length + ' 款音色'));
      }),
      Plugins.list().then((plugins: PluginRecord[]): VoiceRemovalEntry[] =>
        plugins.map((plugin: PluginRecord): VoiceRemovalEntry => {
          const name = voiceSourceBasename(plugin.sourceFileName, '.qyplugin');
          const detail = '插件 · ' + (plugin.manifest.contributes?.tts?.voices?.length || 0) + ' 款音色';
          return new VoiceRemovalEntry('plugin', plugin.manifest.id, name || '原文件名未知', name ? detail : detail + ' · ' + plugin.manifest.name, plugin.directory);
        })),
      voiceCatalogDeadline(LocalVoices.models(), VOICE_CATALOG_EXTRAS_MS).then((models: LocalModel[]): VoiceRemovalEntry[] =>
        models.map((model: LocalModel): VoiceRemovalEntry => {
          const name = voiceSourceBasename(model.sourceFileName, '.zip');
          const detail = 'ZIP 离线模型 · ' + model.speakers + ' 款音色';
          return new VoiceRemovalEntry('model', model.id, name || '原文件名未知', name ? detail : detail + ' · ' + model.name);
        }))
    ]);
    if (!this.pageShown || !this.removalVisible || generation !== this.removalLoadGeneration) { return; }
    let entries: VoiceRemovalEntry[] = [];
    this.removalLoadFailed = false;
    for (const result of results) {
      if (result.status === 'fulfilled') { entries = entries.concat(result.value); }
      else { this.removalLoadFailed = true; }
    }
    const nameCounts = new Map<string, number>();
    for (const entry of entries) {
      const label = entry.kind + ':' + entry.name;
      nameCounts.set(label, (nameCounts.get(label) || 0) + 1);
    }
    for (const entry of entries) {
      if ((nameCounts.get(entry.kind + ':' + entry.name) || 0) > 1) { entry.detail += ' · ' + entry.id.slice(-6); }
    }
    const keys = new Set<string>(entries.map((entry: VoiceRemovalEntry): string => entry.key()));
    this.removalSelected = this.removalSelected.filter((key: string): boolean => keys.has(key));
    this.removalEntries = entries;
    this.removalSource.replace(entries);
    this.removalCount = entries.length;
    this.removalUnknownCount = unknownCount;
    this.removalLoading = false;
  }
  private toggleRemovalMultiSelect(): void {
    if (this.removalBusy || this.removalLoading || this.removalCount === 0) { return; }
    this.removalMultiSelect = !this.removalMultiSelect;
    if (!this.removalMultiSelect) { this.removalSelected = []; }
  }
  private toggleRemovalEntry(key: string): void {
    if (this.removalBusy || this.removalLoading) { return; }
    this.removalMultiSelect = true;
    this.removalSelected = this.removalSelected.includes(key)
      ? this.removalSelected.filter((item: string): boolean => item !== key) : this.removalSelected.concat(key);
  }
  private async deleteRemovalEntries(): Promise<void> {
    if (!this.pageShown || !this.removalVisible || this.removalBusy || this.removing || this.removalLoading) { return; }
    const targets = this.removalEntries.filter((entry: VoiceRemovalEntry): boolean => this.removalSelected.includes(entry.key()));
    if (!targets.length) { return; }
    this.removalBusy = true;
    this.removing = true;
    let refresh = false;
    try {
      const result = await this.getUIContext().getPromptAction().showDialog({
        title: '删除所选的 ' + targets.length + ' 项？',
        message: '将从阅听删除所选导入项及其音色。原始文件和角色档案保留，当前朗读和试听将停止。',
        buttons: [{ text: '取消', color: $r('app.color.app_dialog_cancel') }, { text: '删除', color: $r('app.color.app_dialog_danger') }]
      });
      if (result.index !== 1 || !this.pageShown || !this.removalVisible) { return; }
      await Speech.stop('imported-voice-remove');
      this.previewSeq++; this.previewPlaying = false; this.previewId = '';
      await Speech.stopPreview();
      refresh = true;
      const failed: string[] = [];
      for (const entry of targets) {
        try {
          switch (entry.kind) {
            case 'json': await CustomVoiceImport.removeImportedFile(entry.id); break;
            case 'plugin': await Plugins.remove(entry.id, entry.directory); break;
            case 'model': await LocalVoices.remove(entry.id); break;
          }
        } catch (_) { failed.push(entry.key()); }
      }
      if (!this.pageShown) { return; }
      this.removalSelected = failed;
      const deleted = targets.length - failed.length;
      if (!failed.length) {
        this.removalVisible = false;
        this.toast('已删除 ' + deleted + ' 项');
      } else {
        this.toast('已删除 ' + deleted + ' 项，' + failed.length + ' 项未能完成删除');
        await this.loadRemovalEntries();
      }
    } catch (_) {
      if (this.pageShown) { this.toast('未能删除，请重试'); }
    } finally {
      this.removalBusy = false;
      this.removing = false;
      if (refresh) {
        Speech.refreshVoiceConfig();
        if (this.pageShown) { this.load(); }
      }
    }
  }
  private async edit(voice?: Voice): Promise<void> {
    if (this.editOpening || this.editVisible || this.editSaving || this.catalogPending || this.httpConsentBusy) { return; }
    this.editOpening = true;VoiceLibrary.invalidateImportedFailureLeases();
    this.editError = '';
    this.edited = voice ? JSON.parse(JSON.stringify(voice)) as Voice : new Voice(); this.custom = !voice || voice.provider === 'openai';
    this.editId = voice?.id || ''; this.editName = voice?.name || ''; this.editGender = voice?.gender || '未知'; this.editAges = voice?.ages || [];
    this.editDescription = voice?.description || ''; this.editSpeed = voice?.speed || 1; this.editEndpoint = voice?.endpoint || ''; this.editModel = voice?.model || ''; this.editVoiceId = voice?.voiceId || ''; this.editKey = '';
    if (voice?.provider === 'openai') { try { this.editKey = await SecureStore.get('voice:' + voice.id); } catch (e) { this.toast((e as Error).message); } }
    this.editOpening = false;
    if (this.pageShown) { this.editVisible = true; }
  }
  private async save(): Promise<void> {
    if (this.editSaving) { return; }
    this.editError = '';
    this.editSaving = true;VoiceLibrary.invalidateImportedFailureLeases();
    try {
      if (!this.editName.trim()) { throw new Error('请填写音色名称'); }
      const voice = JSON.parse(JSON.stringify(this.edited)) as Voice;
      const name = this.editName.trim();
      const nameEdited = name !== voice.name;
      voice.name = name; voice.gender = this.editGender; voice.ages = this.editAges; voice.description = this.editDescription.trim(); voice.speed = this.editSpeed;
      if (this.custom) {
        Speech.url(this.editEndpoint, 'audio/speech'); if (!this.editModel.trim() || !this.editVoiceId.trim()) { throw new Error('请填写模型名称和 voice ID'); }
        voice.id = this.editId || 'custom:' + Date.now(); this.editId = voice.id; voice.provider = 'openai'; voice.group = voice.group || '自定义'; voice.endpoint = this.editEndpoint.trim(); voice.model = this.editModel.trim(); voice.voiceId = this.editVoiceId.trim();
        if(voice.autoDisabled&&(voice.endpoint!==this.edited.endpoint||voice.model!==this.edited.model||voice.voiceId!==this.edited.voiceId||this.editKey.trim()!==await SecureStore.get('voice:'+voice.id)))voice.autoDisabled=undefined;
        await SecureStore.set('voice:' + voice.id, this.editKey.trim()); await VoiceLibrary.upsertCustom(voice);
      }
      await VoiceLibrary.save(voice, nameEdited); Speech.refreshVoiceConfig();
      // The confirmed local write is authoritative; refresh the affected row before
      // waiting on a bounded remote/native catalogue discovery.
      this.editVisible = false;
      if (this.pageShown) {
        if (this.voices.some((item: Voice): boolean => item.id === voice.id)) {
          if (this.catalogPending) { this.cancelVoiceCatalogLoad(); }
          this.publishVoiceCatalog(this.voices.map((item: Voice): Voice => item.id === voice.id ? voice : item), this.catalogPartial);
        } else {
          await this.load();
        }
        this.toast('音色设置已保存');
      }
    } catch (e) {
      const message = (e as Error).message || '保存失败，请重试';
      this.editError = message;
      this.toast(message);
    } finally {
      this.editSaving = false;
    }
  }
  private allVisibleVoicesSelected(): boolean {
    const visible = this.filtered();
    return visible.length > 0 && visible.every((voice: Voice): boolean => this.selected.includes(voice.id));
  }
  private toggleAllVisibleVoices(): void {
    if (!this.batch || this.batchBusy) { return; }
    const visible = this.filtered().map((voice: Voice): string => voice.id);
    if (!visible.length) { return; }
    const visibleIds = new Set<string>(visible);
    this.selected = this.allVisibleVoicesSelected() ? this.selected.filter((id: string): boolean => !visibleIds.has(id)) : Array.from(new Set<string>(this.selected.concat(visible)));
  }
  private toggleBatchVoice(id: string): void {
    if (!this.batch || this.sorting || this.batchBusy) { return; }
    this.selected = this.selected.includes(id) ? this.selected.filter((item: string) => item !== id) : this.selected.concat(id);
  }
  private async bulk(enabled: boolean, remove: boolean = false): Promise<void> {
    if (this.batchBusy || this.removing || this.catalogPending || this.httpConsentBusy || !this.selected.length) { return; } this.batchBusy = true;
    try {
      const ids: string[] = this.selected.slice();
      if (remove) {
        const result = await this.getUIContext().getPromptAction().showDialog({ title: '移出所选音色？', message: '仅从音色列表移出，可从菜单恢复，不删除本地模型文件。', buttons: [{ text: '取消', color: $r('app.color.app_dialog_cancel') }, { text: '移出', color: $r('app.color.app_dialog_danger') }] });
        if (result.index !== 1) { return; }
      }
      if (remove && this.previewId && ids.includes(this.previewId)) {
        this.previewSeq++;
        this.previewId = ''; this.previewPlaying = false;
        await Speech.stopPreview();
      }
      let blocked = 0;
      for (const voice of this.voices.filter((item: Voice) => ids.includes(item.id))) {
        if (enabled && !remove && isLegacyHttpVoice(voice) && !await this.canUseHttpVoice(voice)) { blocked++; continue; }
        if (!this.pageShown) { return; }
        if (remove) { voice.hidden = true; } else { voice.enabled = enabled;if(enabled)voice.autoDisabled=undefined; } await VoiceLibrary.save(voice);
      }
      if (blocked>0) { this.toast(blocked+' 款HTTP音色尚未授权，未启用'); }
      Speech.refreshVoiceConfig();
      this.selected = []; this.batch = false; await this.load();
    } catch (e) { this.toast((e as Error).message || '批量操作未保存，请重试'); await this.load(); } finally { this.batchBusy = false; }
  }
  @Builder removalPanel() {
    Column({ space: 12 }) {
      Row() {
        Button({ type: ButtonType.Circle }) { AppIcon({ name: 'chevron-left', iconSize: 20 }) }
          .id('voiceRemovalBack').width(44).height(44).padding(0).backgroundColor(Color.Transparent)
          .enabled(!this.removalBusy).accessibilityText('返回音色管理').onClick(() => { this.removalVisible = false; })
        Text('删除导入项').fontSize(18).fontWeight(FontWeight.Bold).fontColor(this.tv().text)
          .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
        Button({ type: ButtonType.Circle }) { AppIcon({ name: 'list-checks', iconSize: 20, tone: this.removalMultiSelect ? 'accent' : 'normal' }) }
          .id('voiceRemovalMultiSelect').width(44).height(44).padding(0).backgroundColor(Color.Transparent)
          .enabled(!this.removalBusy && !this.removalLoading && this.removalCount > 0)
          .accessibilityText(this.removalMultiSelect ? '退出多选' : '多选').accessibilitySelected(this.removalMultiSelect)
          .onClick(() => this.toggleRemovalMultiSelect())
        Button({ type: ButtonType.Circle }) { AppIcon({ name: 'check', iconSize: 22, tone: this.removalSelected.length > 0 ? 'danger' : 'muted' }) }
          .id('voiceRemovalConfirm').width(44).height(44).padding(0).backgroundColor(Color.Transparent)
          .enabled(!this.removalBusy && !this.removalLoading && this.removalSelected.length > 0)
          .accessibilityText(this.removalBusy ? '正在删除' : '删除所选 ' + this.removalSelected.length + ' 项')
          .onClick(() => this.deleteRemovalEntries())
      }.width('100%').alignItems(VerticalAlign.Center)
      if (this.removalLoadFailed) {
        Button('部分导入项读取失败，重试').fontSize(13).height(44).width('100%')
          .enabled(!this.removalLoading && !this.removalBusy).onClick(() => this.loadRemovalEntries())
      }
      if (this.removalUnknownCount > 0 && !this.removalLoading) {
        Text(this.removalUnknownCount + ' 款音色原文件名未知，请重新导入原 JSON 文件以恢复来源。').id('voiceRemovalUnknownSources')
          .fontSize(13).fontColor(this.tv().muted).width('100%')
      }
      if (this.removalLoading) {
        Column() { LoadingProgress().width(24).height(24).color(this.tv().accent) }
          .justifyContent(FlexAlign.Center).layoutWeight(1).width('100%')
      } else if (this.removalCount === 0) {
        Column() {
          if (!this.removalLoadFailed && this.removalUnknownCount === 0) { Text('没有已导入的音色配置、插件或模型').fontSize(14).fontColor(this.tv().muted) }
        }.justifyContent(FlexAlign.Center).layoutWeight(1).width('100%')
      } else {
        List({ space: 6 }) {
          LazyForEach(this.removalSource, (entry: VoiceRemovalEntry) => {
            ListItem() {
              Row({ space: 12 }) {
                if (this.removalMultiSelect) {
                  Checkbox({ name: entry.key() }).width(24).height(24).selectedColor(this.tv().accent)
                    .select(this.removalSelected.includes(entry.key())).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
                }
                Column({ space: 3 }) {
                  Text(entry.name).fontSize(15).fontColor(this.tv().text).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
                  Text(entry.detail).fontSize(12).fontColor(this.tv().muted)
                }.alignItems(HorizontalAlign.Start).layoutWeight(1)
              }.width('100%').constraintSize({ minHeight: 52 }).padding({ left: 12, right: 12, top: 8, bottom: 8 })
                .backgroundColor(this.tv().surfaceAlt).borderRadius(12).enabled(!this.removalBusy)
                .id('voiceRemovalRow_' + entry.key()).focusable(true).accessibilityGroup(true)
                .accessibilityText(entry.name + '，' + entry.detail).accessibilitySelected(this.removalSelected.includes(entry.key()))
                .onClick(() => this.toggleRemovalEntry(entry.key()))
            }
          }, (entry: VoiceRemovalEntry): string => entry.key())
        }.id('voiceRemovalList').width('100%').layoutWeight(1).scrollBar(BarState.Auto)
      }
    }.width('100%').height('100%').padding(16).backgroundColor(this.tv().surface)
  }
  @Builder menu() {
    Menu() {
      MenuItem({ content: this.sorting ? '完成排序' : '调整音色顺序' }).onClick(() => { if (this.catalogPending || this.catalogPartial) { this.toast('音色列表未完整，请先重新加载'); return; } this.sorting = !this.sorting; this.batch = false; this.selected = [];this.updateVoiceRows(); })
      MenuItem({ content: '添加在线音色' }).onClick(() => this.edit())
      MenuItem({ content: '导入音色与插件' }).onClick(() => this.onOpenPlugins())
      MenuItem({ content: '恢复已移除音色' }).onClick(() => { this.restoreRemoved(); })
      MenuItem({ content: '删除音色文件' }).id('voiceDeleteImported')
        .onClick(() => this.requestRemovalPanel())
    }
  }
  @Builder trailing() {
    Row({ space: 4 }) {
    Button({ type: ButtonType.Circle }) { Row() { AppIcon({ name: this.batch || this.sorting ? 'check' : 'list-checks', iconSize: 19, tone: this.batch || this.sorting ? 'accent' : 'normal' }) }.width(36).height(36).justifyContent(FlexAlign.Center).backgroundColor(Color.Transparent) }.id('voiceBatchActions').enabled(!this.catalogPending).width(44).height(44).padding(0).backgroundColor(Color.Transparent).accessibilityText(this.batch ? '完成多选' : (this.sorting ? '完成排序' : '多选音色')).onClick(() => { if (this.sorting) { this.sorting = false;this.updateVoiceRows(); return; } this.batch = !this.batch; this.selected = []; })
      Button({ type: ButtonType.Circle }) { Row() { AppIcon({ name: 'ellipsis', iconSize: 22 }) }.width(36).height(36).justifyContent(FlexAlign.Center).backgroundColor(Color.Transparent) }.id('voiceManagerMenu').width(44).height(44).padding(0).backgroundColor(Color.Transparent).accessibilityText('更多操作').bindMenu(this.menu, { onDisappear: (): void => this.openRemovalAfterMenu() })
    }
  }
  private voiceEditorBodyMaxHeight(): number {
    const windowPx = WindowStyle.cachedWindowHeightPx();
    if (windowPx <= 0) { return 508; }
    const window = this.getUIContext().px2vp(windowPx);
    const top = this.getUIContext().px2vp(Math.max(0, WindowStyle.cachedStatusTopInset()));
    return Math.max(120, window - top - this.bottomInset() - 108);
  }
  @Builder editor() {
    Column({ space: 12 }) {
      Row({ space: 8 }) {
        Button({ type: ButtonType.Circle }) { AppIcon({ name: 'chevron-left', iconSize: 20 }) }
          .id('voiceEditBack').width(44).height(44).padding(0).backgroundColor(Color.Transparent)
          .enabled(!this.editSaving).accessibilityText('返回音色管理').onClick(() => this.consumeBack())
        Text(this.editId ? '音色设置' : '添加在线音色').fontSize(20).fontWeight(FontWeight.Bold).fontColor(this.tv().text).layoutWeight(1)
        if (this.previewPlaying) { Text('AI生成').id('voiceEditorAiAudioLabel').fontSize(12).fontWeight(FontWeight.Medium).fontColor(this.tv().text).flexShrink(0) }
        Button({ type: ButtonType.Circle }) { Row() { AppIcon({ name: 'check', iconSize: 22, tone: 'accent' }) }.width(36).height(36).justifyContent(FlexAlign.Center).backgroundColor(Color.Transparent) }.id('voiceEditSave').width(44).height(44).padding(0).backgroundColor(Color.Transparent).enabled(!this.editSaving).accessibilityText(this.editSaving ? '正在保存音色设置' : '保存音色设置').onClick(() => this.save())
      }.width('100%').alignItems(VerticalAlign.Center)
      Scroll() {
        Column({ space: 12 }) {
          TextInput({ text: this.editName, placeholder: '音色名称' }).id('voiceEditName').height(44).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).onChange((v: string) => this.editName = v)
          Row() { Text('音色性别').fontSize(15).fontColor(this.tv().text).layoutWeight(1); Select([{ value: '未知' }, { value: '男' }, { value: '女' }]).height(44).constraintSize({ minWidth: 44 }).value(this.editGender).fontColor(this.tv().text).backgroundColor(this.tv().field).onSelect((_: number, value: string) => this.editGender = value) }.width('100%')
          Text('适用听感年龄').fontSize(14).fontColor(this.tv().muted).width('100%')
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(['儿童', '少年', '青年', '中年', '老年'], (age: string) => {
              Row() {
                Text(age).fontSize(14).fontColor(this.editAges.includes(age) ? this.tv().accent : this.tv().text).fontWeight(this.editAges.includes(age) ? FontWeight.Medium : FontWeight.Normal)
}.id('voiceEditAge_' + age).height(36).constraintSize({ minWidth: 44 }).padding({ left: 12, right: 12 }).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center).backgroundColor(this.editAges.includes(age) ? this.tv().accentSoft : Color.Transparent).border({ width: 1, color: this.editAges.includes(age) ? this.tv().accent : this.tv().border }).borderRadius(18).stateStyles({ normal: { .backgroundColor(this.editAges.includes(age) ? this.tv().accentSoft : Color.Transparent) }, pressed: { .backgroundColor('#19000000') } }).margin({ right: 8, bottom: 8 }).responseRegion({ x: 0, y: -4, width: '100%', height: 44 }).accessibilityText('适用听感年龄 ' + age + (this.editAges.includes(age) ? '，已选择' : '，未选择')).onClick(() => this.editAges = this.editAges.includes(age) ? this.editAges.filter((v: string) => v !== age) : this.editAges.concat(age))
            })
          }.width('100%')
          TextArea({ text: this.editDescription, placeholder: '例如：清亮、沉稳、温柔叙事，用于角色匹配' }).id('voiceEditDescription').height(84).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).maxLength(300).backgroundColor(this.tv().field).onChange((v: string) => this.editDescription = v)
          Row({ space: 12 }) { Text('默认语速').fontSize(14).fontColor(this.tv().text); Slider({ value: this.editSpeed, min: 0.5, max: 2, step: 0.1 }).layoutWeight(1).height(44).selectedColor(this.tv().accent).onChange((v: number) => this.editSpeed = Math.round(v * 10) / 10); Text(this.editSpeed.toFixed(1) + '×').fontSize(15).fontColor(this.tv().text).width(42) }.width('100%')
          if (this.custom) {
            Text('OpenAI 兼容 TTS').fontSize(14).fontColor(this.tv().muted).width('100%')
            TextInput({ text: this.editEndpoint, placeholder: '接口基础地址 https://…/v1' }).id('voiceEditEndpoint').height(44).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).onChange((v: string) => this.editEndpoint = v)
            TextInput({ text: this.editModel, placeholder: '模型名称' }).id('voiceEditModel').height(44).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).onChange((v: string) => this.editModel = v)
            TextInput({ text: this.editVoiceId, placeholder: 'voice ID' }).id('voiceEditId').height(44).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).onChange((v: string) => this.editVoiceId = v)
            TextInput({ text: this.editKey, placeholder: 'API Key' }).id('voiceEditKey').height(44).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).type(InputType.Password).onChange((v: string) => this.editKey = v)
          }
        }.width('100%')
      }.width('100%').constraintSize({ maxHeight: this.voiceEditorBodyMaxHeight() }).align(Alignment.TopStart).scrollBar(BarState.Auto)
      if (this.editError) {
        Scroll() {
          Text(this.editError).id('voiceEditError').width('100%').fontSize(13).fontColor(this.tv().dangerText).lineHeight(18).padding({ left: 12, right: 12, top: 9, bottom: 9 }).backgroundColor(this.tv().dangerSoft).borderRadius(12).accessibilityText('保存失败：' + this.editError)
        }.width('100%').constraintSize({ maxHeight: 84 }).align(Alignment.TopStart).scrollBar(BarState.Auto)
      }
    }.padding(16).width('100%').backgroundColor(this.tv().surface)
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
    Column() {
      PageHeader({ title: '音色管理', trailing: (): void => { if (!this.consentMessage) { this.trailing(); } }, onBack: (): void => this.requestBack() })
      if (this.consentMessage) {
        Column() { SpeechConsentCard({ message: this.consentMessage, themeKey: this.themeKey,onDecision: (allowed: boolean): void => this.finishRemoteSpeech(allowed) }) }.width('100%').layoutWeight(1)
      } else {
      Row() {
        Column({ space: VOICE_CARD_GAP }) {
          TextInput({ text: this.search, placeholder: '搜索音色名称、声线或来源' }).id('voiceSearch').height(44).fontColor(this.tv().text).placeholderColor(this.tv().muted).caretColor(this.tv().accent).backgroundColor(this.tv().field).borderRadius(12).onChange((v: string) => { this.search = v; this.filter(); })
          Row() { Text('来源').fontSize(13).fontColor(this.tv().muted); Select(this.groups.map((g: string): SelectOption => ({ value: g }))).height(44).constraintSize({ minWidth: 44 }).value(this.group).font({ size: 14 }).fontColor(this.tv().text).backgroundColor(this.tv().field).onSelect((_: number, g: string) => { this.group = g; this.filter(); }); Blank()
            if (this.previewPlaying && !this.editVisible) { Text('AI生成').id('voiceManagerAiAudioLabel').fontSize(12).fontWeight(FontWeight.Medium).fontColor(this.tv().text).margin({ right: 6 }).flexShrink(0) }
            Text((this.voices.length - this.disabledIds.length) + ' 已启用').fontSize(12).fontColor(this.tv().muted) }.width('100%')
        }.padding(8).width('100%').backgroundColor(this.tv().surface).borderRadius(VOICE_CARD_RADIUS)
      }.width('100%').padding({ left: VOICE_PAGE_GUTTER, right: VOICE_PAGE_GUTTER, bottom: 8 }).alignItems(VerticalAlign.Center)
      if (this.batch) {
        Row({ space: 10 }) {
          Button({ type: ButtonType.Circle }) { Row() { AppIcon({ name: 'list-checks', iconSize: 20, tone: this.allVisibleVoicesSelected() ? 'accent' : 'normal' }) }.width(44).height(36).justifyContent(FlexAlign.Center) }
            .id('voiceSelectAll').width(44).height(36).constraintSize({ minWidth: 44 }).padding(0).responseRegion({ x: 0, y: -4, width: '100%', height: 44 }).backgroundColor(this.allVisibleVoicesSelected() ? this.tv().accentSoft : Color.Transparent)
            .accessibilityText(this.allVisibleVoicesSelected() ? '取消全选' : '全选').accessibilitySelected(this.allVisibleVoicesSelected())
            .enabled(!this.batchBusy && this.filtered().length > 0).onClick(() => this.toggleAllVisibleVoices())
          Text(this.selected.length + ' 项').fontSize(12).fontColor(this.tv().muted).layoutWeight(1)
          Button('启用').id('voiceBatchEnable').height(36).constraintSize({ minWidth: 44 }).fontSize(12).padding({ left: 8, right: 8 }).responseRegion({ x: 0, y: -4, width: '100%', height: 44 }).backgroundColor(Color.Transparent).fontColor(this.tv().text).enabled(this.selected.length > 0 && !this.batchBusy).onClick(() => this.bulk(true))
          Button('关闭').id('voiceBatchDisable').height(36).constraintSize({ minWidth: 44 }).fontSize(12).padding({ left: 8, right: 8 }).responseRegion({ x: 0, y: -4, width: '100%', height: 44 }).backgroundColor(Color.Transparent).fontColor(this.tv().text).enabled(this.selected.length > 0 && !this.batchBusy).onClick(() => this.bulk(false))
          Button('移除').id('voiceBatchRemove').height(36).constraintSize({ minWidth: 44 }).fontSize(12).padding({ left: 8, right: 8 }).responseRegion({ x: 0, y: -4, width: '100%', height: 44 }).backgroundColor(Color.Transparent).fontColor(this.tv().dangerText).enabled(this.selected.length > 0 && !this.batchBusy).onClick(() => this.bulk(false, true))
        }.padding({ left: VOICE_PAGE_GUTTER, right: VOICE_PAGE_GUTTER, bottom: 12 }).width('100%')
      }
      if (voiceSortHint(this.loading, this.batch, this.sorting, this.filtered().length)) {
        Text(voiceSortHint(this.loading, this.batch, this.sorting, this.filtered().length)).fontSize(12).fontColor(this.tv().muted).padding({ left: VOICE_PAGE_GUTTER, right: VOICE_PAGE_GUTTER, bottom: 10 }).width('100%')
      }
      if (this.catalogPending && this.voices.length > 0) {
        Text('本地音色已加载，正在更新其他音色').fontSize(12).fontColor(this.tv().muted).padding({ left: VOICE_PAGE_GUTTER, right: VOICE_PAGE_GUTTER, bottom: 8 }).width('100%')
      } else if (this.catalogPartial) {
        Row({ space: 8 }) {
          Text('部分音色加载失败，已保留可用音色').layoutWeight(1).fontSize(12).fontColor(this.tv().muted)
          Button('重新加载').id('voicePartialRetry').height(44).fontSize(13).backgroundColor(Color.Transparent).fontColor(this.tv().text).onClick(() => this.load())
        }.width('100%').padding({ left: VOICE_PAGE_GUTTER, right: VOICE_PAGE_GUTTER })
      }
      if (this.loadError) {
        Column({ space: 12 }) {
          Text('音色加载失败').id('voiceLoadErrorTitle').fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
          Text(this.loadError).id('voiceLoadError').width('100%').fontSize(13).fontColor(this.tv().dangerText).lineHeight(20).textAlign(TextAlign.Center)
          Button('重新加载').id('voiceRetry').height(44).constraintSize({ minWidth: 44 }).fontSize(14).fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary).borderRadius(22).padding({ left: 20, right: 20 }).onClick(() => { this.load(); })
        }.width('100%').layoutWeight(1).padding({ left: 32, right: 32, bottom: 40 }).justifyContent(FlexAlign.Center)
      } else if (this.loading || (this.catalogPending && this.voices.length === 0)) {
        Column({ space: 12 }) {
          LoadingProgress().width(30)
          Text('正在加载音色…').id('voiceLoading').fontSize(13).fontColor(this.tv().muted)
        }.width('100%').layoutWeight(1).justifyContent(FlexAlign.Center)
      } else if (this.voices.length === 0) {
        Column({ space: 12 }) {
          Text('还没有可用音色').id('voiceEmptyTitle').fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
          Text('添加在线音色，或从右上角菜单恢复已移除音色。').fontSize(13).fontColor(this.tv().muted).lineHeight(20).textAlign(TextAlign.Center)
          Button('添加在线音色').id('voiceEmptyAdd').height(44).constraintSize({ minWidth: 44 }).fontSize(14).fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary).borderRadius(22).padding({ left: 20, right: 20 }).onClick(() => this.edit())
        }.width('100%').layoutWeight(1).padding({ left: 32, right: 32, bottom: 40 }).justifyContent(FlexAlign.Center)
      } else if (this.filtered().length === 0) {
        Column({ space: 12 }) {
          Text('没有找到匹配的音色').id('voiceNoResultsTitle').fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
          Text('换个关键词，或清空搜索与来源筛选。').fontSize(13).fontColor(this.tv().muted).lineHeight(20).textAlign(TextAlign.Center)
          Button('清空搜索与筛选').id('voiceEmptyClearSearch').height(44).constraintSize({ minWidth: 44 }).fontSize(14).fontColor(this.tv().text).backgroundColor(Color.Transparent).borderRadius(22).padding({ left: 20, right: 20 }).onClick(() => { this.search = ''; this.group = '全部'; this.filter(); })
        }.width('100%').layoutWeight(1).padding({ left: 32, right: 32, bottom: 40 }).justifyContent(FlexAlign.Center)
      } else {
        List({ scroller: this.scroller, space: VOICE_CARD_GAP }) {
          LazyForEach(this.source, (voice: Voice) => {
            ListItem() {
              Row() {
                if (this.sorting) {
                  Column({ space: 2 }) {
                    Button({ type: ButtonType.Circle }) { Row() { AppIcon({ name: 'arrow-up', iconSize: 16 }) }.width(36).height(36).justifyContent(FlexAlign.Center).backgroundColor(Color.Transparent) }.id('voiceMoveUp_' + voice.id).width(44).height(44).padding(0).backgroundColor(Color.Transparent).enabled(this.canMove(voice, -1)).focusable(true).accessibilityText('上移 ' + voice.name).onClick(() => this.moveVoiceBy(voice, -1))
                    Button({ type: ButtonType.Circle }) { Row() { AppIcon({ name: 'arrow-down', iconSize: 16 }) }.width(36).height(36).justifyContent(FlexAlign.Center).backgroundColor(Color.Transparent) }.id('voiceMoveDown_' + voice.id).width(44).height(44).padding(0).backgroundColor(Color.Transparent).enabled(this.canMove(voice, 1)).focusable(true).accessibilityText('下移 ' + voice.name).onClick(() => this.moveVoiceBy(voice, 1))
                  }
                } else if (this.batch) {
                  Row() {
                    Checkbox({ name: voice.id }).accessibilityText('选择 ' + voice.name).width(24).height(24).responseRegion({ x: -10, y: -10, width: 44, height: 44 }).select(this.selected.includes(voice.id)).enabled(!this.batchBusy).selectedColor(this.tv().accent).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
                  }.width(44).height(44).justifyContent(FlexAlign.Center)
                } else {
                  Row() { AppIcon({ name: 'menu', iconSize: 16 }) }.id('voiceReorder_' + voice.id).width(44).height(44).justifyContent(FlexAlign.Center).accessibilityLevel('no')
                }
                Column({ space: 1 }) {
                  Text(this.cardVoice(voice).name).id('voiceName_' + voice.id).fontSize(16).fontWeight(FontWeight.Medium).fontColor(this.disabledIds.includes(voice.id) ? this.tv().muted : this.tv().text).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).lineHeight(20).width('100%').onClick(isLegacyHttpVoice(voice) && !this.batch && !this.sorting && !this.httpConsentBusy ? () => this.edit(this.cardVoice(voice)) : undefined)
                  Text(voiceSubtitle(this.cardVoice(voice))).id('voiceSubtitle_' + voice.id).fontSize(12).fontColor(this.tv().muted).lineHeight(17).width('100%').onClick(isLegacyHttpVoice(voice) && !this.batch && !this.sorting && !this.httpConsentBusy ? () => this.edit(this.cardVoice(voice)) : undefined)
                  if (isLegacyHttpVoice(voice)) {
                    Text(!this.httpSupported() ? '当前系统不支持HTTP兼容' : (this.httpAllowed(voice) ? 'HTTP已授权 · 撤销此来源' : 'HTTP未授权 · 授权此来源'))
                      .id('voiceHttpConsent_' + voice.id).fontSize(12).lineHeight(17).constraintSize({ minHeight: 40 }).fontColor(this.httpAllowed(voice) ? this.tv().muted : this.tv().dangerText).width('100%')
                      .enabled(!this.catalogPending && !this.catalogPartial && !this.httpConsentBusy && this.httpSupported() && !this.batch && !this.sorting)
                      .onClick(!this.batch && !this.sorting ? () => this.manageHttpConsent(voice) : undefined)
                  }
                }.layoutWeight(1).constraintSize({ minHeight: 44 }).justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Start).padding({ left: 2, right: 4 }).onClick(!isLegacyHttpVoice(voice) && !this.batch && !this.sorting ? () => this.edit(voice) : undefined)
                if (!this.batch && !this.sorting) {
                  Row({ space: 0 }) {
                    Button({ type: ButtonType.Circle }) { Stack() { AppIcon({ name: 'voice-edit', iconSize: 16 }) }.width(44).height(44) }.id('voiceSettings_' + voice.id).enabled(!this.catalogPending).width(44).height(44).padding(0).backgroundColor(Color.Transparent).accessibilityText('音色设置').onClick(() => this.edit(this.cardVoice(voice)))
                    Row() { Toggle({ type: ToggleType.Switch, isOn: voice.enabled && this.httpAllowed(voice) }).id('voiceEnabled_' + voice.id).enabled(!this.catalogPending && !this.httpConsentBusy && this.httpAllowed(voice)).accessibilityText('启用 ' + voice.name).selectedColor(this.tv().accent).margin(0).width(32).height(20).responseRegion({ x: -6, y: -12, width: 44, height: 44 }).onChange((value: boolean) => this.setEnabled(voice, value)) }.width(44).height(44).justifyContent(FlexAlign.Center).alignItems(VerticalAlign.Center)
                    Button({ type: ButtonType.Circle }) { Stack() { AppIcon({ name: this.previewId === voice.id && this.previewPlaying ? 'pause' : 'play', iconSize: 16, tone: this.previewId === voice.id && this.previewPlaying ? 'accent' : 'normal' }) }.width(44).height(44) }.id('voicePreview_' + voice.id).enabled(!this.httpConsentBusy && this.httpAllowed(voice)).width(44).height(44).padding(0).backgroundColor(Color.Transparent).accessibilityText('试听 ' + voice.name + '，AI生成').onClick(() => { this.preview(this.cardVoice(voice)).catch((e: Error) => { this.previewPlaying = false; this.toast(listeningActionError(e,'preview')); }); })
                    Button({ type: ButtonType.Circle }) { Stack() { AppIcon({ name: 'trash-2', iconSize: 16, tone: 'danger' }) }.width(44).height(44) }.id('voiceRemove_' + voice.id).enabled(!this.catalogPending).width(44).height(44).padding(0).backgroundColor(Color.Transparent).accessibilityText('删除音色').onClick(() => this.remove(this.cardVoice(voice)))
                  }.id('voiceActions_' + voice.id).alignItems(VerticalAlign.Center)
                }
              }.padding({ left: 4, right: 4, top: 2, bottom: 2 }).width('100%').alignItems(VerticalAlign.Center).backgroundColor(this.tv().surface).borderRadius(VOICE_CARD_RADIUS)
                .accessibilityGroup(this.batch && !this.sorting)
                .accessibilitySelected(this.batch && this.selected.includes(voice.id))
                .focusable(this.batch && !this.sorting && !this.batchBusy)
                .onClick(this.batch && !this.sorting ? () => this.toggleBatchVoice(voice.id) : undefined)
            }.id('voiceRow_' + voice.id)
          }, (voice: Voice) => this.source.renderKey(voice.id)).onMove(this.batch || this.sorting || this.catalogPending || this.catalogPartial ? undefined : (from: number, to: number): void => { this.dropVoice(from, to); })
        }.id('voiceCardsList').layoutWeight(1).width('100%').padding({ left: VOICE_PAGE_GUTTER, right: VOICE_PAGE_GUTTER })
          .contentEndOffset(24 + this.bottomInset()).cachedCount(3).maintainVisibleContentPosition(true).scrollBar(BarState.Off)
      }
      }
}.width('100%').height('100%').padding({ top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0), bottom: this.consentMessage ? this.bottomInset() : 0 }).backgroundColor(this.tv().bg)
      if (this.editVisible || this.removalVisible) {
        Row().id('voiceManagerScrim').width('100%').height('100%')
          .background(this.tv().scrim, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP] })
          .hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
          .transition(settingsBackdropTransition())
      }
      Row().id('voiceRemovalSheetHost').width(0).height(0).hitTestBehavior(HitTestMode.None)
        .bindSheet($$this.removalVisible, this.removalPanel(), { height: '70%', showClose: false, maskColor: Color.Transparent, backgroundColor: this.tv().surface, mode: SheetMode.EMBEDDED, onWillDismiss: (action: DismissSheetAction): void => { if (!this.removalBusy) { action.dismiss(); } }, onDisappear: (): void => this.sheetStyle(false) })
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.navigationInset >= 0 ? LayoutPolicy.matchParent : '100%'))
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : [])
      .backgroundColor(this.tv().bg)
      .background(this.tv().bg, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
      .bindSheet($$this.editVisible, this.editor(), { height: SheetSize.FIT_CONTENT, showClose: false, keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE, maskColor: Color.Transparent, backgroundColor: this.tv().surface, mode: SheetMode.EMBEDDED, onWillDismiss: (action: DismissSheetAction): void => { if (!this.editSaving) { action.dismiss(); } }, onWillAppear: (): void => this.sheetStyle(true), onDisappear: (): void => this.sheetStyle(false) })
  }
}

@Entry
@Component
struct VoiceManager {
  @State visible: boolean = false;
  private gate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onPageShow(): void { this.visible = true; }
  onPageHide(): void { this.visible = false; }
  onBackPress(): boolean { return this.gate.handle(); }
  private requestBack(): void { if (!this.gate.handle()) { this.getUIContext().getRouter().back(); } }
  private openPlugins(): void { this.getUIContext().getRouter().pushUrl({ url: 'pages/Settings', params: { section: 'voices' } }); }
  build() {
    Stack() { VoiceManagerContent({ active: this.visible, backGate: this.gate, onExit: (): void => this.requestBack(), onOpenPlugins: (): void => this.openPlugins() }) }.width('100%').height('100%')
  }
}

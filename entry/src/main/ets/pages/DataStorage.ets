import { appUiText } from '../service/AppUiText';
import { nativeDialogBackground, nativeDialogBlur } from '../service/NativeDialogAppearance';
import { i18n } from '@kit.LocalizationKit';
import { ReplacementRulesBackGate } from './ReplacementRules';
import { APP_LANGUAGE_PREFERENCE_KEY, DEFAULT_APP_LANGUAGE, resolveUiLanguage } from '../service/AppLanguage';
import { Library } from '../service/Library';
import { AppServices } from '../service/AppServices';
import { backupSummaryText, hasBackupChanges } from '../model/BackupUiSummary';
import { common } from '@kit.AbilityKit';
import { picker } from '@kit.CoreFileKit';
import { PageHeader } from '../components/PageHeader';
import { AppIcon } from '../components/AppIcon';
import { duokanMigrationGuide } from '../model/DuokanMigrationGuide';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';
import { ReadingBackup, BackupSummary, BackupPortableSettings } from '../model/ReadingBackup';
import { ReadingBackupStore } from '../service/ReadingBackupStore';
import { PortableSettings } from '../service/PortableSettings';
import { shelfModeLabel } from '../service/ShelfModes';
import { pageMotionLabel } from '../model/PageTurn';
import { WindowStyle } from '../service/WindowStyle';
import { ReadingDataArchiveFile } from '../service/ReadingDataArchiveFile';
import { ReadingDataOperations } from '../service/ReadingDataOperations';
import { ProgressAutoProvider } from '../service/ProgressAutoProvider';
import { readingDataScopeText, readingDataPreviewText, readingDataResultText, readingDataLabel } from '../model/ReadingDataUi';

import { LocalReadingDataFileV4 } from '../service/LocalReadingDataFileV4';
import { LocalBackupLocationPicker } from '../service/LocalBackupLocationPicker';
import { backupDefaultLocationLabel } from '../model/LocalBackupLocation';
import { LocalReadingDataDecodedV4, decodeLocalReadingDataV4 } from '../model/LocalReadingDataV4';
import { DuokanImportBaseline, convertDuokanDatabase } from '../service/DuokanImport';
import { DuokanProgressSummary } from '../model/DuokanMigration';
import { ReadingDataArchiveStore } from '../service/ReadingDataArchiveStore';
import { UnresolvedAnnotationStore } from '../service/UnresolvedAnnotationStore';
import { ReadingDataCompositeOperationsV3, CompositeRestoreSelectionV3 } from '../service/ReadingDataCompositeOperationsV3';
import { compositeV3PreviewText, compositeV3ResultText, compositeRestoreBlockText, compositeV3PreviewFailureText } from '../model/ReadingDataCompositeUiV3';
import { ReadingDataCompositeV3 } from '../model/ReadingDataCompositeV3';

// Shared body for direct Router and native Navigation destinations.
@Component
export struct DataStorageContent {
  @Prop @Watch('activeChanged') active: boolean = false;
  backGate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onExit: () => void = (): void => {};
  @StorageProp('appUiResolvedThemeKey') @Watch('uiThemeChanged') themeKey: string = APP_UI_THEME_KEY;
  @State busy: boolean = false;
  @State uiLanguage: string = 'zh-Hans';
  @State status: string = '';
  @State statusError: boolean = false;
  @State migrationGuideExpanded: boolean = false;
  @State duokanConverting: boolean = false;
  @State operationStage: string = '';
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
  private generation: number = 0;
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  private context(): common.UIAbilityContext { return this.getUIContext().getHostContext() as common.UIAbilityContext; }
  private uiThemeChanged(): void { if (this.pageShown) { const t = this.tv(); WindowStyle.apply('#00000000', t.statusInk, '#00000000', t.statusInk, true, t.bg); } }
  aboutToAppear(): void { this.updateNavigationInset(); this.backGate.handle = (): boolean => this.consumeBack(); this.activeChanged(); }
  aboutToDisappear(): void { this.pageShown = false; this.generation++; this.backGate.handle = (): boolean => false; }
  private activeChanged(): void {
    if (this.pageShown === this.active) { return; }
    this.pageShown = this.active;
    if (!this.pageShown) { return; }
    this.uiThemeChanged(); this.refreshNavigationInset(); this.loadLanguage();
  }
  private consumeBack(): boolean { return this.busy; }
  private back(): void { if (!this.consumeBack()) { this.onExit(); } }
  private async exportReading(): Promise<void> {
    if (this.busy) { return; }
    this.busy = true; this.status = ''; this.statusError = false;
    const generation = ++this.generation;
    try {
      const backup: ReadingBackup = await ReadingBackupStore.snapshot();
      backup.settings = await PortableSettings.snapshot();
      const bytes = ReadingBackupStore.encode(backup);
      if (generation !== this.generation) { return; }
      const result = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('导出阅读数据？', this.uiLanguage),
        message: appUiText('备份包含阅读进度、时长、书签、笔记和部分软件偏好（明文 JSON）。不包含书籍原文件、路径、账号、密钥、网络配置、外观语言、阅读背景或字体文件。请选择本机安全保存位置，勿上传或分享给不可信对象。', this.uiLanguage),
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('选择保存位置', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (result.index !== 1 || generation !== this.generation) { return; }
      const options = new picker.DocumentSaveOptions();
      options.newFileNames = ['页音-阅读数据-' + new Date().toISOString().slice(0, 10) + '-' + Date.now() + '.json'];
      options.fileSuffixChoices = ['页音阅读数据|.json'];
      const uris = await new picker.DocumentViewPicker(this.context()).save(options);
      if (!uris.length || generation !== this.generation) { return; }
      await ReadingBackupStore.writeFile(uris[0], bytes);
      this.status = '已导出 ' + backup.books.length + ' 本书的阅读数据及可迁移软件偏好，请妥善保管备份文件。';
    } catch (_) { this.statusError = true; this.status = '导出未完成，请重试。若已创建文件，请重新导出并确认文件完整。'; }
    finally { if (generation === this.generation) { this.busy = false; } }
  }
  private async loadLanguage(): Promise<void> {
    let systemLanguage: string = 'zh-Hans'; let preference: string = DEFAULT_APP_LANGUAGE;
    try { systemLanguage = i18n.System.getSystemLanguage(); } catch (_) {}
    try { preference = await Library.readSettingsPreference(APP_LANGUAGE_PREFERENCE_KEY, DEFAULT_APP_LANGUAGE); } catch (_) {}
    if (this.pageShown) { this.uiLanguage = resolveUiLanguage(preference, systemLanguage); }
  }
  private summaryText(s: BackupSummary, applied: boolean = false): string {
    return backupSummaryText(s, this.uiLanguage, applied);
  }
  private settingsSummary(settings: BackupPortableSettings): string {
    return '将用备份值覆盖以下偏好（阅读背景、外观语言、字体文件、网络配置及密钥不变）：\n书架样式：' +
      shelfModeLabel(settings.shelfType) + '；混音：' + (settings.mixAudio ? '开' : '关') + '；音量键翻页：' +
      (settings.volumePages ? '开' : '关') + '；熄屏：' + (settings.screenTimeout === 0 ? '常亮' : settings.screenTimeout / 60 + ' 分钟') +
      '；翻页动画：' + pageMotionLabel(settings.animation) + '。\n字号 ' + settings.fontSize + '，字距 ' + settings.letterSpacing +
      '，行距 ' + settings.lineSpacing + '，段距 ' + settings.paragraphSpacing + '，水平/垂直边距 ' + settings.horizontalMargin +
      '/' + settings.verticalMargin + '，页眉/页脚边距 ' + settings.headerMargin + '/' + settings.footerMargin + '。\n隐藏阅读状态栏：' +
      (settings.hideReadingStatusBar ? '是' : '否') + '；繁体：' + (settings.traditional ? '是' : '否') + '。';
  }
  private async importReading(): Promise<void> {
    if (this.busy) { return; }
    this.busy = true; this.status = ''; this.statusError = false;
    const generation = ++this.generation;
    try {
      if (await ProgressAutoProvider.huaweiConfigured() || await ProgressAutoProvider.webDavConfigured() || !ReadingDataOperations.idle()) { this.statusError = true; this.status = '请先关闭自动同步及听书，再恢复本机备份。'; return; }
      const options = new picker.DocumentSelectOptions(); options.maxSelectNumber = 1; options.fileSuffixFilters = ['页音阅读数据|.json'];
      const uris = await new picker.DocumentViewPicker(this.context()).select(options);
      if (!uris.length || generation !== this.generation) { return; }
      const backup = await ReadingBackupStore.readFile(uris[0]);
      const preview = await ReadingBackupStore.preview(backup);
      if (generation !== this.generation) { return; }
      let resultText: string = this.summaryText(preview);
      if (hasBackupChanges(preview)) {
        const answer = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
          title: appUiText('确认合并阅读数据？', this.uiLanguage), message: this.summaryText(preview),
          buttons: [{ text: appUiText('跳过阅读数据', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('合并导入', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
        });
        if (generation !== this.generation) { return; }
        if (answer.index !== 1) { resultText = '已跳过阅读数据。'; }
        else {
          try {
            const result = await ReadingBackupStore.restore(backup);
            resultText = '阅读数据导入完成。\n' + this.summaryText(result, true);
          } catch (_) {
            this.statusError = true; resultText = '阅读数据导入失败，未提交更改。';
          }
        }
      }
      if (backup.settings && generation === this.generation) {
        const settings = backup.settings;
        try {
        const choice = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
          title: appUiText('是否另行恢复软件偏好？', this.uiLanguage), message: this.settingsSummary(settings),
          buttons: [{ text: appUiText('保留本机设置', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('覆盖以上设置', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
        });
        if (generation !== this.generation) { return; }
        if (choice.index === 1) {
          try {
            await PortableSettings.restore(settings);
            resultText += '\n软件偏好恢复完成。';
          } catch (_) {
            this.statusError = true; resultText += '\n软件偏好恢复失败，请重试；阅读数据处理结果如上。';
          }
        } else { resultText += '\n已保留本机设置。'; }
        } catch (_) { this.statusError = true; resultText += '\n无法确认软件偏好，已保留本机设置。'; }
      } else if (!backup.settings) { resultText += '\n此备份无软件偏好，已保留本机设置。'; }
      this.status = resultText;
    } catch (_) { this.statusError = true; this.status = '导入未完成，文件无效或读取/数据库操作失败。本机已有阅读数据未被替换；请核对备份后重试。'; }
    finally { if (generation === this.generation) { this.busy = false; } }
  }
  private async exportComplete(): Promise<void> {
    if (this.busy) { return; }
    this.busy = true; this.status = ''; this.statusError = false; const generation = ++this.generation;
    const active = (): boolean => generation === this.generation;
    try {
      const answer = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('导出阅读数据？', this.uiLanguage), message: readingDataScopeText(this.uiLanguage)+'\n文件为未加密 JSON，可能包含私人笔记。请选择安全位置。',
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('选择保存位置', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (answer.index !== 1 || !active()) { return; }
      const archive = await ReadingDataOperations.snapshot(active);
      const options = new picker.DocumentSaveOptions(); options.newFileNames = ['页音-V2 阅读数据-'+Date.now()+'.json'];
      options.fileSuffixChoices = ['JSON|.json'];
      const uris = await new picker.DocumentViewPicker(this.context()).save(options);
      if (!uris.length || !active()) { return; }
      await ReadingDataArchiveFile.writeFile(uris[0],archive);
      this.status = '阅读数据已导出。请妥善保管文件。';
    } catch (_) { this.statusError = true; this.status = '导出未完成，请检查文件权限或数据冲突。'; }
    finally { if (active()) { this.busy = false; } }
  }
  private async importComplete(): Promise<void> {
    if (this.busy) { return; }
    this.busy = true; this.status = ''; this.statusError = false; const generation = ++this.generation;
    const active = (): boolean => generation === this.generation && this.pageShown;
    try {
      if (await ProgressAutoProvider.huaweiConfigured() || await ProgressAutoProvider.webDavConfigured() || !ReadingDataOperations.idle()) {
        this.statusError = true; this.status = '请先关闭自动同步及听书，再恢复本机备份；重新开启同步需要确认目的地和数据范围。'; return;
      }
      const options = new picker.DocumentSelectOptions(); options.maxSelectNumber = 1; options.fileSuffixFilters = ['JSON|.json'];
      const uris = await new picker.DocumentViewPicker(this.context()).select(options);
      if (!uris.length || !active()) { return; }
      const decoded = await ReadingDataArchiveFile.readFile(uris[0]);
      const preview = await ReadingDataOperations.preview(decoded.archive,false,active);
      const answer = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title: appUiText('合并阅读数据？', this.uiLanguage), message: readingDataPreviewText(preview,this.uiLanguage)+'\n'+readingDataScopeText(this.uiLanguage),
        buttons: [{ text: appUiText('取消', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('确认合并', this.uiLanguage), color: $r('app.color.app_dialog_positive') }]
      });
      if (answer.index !== 1 || !active()) { return; }
      let preferences = false;
      if (decoded.archive.preferences.length) {
        const consent = await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(), title: appUiText('同时恢复可移植偏好？', this.uiLanguage), message: appUiText('恢复偏好会合并对应的排版、书架和应用选择，不更改账号、授权或本机文件。', this.uiLanguage),
          buttons: [{ text: appUiText('保留本机', this.uiLanguage), color: $r('app.color.app_dialog_cancel') }, { text: appUiText('恢复偏好', this.uiLanguage), color: $r('app.color.app_dialog_positive') }] });
        if (!active()) { return; } preferences = consent.index === 1;
      }
      const result = await ReadingDataOperations.restoreLocal(decoded.archive,preferences,active);
      this.statusError = !result.complete; this.status = readingDataResultText(result,this.uiLanguage);
    } catch (_) { this.statusError = true; this.status = '合并未完成。请检查文件、数据冲突和同步状态。'; }
    finally { if (generation === this.generation) { this.busy = false; } }
  }
  private v3(simplified:string,traditional:string,english:string):string { return readingDataLabel(this.uiLanguage,simplified,traditional,english); }
  private async chooseV3(archive:ReadingDataCompositeV3,active:()=>boolean):Promise<CompositeRestoreSelectionV3> {
    const out=new CompositeRestoreSelectionV3();
    if(archive.listening){
      const choice=await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title:this.v3('恢复最近听书记录？','恢復最近聽書記錄？','Restore latest listening record?'),
        message:this.v3('合并位置与时长，不自动播放。','合併位置與時長，不自動播放。','Merge position and time without autoplay.'),
        buttons:[{text:this.v3('保留本机','保留本機','Keep local'),color:$r('app.color.app_dialog_cancel')},{text:this.v3('合并','合併','Merge'),color:$r('app.color.app_dialog_positive')}]
      });
      if(!active()){throw new Error('Canceled');}out.listening=choice.index===1;
    }
    if(archive.reading.preferences.length||archive.systemVoices||archive.toc||archive.shelfSort){
      const choice=await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title:this.v3('恢复可移植偏好？','恢復可移植偏好？','Restore portable preferences?'),
        message:this.v3('恢复阅读、系统音色、目录、排序偏好；不含账号、文件、第三方配置/授权。','恢復閱讀、系統音色、目錄、排序偏好；不含帳號、檔案、第三方設定/授權。','Restore reading, system voice, TOC and sort preferences; excludes accounts, files and third-party settings/permissions.'),
        buttons:[{text:this.v3('保留本机','保留本機','Keep local'),color:$r('app.color.app_dialog_cancel')},{text:this.v3('恢复偏好','恢復偏好','Restore preferences'),color:$r('app.color.app_dialog_positive')}]
      });
      if(!active()){throw new Error('Canceled');}
      out.preferences=choice.index===1;out.systemVoices=out.preferences;out.toc=out.preferences;out.shelfSort=out.preferences;
    }
    return out;
  }
  private async exportCompositeV3():Promise<void> {
    if(this.busy){return;}this.busy=true;this.status='';this.statusError=false;this.operationStage='';const generation=++this.generation;
    const active=():boolean=>generation===this.generation;
    try{
      const answer=await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title:this.v3('导出完整数据？','匯出完整資料？','Export complete data?'),
        message:this.v3('书架、阅读/听书位置与时长、书签笔记、规则与偏好。\n未加密 JSON，可能含私人笔记，请妥善保存。','書架、閱讀/聽書位置與時長、書籤筆記、規則與偏好。\n未加密 JSON，可能含私人筆記，請妥善保存。','Shelf, reading/listening position and time, bookmarks and notes, rules and preferences.\nUnencrypted JSON may contain private notes. Store safely.') ,
        buttons:[{text:this.v3('取消','取消','Cancel'),color:$r('app.color.app_dialog_cancel')},{text:this.v3('选择保存位置','選擇儲存位置','Choose destination'),color:$r('app.color.app_dialog_positive')}]
      });
      if(answer.index!==1||!active()){return;}
      this.operationStage=this.v3('正在整理备份…','正在整理備份…','Preparing backup…');
      await AppServices.whenReady(); if(!active()){return;}
      const captured=await ReadingDataCompositeOperationsV3.snapshotLocal(active);if(!active()){return;}
      const archive=captured.portable;const unresolved=captured.unresolved;
      const options=new picker.DocumentSaveOptions();options.newFileNames=['页音-阅读数据-'+Date.now()+'.json'];options.fileSuffixChoices=['JSON|.json'];
      this.operationStage='';
      const uris=await LocalBackupLocationPicker.save(this.context(),options,active);
      if(!uris.length||!active()){return;}
      // Open the granted file only after the native destination has returned.
      for(let checks=0;!this.pageShown&&active()&&checks<50;checks++){await new Promise<void>((resolve:()=>void):void=>{setTimeout(()=>resolve(),100);});}
      if(!active()||!this.pageShown){return;}
      this.operationStage=this.v3('正在写入备份…','正在寫入備份…','Writing backup…');
      await LocalReadingDataFileV4.writeFile(uris[0],archive,unresolved);
      this.status=this.v3('导出完成。','匯出完成。','Export complete.');
    }catch(_){this.statusError=true;this.status=this.v3('导出失败，请检查权限或冲突。','匯出失敗，請檢查權限或衝突。','Export failed. Check permissions or conflicts.');}
    finally{if(active()){this.busy=false;this.operationStage='';}}
  }
  private duokanProgressText(summary: DuokanProgressSummary): string {
    const lines: string[] = [];
    if(summary.importedPositions>0){lines.push(this.v3('可定位阅读记录：','可定位閱讀記錄：','Verified reading records: ')+summary.importedPositions);}
    if(summary.preservedNewerPositions>0){lines.push(this.v3('保留本机较新记录：','保留本機較新記錄：','Newer local records kept: ')+summary.preservedNewerPositions);}
    if(summary.skippedPositions>0){lines.push(this.v3('未定位阅读记录：','未定位閱讀記錄：','Unverified reading records: ')+summary.skippedPositions+this.v3('（请保留原数据库）','（請保留原資料庫）',' (keep the original database)'));}
    if(summary.positionRecords===0){lines.push(this.v3('原数据库无阅读记录。','原資料庫無閱讀記錄。','No reading records in source database.'));}
    if(summary.importedDurations>0){lines.push(this.v3('可迁移阅读时长：','可遷移閱讀時長：','Verified reading durations: ')+summary.importedDurations);}
    else if(summary.positionRecords>0){lines.push(this.v3('未迁移阅读时长，保留本机。','未遷移閱讀時長，保留本機。','Local reading durations are kept.'));}
    if(summary.preservedExistingAnnotations>0){lines.push(this.v3('保留已有标注：','保留已有標註：','Existing annotations kept: ')+summary.preservedExistingAnnotations);}
    return lines.join(' · ');
  }
  private async importCompositeV3():Promise<void> {
    if(this.busy){return;}this.busy=true;this.status='';this.statusError=false;this.operationStage='';const generation=++this.generation;
    const active=():boolean=>generation===this.generation&&this.pageShown;
    let converted: boolean = false;
    let stage: string = 'reading';
    let progressSummary: DuokanProgressSummary | undefined;
    let duokan: boolean = false; let selectedFile: boolean = false;
    try{
      await AppServices.whenReady(); if(!active()){return;}
      const block=await ReadingDataCompositeOperationsV3.restoreBlockReason();if(!active()){return;}
      if(block!=='ready'){this.statusError=true;this.status=compositeRestoreBlockText(block,this.uiLanguage);return;}
      const options=new picker.DocumentSelectOptions();options.maxSelectNumber=1;options.fileSuffixFilters=[this.v3('阅读数据|.json,.db','閱讀資料|.json,.db','Reading data|.json,.db'),this.v3('所有文件|.*','所有檔案|.*','All files|.*')];
      const uris=await new picker.DocumentViewPicker(this.context()).select(options);
      if(!uris.length||generation!==this.generation){return;}
      // The system picker can resolve before the native destination is shown again.
      // Only wait for this operation's still-mounted page; never revive a disposed generation.
      for(let checks=0;!this.pageShown&&generation===this.generation&&checks<50;checks++){
        await new Promise<void>((resolve:()=>void):void=>{setTimeout(()=>resolve(),100);});
      }
      if(!active()){return;}
      selectedFile=true;
      this.operationStage=this.v3('正在读取备份…','正在讀取備份…','Reading backup…');
      const kind=await LocalReadingDataFileV4.detectFileKind(uris[0]);if(!active()){return;}
      if(kind==='invalid'){throw new Error('Unsupported backup format');}
      duokan=kind==='sqlite';
      let decoded: LocalReadingDataDecodedV4;
      if(duokan){
        this.duokanConverting=true;
        const books=await Library.shelfSearchBooks(false);if(!active()){return;}
        const baseline = new DuokanImportBaseline();
        baseline.reading=await ReadingDataArchiveStore.snapshotBooks();if(!active()){return;}
        baseline.unresolved=await UnresolvedAnnotationStore.snapshot();if(!active()){return;}
        const raw=await convertDuokanDatabase(this.context(),uris[0],books,active,(summary: DuokanProgressSummary): void => { if(active()){progressSummary=summary;} },baseline);if(!active()){return;}
        decoded=decodeLocalReadingDataV4(raw);converted=true;this.duokanConverting=false;
      }else{decoded=await LocalReadingDataFileV4.readFile(uris[0]);converted=true;}
      this.operationStage=this.v3('正在验证数据…','正在驗證資料…','Validating data…');
      stage='unresolved';
      const sidecar=decoded.unresolved ? await UnresolvedAnnotationStore.previewLocal(decoded.unresolved,active) : undefined;
      const unresolvedAdded=sidecar ? sidecar.added+sidecar.updated : 0;
      const unresolvedConflicts=sidecar?.conflicts||0;
      if(!active()){return;}
      stage='selection'; const selection=await this.chooseV3(decoded.archive,active);
      if(!active()){return;}
      stage='preview'; const preview=await ReadingDataCompositeOperationsV3.preview(decoded.archive,selection,active,true);
      if(!active()){return;}
      this.operationStage='';
      const answer=await this.getUIContext().getPromptAction().showDialog({ backgroundColor: nativeDialogBackground(), backgroundBlurStyle: nativeDialogBlur(),
        title:this.v3('确认合并阅读数据？','確認合併閱讀資料？','Confirm reading data merge?'),
        message:[compositeV3PreviewText(preview,this.uiLanguage,unresolvedAdded>0||unresolvedConflicts>0),progressSummary?this.duokanProgressText(progressSummary):''].filter((line:string):boolean=>!!line).join('\n')+
          (unresolvedConflicts>0?'\n'+this.v3('标注冲突，保留本机记录及原备份：','標註衝突，保留本機記錄及原備份：','Annotation conflicts: local records and source backup kept: ')+unresolvedConflicts:''),
        buttons:[{text:this.v3('取消','取消','Cancel'),color:$r('app.color.app_dialog_cancel')},{text:this.v3('确认合并','確認合併','Confirm merge'),color:$r('app.color.app_dialog_positive')}]
      });
      if(answer.index!==1||!active()){return;}
      this.operationStage=this.v3('正在复核并合并…','正在複核並合併…','Rechecking and merging…');
      stage='restore'; const result=await ReadingDataCompositeOperationsV3.restoreLocal(decoded.archive,selection,active,true,decoded.unresolved);
      this.statusError=!result.complete;this.status=compositeV3ResultText(result,this.uiLanguage);
      if(result.unresolvedFailed){this.status+='\n'+this.v3('未定位标注未保存，请重试。','未定位標註未保存，請重試。','Unresolved annotations not saved; retry safely.');}
      if(result.unresolvedConflicts>0){this.status+='\n'+this.v3('标注冲突，已保留本机记录及原备份：','標註衝突，已保留本機記錄及原備份：','Annotation conflicts kept locally and in source backup: ')+result.unresolvedConflicts;}
    }catch(e){if(active()){this.statusError=true;this.status=!selectedFile?this.v3('暂时无法读取本机数据，请重试。','暫時無法讀取本機資料，請重試。','Local data is temporarily unavailable. Retry.'):!converted?(duokan?this.v3('多看数据转换未完成，请检查 Bookshelf.db 文件。','多看資料轉換未完成，請檢查 Bookshelf.db 檔案。','Duokan conversion unfinished. Check the Bookshelf.db file.'):this.v3('无法识别备份文件，请选择有效的 JSON 或 Bookshelf.db。','無法識別備份檔案，請選擇有效的 JSON 或 Bookshelf.db。','Unrecognized backup. Select a valid JSON or Bookshelf.db.')):(stage==='unresolved'?this.v3('未定位历史标注预检未完成，请重试。','未定位歷史標註預檢未完成，請重試。','Unresolved annotation check unfinished. Retry.'):stage==='selection'?this.v3('合并选项未完成，请重试。','合併選項未完成，請重試。','Merge selection unfinished. Retry.'):stage==='preview'?compositeV3PreviewFailureText((e as Error).message,this.uiLanguage):this.v3('实际合并未完成，请检查同步状态或冲突。','實際合併未完成，請檢查同步狀態或衝突。','Merge unfinished. Check sync or conflicts.'));}}
    finally{if(generation===this.generation){this.busy=false;this.duokanConverting=false;this.operationStage='';}}
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      Column() {
        PageHeader({ title: appUiText('数据与存储', this.uiLanguage), onBack: (): void => this.back() })
        Scroll() {
          Column({ space: 12 }) {
            Column({ space: 8 }) {
              Text(this.v3('完整阅读与听书数据','完整閱讀與聽書資料','Complete reading and listening data')).fontSize(18).fontWeight(FontWeight.Medium).fontColor(this.tv().text).width('100%')
              Text(this.v3('书架、阅读/听书、书签笔记、规则和偏好。\n不含原书、路径、凭据；备份文件未加密。','書架、閱讀/聽書、書籤筆記、規則和偏好。\n不含原書、路徑、憑證；備份檔案未加密。','Shelf, reading/listening, bookmarks, notes, rules and preferences.\nNo original books, paths or credentials. Backups are unencrypted.')).fontSize(14).fontColor(this.tv().muted).lineHeight(22).width('100%')
              Text(this.v3('默认备份位置：','預設備份位置：','Default backup location: ')+backupDefaultLocationLabel(this.uiLanguage)).id('localBackupDirectoryLabel').fontSize(13).fontColor(this.tv().muted).maxLines(2).textOverflow({overflow:TextOverflow.Ellipsis}).width('100%')
              Button(this.v3('导出完整数据','匯出完整資料','Export complete data')).id('readingCompositeV3Export').fontSize(15).width('100%').height(48).backgroundColor(this.tv().primary).fontColor(this.tv().onPrimary).enabled(!this.busy).onClick(()=>this.exportCompositeV3())
              Button(this.v3('导入并预览合并','匯入並預覽合併','Import and preview merge')).id('readingCompositeV3Import').fontSize(15).width('100%').height(48).backgroundColor(Color.Transparent).fontColor(this.tv().text).enabled(!this.busy).onClick(()=>this.importCompositeV3())
              Row({ space: 8 }) {
                Text(this.v3('多看阅读数据迁移指南','多看閱讀資料遷移指南','Duokan data migration guide')).fontSize(14).fontColor(this.tv().muted).layoutWeight(1)
                AppIcon({ name: this.migrationGuideExpanded ? 'chevron-down' : 'chevron-right', iconSize: 16, tone: 'muted', themeKey: this.themeKey })
              }.id('duokanMigrationGuideToggle').width('100%').constraintSize({ minHeight: 44 }).alignItems(VerticalAlign.Center)
                .accessibilityText(this.v3('多看阅读数据迁移指南','多看閱讀資料遷移指南','Duokan data migration guide'))
                .onClick(() => { this.migrationGuideExpanded = !this.migrationGuideExpanded; })
              if (this.migrationGuideExpanded) {
                Text(duokanMigrationGuide(this.uiLanguage)).id('duokanMigrationGuideText').fontSize(13).fontColor(this.tv().muted).lineHeight(20).width('100%')
              }
            }.padding(16).width('100%').backgroundColor(this.tv().surface).borderRadius(14)
            if (this.busy) { Row({ space: 8 }) { LoadingProgress().width(24).height(24).color(this.tv().accent); Text(this.duokanConverting?this.v3('正在转换多看数据…','正在轉換多看資料…','Converting Duokan data…'):(this.operationStage||this.v3('处理中…','處理中…','Processing…'))).fontSize(14).fontColor(this.tv().muted) }.width('100%').justifyContent(FlexAlign.Center) }
            if (this.status) { Text(this.status).id('readingBackupStatus').fontSize(14).fontColor(this.statusError ? this.tv().dangerText : this.tv().text).lineHeight(22).padding(12).width('100%').backgroundColor(this.statusError ? this.tv().dangerSoft : this.tv().surface).borderRadius(12) }
          }.width('100%').padding({ left: 16, right: 16, bottom: 20 })
        }.layoutWeight(1).width('100%').align(Alignment.TopStart).scrollBar(BarState.Off)
      }.width('100%').height('100%').backgroundColor(this.tv().bg).padding({ top: (WindowStyle.fullWindowLayout() ? this.getUIContext().px2vp(WindowStyle.cachedStatusTopInset()) : 0), bottom: Math.max(0, this.navigationInset) })
    }.width('100%').height(WindowStyle.fullWindowLayout() ? '100%' : (this.navigationInset >= 0 ? LayoutPolicy.matchParent : '100%')).backgroundColor(this.tv().bg)
      .ignoreLayoutSafeArea(!WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaType.SYSTEM] : [], !WindowStyle.fullWindowLayout() && this.navigationInset >= 0 ? [LayoutSafeAreaEdge.BOTTOM] : [])
      .background(this.tv().bg, { ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM] })
  }
}

// Compatibility Router entry; native NavDestination mounts the same body.
@Entry
@Component
struct DataStorage {
  @State visible: boolean = false;
  private gate: ReplacementRulesBackGate = new ReplacementRulesBackGate();
  onPageShow(): void { this.visible = true; }
  onPageHide(): void { this.visible = false; }
  onBackPress(): boolean { return this.gate.handle(); }
  private requestBack(): void { if (!this.gate.handle()) { this.getUIContext().getRouter().back(); } }
  build() {
    Stack() { DataStorageContent({ active: this.visible, backGate: this.gate, onExit: (): void => this.requestBack() }) }.width('100%').height('100%')
  }
}

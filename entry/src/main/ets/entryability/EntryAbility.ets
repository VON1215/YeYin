import { AbilityConstant, Configuration, UIAbility, Want } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { window } from '@kit.ArkUI';
import { Speech } from '../service/Speech';
import { AppAppearance } from '../service/AppAppearance';
import { AppServices } from '../service/AppServices';
import { HuaweiAccount } from '../service/HuaweiAccount';
import { GeneratedServiceGate } from '../service/GeneratedServiceGate';
import { WindowStyle } from '../service/WindowStyle';

const DOMAIN = 0x0000;

export default class EntryAbility extends UIAbility {
  private stageGeneration: number = 0;
  private avatarForegroundEpoch: number = 0;
  private avatarWarmScheduled: boolean = false;
  private warmAccountDisplay(): void {
    const epoch = this.avatarForegroundEpoch;
    AppServices.whenReady().then((): void => {
      if (epoch !== this.avatarForegroundEpoch || this.avatarWarmScheduled ||
          !AppStorage.get<boolean>('readingAppActive')) { return; }
      this.avatarWarmScheduled = true;
      HuaweiAccount.refreshInForeground(this.context).catch(() => {});
    }).catch(() => {});
  }
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    AppServices.setForeground(false);
    AppStorage.setOrCreate('readingAppActive', false);
    if (want.uri) { AppStorage.setOrCreate('incomingBookUri', want.uri); }
    hilog.info(DOMAIN, 'testTag', '%{public}s', 'Ability onCreate');
  }

  onDestroy(): void {
    this.stageGeneration++; this.avatarForegroundEpoch++;
    GeneratedServiceGate.revoke();
    AppServices.dispose();
    HuaweiAccount.suspend();
    hilog.info(DOMAIN, 'testTag', '%{public}s', 'Ability onDestroy');
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    // Main window is created, set main page for this ability
    hilog.info(DOMAIN, 'testTag', '%{public}s', 'Ability onWindowStageCreate');

    // Only the tiny appearance preference is loaded before the initial view;
    // do not wait for the reading library, books, fonts or network.
    const generation = ++this.stageGeneration;
    AppServices.clearShelf();
    // Bind the actual main window before any page shows. A native dialog or
    // external authorization/picker must not become the palette target.
    try { WindowStyle.bindMainWindow(windowStage.getMainWindowSync()); } catch (_) {}
    // The local store has no window/appearance dependency. Begin its async
    // initialization now, retaining AppServices' owner/context generation gate.
    // Page content still waits for actual native palette and safe areas.
    AppServices.prepare(this.context);
    AppAppearance.init(this.context).then(async (): Promise<void> => {
      if (generation !== this.stageGeneration) { return; }
      try { await WindowStyle.prepareFullWindowLayout(windowStage.getMainWindowSync()); } catch (_) {}
      if (generation !== this.stageGeneration) { return; }
      windowStage.loadContent('pages/Index', (err) => {
        if (generation !== this.stageGeneration) { return; }
        if (err.code) {
          hilog.error(DOMAIN, 'testTag', 'Failed to load the content. Cause: %{public}s', JSON.stringify(err));
          return;
        }
        if (!AppAppearance.windowReady(this.context)) {
          try { windowStage.getMainWindowSync().getUIContext().getPromptAction().showToast({ message: '外观暂未生效，已临时跟随系统，下次启动重试。' }); } catch (_) {}
        }
        this.warmAccountDisplay();
        hilog.info(DOMAIN, 'testTag', 'Succeeded in loading the content.');
      });
    });
  }

  onMemoryLevel(level:AbilityConstant.MemoryLevel):void{
    if(level!==AbilityConstant.MemoryLevel.MEMORY_LEVEL_MODERATE){
      const revision=AppStorage.get<number>('readingCoverTrimRevision')||0;
      AppStorage.setOrCreate('readingCoverTrimRevision',revision+1);
    }
  }

  onConfigurationUpdate(newConfig: Configuration): void {
    AppAppearance.configurationChanged(newConfig);
  }

  onWindowStageDestroy(): void {
    this.stageGeneration++;
    AppServices.clearShelf();
    WindowStyle.unbindMainWindow();
    AppAppearance.dispose();
    // Main window is destroyed, release UI related resources
    hilog.info(DOMAIN, 'testTag', '%{public}s', 'Ability onWindowStageDestroy');
  }

  onForeground(): void {
    // Ability has brought to foreground
    hilog.info(DOMAIN, 'testTag', '%{public}s', 'Ability onForeground');
    AppServices.setForeground(true);
    AppStorage.setOrCreate('readingAppActive', true);
    AppAppearance.refresh(this.context, true);
    WindowStyle.reconcileForeground();
    Speech.resumeAfterForeground().catch(() => {});
    this.warmAccountDisplay();
  }

  onNewWant(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    if (want.uri) { AppStorage.setOrCreate('incomingBookUri', want.uri); }
  }

  onBackground(): void {
    // Ability has back to background
    hilog.info(DOMAIN, 'testTag', '%{public}s', 'Ability onBackground');
    this.avatarForegroundEpoch++; this.avatarWarmScheduled = false;
    AppServices.setForeground(false);
    HuaweiAccount.suspend();
    AppStorage.setOrCreate('readingAppActive', false);
  }
}

import { bundleManager } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { Library } from './Library';
import { ProgressAutoProvider, HUAWEI_AUTO_PROGRESS_CONSENT_KEY, HUAWEI_AUTO_READING_DATA_CONSENT_KEY, HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY, HUAWEI_ACCOUNT_READING_CONSENT_KEY } from './ProgressAutoProvider';
import { HuaweiAccount } from './HuaweiAccount';
import { HuaweiCloudProgressStore } from './HuaweiCloudProgressStore';
import { ReadingProgressSyncStore } from './ReadingProgressSyncStore';

export class HuaweiCloudProgressStatus {
  available: boolean = false;
  enabled: boolean = false;
  running: boolean = false;
  message: string = '';
}
/** Application opt-in is independent of the platform's cloud-space switch.
 * Only a shelf entry may start the isolated exchange; no timer polling. */
export class HuaweiCloudProgress {
  private static readonly consentKey: string = HUAWEI_AUTO_PROGRESS_CONSENT_KEY;
  private static readonly writerKey: string = 'huaweiCloudProgressWriterV1';
  private static readonly minimumIntervalMs: number = 15000;
  private static visible: boolean = false;
  private static generation: number = 0;
  private static toggleGeneration: number = 0;
  private static changing: boolean = false;
  private static blocked: boolean = false;
  private static disableSaveFailed: boolean = false;
  private static lastAttempt: number = 0;
  private static lastMessage: string = '';
  private static running: Promise<void> | undefined;
  private static nativeRunning: boolean = false;
  private static callback: (() => void) | undefined;
  private static timer: number = -1;
  private static retryEntry: boolean = false;
  private static queue: Promise<void> = Promise.resolve();
  static inFlight(): boolean { return HuaweiCloudProgress.nativeRunning || HuaweiCloudProgress.changing; }
  private static async developmentBuild(): Promise<boolean> {
    try {
      const info = await bundleManager.getBundleInfoForSelf(bundleManager.BundleFlag.GET_BUNDLE_INFO_WITH_APPLICATION);
      // Official cloud environment selection is signing provision type, not
      // merely build mode. Production remains disabled until verified deployment.
      return info.appInfo.appProvisionType === 'debug' && info.appInfo.cloudStructuredDataSyncEnabled === true;
    } catch (_) { return false; }
  }
  private static signedIn(): boolean { return HuaweiAccount.status().phase === 'authorized'; }
  private static async newerScopeConfigured():Promise<boolean> {
    return ProgressAutoProvider.accountReadingInFlight() || !!(await Library.readSettingsPreference(HUAWEI_ACCOUNT_READING_CONSENT_KEY,'')) ||
      !!(await Library.readSettingsPreference(HUAWEI_AUTO_READING_DATA_CONSENT_KEY,'')) ||
      !!(await Library.readSettingsPreference(HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY,''));
  }
  static async status(): Promise<HuaweiCloudProgressStatus> {
    const result = new HuaweiCloudProgressStatus();
    const saved = await Library.readSettingsPreference(HuaweiCloudProgress.consentKey, '');
    const webDav = await ProgressAutoProvider.webDavConfigured();
    const newerScope = await HuaweiCloudProgress.newerScopeConfigured();
    const supported = HuaweiCloudProgressStore.supported() && await HuaweiCloudProgress.developmentBuild();
    result.available = supported && HuaweiCloudProgress.signedIn() && !webDav && !newerScope;
    result.enabled = saved === 'enabled' && (!HuaweiCloudProgress.blocked || HuaweiCloudProgress.disableSaveFailed);
    result.running = result.available && result.enabled && !HuaweiCloudProgress.blocked && !!HuaweiCloudProgress.running;
    if (HuaweiCloudProgress.disableSaveFailed) { result.message = '已暂停，关闭设置未保存。请重试。'; }
    else if (!supported) { result.message = '华为云同步暂未开放，待联调。'; }
    else if (!HuaweiCloudProgress.signedIn()) { result.message = '请先登录华为账号。'; }
    else if (webDav) { result.message = '请先关闭 WebDAV 自动同步。'; }
    else if (newerScope) { result.message = '已有新版华为同步授权，请先关闭。'; }
    else if (!result.enabled) { result.message = '已关闭。'; }
    else { result.message = result.running ? '正在同步阅读进度…' : HuaweiCloudProgress.lastMessage || '已开启；请在系统云空间启用此应用同步。'; }
    return result;
  }
  static async setEnabled(enabled: boolean): Promise<HuaweiCloudProgressStatus> {
    const toggle = ++HuaweiCloudProgress.toggleGeneration;
    const accountGeneration = HuaweiAccount.sessionGeneration();
    HuaweiCloudProgress.generation++; HuaweiCloudProgress.changing = true; HuaweiCloudProgress.blocked = true;
    HuaweiCloudProgress.disableSaveFailed = false; HuaweiCloudProgress.lastMessage = '';
    HuaweiCloudProgress.cancelTimer(); HuaweiCloudProgress.retryEntry = false;
    HuaweiCloudProgressStore.cancel().catch(() => {});
    const task = HuaweiCloudProgress.queue.then(async (): Promise<void> => {
      if (toggle !== HuaweiCloudProgress.toggleGeneration) { return; }
      if (enabled) {
        await ProgressAutoProvider.exclusive(async (): Promise<void> => {
          const state = await HuaweiCloudProgress.status();
          if (!state.available || toggle !== HuaweiCloudProgress.toggleGeneration || accountGeneration !== HuaweiAccount.sessionGeneration()) { throw new Error('Huawei cloud unavailable'); }
          await Library.saveSettingsPreference(HuaweiCloudProgress.consentKey, 'enabled');
          if (accountGeneration !== HuaweiAccount.sessionGeneration() || !HuaweiCloudProgress.signedIn()) {
            await Library.saveSettingsPreference(HuaweiCloudProgress.consentKey, '');
            throw new Error('Huawei account changed');
          }
        });
      } else { await Library.saveSettingsPreference(HuaweiCloudProgress.consentKey, ''); }
      if (toggle === HuaweiCloudProgress.toggleGeneration && enabled) { HuaweiCloudProgress.blocked = false; }
    });
    HuaweiCloudProgress.queue = task.catch(() => {});
    try { await task; }
    catch (_) {
      if (!enabled && toggle === HuaweiCloudProgress.toggleGeneration) { HuaweiCloudProgress.disableSaveFailed = true; }
      throw new Error(enabled ? '无法开启华为云同步，请检查账号和云空间设置。' : '自动同步已暂停，关闭设置未能保存，请重试。');
    } finally { if (toggle === HuaweiCloudProgress.toggleGeneration) { HuaweiCloudProgress.changing = false; } }
    return HuaweiCloudProgress.status();
  }
  static setShelfVisible(visible: boolean, onApplied?: () => void): void {
    if (visible && onApplied) { HuaweiCloudProgress.callback = onApplied; }
    if (visible === HuaweiCloudProgress.visible) { return; }
    HuaweiCloudProgress.visible = visible; HuaweiCloudProgress.generation++;
    HuaweiCloudProgress.cancelTimer(); HuaweiCloudProgress.retryEntry = false;
    if (!visible) {
      HuaweiCloudProgress.callback = undefined;
      HuaweiCloudProgressStore.cancel().catch(() => {});
      return;
    }
    if (HuaweiCloudProgress.running) { HuaweiCloudProgress.retryEntry = true; }
    else { HuaweiCloudProgress.schedule(); }
  }
  private static cancelTimer(): void { if (HuaweiCloudProgress.timer >= 0) { clearTimeout(HuaweiCloudProgress.timer); HuaweiCloudProgress.timer = -1; } }
  private static schedule(): void {
    if (!HuaweiCloudProgress.visible || HuaweiCloudProgress.timer >= 0 || HuaweiCloudProgress.changing || HuaweiCloudProgress.blocked) { return; }
    const generation = HuaweiCloudProgress.generation;
    const wait = Math.max(250, HuaweiCloudProgress.minimumIntervalMs - (Date.now() - HuaweiCloudProgress.lastAttempt));
    HuaweiCloudProgress.timer = setTimeout((): void => {
      HuaweiCloudProgress.timer = -1;
      if (generation === HuaweiCloudProgress.generation) { HuaweiCloudProgress.requestSync().catch(() => {}); }
    }, wait);
  }
  static requestSync(): Promise<void> {
    if (!HuaweiCloudProgress.visible || HuaweiCloudProgress.blocked || HuaweiCloudProgress.changing) { return Promise.resolve(); }
    if (HuaweiCloudProgress.running) { return HuaweiCloudProgress.running; }
    if (Date.now() - HuaweiCloudProgress.lastAttempt < HuaweiCloudProgress.minimumIntervalMs) { return Promise.resolve(); }
    HuaweiCloudProgress.cancelTimer();
    const generation = HuaweiCloudProgress.generation;
    const task = HuaweiCloudProgress.run(generation);
    HuaweiCloudProgress.running = task;
    task.finally((): void => {
      if (HuaweiCloudProgress.running !== task) { return; }
      HuaweiCloudProgress.running = undefined;
      if (HuaweiCloudProgress.retryEntry && HuaweiCloudProgress.visible) {
        HuaweiCloudProgress.retryEntry = false; HuaweiCloudProgress.schedule();
      }
    }).catch(() => {});
    return task;
  }
  private static async writer(): Promise<string> {
    let writer = await Library.readSettingsPreference(HuaweiCloudProgress.writerKey, '');
    if (!/^[a-f0-9-]{36}$/.test(writer)) {
      writer = util.generateRandomUUID();
      await Library.saveSettingsPreference(HuaweiCloudProgress.writerKey, writer);
    }
    return writer;
  }
  private static async run(generation: number): Promise<void> {
    const shelfGuard = (): boolean => generation === HuaweiCloudProgress.generation && HuaweiCloudProgress.visible &&
      !HuaweiCloudProgress.blocked && !HuaweiCloudProgress.changing;
    let accountGeneration = -1;
    const guard = (): boolean => shelfGuard() && accountGeneration === HuaweiAccount.sessionGeneration() && HuaweiCloudProgress.signedIn();
    try {
      // Ordinary app launches do not contact Account Kit. Only a previously
      // explicitly enabled cloud operation may request silent recovery here.
      if (!HuaweiCloudProgress.signedIn()) {
        if (!shelfGuard() || !HuaweiCloudProgressStore.supported() || !await HuaweiCloudProgress.developmentBuild() ||
            await ProgressAutoProvider.webDavConfigured() || await HuaweiCloudProgress.newerScopeConfigured() ||
            await Library.readSettingsPreference(HuaweiCloudProgress.consentKey, '') !== 'enabled' || !shelfGuard()) { return; }
        await HuaweiAccount.restore(Library.context);
      }
      accountGeneration = HuaweiAccount.sessionGeneration();
      const state = await HuaweiCloudProgress.status();
      if (!guard() || !state.available || !state.enabled) { return; }
      const writer = await HuaweiCloudProgress.writer();
      const current = await HuaweiCloudProgress.status();
      if (!guard() || !current.available || !current.enabled) { return; }
      HuaweiCloudProgress.lastAttempt = Date.now();
      HuaweiCloudProgress.nativeRunning = true;
      const exchange = await HuaweiCloudProgressStore.exchange(Library.context, writer, () => ReadingProgressSyncStore.snapshot(), guard);
      const after = await HuaweiCloudProgress.status();
      if (!guard() || !after.available || !after.enabled) { return; }
      const changed = await ReadingProgressSyncStore.restore(exchange.merged, guard);
      if (guard()) {
        HuaweiCloudProgress.lastMessage = '阅读进度已同步。';
        if (changed > 0) { HuaweiCloudProgress.callback?.(); }
      }
    } catch (_) {
      if (guard()) { HuaweiCloudProgress.lastMessage = '同步未完成，检查云空间开关、网络及容量。返回书架重试。'; }
    } finally { HuaweiCloudProgress.nativeRunning = false; }
  }
}

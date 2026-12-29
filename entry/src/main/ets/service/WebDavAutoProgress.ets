import { Library } from './Library';
import { ProgressAutoProvider, WEBDAV_AUTO_READING_DATA_CONSENT_KEY, WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY, WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY } from './ProgressAutoProvider';
import { WebDavSync } from './WebDavSync';
import { ReadingProgressSyncStore } from './ReadingProgressSyncStore';
import { ProgressSyncArchive, mergeProgressSync } from '../model/ProgressSync';

export class WebDavAutoProgressStatus {
  enabled: boolean = false;
  running: boolean = false;
  message: string = '';
  destination: string = '';
  configurationKey: string = '';
  blockedByHuawei: boolean = false;
  blockedByFullData: boolean = false;
}

/** Explicitly opted-in progress-only synchronization. The consent record is an
 * opaque version of the saved WebDAV credentials, never a username/password.
 * No scheduled background service or periodic poll; only a visible shelf entry. */
export class WebDavAutoProgress {
  private static readonly prefKey: string = 'webDavAutoProgressConsentV1';
  private static readonly debounceMs: number = 250;
  private static readonly minimumIntervalMs: number = 15000;
  private static visible: boolean = false;
  private static generation: number = 0;
  private static toggleGeneration: number = 0;
  private static changing: boolean = false;
  // A failed disable must not continue operating in this process even if a
  // preference rollback leaves the previous persisted grant intact.
  private static blocked: boolean = false;
  private static disableSaveFailed: boolean = false;
  private static callback: (() => void) | undefined;
  private static timer: number = -1;
  private static lastAttempt: number = 0;
  private static running: Promise<void> | undefined;
  private static retryEntry: boolean = false;
  private static activeKey: string = '';
  private static lastMessage: string = '';
  private static toggleQueue: Promise<void> = Promise.resolve();

  static async status(): Promise<WebDavAutoProgressStatus> {
    const result = new WebDavAutoProgressStatus();
    const configuration = await WebDavSync.progressConfiguration();
    const saved = await Library.readSettingsPreference(WebDavAutoProgress.prefKey, '');
    result.blockedByHuawei = await ProgressAutoProvider.huaweiConfigured();
    result.blockedByFullData = !!(await Library.readSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, '')) || !!(await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY, '')) || !!(await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY, ''));
    result.destination = configuration.destination; result.configurationKey = configuration.key;
    result.enabled = !result.blockedByHuawei && !result.blockedByFullData && (!WebDavAutoProgress.blocked || WebDavAutoProgress.disableSaveFailed) && !WebDavAutoProgress.changing && !!configuration.key &&
      !!configuration.destination && saved === configuration.key;
    result.running = result.enabled && !WebDavAutoProgress.blocked && !!WebDavAutoProgress.running && WebDavAutoProgress.activeKey === configuration.key;
    if (result.blockedByFullData) { result.message = '完整阅读数据自动同步已开启，请先关闭后切换。'; return result; }
    result.message = result.blockedByHuawei ? '华为阅读进度自动同步已开启，请先关闭后切换。' : WebDavAutoProgress.disableSaveFailed ? '自动同步已暂停，关闭设置未能保存，请重试' :
      (result.enabled ? (result.running ? '正在自动同步阅读进度…' : WebDavAutoProgress.lastMessage || '已开启自动同步阅读进度') : '自动同步阅读进度已关闭');
    return result;
  }

  static async enabled(): Promise<boolean> { return (await WebDavAutoProgress.status()).enabled; }
  static async destination(): Promise<string> { return (await WebDavSync.progressConfiguration()).destination; }

  static async setEnabled(enabled: boolean, expectedDestination: string = '', expectedConfigurationKey: string = ''): Promise<WebDavAutoProgressStatus> {
    const generation = ++WebDavAutoProgress.toggleGeneration;
    WebDavAutoProgress.generation++; WebDavAutoProgress.changing = true;
    WebDavAutoProgress.blocked = true; WebDavAutoProgress.cancelTimer();
    WebDavAutoProgress.retryEntry = false; WebDavAutoProgress.lastMessage = ''; WebDavAutoProgress.disableSaveFailed = false;
    const task = WebDavAutoProgress.toggleQueue.then(async (): Promise<void> => {
      if (generation !== WebDavAutoProgress.toggleGeneration) { return; }
      if (!enabled) {
        await Library.saveSettingsPreference(WebDavAutoProgress.prefKey, ''); return;
      }
      await ProgressAutoProvider.exclusive(async (): Promise<void> => {
        if (await ProgressAutoProvider.huaweiConfigured()) { throw new Error('请先关闭华为阅读进度自动同步'); }
      if (await Library.readSettingsPreference(WEBDAV_AUTO_READING_DATA_CONSENT_KEY, '') || await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY, '') || await Library.readSettingsPreference(WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY, '')) { throw new Error('请先关闭完整阅读数据自动同步'); }
      // The caller must confirm the exact current target and credential revision.
      const configuration = await WebDavSync.progressConfiguration();
      if (generation !== WebDavAutoProgress.toggleGeneration) { return; }
      if (!configuration.key || !configuration.destination || configuration.key !== expectedConfigurationKey ||
          configuration.destination !== expectedDestination) { throw new Error('WebDAV 配置已改变，请重新确认同步地址'); }
      await Library.saveSettingsPreference(WebDavAutoProgress.prefKey, configuration.key);
      if (generation !== WebDavAutoProgress.toggleGeneration) { return; }
      const current = await WebDavSync.progressConfiguration();
      if (generation !== WebDavAutoProgress.toggleGeneration) { return; }
      if (current.key !== configuration.key || current.destination !== configuration.destination) {
        await Library.saveSettingsPreference(WebDavAutoProgress.prefKey, '');
        throw new Error('WebDAV 配置已改变，请重新确认同步地址');
      }
      WebDavAutoProgress.blocked = false;
      });
    });
    WebDavAutoProgress.toggleQueue = task.catch(() => {});
    try { await task; }
    catch (error) {
      if (!enabled && generation === WebDavAutoProgress.toggleGeneration) { WebDavAutoProgress.disableSaveFailed = true; }
      throw new Error(enabled ? '无法开启自动同步，请核对并重新确认同步地址' : '自动同步已暂停，关闭设置未能保存，请重试');
    }
    finally {
      if (generation === WebDavAutoProgress.toggleGeneration) { WebDavAutoProgress.changing = false; }
    }
    return WebDavAutoProgress.status();
  }

  static setShelfVisible(visible: boolean, onApplied?: () => void): void {
    if (visible && onApplied) { WebDavAutoProgress.callback = onApplied; }
    if (visible === WebDavAutoProgress.visible) { return; }
    WebDavAutoProgress.visible = visible; WebDavAutoProgress.generation++;
    WebDavAutoProgress.cancelTimer(); WebDavAutoProgress.retryEntry = false;
    if (!visible) { WebDavAutoProgress.callback = undefined; return; }
    if (WebDavAutoProgress.running) { WebDavAutoProgress.retryEntry = true; }
    else { WebDavAutoProgress.schedule(); }
  }

  private static cancelTimer(): void {
    if (WebDavAutoProgress.timer >= 0) { clearTimeout(WebDavAutoProgress.timer); WebDavAutoProgress.timer = -1; }
  }

  private static schedule(): void {
    if (!WebDavAutoProgress.visible || WebDavAutoProgress.timer >= 0 || WebDavAutoProgress.changing) { return; }
    const generation = WebDavAutoProgress.generation;
    const wait = Math.max(WebDavAutoProgress.debounceMs,
      WebDavAutoProgress.minimumIntervalMs - (Date.now() - WebDavAutoProgress.lastAttempt));
    WebDavAutoProgress.timer = setTimeout((): void => {
      WebDavAutoProgress.timer = -1;
      if (generation === WebDavAutoProgress.generation) { WebDavAutoProgress.requestSync().catch(() => {}); }
    }, wait);
  }

  static requestSync(): Promise<void> {
    if (!WebDavAutoProgress.visible || WebDavAutoProgress.blocked || WebDavAutoProgress.changing) { return Promise.resolve(); }
    if (WebDavAutoProgress.running) { return WebDavAutoProgress.running; }
    if (Date.now() - WebDavAutoProgress.lastAttempt < WebDavAutoProgress.minimumIntervalMs) { return Promise.resolve(); }
    WebDavAutoProgress.cancelTimer();
    const generation = WebDavAutoProgress.generation;
    const task = WebDavAutoProgress.run(generation);
    WebDavAutoProgress.running = task;
    task.finally((): void => {
      if (WebDavAutoProgress.running !== task) { return; }
      WebDavAutoProgress.running = undefined; WebDavAutoProgress.activeKey = '';
      if (WebDavAutoProgress.retryEntry && WebDavAutoProgress.visible) {
        WebDavAutoProgress.retryEntry = false; WebDavAutoProgress.schedule();
      }
    }).catch(() => {});
    return task;
  }

  private static async run(generation: number): Promise<void> {
    let token: string = '';
    const visibleGuard = (): boolean => WebDavAutoProgress.visible && !WebDavAutoProgress.blocked &&
      !WebDavAutoProgress.changing && generation === WebDavAutoProgress.generation;
    try {
      const state = await WebDavAutoProgress.status();
      if (!visibleGuard() || !state.enabled) { return; }
      WebDavAutoProgress.activeKey = state.configurationKey;
      const guard = (): boolean => visibleGuard() && WebDavAutoProgress.activeKey === state.configurationKey &&
        WebDavSync.progressConfigurationCurrent(state.configurationKey);
      WebDavAutoProgress.lastAttempt = Date.now();
      const incoming = await WebDavSync.readProgress(state.configurationKey, guard);
      token = incoming.token;
      if (!guard() || incoming.endpoint !== state.destination) { return; }
      const remote = incoming.archive || new ProgressSyncArchive();
      const local = await ReadingProgressSyncStore.snapshot();
      if (!guard()) { return; }
      const merged = mergeProgressSync(local, remote);
      // Do not touch an identical remote resource and do not create an empty one.
      if (JSON.stringify(merged) !== JSON.stringify(remote) || (!incoming.existing && merged.records.length > 0)) {
        await WebDavSync.writeProgress(token, merged, state.configurationKey, guard);
      }
      // Conflict/failure above leaves local data intact. Recheck the exact
      // credential revision and the opt-in record after the network await.
      const current = await WebDavAutoProgress.status();
      if (!guard() || !current.enabled || current.configurationKey !== state.configurationKey || current.destination !== state.destination) { return; }
      let changed: number = 0;
      if (JSON.stringify(merged) !== JSON.stringify(local)) {
        changed = await ReadingProgressSyncStore.restore(merged, guard);
      }
      if (guard()) {
        WebDavAutoProgress.lastMessage = '阅读进度同步完成';
        if (changed > 0) { WebDavAutoProgress.callback?.(); }
      }
    } catch (_) {
      if (visibleGuard()) { WebDavAutoProgress.lastMessage = '自动同步未完成，下次进入书架时重试'; }
    } finally {
      if (token) { WebDavSync.discardProgress(token); }
    }
  }
}

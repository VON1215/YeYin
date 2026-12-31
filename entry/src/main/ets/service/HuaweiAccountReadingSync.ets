import { bundleManager, common } from '@kit.AbilityKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { util } from '@kit.ArkTS';
import { accountReadingContributionKey, accountReadingWriterAddedMs, AccountReadingSyncPlan,
  AccountReadingContribution, planAccountReadingSync, validateAccountReadingContribution } from '../model/AccountReadingSync';
import { HuaweiAccount } from './HuaweiAccount';
import { HuaweiAccountReadingTransport } from './HuaweiAccountReadingTransport';
import { HuaweiCloudProgress, HuaweiCloudProgressStatus } from './HuaweiCloudProgress';
import { Library } from './Library';
import { ProgressAutoProvider, HUAWEI_AUTO_PROGRESS_CONSENT_KEY, HUAWEI_AUTO_READING_DATA_CONSENT_KEY,
  HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY, HUAWEI_ACCOUNT_READING_CONSENT_KEY } from './ProgressAutoProvider';

const ACCOUNT_WRITER_KEY: string = 'huaweiAccountReadingWriterV2';
const ACCOUNT_SCHEMA_METADATA: string = 'yuetingAccountReadingCloud';
const ACCOUNT_SYNC_DELAY_MS: number = 250;
const ACCOUNT_MIN_SYNC_INTERVAL_MS: number = 15000;

/** The expanded scope is separately authorized and uses its own cloud schema. */
export class HuaweiAccountReadingSync {
  private static registeredTask?: Promise<boolean>;
  private static visible: boolean = false;
  private static epoch: number = 0;
  private static changing: boolean = false;
  private static stopped: boolean = false;
  private static timer: number = -1;
  private static callback?: () => void;
  private static running?: Promise<void>;
  private static needsRetry: boolean = false;
  private static lastSyncScope: string = '';
  private static lastSyncAt: number = 0;
  private static lastAttempt: number = 0;
  private static lastFailureScope: string = '';
  private static localEpoch: number = 0;
  private static localTask?: Promise<void>;
  private static localContext?: common.UIAbilityContext;
  private static localGuard?: () => boolean;
  private static shelfPhase: string = '';
  private static shelfPhaseRevision: number = 0;
  private static shelfPhaseTimer: number = -1;

  /** A presentation-only receipt, never a persisted grant or a sync trigger. */
  private static publishShelfPhase(phase: string): void {
    if (HuaweiAccountReadingSync.shelfPhase === phase) { return; }
    const revision = ++HuaweiAccountReadingSync.shelfPhaseRevision;
    if (HuaweiAccountReadingSync.shelfPhaseTimer >= 0) {
      clearTimeout(HuaweiAccountReadingSync.shelfPhaseTimer);
      HuaweiAccountReadingSync.shelfPhaseTimer = -1;
    }
    HuaweiAccountReadingSync.shelfPhase = phase;
    try { AppStorage.setOrCreate('huaweiShelfSyncPhase',phase); } catch (_) {}
    if (phase === 'loaded' || phase === 'complete') {
      HuaweiAccountReadingSync.shelfPhaseTimer = setTimeout((): void => {
        if (revision !== HuaweiAccountReadingSync.shelfPhaseRevision) { return; }
        HuaweiAccountReadingSync.shelfPhaseTimer = -1;
        HuaweiAccountReadingSync.publishShelfPhase('');
      }, 2500);
    }
  }

  private static registered(): Promise<boolean> {
    if (!HuaweiAccountReadingSync.registeredTask) {
      // Share one in-flight native probe. Only a completed capability/manifest
      // decision is cacheable for this installed app; a rejected native query
      // is unknown, not a permanent negative registration result.
      HuaweiAccountReadingSync.registeredTask = HuaweiAccountReadingSync.checkRegistration().catch((): boolean => {
        HuaweiAccountReadingSync.registeredTask = undefined;
        return false;
      });
    }
    return HuaweiAccountReadingSync.registeredTask;
  }

  private static async checkRegistration(): Promise<boolean> {
    if (!HuaweiAccountReadingTransport.supported()) { return false; }
    const flags = bundleManager.BundleFlag.GET_BUNDLE_INFO_WITH_APPLICATION |
      bundleManager.BundleFlag.GET_BUNDLE_INFO_WITH_HAP_MODULE | bundleManager.BundleFlag.GET_BUNDLE_INFO_WITH_METADATA;
    const info = await bundleManager.getBundleInfoForSelf(flags);
    const entry = info.hapModulesInfo.find((item: bundleManager.HapModuleInfo) => item.type === bundleManager.ModuleType.ENTRY);
    const marker = entry?.metadata.find((item: bundleManager.Metadata) => item.name === ACCOUNT_SCHEMA_METADATA)?.value;
    const provision = info.appInfo.appProvisionType;
    return info.appInfo.cloudStructuredDataSyncEnabled === true &&
      ((provision === 'debug' && marker === 'development-v2') || (provision === 'release' && marker === 'production-v2'));
  }

  private static async earlierGrant(): Promise<boolean> {
    return !!(await Library.readSettingsPreference(HUAWEI_AUTO_PROGRESS_CONSENT_KEY, '')) ||
      !!(await Library.readSettingsPreference(HUAWEI_AUTO_READING_DATA_CONSENT_KEY, '')) ||
      !!(await Library.readSettingsPreference(HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY, ''));
  }

  static async offered(): Promise<boolean> {
    return await HuaweiAccountReadingSync.registered() && !(await HuaweiAccountReadingSync.earlierGrant()) && !HuaweiCloudProgress.inFlight();
  }

  static async status(): Promise<HuaweiCloudProgressStatus> {
    const result = new HuaweiCloudProgressStatus();
    const saved = await Library.readSettingsPreference(HUAWEI_ACCOUNT_READING_CONSENT_KEY, '');
    const scope = HuaweiAccount.currentSyncScope();
    const supported = await HuaweiAccountReadingSync.registered();
    const legacy = await HuaweiAccountReadingSync.earlierGrant();
    const conflict = await ProgressAutoProvider.webDavConfigured();
    result.available = supported && !legacy && !HuaweiCloudProgress.inFlight() && !!scope && !conflict && (!saved || saved === scope);
    // Keep stale or legacy grants visible so the user can explicitly turn
    // them off. A saved grant is not a verified current identity.
    result.enabled = !!saved || legacy;
    result.running = !!scope && scope === saved && !!HuaweiAccountReadingSync.running && !HuaweiAccountReadingSync.stopped;
    const last = scope && scope === saved ? Library.accountReadingLastSyncAt(scope) : 0;
    if (legacy) { result.message = '请先关闭原同步授权，再开启账号阅读同步。'; }
    else if (!supported) { result.message = '华为云账号阅读同步待开通。'; }
    else if (!scope) { result.message = '请登录可验证的华为账号。'; }
    else if (saved && saved !== scope) { result.message = '请先关闭其他账号的同步授权。'; }
    else if (conflict) { result.message = '请先关闭 WebDAV 自动同步。'; }
    else if (HuaweiCloudProgress.inFlight()) { result.message = '正在结束原华为同步，请稍后。'; }
    else if (!result.enabled) { result.message = '已关闭。'; }
    else if (HuaweiAccountReadingSync.stopped) { result.message = '同步已暂停，请重试关闭或重新授权。'; }
    else if (result.running) { result.message = '正在同步阅读时长和进度…'; }
    else if (scope === HuaweiAccountReadingSync.lastFailureScope) { result.message = '同步未确认，请检查云空间开关、会员、网络与剩余空间。'; }
    else if (last || scope === HuaweiAccountReadingSync.lastSyncScope) {
      result.message = '最近同步：' + new Date(last || HuaweiAccountReadingSync.lastSyncAt).toLocaleString();
    } else { result.message = '已开启。回到书架时同步阅读时长和进度。'; }
    return result;
  }

  static async setEnabled(enabled: boolean): Promise<HuaweiCloudProgressStatus> {
    if (HuaweiAccountReadingSync.changing) { throw new Error('Account sync preference is updating'); }
    HuaweiAccountReadingSync.changing = true;
    HuaweiAccountReadingSync.publishShelfPhase('');
    HuaweiAccountReadingSync.stopped = true;
    ++HuaweiAccountReadingSync.localEpoch;
    if (!enabled) { Library.clearAccountReadingScope(true); }
    HuaweiAccountReadingSync.invalidate();
    try {
      await ProgressAutoProvider.exclusive(async (): Promise<void> => {
        if (!enabled) {
          Library.clearAccountReadingScope(true);
          await Library.saveSettingsPreference(HUAWEI_ACCOUNT_READING_CONSENT_KEY, '');
          await HuaweiCloudProgress.setEnabled(false);
          for (const legacy of [HUAWEI_AUTO_READING_DATA_CONSENT_KEY, HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY]) {
            await Library.saveSettingsPreference(legacy, '');
          }
          return;
        }
        const scope = HuaweiAccount.currentSyncScope();
        const generation = HuaweiAccount.sessionGeneration();
        const sameAccount = (): boolean => !!scope && generation === HuaweiAccount.sessionGeneration() &&
          HuaweiAccount.currentSyncScope() === scope;
        if (!sameAccount() || !(await HuaweiAccountReadingSync.status()).available || !sameAccount()) {
          throw new Error('Account reading sync unavailable');
        }
        await Library.saveSettingsPreference(HUAWEI_ACCOUNT_READING_CONSENT_KEY, scope);
        try {
          await Library.activateAccountReading(scope, sameAccount);
          if (!sameAccount()) { throw new Error('Account changed'); }
        } catch (_) {
          Library.clearAccountReadingScope(true);
          if (await Library.readSettingsPreference(HUAWEI_ACCOUNT_READING_CONSENT_KEY, '') === scope) {
            await Library.saveSettingsPreference(HUAWEI_ACCOUNT_READING_CONSENT_KEY, '');
          }
          throw new Error('Account reading setup failed');
        }
        HuaweiAccountReadingSync.stopped = false;
      });
    } finally {
      HuaweiAccountReadingSync.changing = false;
      if (enabled && !HuaweiAccountReadingSync.stopped) { HuaweiAccountReadingSync.schedule(); }
    }
    return HuaweiAccountReadingSync.status();
  }

  private static invalidate(): void {
    ++HuaweiAccountReadingSync.epoch;
    // Keep a brief proven completion across the shelf refresh it triggers.
    if (HuaweiAccountReadingSync.shelfPhase === 'syncing') { HuaweiAccountReadingSync.publishShelfPhase(''); }
    HuaweiAccountReadingSync.needsRetry = false;
    if (HuaweiAccountReadingSync.timer >= 0) {
      clearTimeout(HuaweiAccountReadingSync.timer);
      HuaweiAccountReadingSync.timer = -1;
    }
    HuaweiAccountReadingTransport.cancel().catch(() => {});
  }

  static setShelfVisible(visible: boolean, callback?: () => void): void {
    HuaweiAccountReadingSync.callback = visible ? callback : undefined;
    if (visible === HuaweiAccountReadingSync.visible) { return; }
    HuaweiAccountReadingSync.visible = visible;
    if (!visible) { HuaweiAccountReadingSync.invalidate(); return; }
    HuaweiAccountReadingSync.schedule();
  }

  private static schedule(): void {
    if (!HuaweiAccountReadingSync.visible || HuaweiAccountReadingSync.changing || HuaweiAccountReadingSync.stopped ||
        HuaweiAccountReadingSync.timer >= 0) { return; }
    if (HuaweiAccountReadingSync.running) { HuaweiAccountReadingSync.needsRetry = true; return; }
    const epoch = HuaweiAccountReadingSync.epoch;
    const wait = Math.max(ACCOUNT_SYNC_DELAY_MS, ACCOUNT_MIN_SYNC_INTERVAL_MS - (Date.now() - HuaweiAccountReadingSync.lastAttempt));
    HuaweiAccountReadingSync.timer = setTimeout((): void => {
      HuaweiAccountReadingSync.timer = -1;
      if (epoch !== HuaweiAccountReadingSync.epoch) { return; }
      const task = HuaweiAccountReadingSync.run(epoch);
      HuaweiAccountReadingSync.running = task;
      task.finally((): void => {
        HuaweiAccountReadingSync.running = undefined;
        if (HuaweiAccountReadingSync.needsRetry) {
          HuaweiAccountReadingSync.needsRetry = false;
          HuaweiAccountReadingSync.schedule();
        }
      }).catch(() => {});
    }, wait);
  }

  /** Restore only an existing, exact account grant into the local ledger.
   * Foreground lifecycle owns this lease independently of shelf cloud exchange.
   * Never poll native login or assign global history for an ordinary local reader. */
  static restoreLocalScope(context: common.UIAbilityContext, active: () => boolean = () => true): Promise<void> {
    if (!active() || HuaweiAccountReadingSync.changing || HuaweiAccountReadingSync.stopped) { return Promise.resolve(); }
    const pending = HuaweiAccountReadingSync.localTask;
    if (pending) {
      if (HuaweiAccountReadingSync.localContext === context && HuaweiAccountReadingSync.localGuard?.()) { return pending; }
      return pending.catch((): void => {}).then((): Promise<void> =>
        active() ? HuaweiAccountReadingSync.restoreLocalScope(context, active) : Promise.resolve());
    }
    const epoch = HuaweiAccountReadingSync.localEpoch;
    const current = (): boolean => active() && epoch === HuaweiAccountReadingSync.localEpoch &&
      !HuaweiAccountReadingSync.changing && !HuaweiAccountReadingSync.stopped;
    const task = HuaweiAccountReadingSync.restoreLocal(context, current);
    HuaweiAccountReadingSync.localTask = task; HuaweiAccountReadingSync.localContext = context; HuaweiAccountReadingSync.localGuard = current;
    task.finally((): void => {
      if (HuaweiAccountReadingSync.localTask === task) {
        HuaweiAccountReadingSync.localTask = undefined; HuaweiAccountReadingSync.localContext = undefined;
        HuaweiAccountReadingSync.localGuard = undefined;
      }
    }).catch(() => {});
    return task;
  }
  private static async restoreLocal(context: common.UIAbilityContext, active: () => boolean): Promise<void> {
    const expected = await Library.readSettingsPreference(HUAWEI_ACCOUNT_READING_CONSENT_KEY, '');
    if (!/^[a-f0-9]{64}$/.test(expected) || !active() || !await HuaweiAccountReadingSync.registered() || !active() ||
        await ProgressAutoProvider.webDavConfigured() || await HuaweiAccountReadingSync.earlierGrant() || HuaweiCloudProgress.inFlight() || !active()) { return; }
    if (HuaweiAccount.currentSyncScope() === expected && Library.accountReadingScopeActive(expected)) { return; }
    if (!HuaweiAccount.currentSyncScope()) { await HuaweiAccount.restore(context); }
    const generation = HuaweiAccount.sessionGeneration();
    const sameAccount = (): boolean => generation === HuaweiAccount.sessionGeneration() && HuaweiAccount.currentSyncScope() === expected;
    const current = (): boolean => active() && sameAccount();
    if (!current() || await Library.readSettingsPreference(HUAWEI_ACCOUNT_READING_CONSENT_KEY, '') !== expected || !current()) { return; }
    await Library.activateAccountReading(expected, sameAccount, current);
  }

  private static async writer(): Promise<string> {
    const stored = await Library.readSettingsPreference(ACCOUNT_WRITER_KEY, '');
    if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(stored)) { return stored; }
    const writer = util.generateRandomUUID();
    await Library.saveSettingsPreference(ACCOUNT_WRITER_KEY, writer);
    return writer;
  }

  private static async rowKey(identity: string): Promise<string> {
    const digest = cryptoFramework.createMd('SHA256');
    await digest.update({ data: new util.TextEncoder().encodeInto('yueting-account-reading-v2:' + identity) });
    return Array.from((await digest.digest()).data).map((part: number): string => part.toString(16).padStart(2, '0')).join('');
  }

  private static async run(epoch: number): Promise<void> {
    const active = (): boolean => HuaweiAccountReadingSync.visible && epoch === HuaweiAccountReadingSync.epoch &&
      !HuaweiAccountReadingSync.changing && !HuaweiAccountReadingSync.stopped;
    if (!active() || !await HuaweiAccountReadingSync.registered() || !active()) { return; }
    const expected = await Library.readSettingsPreference(HUAWEI_ACCOUNT_READING_CONSENT_KEY, '');
    if (!/^[a-f0-9]{64}$/.test(expected) || !active() ||
        await ProgressAutoProvider.webDavConfigured() || await HuaweiAccountReadingSync.earlierGrant() || HuaweiCloudProgress.inFlight() || !active()) { return; }
    // The foreground resolver (when installed) is not canceled by leaving the
    // shelf. If no coordinator is installed, the shelf can still restore.
    await Library.resumeAccountReadingScope();
    if (!Library.accountReadingScopeActive(expected) && active()) { await HuaweiAccountReadingSync.restoreLocalScope(Library.context, active); }
    if (!Library.accountReadingScopeActive(expected) || !active()) { return; }
    const generation = HuaweiAccount.sessionGeneration();
    const sameAccount = (): boolean => generation === HuaweiAccount.sessionGeneration() && HuaweiAccount.currentSyncScope() === expected;
    const current = (): boolean => active() && sameAccount();
    if (!current()) { return; }
    const writer = await HuaweiAccountReadingSync.writer();
    if (!current()) { return; }
    if (!Library.accountReadingScopeActive(expected) || !current()) { return; }
    let plan: AccountReadingSyncPlan | undefined;
    HuaweiAccountReadingSync.lastAttempt = Date.now();
    ProgressAutoProvider.setAccountReadingNativeBusy(true);
    try {
      HuaweiAccountReadingSync.publishShelfPhase('syncing');
      const uploaded = await HuaweiAccountReadingTransport.exchange(Library.context, async (remoteRows) => {
        if (!current()) { throw new Error('Account reading sync canceled'); }
        // A remote payload and its hashed table identity must agree, even if
        // this is an installation that has no local records for comparison.
        for (const row of remoteRows) {
          const record = validateAccountReadingContribution(JSON.parse(row.payload) as AccountReadingContribution);
          if (!current() || row.recordKey !== await HuaweiAccountReadingSync.rowKey(accountReadingContributionKey(record))) {
            throw new Error('Invalid account reading cloud identity');
          }
        }
        const local = await Library.accountReadingSnapshot(expected, writer, current);
        const ownKeys: string[] = [];
        for (const record of local.contributions) {
          if (!current()) { throw new Error('Account reading sync canceled'); }
          ownKeys.push(await HuaweiAccountReadingSync.rowKey(accountReadingContributionKey(record)));
        }
        const next = planAccountReadingSync(local.contributions, remoteRows, ownKeys, writer, local.floors);
        plan = next;
        return next.writes;
      }, current);
      if (!plan || !current()) { return; }
      const result = plan as AccountReadingSyncPlan;
      const syncedAt = Date.now();
      await Library.applyAccountReading(expected, result.progress.records, result.totalMs,
        accountReadingWriterAddedMs(result.contributions, writer), result.localTimes, syncedAt, current, result.bookTimes);
      if (current()) {
        HuaweiAccountReadingSync.lastSyncScope = expected;
        HuaweiAccountReadingSync.lastSyncAt = syncedAt;
        HuaweiAccountReadingSync.lastFailureScope = '';
        // Cloud-first has been validated and committed locally; a completed
        // upload is reported only after the optional native-first also finished.
        HuaweiAccountReadingSync.publishShelfPhase(uploaded > 0 ? 'complete' : 'loaded');
        HuaweiAccountReadingSync.callback?.();
      }
    } catch (_) {
      if (current()) { HuaweiAccountReadingSync.lastFailureScope = expected; }
    } finally {
      if (HuaweiAccountReadingSync.shelfPhase === 'syncing') { HuaweiAccountReadingSync.publishShelfPhase(''); }
      ProgressAutoProvider.setAccountReadingNativeBusy(false);
    }
  }
}

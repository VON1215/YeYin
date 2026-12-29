import { common } from '@kit.AbilityKit';
import { relationalStore } from '@kit.ArkData';
import { fileIo as fs } from '@kit.CoreFileKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { util } from '@kit.ArkTS';
import { deviceInfo } from '@kit.BasicServicesKit';
import { HUAWEI_PROGRESS_DB, HUAWEI_PROGRESS_TABLE, HUAWEI_PROGRESS_SQL,
  HuaweiProgressRow, planHuaweiProgress } from '../model/HuaweiCloudProgress';
import { ProgressSyncArchive, PROGRESS_SYNC_MAX_RECORDS, parseProgressSync, progressSyncRecordKey } from '../model/ProgressSync';

import { HuaweiCloudStageLease } from './HuaweiCloudStageLease';

export class HuaweiProgressExchange {
  merged: ProgressSyncArchive = new ProgressSyncArchive();
  uploaded: number = 0;
}
/** Used only by the isolated ohosTest runner. An empty key requires an
 * empty remote table; otherwise only the one exact synthetic row is permitted. */
export class HuaweiProgressFixturePolicy {
  allowedRecordKey: string = '';
  allowedPayload: string = '';
}
/** Only the isolated, disposable progress table participates in ArkData sync.
 * Never distribute or attach the real reader database. */
export class HuaweiCloudProgressStore {
  private static activeStore: relationalStore.RdbStore | undefined;
  private static inFlight: boolean = false;
  private static nativeStop?: Promise<boolean>;
  private static interruptStage?: () => void;
  static supported(): boolean {
    return deviceInfo.sdkApiVersion >= 23 && canIUse('SystemCapability.DistributedDataManager.CloudSync.Client');
  }
  private static assertActive(guard: () => boolean): void {
    if (!guard()) { throw new Error('Cloud progress canceled'); }
  }
  static async cancel(): Promise<void> {
    const store = HuaweiCloudProgressStore.activeStore;
    if (!store) { return; }
    HuaweiCloudProgressStore.interruptStage?.();
    if (deviceInfo.sdkApiVersion >= 26) { await HuaweiCloudProgressStore.stopNative(store); }
  }
  private static stopNative(store: relationalStore.RdbStore): Promise<boolean> {
    const stopping = HuaweiCloudProgressStore.nativeStop;
    if (stopping) { return stopping; }
    const stop = Promise.resolve().then((): Promise<void> => store.stopCloudSync())
      .then((): boolean => true).catch((): boolean => false);
    HuaweiCloudProgressStore.nativeStop = stop;
    return stop;
  }
  private static async ownKey(writer: string, bookKey: string): Promise<string> {
    const md = cryptoFramework.createMd('SHA256');
    await md.update({ data: new util.TextEncoder().encodeInto('yueting-huawei-v1:' + writer + ':' + bookKey) });
    return Array.from((await md.digest()).data).map((value: number): string => value.toString(16).padStart(2, '0')).join('');
  }
  private static async dropStaging(context: common.UIAbilityContext): Promise<void> {
    // deleteRdbStore removes this dedicated local staging file, not cloud rows.
    // Never execute DELETE or DROP TABLE against the cloud-distributed rows.
    if (fs.accessSync(context.databaseDir + '/rdb/' + HUAWEI_PROGRESS_DB)) {
      await relationalStore.deleteRdbStore(context, HUAWEI_PROGRESS_DB);
    }
  }
  private static async syncStage(store: relationalStore.RdbStore, mode: relationalStore.SyncMode,
    guard: () => boolean): Promise<void> {
    HuaweiCloudProgressStore.assertActive(guard);
    HuaweiCloudProgressStore.activeStore = store;
    let timeout: number = -1;
    let started: boolean = false;
    let terminal: boolean = false;
    let finishNative: () => void = (): void => {};
    const nativeFinished = new Promise<void>((resolve) => { finishNative = resolve; });
    let accept: () => void = (): void => {};
    let reject: (error: Error) => void = (_: Error): void => {};
    const completed = new Promise<void>((resolve, fail) => {
      accept = resolve;
      reject = fail;
      timeout = setTimeout((): void => reject(new Error('Cloud progress completion timeout')), 90000);
    });
    HuaweiCloudProgressStore.interruptStage = (): void => reject(new Error('Cloud progress canceled'));
    const submitted = Promise.resolve().then((): Promise<void> => {
      HuaweiCloudProgressStore.assertActive(guard);
      started = true;
      return store.cloudSync(mode, [HUAWEI_PROGRESS_TABLE], (detail: relationalStore.ProgressDetails): void => {
        if (detail.schedule !== relationalStore.Progress.SYNC_FINISH) { return; }
        // Physical completion is tracked independently from the logical result.
        // Even canceled sessions must observe terminal callbacks.
        terminal = true;
        finishNative();
        if (!guard()) { reject(new Error('Cloud progress canceled')); return; }
        if (detail.code !== relationalStore.ProgressCode.SUCCESS) {
          reject(new Error('Cloud progress status ' + detail.code)); return;
        }
        const stats = detail.details?.[HUAWEI_PROGRESS_TABLE];
        if (stats && (stats.upload.failed > 0 || stats.upload.remained > 0 ||
            stats.download.failed > 0 || stats.download.remained > 0)) {
          reject(new Error('Cloud progress incomplete')); return;
        }
        accept();
      });
    });
    try {
      await Promise.all([submitted, completed]);
      HuaweiCloudProgressStore.assertActive(guard);
    } catch (error) {
      clearTimeout(timeout);
      if (started && !terminal) {
        const stopped = deviceInfo.sdkApiVersion >= 26 && await HuaweiCloudProgressStore.stopNative(store);
        // API 23–25 cannot stop an admitted native request. On newer SDKs a
        // failed stop is equally inconclusive. Hold inFlight and staging until
        // the actual terminal event; absent that proof, fail closed for this process.
        if (!stopped && !terminal) { await nativeFinished; }
      }
      // Do not reopen staging while the native submission call itself is pending.
      await submitted.catch((): void => {});
      throw new Error((error as Error).message);
    } finally {
      clearTimeout(timeout);
      HuaweiCloudProgressStore.interruptStage = undefined;
      HuaweiCloudProgressStore.activeStore = undefined;
    }
  }

  private static async readRows(store: relationalStore.RdbStore, guard: () => boolean, fixturePolicy?: HuaweiProgressFixturePolicy): Promise<HuaweiProgressRow[]> {
    HuaweiCloudProgressStore.assertActive(guard);
    const rows = await store.querySql('SELECT recordKey,payload FROM readingProgress LIMIT ?', [PROGRESS_SYNC_MAX_RECORDS + 1]);
    const result: HuaweiProgressRow[] = [];
    try {
      while (rows.goToNextRow()) {
        HuaweiCloudProgressStore.assertActive(guard);
        if (result.length >= PROGRESS_SYNC_MAX_RECORDS || rows.isColumnNull(0) || rows.isColumnNull(1)) { throw new Error('Invalid cloud progress rows'); }
        const row = new HuaweiProgressRow(); row.recordKey = rows.getString(0);
        // In a synthetic test, refuse foreign keys before reading their
        // payloads or initiating any local snapshot/transaction. The native
        // cloud-first pull is table-wide, so the coordinator must ALSO verify
        // an empty development table before authorizing the test.
        if (fixturePolicy && (!fixturePolicy.allowedRecordKey || row.recordKey !== fixturePolicy.allowedRecordKey)) {
          throw new Error('Cloud fixture isolation violated');
        }
        row.payload = rows.getString(1);
        if (fixturePolicy && row.payload !== fixturePolicy.allowedPayload) { throw new Error('Cloud fixture isolation violated'); }
        result.push(row);
      }
    } finally { rows.close(); }
    return result;
  }
  static async exchange(context: common.UIAbilityContext, writer: string, snapshot: () => Promise<ProgressSyncArchive>,
    guard: () => boolean, fixturePolicy?: HuaweiProgressFixturePolicy): Promise<HuaweiProgressExchange> {
    if (!HuaweiCloudProgressStore.supported() || HuaweiCloudProgressStore.inFlight || !/^[a-f0-9-]{36}$/.test(writer)) { throw new Error('Cloud progress unavailable'); }
    HuaweiCloudProgressStore.assertActive(guard);
    if (!HuaweiCloudStageLease.acquire('readingProgress')) { throw new Error('Cloud progress unavailable'); }
    HuaweiCloudProgressStore.inFlight = true;
    let store: relationalStore.RdbStore | undefined;
    let closed: boolean = false;
    try {
      // Fresh staging each exchange: no queued rows from older permissions or
      // account sessions can be sent by the initial cloud-first operation.
      if (fs.accessSync(context.databaseDir + '/rdb/' + HUAWEI_PROGRESS_DB)) {
        throw new Error('Existing Huawei cloud staging must be preserved');
      }
      HuaweiCloudProgressStore.assertActive(guard);
      store = await relationalStore.getRdbStore(context, { name: HUAWEI_PROGRESS_DB,
        securityLevel: relationalStore.SecurityLevel.S1, encrypt: true, autoCleanDirtyData: true, allowRebuild: false });
      HuaweiCloudProgressStore.assertActive(guard);
      await store.executeSql(HUAWEI_PROGRESS_SQL);
      HuaweiCloudProgressStore.assertActive(guard);
      const emptyCheck = await store.querySql('SELECT recordKey FROM readingProgress LIMIT 1');
      try { if (emptyCheck.goToNextRow()) { throw new Error('Cloud staging is not empty'); } }
      finally { emptyCheck.close(); }
      HuaweiCloudProgressStore.assertActive(guard);
      await store.setDistributedTables([HUAWEI_PROGRESS_TABLE], relationalStore.DistributedType.DISTRIBUTED_CLOUD, { autoSync: false, enableCloud: true });
      HuaweiCloudProgressStore.assertActive(guard);
      // No reading data is in staging yet. Check actual system cloud permission
      // and fetch remote rows before touching local progress.
      await HuaweiCloudProgressStore.syncStage(store, relationalStore.SyncMode.SYNC_MODE_CLOUD_FIRST, guard);
      const remoteRows = await HuaweiCloudProgressStore.readRows(store, guard, fixturePolicy);
      HuaweiCloudProgressStore.assertActive(guard);
      const local = parseProgressSync(JSON.stringify(await snapshot()));
      HuaweiCloudProgressStore.assertActive(guard);
      const keys: string[] = [];
      for (const r of local.records) {
        keys.push(await HuaweiCloudProgressStore.ownKey(writer, progressSyncRecordKey(r)));
        HuaweiCloudProgressStore.assertActive(guard);
      }
      const plan = planHuaweiProgress(local, remoteRows, keys);
      if (plan.writes.length > 0) {
        const transaction = await store.createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
        try {
          for (const row of plan.writes) {
            HuaweiCloudProgressStore.assertActive(guard);
            await transaction.execute('INSERT INTO readingProgress(recordKey,payload) VALUES(?,?) ON CONFLICT(recordKey) DO UPDATE SET payload=excluded.payload', [row.recordKey, row.payload]);
          }
          HuaweiCloudProgressStore.assertActive(guard); await transaction.commit();
        } catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
        HuaweiCloudProgressStore.assertActive(guard);
        await HuaweiCloudProgressStore.syncStage(store, relationalStore.SyncMode.SYNC_MODE_NATIVE_FIRST, guard);
      }
      HuaweiCloudProgressStore.assertActive(guard);
      const result = new HuaweiProgressExchange(); result.merged = plan.merged; result.uploaded = plan.writes.length;
      return result;
    } finally {
      try {
        const stopping = HuaweiCloudProgressStore.nativeStop;
        if (stopping) { await stopping; }
        if (store) {
          await store.setDistributedTables([HUAWEI_PROGRESS_TABLE], relationalStore.DistributedType.DISTRIBUTED_CLOUD, { autoSync: false, enableCloud: false });
        }
      } catch (_) {}
      try { if (store) { await store.close(); } closed = true; } finally {
        HuaweiCloudProgressStore.activeStore = undefined;
        try { if (closed && store) { await HuaweiCloudProgressStore.dropStaging(context); } }
        finally { HuaweiCloudProgressStore.nativeStop = undefined; HuaweiCloudProgressStore.inFlight = false; if (closed || !store) { HuaweiCloudStageLease.release('readingProgress'); } }
      }
    }
  }
}

import { common } from '@kit.AbilityKit';
import { relationalStore } from '@kit.ArkData';
import { util } from '@kit.ArkTS';
import { deviceInfo } from '@kit.BasicServicesKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { ACCOUNT_READING_MAX_PAYLOAD, ACCOUNT_READING_MAX_ROWS, AccountReadingCloudRow } from '../model/AccountReadingSync';

import { HuaweiCloudStageLease } from './HuaweiCloudStageLease';

export const HUAWEI_ACCOUNT_READING_DB: string = 'yueting_progress.db';
export const HUAWEI_ACCOUNT_READING_TABLE: string = 'accountReading';

// The matching Cloud Space container is yueting_progress. The data type
// uses recordKey as its device-side deduplication key and payload as Encrypted String.
const CREATE_STAGE: string = 'CREATE TABLE IF NOT EXISTS accountReading (recordKey TEXT PRIMARY KEY, payload TEXT)';
const UPSERT_STAGE: string = 'INSERT INTO accountReading(recordKey,payload) VALUES(?,?) ' +
  'ON CONFLICT(recordKey) DO UPDATE SET payload=excluded.payload';

/** Native transport for a single admitted account scope on a disposable,
 * encrypted database. The caller owns consent, identity and the local merge. */
export class HuaweiAccountReadingTransport {
  private static inFlight: boolean = false;
  private static generation: number = 0;
  private static activeStore?: relationalStore.RdbStore;
  private static unclosedStore?: relationalStore.RdbStore;
  private static unclosedDir: string = '';
  private static nativeStop?: Promise<boolean>;
  private static interruptStage?: () => void;

  static supported(): boolean {
    return deviceInfo.sdkApiVersion >= 23 && canIUse('SystemCapability.DistributedDataManager.CloudSync.Client');
  }

  static async cancel(): Promise<void> {
    HuaweiAccountReadingTransport.generation++;
    const store = HuaweiAccountReadingTransport.activeStore;
    if (!store) { return; }
    HuaweiAccountReadingTransport.interruptStage?.();
    if (deviceInfo.sdkApiVersion >= 26) { await HuaweiAccountReadingTransport.stopNative(store); }
  }

  private static stopNative(store: relationalStore.RdbStore): Promise<boolean> {
    const stopping = HuaweiAccountReadingTransport.nativeStop;
    if (stopping) { return stopping; }
    // Rejection is NOT confirmation that the native operation has stopped.
    const stop = Promise.resolve().then((): Promise<void> => store.stopCloudSync())
      .then((): boolean => true).catch((): boolean => false);
    HuaweiAccountReadingTransport.nativeStop = stop;
    return stop;
  }

  private static assertActive(guard: () => boolean): void {
    if (!guard()) { throw new Error('Account reading sync canceled'); }
  }

  private static stageExists(context: common.UIAbilityContext): boolean {
    return fs.accessSync(context.databaseDir + '/rdb/' + HUAWEI_ACCOUNT_READING_DB);
  }

  private static async dropStaging(context: common.UIAbilityContext): Promise<void> {
    if (HuaweiAccountReadingTransport.stageExists(context)) {
      await relationalStore.deleteRdbStore(context, HUAWEI_ACCOUNT_READING_DB);
    }
  }

  private static async syncStage(store: relationalStore.RdbStore, mode: relationalStore.SyncMode,
    guard: () => boolean, expectedUploads: number = 0): Promise<void> {
    HuaweiAccountReadingTransport.assertActive(guard);
    HuaweiAccountReadingTransport.activeStore = store;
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
      timeout = setTimeout((): void => reject(new Error('Account reading sync completion timeout')), 90000);
    });
    HuaweiAccountReadingTransport.interruptStage = (): void => reject(new Error('Account reading sync canceled'));
    const submitted = Promise.resolve().then((): Promise<void> => {
      HuaweiAccountReadingTransport.assertActive(guard);
      started = true;
      return store.cloudSync(mode, [HUAWEI_ACCOUNT_READING_TABLE], (detail: relationalStore.ProgressDetails): void => {
        if (detail.schedule !== relationalStore.Progress.SYNC_FINISH) { return; }
        // Physical completion is tracked independently from the logical result.
        // Even canceled sessions must observe terminal callbacks.
        terminal = true;
        finishNative();
        if (!guard()) { reject(new Error('Account reading sync canceled')); return; }
        if (detail.code !== relationalStore.ProgressCode.SUCCESS) {
          reject(new Error('Account reading sync status ' + detail.code)); return;
        }
        const stats = detail.details?.[HUAWEI_ACCOUNT_READING_TABLE];
        if (stats && (stats.upload.failed > 0 || stats.upload.remained > 0 ||
            stats.download.failed > 0 || stats.download.remained > 0)) {
          reject(new Error('Account reading sync incomplete')); return;
        }
        if (expectedUploads > 0 && (!stats || !Number.isSafeInteger(stats.upload.successful) ||
            stats.upload.successful < expectedUploads)) {
          reject(new Error('Account reading upload not confirmed')); return;
        }
        accept();
      });
    });
    try {
      await Promise.all([submitted, completed]);
      HuaweiAccountReadingTransport.assertActive(guard);
    } catch (error) {
      clearTimeout(timeout);
      if (started && !terminal) {
        const stopped = deviceInfo.sdkApiVersion >= 26 && await HuaweiAccountReadingTransport.stopNative(store);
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
      HuaweiAccountReadingTransport.interruptStage = undefined;
      HuaweiAccountReadingTransport.activeStore = undefined;
    }
  }

  private static async readRows(store: relationalStore.RdbStore, guard: () => boolean): Promise<AccountReadingCloudRow[]> {
    HuaweiAccountReadingTransport.assertActive(guard);
    // Bound rows and UTF-8 bytes before materializing any payload in ArkTS.
    const budget = await store.querySql('SELECT COUNT(*), COALESCE(MAX(length(CAST(recordKey AS BLOB))),0), ' +
      'COALESCE(MAX(length(CAST(payload AS BLOB))),0) FROM (SELECT recordKey,payload FROM accountReading LIMIT ?)',
      [ACCOUNT_READING_MAX_ROWS + 1]);
    try {
      if (!budget.goToFirstRow() || budget.getLong(0) > ACCOUNT_READING_MAX_ROWS ||
          budget.getLong(1) > 64 || budget.getLong(2) > ACCOUNT_READING_MAX_PAYLOAD) {
        throw new Error('Account reading data exceeds limits');
      }
    } finally { budget.close(); }

    HuaweiAccountReadingTransport.assertActive(guard);
    const rows = await store.querySql('SELECT recordKey,payload FROM accountReading LIMIT ?',
      [ACCOUNT_READING_MAX_ROWS + 1]);
    const result: AccountReadingCloudRow[] = [];
    try {
      while (rows.goToNextRow()) {
        HuaweiAccountReadingTransport.assertActive(guard);
        if (result.length >= ACCOUNT_READING_MAX_ROWS || rows.isColumnNull(0) || rows.isColumnNull(1)) {
          throw new Error('Invalid account reading rows');
        }
        const row = new AccountReadingCloudRow();
        row.recordKey = rows.getString(0);
        if (!HuaweiAccountReadingTransport.validKey(row.recordKey)) { throw new Error('Invalid account reading key'); }
        row.payload = rows.getString(1);
        if (!row.payload) { throw new Error('Invalid account reading payload'); }
        result.push(row);
      }
    } finally { rows.close(); }
    return result;
  }

  private static validKey(key: string): boolean { return /^[a-f0-9]{64}$/.test(key); }

  private static checkedWrites(writes: AccountReadingCloudRow[], knownKeys: Set<string>): AccountReadingCloudRow[] {
    if (!Array.isArray(writes) || writes.length > ACCOUNT_READING_MAX_ROWS) {
      throw new Error('Invalid account reading write plan');
    }
    const keys = new Set<string>();
    const checked: AccountReadingCloudRow[] = [];
    const encoder = new util.TextEncoder();
    let inserts = 0;
    for (const item of writes) {
      if (!item || typeof item.recordKey !== 'string' || !HuaweiAccountReadingTransport.validKey(item.recordKey) ||
          keys.has(item.recordKey) || typeof item.payload !== 'string' || !item.payload ||
          item.payload.length > ACCOUNT_READING_MAX_PAYLOAD ||
          encoder.encodeInto(item.payload).length > ACCOUNT_READING_MAX_PAYLOAD) {
        throw new Error('Invalid account reading write plan');
      }
      keys.add(item.recordKey);
      if (!knownKeys.has(item.recordKey)) { inserts++; }
      if (knownKeys.size + inserts > ACCOUNT_READING_MAX_ROWS) {
        throw new Error('Account reading data exceeds limits');
      }
      const row = new AccountReadingCloudRow();
      row.recordKey = item.recordKey;
      row.payload = item.payload;
      checked.push(row);
    }
    return checked;
  }

  private static async stageWrites(store: relationalStore.RdbStore, writes: AccountReadingCloudRow[],
    guard: () => boolean): Promise<void> {
    HuaweiAccountReadingTransport.assertActive(guard);
    const transaction = await store.createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    try {
      for (const row of writes) {
        HuaweiAccountReadingTransport.assertActive(guard);
        await transaction.execute(UPSERT_STAGE, [row.recordKey, row.payload]);
      }
      HuaweiAccountReadingTransport.assertActive(guard);
      await transaction.commit();
    } catch (error) {
      try { await transaction.rollback(); } catch (_) {}
      throw new Error((error as Error).message);
    }
  }

  static async exchange(context: common.UIAbilityContext,
    planWrites: (remoteRows: AccountReadingCloudRow[]) => Promise<AccountReadingCloudRow[]>, guard: () => boolean): Promise<number> {
    if (!HuaweiAccountReadingTransport.supported() || HuaweiAccountReadingTransport.inFlight) {
      throw new Error('Account reading sync unavailable');
    }
    const generation = HuaweiAccountReadingTransport.generation;
    const active = (): boolean => generation === HuaweiAccountReadingTransport.generation && guard();
    HuaweiAccountReadingTransport.assertActive(active);
    if (!HuaweiCloudStageLease.acquire('accountReading', !!HuaweiAccountReadingTransport.unclosedStore)) { throw new Error('Account reading sync unavailable'); }
    HuaweiAccountReadingTransport.inFlight = true;

    let store: relationalStore.RdbStore | undefined;
    let uploaded = 0;
    try {
      const unclosed = HuaweiAccountReadingTransport.unclosedStore;
      if (unclosed) {
        if (HuaweiAccountReadingTransport.unclosedDir !== context.databaseDir) {
          throw new Error('Existing Huawei cloud staging must be preserved');
        }
        await unclosed.close();
        HuaweiAccountReadingTransport.unclosedStore = undefined;
        HuaweiAccountReadingTransport.unclosedDir = '';
        await HuaweiAccountReadingTransport.dropStaging(context);
      }
      HuaweiAccountReadingTransport.assertActive(active);
      // An existing stage may belong to the legacy table or a prior process.
      // Never open, delete, or overwrite unknown databases.
      if (HuaweiAccountReadingTransport.stageExists(context)) {
        throw new Error('Existing Huawei cloud staging must be preserved');
      }
      HuaweiAccountReadingTransport.assertActive(active);
      store = await relationalStore.getRdbStore(context, {
        name: HUAWEI_ACCOUNT_READING_DB, securityLevel: relationalStore.SecurityLevel.S1,
        encrypt: true, autoCleanDirtyData: true, allowRebuild: false
      });
      HuaweiAccountReadingTransport.assertActive(active);
      await store.executeSql(CREATE_STAGE);
      HuaweiAccountReadingTransport.assertActive(active);
      const empty = await store.querySql('SELECT recordKey FROM accountReading LIMIT 1');
      try { if (empty.goToFirstRow()) { throw new Error('Account reading staging is not empty'); } }
      finally { empty.close(); }
      HuaweiAccountReadingTransport.assertActive(active);
      await store.setDistributedTables([HUAWEI_ACCOUNT_READING_TABLE], relationalStore.DistributedType.DISTRIBUTED_CLOUD,
        { autoSync: false, enableCloud: true });

      // Cloud-first on an empty stage confirms native permission and pulls the
      // remote snapshot before any local data is requested from the caller.
      await HuaweiAccountReadingTransport.syncStage(store, relationalStore.SyncMode.SYNC_MODE_CLOUD_FIRST, active);
      const remoteRows = await HuaweiAccountReadingTransport.readRows(store, active);
      HuaweiAccountReadingTransport.assertActive(active);
      const knownKeys = new Set<string>(remoteRows.map((row: AccountReadingCloudRow): string => row.recordKey));
      if (knownKeys.size !== remoteRows.length) { throw new Error('Duplicate account reading key'); }
      const planned = await planWrites(remoteRows);
      HuaweiAccountReadingTransport.assertActive(active);
      const writes = HuaweiAccountReadingTransport.checkedWrites(planned, knownKeys);
      if (writes.length > 0) {
        await HuaweiAccountReadingTransport.stageWrites(store, writes, active);
        await HuaweiAccountReadingTransport.syncStage(store, relationalStore.SyncMode.SYNC_MODE_NATIVE_FIRST,
          active, writes.length);
        uploaded = writes.length;
      }
    } finally {
      try {
        const stopping = HuaweiAccountReadingTransport.nativeStop;
        if (stopping) { await stopping; }
        if (store) {
          try {
            await store.setDistributedTables([HUAWEI_ACCOUNT_READING_TABLE], relationalStore.DistributedType.DISTRIBUTED_CLOUD,
              { autoSync: false, enableCloud: false });
          } catch (_) {}
          HuaweiAccountReadingTransport.unclosedStore = store;
          HuaweiAccountReadingTransport.unclosedDir = context.databaseDir;
          await store.close();
          HuaweiAccountReadingTransport.unclosedStore = undefined;
          HuaweiAccountReadingTransport.unclosedDir = '';
          // Delete only the dedicated local database file after closing. No
          // distributed rows are deleted or truncated as part of cleanup.
          await HuaweiAccountReadingTransport.dropStaging(context);
        }
      } finally {
        HuaweiAccountReadingTransport.nativeStop = undefined;
        HuaweiAccountReadingTransport.inFlight = false;
        if (!HuaweiAccountReadingTransport.unclosedStore) { HuaweiCloudStageLease.release('accountReading'); }
      }
    }
    HuaweiAccountReadingTransport.assertActive(active);
    return uploaded;
  }
}

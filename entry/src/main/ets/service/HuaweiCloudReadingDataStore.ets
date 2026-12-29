import { bundleManager, common } from '@kit.AbilityKit';
import { relationalStore } from '@kit.ArkData';
import { fileIo as fs } from '@kit.CoreFileKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { util } from '@kit.ArkTS';
import { deviceInfo } from '@kit.BasicServicesKit';
import { Library } from './Library';
import { HuaweiAccount } from './HuaweiAccount';
import { ProgressAutoProvider, HUAWEI_AUTO_PROGRESS_CONSENT_KEY, HUAWEI_AUTO_READING_DATA_CONSENT_KEY } from './ProgressAutoProvider';
import { HuaweiReadingDataRow, HUAWEI_READING_DATA_RECORD_TYPE, decodeHuaweiReadingDataRows, planHuaweiReadingData } from '../model/HuaweiReadingDataPlan';
import { ReadingDataArchive, READING_DATA_MAX_ENTITY_COUNT, READING_DATA_MAX_ENTITY_BYTES,
  READING_DATA_MAX_FRAGMENT_BYTES, readingDataUtf8Bytes, parseReadingDataArchive, canonicalReadingDataArchive } from '../model/ReadingDataArchive';

export const HUAWEI_READING_DATA_DB: string = 'yueting_reading_data_v2.db';
export const HUAWEI_READING_DATA_SQL: string = 'CREATE TABLE IF NOT EXISTS readingArchive (recordKey TEXT PRIMARY KEY, payload TEXT)';
export const HUAWEI_READING_DATA_SCOPE: string = 'reading-data-v2-full-local-and-restored';
// Compiled fail-closed: a newly deployed development schema and measured encrypted
// String capacity are prerequisites. Zero cannot be overridden by preference or UI.
const VERIFIED_DEVELOPMENT_PAYLOAD_BYTES: number = 0;

export class HuaweiReadingDataAdmission {
  accountGeneration: number = -1;
  accountDigest: string = '';
  scope: string = '';
}
export class HuaweiReadingDataExchange {
  merged: ReadingDataArchive = new ReadingDataArchive();
  uploaded: number = 0;
}
/** Optional future synthetic-only fixture policy, in addition to independently
 * proving the dedicated development table has no real user records. */
export class HuaweiReadingDataFixturePolicy {
  allowedRows: HuaweiReadingDataRow[] = [];
  expectedLocalCanonical: string = '';
}

/** ArkData Huawei Mobile Cloud V2 staging. Not connected to the V1 progress
 * coordinator or a product switch. Only an isolated disposable encrypted RDB
 * is ever distributed. Caller owns shelf/idle/source provenance and provider
 * exclusivity, and must invalidate its synchronous guard on any change. */
export class HuaweiCloudReadingDataStore {
  private static activeStore: relationalStore.RdbStore | undefined;
  private static inFlight: boolean = false;
  private static deploymentLimit(): number { return VERIFIED_DEVELOPMENT_PAYLOAD_BYTES; }

  static supported(): boolean {
    const limit = HuaweiCloudReadingDataStore.deploymentLimit();
    return Number.isSafeInteger(limit) && limit > 0 && limit <= READING_DATA_MAX_ENTITY_BYTES &&
      deviceInfo.sdkApiVersion >= 23 && canIUse('SystemCapability.DistributedDataManager.CloudSync.Client');
  }
  static consentFor(digest: string): string {
    if (!/^[a-f0-9]{64}$/.test(digest)) { return ''; }
    return 'v2:readingArchive:development:' + digest + ':' + HUAWEI_READING_DATA_SCOPE;
  }
  private static assertActive(guard: () => boolean): void {
    if (!guard()) { throw new Error('Cloud reading data canceled'); }
  }
  private static async admit(admission: HuaweiReadingDataAdmission, guard: () => boolean): Promise<void> {
    HuaweiCloudReadingDataStore.assertActive(guard);
    const consent = HuaweiCloudReadingDataStore.consentFor(admission.accountDigest);
    if (!HuaweiCloudReadingDataStore.supported() || !consent || admission.scope !== HUAWEI_READING_DATA_SCOPE) {
      throw new Error('Cloud reading data schema unavailable');
    }
    const info = await bundleManager.getBundleInfoForSelf(bundleManager.BundleFlag.GET_BUNDLE_INFO_WITH_APPLICATION);
    HuaweiCloudReadingDataStore.assertActive(guard);
    if (info.appInfo.appProvisionType !== 'debug' || info.appInfo.cloudStructuredDataSyncEnabled !== true) {
      throw new Error('Cloud reading data declaration unavailable');
    }
    // The existing AccountKit restoration verifies this local direct-OpenID
    // digest against the current native session. No raw identity or credential.
    const savedAccount = await Library.readSettingsPreference('huaweiAccountRestoreV1', '');
    if (savedAccount !== 'allow:' + admission.accountDigest ||
        await Library.readSettingsPreference(HUAWEI_AUTO_READING_DATA_CONSENT_KEY, '') !== consent ||
        await Library.readSettingsPreference(HUAWEI_AUTO_PROGRESS_CONSENT_KEY, '') !== '' ||
        await ProgressAutoProvider.webDavConfigured()) { throw new Error('Cloud reading data scope not authorized'); }
    HuaweiCloudReadingDataStore.assertActive(guard);
  }
  static async cancel(): Promise<void> {
    if (deviceInfo.sdkApiVersion >= 26 && HuaweiCloudReadingDataStore.activeStore) {
      try { await HuaweiCloudReadingDataStore.activeStore.stopCloudSync(); } catch (_) {}
    }
  }
  private static async keyFor(writer: string, key: string): Promise<string> {
    const md = cryptoFramework.createMd('SHA256');
    await md.update({ data: new util.TextEncoder().encodeInto('yueting-huawei-reading-data-v2:' + writer + ':' + key) });
    return Array.from((await md.digest()).data).map((value: number): string => value.toString(16).padStart(2, '0')).join('');
  }
  private static async dropStaging(context: common.UIAbilityContext): Promise<void> {
    if (fs.accessSync(context.databaseDir + '/rdb/' + HUAWEI_READING_DATA_DB)) {
      await relationalStore.deleteRdbStore(context, HUAWEI_READING_DATA_DB);
    }
  }
  private static async syncStage(store: relationalStore.RdbStore, mode: relationalStore.SyncMode, guard: () => boolean, expectedUploads: number = 0): Promise<void> {
    HuaweiCloudReadingDataStore.assertActive(guard);
    let timeout: number = -1;
    try {
      let finish: () => void = (): void => {};
      let fail: (reason: Error) => void = (_: Error): void => {};
      const finished = new Promise<void>((resolve, reject) => {
        finish = resolve; fail = reject;
        timeout = setTimeout((): void => reject(new Error('Cloud reading data completion timeout')), 90000);
      });
      HuaweiCloudReadingDataStore.assertActive(guard);
      const submitted = store.cloudSync(mode, [HUAWEI_READING_DATA_RECORD_TYPE], (detail: relationalStore.ProgressDetails): void => {
        if (!guard()) { fail(new Error('Cloud reading data canceled')); return; }
        if (detail.schedule !== relationalStore.Progress.SYNC_FINISH) { return; }
        if (detail.code !== relationalStore.ProgressCode.SUCCESS) { fail(new Error('Cloud reading data status ' + detail.code)); return; }
        const stats = detail.details[HUAWEI_READING_DATA_RECORD_TYPE];
        if (stats && (stats.upload.failed > 0 || stats.upload.remained > 0 || stats.download.failed > 0 || stats.download.remained > 0)) {
          fail(new Error('Cloud reading data partial')); return;
        }
        if (expectedUploads > 0 && (!stats || stats.upload.successful < expectedUploads)) { fail(new Error('Cloud reading data upload not verified')); return; }
        finish();
      });
      await Promise.all([submitted, finished]);
      HuaweiCloudReadingDataStore.assertActive(guard);
    } catch (e) {
      await HuaweiCloudReadingDataStore.cancel();
      throw new Error((e as Error).message);
    } finally { if (timeout >= 0) { clearTimeout(timeout); } }
  }
  private static async readRows(store: relationalStore.RdbStore, guard: () => boolean, limit: number,
    fixture?: HuaweiReadingDataFixturePolicy): Promise<HuaweiReadingDataRow[]> {
    HuaweiCloudReadingDataStore.assertActive(guard);
    // Bound bytes before materializing individual encrypted payload strings.
    const budget = await store.querySql('SELECT COUNT(*),COALESCE(SUM(length(CAST(payload AS BLOB))),0),COALESCE(MAX(length(CAST(payload AS BLOB))),0),COALESCE(MAX(length(CAST(recordKey AS BLOB))),0) FROM readingArchive');
    try {
      if (!budget.goToFirstRow() || budget.getLong(0) > READING_DATA_MAX_ENTITY_COUNT ||
          budget.getLong(1) > READING_DATA_MAX_FRAGMENT_BYTES || budget.getLong(2) > limit || budget.getLong(3) > 64) {
        throw new Error('Cloud reading data exceeds limits');
      }
    } finally { budget.close(); }
    HuaweiCloudReadingDataStore.assertActive(guard);
    const rows = await store.querySql('SELECT recordKey,payload FROM readingArchive LIMIT ?', [READING_DATA_MAX_ENTITY_COUNT + 1]);
    const result: HuaweiReadingDataRow[] = []; let bytes = 0;
    try {
      while (rows.goToNextRow()) {
        HuaweiCloudReadingDataStore.assertActive(guard);
        if (result.length >= READING_DATA_MAX_ENTITY_COUNT || rows.isColumnNull(0) || rows.isColumnNull(1)) { throw new Error('Invalid cloud reading data'); }
        const row = new HuaweiReadingDataRow(); row.recordKey = rows.getString(0);
        const expected = fixture?.allowedRows.find((item: HuaweiReadingDataRow): boolean => item.recordKey === row.recordKey);
        if (fixture && !expected) { throw new Error('Cloud reading data fixture isolation violated'); }
        row.payload = rows.getString(1);
        if (fixture && expected?.payload !== row.payload) { throw new Error('Cloud reading data fixture isolation violated'); }
        bytes += readingDataUtf8Bytes(row.payload, limit);
        if (bytes > READING_DATA_MAX_FRAGMENT_BYTES) { throw new Error('Cloud reading data exceeds limits'); }
        result.push(row);
      }
    } finally { rows.close(); }
    return result;
  }
  static async exchange(context: common.UIAbilityContext, writer: string, snapshot: () => Promise<ReadingDataArchive>,
    active: () => boolean, admission: HuaweiReadingDataAdmission, fixture?: HuaweiReadingDataFixturePolicy): Promise<HuaweiReadingDataExchange> {
    if (!HuaweiCloudReadingDataStore.supported() || HuaweiCloudReadingDataStore.inFlight ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(writer)) { throw new Error('Cloud reading data unavailable'); }
    const locked = new HuaweiReadingDataAdmission(); locked.accountGeneration = admission.accountGeneration;
    locked.accountDigest = admission.accountDigest; locked.scope = admission.scope;
    const accountGeneration = locked.accountGeneration;
    const guard = (): boolean => active() && accountGeneration === HuaweiAccount.sessionGeneration() && HuaweiAccount.status().phase === 'authorized';
    HuaweiCloudReadingDataStore.assertActive(guard);
    HuaweiCloudReadingDataStore.inFlight = true;
    let store: relationalStore.RdbStore | undefined;
    let closed: boolean = false;
    try {
      await HuaweiCloudReadingDataStore.admit(locked, guard);
      const limit = HuaweiCloudReadingDataStore.deploymentLimit();
      const keyFor = async (deviceWriter: string, entityKey: string): Promise<string> => {
        HuaweiCloudReadingDataStore.assertActive(guard);
        const key = await HuaweiCloudReadingDataStore.keyFor(deviceWriter, entityKey);
        HuaweiCloudReadingDataStore.assertActive(guard); return key;
      };
      await HuaweiCloudReadingDataStore.dropStaging(context);
      HuaweiCloudReadingDataStore.assertActive(guard);
      store = await relationalStore.getRdbStore(context, { name: HUAWEI_READING_DATA_DB, securityLevel: relationalStore.SecurityLevel.S1,
        encrypt: true, autoCleanDirtyData: true, allowRebuild: false });
      HuaweiCloudReadingDataStore.activeStore = store;
      HuaweiCloudReadingDataStore.assertActive(guard);
      await store.executeSql(HUAWEI_READING_DATA_SQL);
      const empty = await store.querySql('SELECT recordKey FROM readingArchive LIMIT 1');
      try { if (empty.goToNextRow()) { throw new Error('Cloud reading data staging is not empty'); } } finally { empty.close(); }
      await HuaweiCloudReadingDataStore.admit(locked, guard);
      await store.setDistributedTables([HUAWEI_READING_DATA_RECORD_TYPE], relationalStore.DistributedType.DISTRIBUTED_CLOUD, { autoSync: false, enableCloud: true });
      // No user data staged or snapshotted before native cloud permission and remote validation.
      await HuaweiCloudReadingDataStore.syncStage(store, relationalStore.SyncMode.SYNC_MODE_CLOUD_FIRST, guard);
      const remote = await HuaweiCloudReadingDataStore.readRows(store, guard, limit, fixture);
      await decodeHuaweiReadingDataRows(remote, keyFor, limit);
      await HuaweiCloudReadingDataStore.admit(locked, guard);
      const local = parseReadingDataArchive(JSON.stringify(await snapshot()));
      HuaweiCloudReadingDataStore.assertActive(guard);
      if (fixture && canonicalReadingDataArchive(local) !== fixture.expectedLocalCanonical) { throw new Error('Cloud reading data fixture isolation violated'); }
      const plan = await planHuaweiReadingData(local, remote, writer, keyFor, limit);
      await HuaweiCloudReadingDataStore.admit(locked, guard);
      if (plan.writes.length > 0) {
        const transaction = await store.createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
        try {
          for (const row of plan.writes) {
            HuaweiCloudReadingDataStore.assertActive(guard);
            await transaction.execute('INSERT INTO readingArchive(recordKey,payload) VALUES(?,?) ON CONFLICT(recordKey) DO UPDATE SET payload=excluded.payload', [row.recordKey,row.payload]);
          }
          HuaweiCloudReadingDataStore.assertActive(guard); await transaction.commit();
        } catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
        await HuaweiCloudReadingDataStore.admit(locked, guard);
        await HuaweiCloudReadingDataStore.syncStage(store, relationalStore.SyncMode.SYNC_MODE_NATIVE_FIRST, guard, plan.writes.length);
      }
      await HuaweiCloudReadingDataStore.admit(locked, guard);
      const out = new HuaweiReadingDataExchange(); out.merged = plan.merged; out.uploaded = plan.writes.length;
      return out;
    } finally {
      if (store) {
        try { await store.setDistributedTables([HUAWEI_READING_DATA_RECORD_TYPE], relationalStore.DistributedType.DISTRIBUTED_CLOUD, { autoSync: false, enableCloud: false }); } catch (_) {}
      }
      try { if (store) { await store.close(); } closed = true; }
      finally {
        HuaweiCloudReadingDataStore.activeStore = undefined;
        try { if (closed && store) { await HuaweiCloudReadingDataStore.dropStaging(context); } }
        finally { HuaweiCloudReadingDataStore.inFlight = false; }
      }
    }
  }
}

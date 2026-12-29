import { bundleManager, common } from '@kit.AbilityKit';
import { relationalStore } from '@kit.ArkData';
import { fileIo as fs } from '@kit.CoreFileKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { util } from '@kit.ArkTS';
import { deviceInfo } from '@kit.BasicServicesKit';
import { Library } from './Library';
import { HuaweiAccount } from './HuaweiAccount';
import { ProgressAutoProvider, HUAWEI_AUTO_PROGRESS_CONSENT_KEY, HUAWEI_AUTO_READING_DATA_CONSENT_KEY } from './ProgressAutoProvider';
import { HuaweiReadingDataV3Row, HUAWEI_READING_DATA_V3_RECORD_TYPE, HUAWEI_V3_MAX_ROWS, HUAWEI_V3_MAX_ROW_BYTES, HUAWEI_V3_MAX_TOTAL_BYTES, decodeHuaweiReadingDataV3Rows, planHuaweiReadingDataV3 } from '../model/HuaweiReadingDataPlanV3';
import { readingDataUtf8Bytes } from '../model/ReadingDataArchive';
import { ReadingDataCompositeV3, parseReadingDataCompositeV3, canonicalReadingDataCompositeV3 } from '../model/ReadingDataCompositeV3';

export const HUAWEI_READING_DATA_V3_CONSENT_KEY: string = 'huaweiCloudReadingDataConsentV3';
export const HUAWEI_READING_DATA_V3_DB: string = 'yueting_reading_data_v3.db';
export const HUAWEI_READING_DATA_V3_SQL: string = 'CREATE TABLE IF NOT EXISTS readingArchiveV3 (recordKey TEXT PRIMARY KEY, payload TEXT)';
export const HUAWEI_READING_DATA_V3_SCOPE: string = 'reading-data-v3-composite-local-and-restored';
// Compiled fail-closed: a newly deployed development schema and measured encrypted
// String capacity are prerequisites. Zero cannot be overridden by preference or UI.
const VERIFIED_DEVELOPMENT_PAYLOAD_BYTES: number = 0;

export class HuaweiReadingDataV3Admission {
  accountGeneration: number = -1;
  accountDigest: string = '';
  scope: string = '';
}
export class HuaweiReadingDataV3Exchange {
  merged: ReadingDataCompositeV3 = new ReadingDataCompositeV3();
  uploaded: number = 0;
}
/** Optional future synthetic-only fixture policy, in addition to independently
 * proving the dedicated development table has no real user records. */
export class HuaweiReadingDataV3FixturePolicy {
  allowedRows: HuaweiReadingDataV3Row[] = [];
  expectedLocalCanonical: string = '';
}

/** ArkData Huawei Mobile Cloud V3 staging. Not connected to the V1 progress
 * coordinator or a product switch. Only an isolated disposable encrypted RDB
 * is ever distributed. Caller owns shelf/idle/source provenance and provider
 * exclusivity, and must invalidate its synchronous guard on any change. */
export class HuaweiCloudReadingDataStoreV3 {
  private static activeStore: relationalStore.RdbStore | undefined;
  private static inFlight: boolean = false;
  private static deploymentLimit(): number { return VERIFIED_DEVELOPMENT_PAYLOAD_BYTES; }

  static supported(): boolean {
    const limit = HuaweiCloudReadingDataStoreV3.deploymentLimit();
    return Number.isSafeInteger(limit) && limit >= 1024 && limit <= HUAWEI_V3_MAX_ROW_BYTES &&
      deviceInfo.sdkApiVersion >= 23 && canIUse('SystemCapability.DistributedDataManager.CloudSync.Client');
  }
  static consentFor(digest: string): string {
    if (!/^[a-f0-9]{64}$/.test(digest)) { return ''; }
    return 'v3:readingArchiveV3:development:' + digest + ':' + HUAWEI_READING_DATA_V3_SCOPE;
  }
  private static assertActive(guard: () => boolean): void {
    if (!guard()) { throw new Error('Cloud reading data canceled'); }
  }
  private static async admit(admission: HuaweiReadingDataV3Admission, guard: () => boolean): Promise<void> {
    HuaweiCloudReadingDataStoreV3.assertActive(guard);
    const consent = HuaweiCloudReadingDataStoreV3.consentFor(admission.accountDigest);
    if (!HuaweiCloudReadingDataStoreV3.supported() || !consent || admission.scope !== HUAWEI_READING_DATA_V3_SCOPE) {
      throw new Error('Cloud reading data schema unavailable');
    }
    const info = await bundleManager.getBundleInfoForSelf(bundleManager.BundleFlag.GET_BUNDLE_INFO_WITH_APPLICATION);
    HuaweiCloudReadingDataStoreV3.assertActive(guard);
    if (info.appInfo.appProvisionType !== 'debug' || info.appInfo.cloudStructuredDataSyncEnabled !== true) {
      throw new Error('Cloud reading data declaration unavailable');
    }
    // The existing AccountKit restoration verifies this local direct-OpenID
    // digest against the current native session. No raw identity or credential.
    const savedAccount = await Library.readSettingsPreference('huaweiAccountRestoreV1', '');
    if (savedAccount !== 'allow:' + admission.accountDigest ||
        await Library.readSettingsPreference(HUAWEI_READING_DATA_V3_CONSENT_KEY, '') !== consent ||
        await Library.readSettingsPreference(HUAWEI_AUTO_READING_DATA_CONSENT_KEY, '') !== '' ||
        await Library.readSettingsPreference('webDavCompositeV3AutoConsent', '') !== '' ||
        await Library.readSettingsPreference('webDavCompositeV4AutoConsent', '') !== '' ||
        await Library.readSettingsPreference(HUAWEI_AUTO_PROGRESS_CONSENT_KEY, '') !== '' ||
        await ProgressAutoProvider.webDavConfigured()) { throw new Error('Cloud reading data scope not authorized'); }
    HuaweiCloudReadingDataStoreV3.assertActive(guard);
  }
  static async cancel(): Promise<void> {
    if (deviceInfo.sdkApiVersion >= 26 && HuaweiCloudReadingDataStoreV3.activeStore) {
      try { await HuaweiCloudReadingDataStoreV3.activeStore.stopCloudSync(); } catch (_) {}
    }
  }
  private static async hashFor(value: string): Promise<string> {
    const md = cryptoFramework.createMd('SHA256');
    await md.update({ data: new util.TextEncoder().encodeInto(value) });
    return Array.from((await md.digest()).data).map((value: number): string => value.toString(16).padStart(2, '0')).join('');
  }
  private static async dropStaging(context: common.UIAbilityContext): Promise<void> {
    if (fs.accessSync(context.databaseDir + '/rdb/' + HUAWEI_READING_DATA_V3_DB)) {
      await relationalStore.deleteRdbStore(context, HUAWEI_READING_DATA_V3_DB);
    }
  }
  private static async syncStage(store: relationalStore.RdbStore, mode: relationalStore.SyncMode, guard: () => boolean, expectedUploads: number = 0): Promise<void> {
    HuaweiCloudReadingDataStoreV3.assertActive(guard);
    let timeout: number = -1;
    try {
      let finish: () => void = (): void => {};
      let fail: (reason: Error) => void = (_: Error): void => {};
      const finished = new Promise<void>((resolve, reject) => {
        finish = resolve; fail = reject;
        timeout = setTimeout((): void => reject(new Error('Cloud reading data completion timeout')), 90000);
      });
      HuaweiCloudReadingDataStoreV3.assertActive(guard);
      const submitted = store.cloudSync(mode, [HUAWEI_READING_DATA_V3_RECORD_TYPE], (detail: relationalStore.ProgressDetails): void => {
        if (!guard()) { fail(new Error('Cloud reading data canceled')); return; }
        if (detail.schedule !== relationalStore.Progress.SYNC_FINISH) { return; }
        if (detail.code !== relationalStore.ProgressCode.SUCCESS) { fail(new Error('Cloud reading data status ' + detail.code)); return; }
        const stats = detail.details[HUAWEI_READING_DATA_V3_RECORD_TYPE];
        if (stats && (stats.upload.failed > 0 || stats.upload.remained > 0 || stats.download.failed > 0 || stats.download.remained > 0)) {
          fail(new Error('Cloud reading data partial')); return;
        }
        if (expectedUploads > 0 && (!stats || stats.upload.successful < expectedUploads)) { fail(new Error('Cloud reading data upload not verified')); return; }
        finish();
      });
      await Promise.all([submitted, finished]);
      HuaweiCloudReadingDataStoreV3.assertActive(guard);
    } catch (e) {
      await HuaweiCloudReadingDataStoreV3.cancel();
      throw new Error((e as Error).message);
    } finally { if (timeout >= 0) { clearTimeout(timeout); } }
  }
  private static async readRows(store: relationalStore.RdbStore, guard: () => boolean, limit: number,
    fixture?: HuaweiReadingDataV3FixturePolicy): Promise<HuaweiReadingDataV3Row[]> {
    HuaweiCloudReadingDataStoreV3.assertActive(guard);
    // Bound bytes before materializing individual encrypted payload strings.
    const budget = await store.querySql('SELECT COUNT(*),COALESCE(SUM(length(CAST(payload AS BLOB))),0),COALESCE(MAX(length(CAST(payload AS BLOB))),0),COALESCE(MAX(length(CAST(recordKey AS BLOB))),0) FROM readingArchiveV3');
    try {
      if (!budget.goToFirstRow() || budget.getLong(0) > HUAWEI_V3_MAX_ROWS ||
          budget.getLong(1) > HUAWEI_V3_MAX_TOTAL_BYTES || budget.getLong(2) > limit || budget.getLong(3) > 64) {
        throw new Error('Cloud reading data exceeds limits');
      }
    } finally { budget.close(); }
    HuaweiCloudReadingDataStoreV3.assertActive(guard);
    const rows = await store.querySql('SELECT recordKey,payload FROM readingArchiveV3 LIMIT ?', [HUAWEI_V3_MAX_ROWS + 1]);
    const result: HuaweiReadingDataV3Row[] = []; let bytes = 0;
    try {
      while (rows.goToNextRow()) {
        HuaweiCloudReadingDataStoreV3.assertActive(guard);
        if (result.length >= HUAWEI_V3_MAX_ROWS || rows.isColumnNull(0) || rows.isColumnNull(1)) { throw new Error('Invalid cloud reading data'); }
        const row = new HuaweiReadingDataV3Row(); row.recordKey = rows.getString(0);
        const expected = fixture?.allowedRows.find((item: HuaweiReadingDataV3Row): boolean => item.recordKey === row.recordKey);
        if (fixture && !expected) { throw new Error('Cloud reading data fixture isolation violated'); }
        row.payload = rows.getString(1);
        if (fixture && expected?.payload !== row.payload) { throw new Error('Cloud reading data fixture isolation violated'); }
        bytes += readingDataUtf8Bytes(row.payload, limit);
        if (bytes > HUAWEI_V3_MAX_TOTAL_BYTES) { throw new Error('Cloud reading data exceeds limits'); }
        result.push(row);
      }
    } finally { rows.close(); }
    return result;
  }
  static async exchange(context: common.UIAbilityContext, writer: string, snapshot: () => Promise<ReadingDataCompositeV3>,
    active: () => boolean, admission: HuaweiReadingDataV3Admission, fixture?: HuaweiReadingDataV3FixturePolicy): Promise<HuaweiReadingDataV3Exchange> {
    if (!HuaweiCloudReadingDataStoreV3.supported() || HuaweiCloudReadingDataStoreV3.inFlight ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(writer)) { throw new Error('Cloud reading data unavailable'); }
    const locked = new HuaweiReadingDataV3Admission(); locked.accountGeneration = admission.accountGeneration;
    locked.accountDigest = admission.accountDigest; locked.scope = admission.scope;
    const accountGeneration = locked.accountGeneration;
    const guard = (): boolean => active() && accountGeneration === HuaweiAccount.sessionGeneration() && HuaweiAccount.status().phase === 'authorized';
    HuaweiCloudReadingDataStoreV3.assertActive(guard);
    HuaweiCloudReadingDataStoreV3.inFlight = true;
    let store: relationalStore.RdbStore | undefined;
    let closed: boolean = false;
    try {
      await HuaweiCloudReadingDataStoreV3.admit(locked, guard);
      const limit = HuaweiCloudReadingDataStoreV3.deploymentLimit();
      const hashFor = async (value: string): Promise<string> => {
        HuaweiCloudReadingDataStoreV3.assertActive(guard);
        const key = await HuaweiCloudReadingDataStoreV3.hashFor(value);
        HuaweiCloudReadingDataStoreV3.assertActive(guard); return key;
      };
      await HuaweiCloudReadingDataStoreV3.dropStaging(context);
      HuaweiCloudReadingDataStoreV3.assertActive(guard);
      store = await relationalStore.getRdbStore(context, { name: HUAWEI_READING_DATA_V3_DB, securityLevel: relationalStore.SecurityLevel.S1,
        encrypt: true, autoCleanDirtyData: true, allowRebuild: false });
      HuaweiCloudReadingDataStoreV3.activeStore = store;
      HuaweiCloudReadingDataStoreV3.assertActive(guard);
      await store.executeSql(HUAWEI_READING_DATA_V3_SQL);
      const empty = await store.querySql('SELECT recordKey FROM readingArchiveV3 LIMIT 1');
      try { if (empty.goToNextRow()) { throw new Error('Cloud reading data staging is not empty'); } } finally { empty.close(); }
      await HuaweiCloudReadingDataStoreV3.admit(locked, guard);
      await store.setDistributedTables([HUAWEI_READING_DATA_V3_RECORD_TYPE], relationalStore.DistributedType.DISTRIBUTED_CLOUD, { autoSync: false, enableCloud: true });
      // No user data staged or snapshotted before native cloud permission and remote validation.
      await HuaweiCloudReadingDataStoreV3.syncStage(store, relationalStore.SyncMode.SYNC_MODE_CLOUD_FIRST, guard);
      const remote = await HuaweiCloudReadingDataStoreV3.readRows(store, guard, limit, fixture);
      await decodeHuaweiReadingDataV3Rows(remote, hashFor, limit);
      await HuaweiCloudReadingDataStoreV3.admit(locked, guard);
      const local = parseReadingDataCompositeV3(JSON.stringify(await snapshot()));
      HuaweiCloudReadingDataStoreV3.assertActive(guard);
      if (fixture && canonicalReadingDataCompositeV3(local) !== fixture.expectedLocalCanonical) { throw new Error('Cloud reading data fixture isolation violated'); }
      const plan = await planHuaweiReadingDataV3(local, remote, writer, hashFor, limit);
      await HuaweiCloudReadingDataStoreV3.admit(locked, guard);
      let uploaded = 0;
      // Two-phase publication: immutable chunks first, then the manifest.
      // Native acknowledgement is required for both before returning the merge.
      for (const batch of [plan.chunks, plan.manifests]) {
        if (batch.length === 0) { continue; }
        await HuaweiCloudReadingDataStoreV3.admit(locked, guard);
        const transaction = await store.createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
        try {
          for (const row of batch) {
            HuaweiCloudReadingDataStoreV3.assertActive(guard);
            await transaction.execute('INSERT INTO readingArchiveV3(recordKey,payload) VALUES(?,?) ON CONFLICT(recordKey) DO UPDATE SET payload=excluded.payload', [row.recordKey,row.payload]);
          }
          HuaweiCloudReadingDataStoreV3.assertActive(guard); await transaction.commit();
        } catch (e) { try { await transaction.rollback(); } catch (_) {} throw new Error((e as Error).message); }
        await HuaweiCloudReadingDataStoreV3.admit(locked, guard);
        await HuaweiCloudReadingDataStoreV3.syncStage(store, relationalStore.SyncMode.SYNC_MODE_NATIVE_FIRST, guard, batch.length);
        uploaded += batch.length;
      }
      await HuaweiCloudReadingDataStoreV3.admit(locked, guard);
      const out = new HuaweiReadingDataV3Exchange(); out.merged = plan.merged; out.uploaded = uploaded;
      return out;
    } finally {
      if (store) {
        try { await store.setDistributedTables([HUAWEI_READING_DATA_V3_RECORD_TYPE], relationalStore.DistributedType.DISTRIBUTED_CLOUD, { autoSync: false, enableCloud: false }); } catch (_) {}
      }
      try { if (store) { await store.close(); } closed = true; }
      finally {
        HuaweiCloudReadingDataStoreV3.activeStore = undefined;
        try { if (closed && store) { await HuaweiCloudReadingDataStoreV3.dropStaging(context); } }
        finally { HuaweiCloudReadingDataStoreV3.inFlight = false; }
      }
    }
  }
}

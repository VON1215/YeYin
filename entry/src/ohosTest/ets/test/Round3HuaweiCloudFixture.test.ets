import { describe, it, expect } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { application, bundleManager, common } from '@kit.AbilityKit';
import { HuaweiCloudProgressStore, HuaweiProgressExchange, HuaweiProgressFixturePolicy } from '../../../main/ets/service/HuaweiCloudProgressStore';
import { ProgressSyncArchive, ProgressSyncRecord } from '../../../main/ets/model/ProgressSync';

// Original synthetic fixture ID, SHA256 of the string
// "Yueting isolated Huawei cloud fixture v1 original synthetic progress, never a book".
const FIXTURE_ID: string = '257a6fd10315d20221f6e25c67583ae17f1c633f73215ce9f9f385ed4d8f4b66';
const FIXTURE_WRITER: string = 'f4107c99-7bb9-4e6a-83bd-5b524bfa27c1';
const FIXTURE_PARSER: number = 999999;
// SHA256 of the store's exact domain prefix, fixture writer and id:parser.
const FIXTURE_ROW_KEY: string = '54341d4d8ed3752b30912bc7edcc8c5cc97f7acbb8ffdaee2b0feda1278e9681';
function fixtureRecord(): ProgressSyncRecord {
  const row = new ProgressSyncRecord();
  row.id = FIXTURE_ID; row.parserVersion = FIXTURE_PARSER;
  row.chapter = 1; row.paragraph = 2; row.character = 3;
  row.lastRead = 1700000000000; row.readMs = 4321; row.progressBp = 1234;
  return row;
}
function exactFixture(archive: ProgressSyncArchive): boolean {
  const expected = fixtureRecord();
  const row = archive.records.find((item: ProgressSyncRecord): boolean => item.id === FIXTURE_ID && item.parserVersion === FIXTURE_PARSER);
  return !!row && row.chapter === expected.chapter && row.paragraph === expected.paragraph &&
    row.character === expected.character && row.lastRead === expected.lastRead &&
    row.readMs === expected.readMs && row.progressBp === expected.progressBp;
}
async function confirmedContext(token: string): Promise<common.UIAbilityContext> {
  // The coordinator can supply a token ONLY after receiving genuine explicit
  // user permission for this isolated network test. Token itself does not
  // represent consent. Never include in the default full ohosTest suite.
  const args = abilityDelegatorRegistry.getArguments();
  if (args.bundleName !== 'com.yueting.reader' || args.parameters['cloudFixtureConsent'] !== token) {
    throw new Error('Explicit synthetic fixture test authorization parameter required; no cloud operation performed');
  }
  const info = await bundleManager.getBundleInfoForSelf(bundleManager.BundleFlag.GET_BUNDLE_INFO_WITH_APPLICATION);
  if (info.appInfo.appProvisionType !== 'debug' || info.appInfo.cloudStructuredDataSyncEnabled !== true || !HuaweiCloudProgressStore.supported()) {
    throw new Error('Debug signed declared cloud-capable app required; no cloud operation performed');
  }
  // Obtain only the entry module's database context. DO NOT launch EntryAbility,
  // initialize Library, read local books/annotations/credentials, or invoke regular auto sync.
  return await application.createModuleContext(abilityDelegatorRegistry.getAbilityDelegator().getAppContext(), 'entry') as common.UIAbilityContext;
}
async function exchangeFixture(consent: string, push: boolean): Promise<HuaweiProgressExchange> {
  const context = await confirmedContext(consent);
  // NATIVE_FIRST is allowed only after an empty CLOUD_FIRST staging pull.
  // The two read-only steps accept zero rows or the exact fixture only; any
  // other key is rejected before its payload is read by the application.
  const isolation = new HuaweiProgressFixturePolicy();
  if (!push) {
    isolation.allowedRecordKey = FIXTURE_ROW_KEY;
    isolation.allowedPayload = JSON.stringify(fixtureRecord());
  }
  try {
    return await HuaweiCloudProgressStore.exchange(context, FIXTURE_WRITER, async (): Promise<ProgressSyncArchive> => {
      const snapshot = new ProgressSyncArchive();
      if (push) { snapshot.records.push(fixtureRecord()); }
      return snapshot;
    }, (): boolean => true, isolation);
  } catch (error) {
    // Report numerical protocol state only; never dump cloud rows or SDK messages.
    const known = /^Cloud progress status [0-8]$/.test((error as Error).message);
    if (known) { throw new Error((error as Error).message); }
    if ((error as Error).message === 'Cloud fixture isolation violated') { throw new Error('Synthetic fixture isolation rejected the remote table; no snapshot or upload performed'); }
    throw new Error('Synthetic Huawei progress exchange did not complete');
  }
}
// Separate runner only; the production UI/source and default List.test stay unchanged.
export default function round3HuaweiCloudFixture(): void {
  describe('Round3HuaweiCloudFixture', () => {
    it('pullProbe', 0, async () => {
      const result = await exchangeFixture('approved-pull-only-v1', false);
      expect(result.uploaded).assertEqual(0);
      console.info('R3HUAWEI_FIXTURE_PULL status=success fixturePresent=' + (exactFixture(result.merged) ? 1 : 0));
    });
    it('pushSynthetic', 0, async () => {
      const result = await exchangeFixture('approved-synthetic-push-v1', true);
      // One fixed synthetic row, never real local progress. If already present,
      // do not misreport an unchanged pull as a fresh upload.
      expect(result.uploaded).assertEqual(1);
      expect(exactFixture(result.merged)).assertTrue();
      console.info('R3HUAWEI_FIXTURE_PUSH status=success uploaded=1');
    });
    it('verifyFreshPull', 0, async () => {
      const result = await exchangeFixture('approved-pull-verify-v1', false);
      expect(result.uploaded).assertEqual(0);
      expect(exactFixture(result.merged)).assertTrue();
      console.info('R3HUAWEI_FIXTURE_VERIFY status=success uploaded=0');
    });
  });
}

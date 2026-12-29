import { describe, it } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { bundleManager, common } from '@kit.AbilityKit';
import { deviceInfo } from '@kit.BasicServicesKit';
import { Round3WebDavSyntheticFixtureService } from './Round3WebDavSyntheticFixtureService';

async function confirmedFixtureContext(): Promise<common.Context> {
  const args = abilityDelegatorRegistry.getArguments();
  // The coordinator supplies this token only after explicit permission for
  // one isolated synthetic WebDAV file operation; token is not user consent.
  if (args.bundleName !== 'com.yueting.reader' || (args.parameters['webDavFixtureConsent'] !== 'approved-webdav-synthetic-v1' && args.parameters['-s webDavFixtureConsent'] !== 'approved-webdav-synthetic-v1')) {
    throw new Error('Explicit WebDAV synthetic fixture authorization parameter required');
  }
  const info = await bundleManager.getBundleInfoForSelf(bundleManager.BundleFlag.GET_BUNDLE_INFO_WITH_APPLICATION);
  if (info.appInfo.appProvisionType !== 'debug' || deviceInfo.sdkApiVersion < 23) {
    throw new Error('Debug signed API23+ fixture required; no request performed');
  }
  return abilityDelegatorRegistry.getAbilityDelegator().getAppContext().createModuleContext('entry');
}

export default function round3WebDavSyntheticFixture(): void {
  describe('Round3WebDavSyntheticFixture', () => {
    it('roundTripAndCleanup',0,async () => {
      try {
        const context = await confirmedFixtureContext();
        await Round3WebDavSyntheticFixtureService.run(context);
        console.info('R3WEBDAV_FIXTURE status=success created=1 verified=1 deleted=1 absent=1');
      } catch (e) {
        const message = (e as Error).message;
        // Only this tightly bounded, synthetic-only status may appear in
        // test logs; native error bodies, URL, credentials and JSON never do.
        if (/^WebDAV fixture failed (?:stage=(?:config|head|put|read|delete|verifyAbsent) status=(?:0|[1-5][0-9]{2}) possibleFixtureRemaining=[01](?: fixtureId=[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})?|stage=read status=200 possibleFixtureRemaining=1 fixtureId=[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12} resultKind=(?:unknown|buffer|string|other) expectedBytes=[0-9]{1,5} actualBytes=[0-9]{1,5} bytesMatch=[01] length=(?:unknown|absent|match|mismatch|invalid) encoding=(?:unknown|absent|identity|other|invalid) etag=(?:unknown|absent|strong|weakOrInvalid|invalid))$/.test(message)) {
          console.info('R3WEBDAV_FIXTURE status=failed '+message);
          throw new Error(message);
        }
        throw new Error('WebDAV fixture status unavailable; no additional request or cleanup authorized');
      }
    });
  });
}

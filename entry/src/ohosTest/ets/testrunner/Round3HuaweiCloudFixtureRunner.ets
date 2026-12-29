import { abilityDelegatorRegistry, TestRunner } from '@kit.TestKit';
import { Hypium } from '@ohos/hypium';
import round3HuaweiCloudFixture from '../test/Round3HuaweiCloudFixture.test';

// Deliberately not imported by OpenHarmonyTestRunner/List.test.
// Only invoke this dedicated runner with one authorized test case/token.
export default class Round3HuaweiCloudFixtureRunner implements TestRunner {
  onPrepare(): void {}
  onRun(): void {
    Hypium.hypiumTest(abilityDelegatorRegistry.getAbilityDelegator(), abilityDelegatorRegistry.getArguments(), round3HuaweiCloudFixture);
  }
}

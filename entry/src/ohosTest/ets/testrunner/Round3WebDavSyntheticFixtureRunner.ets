import { abilityDelegatorRegistry, TestRunner } from '@kit.TestKit';
import { Hypium } from '@ohos/hypium';
import round3WebDavSyntheticFixture from '../test/Round3WebDavSyntheticFixture.test';

// Not part of standard tests. Only the single explicitly permitted synthetic
// fixture class may be invoked with its separate authorization token.
export default class Round3WebDavSyntheticFixtureRunner implements TestRunner {
  onPrepare(): void {}
  onRun(): void {
    Hypium.hypiumTest(abilityDelegatorRegistry.getAbilityDelegator(),abilityDelegatorRegistry.getArguments(),round3WebDavSyntheticFixture);
  }
}

import { describe, it } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { preferences } from '@kit.ArkData';
import { Library } from '../../../main/ets/service/Library';

// Reproduces the preference written by builds before bottom alignment became default-on:
// bottomAlign=false without a readerBottomAlignRevision key.
export default function readerBottomAlignFixture(): void {
  describe('ReaderBottomAlignFixture', () => {
    it('prepareLegacyOff', 0, async () => {
      let context = Library.context;
      if (!context) {
        const delegator = abilityDelegatorRegistry.getAbilityDelegator();
        const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
        await delegator.addAbilityMonitor(monitor);
        await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
        const ability = await delegator.waitAbilityMonitor(monitor, 10000);
        context = ability.context;
        await Library.init(context);
        await delegator.removeAbilityMonitor(monitor);
      }
      const pref = await preferences.getPreferences(context, { name: 'reading' });
      await pref.put('bottomAlign', false);
      await pref.delete('readerBottomAlignRevision');
      await pref.flush();
      if (await pref.has('readerBottomAlignRevision') || (await pref.get('bottomAlign', true)) !== false) {
        throw new Error('Could not create the legacy bottom-alignment preference state');
      }
      console.info('JYFIXTURE bottomAlign legacy off revision absent');
    });
  });
}

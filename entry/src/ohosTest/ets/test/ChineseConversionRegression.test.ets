import { describe, it, expect, beforeAll } from '@ohos/hypium';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { Library } from '../../../main/ets/service/Library';
import { ChineseText } from '../../../main/ets/service/ChineseText';
import { convertToTraditional, convertWithAnchors } from '../../../main/ets/service/ChineseConversion';
import { replaceText } from '../../../main/ets/service/Replacements';

export default function chineseConversionRegressionTest(): void {
  describe('ChineseConversionRegression', () => {
    beforeAll(async () => {
      if (Library.context) { return; }
      const delegator = abilityDelegatorRegistry.getAbilityDelegator();
      const monitor: abilityDelegatorRegistry.AbilityMonitor = { abilityName: 'EntryAbility' };
      await delegator.addAbilityMonitor(monitor);
      await delegator.startAbility({ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' });
      const ability = await delegator.waitAbilityMonitor(monitor, 10000);
      await Library.init(ability.context);
      await delegator.removeAbilityMonitor(monitor);
    });
    it('loadsLocalTablesAndConvertsPublicText', 0, async () => {
      const table = await ChineseText.ensure();
      expect(table.characters.size >= 4000).assertTrue();
      expect(table.phrases.size >= 49000).assertTrue();
      const source = '书店门口，头发发展，皇后台湾干净，一只面条，后面里面干杯。';
      const converted = convertToTraditional(source, table);
      expect(converted.text.includes('書店門口')).assertTrue();
      expect(converted.text.includes('頭髮發展')).assertTrue();
      expect(converted.text.includes('皇后臺灣')).assertTrue();
      expect(converted.text.includes('乾淨')).assertTrue();
      expect(converted.text.includes('一隻麪條')).assertTrue();
      expect(converted.text.includes('後面裏面乾杯')).assertTrue();
      expect(converted.anchors.length).assertEqual(converted.text.length + 1);
      expect(converted.anchors[0]).assertEqual(0);
      expect(converted.anchors[converted.anchors.length - 1]).assertEqual(source.length);
    });
    it('conversionAnchorsComposeWithReplacementAnchors', 0, async () => {
      const table = await ChineseText.ensure();
      const replaced = replaceText('甲书店。', [{ from: '甲', to: '头发' }]);
      const converted = convertWithAnchors(replaced.text, replaced.anchors, table);
      expect(replaced.text).assertEqual('头发书店。');
      expect(converted.text).assertEqual('頭髮書店。');
      expect(converted.anchors[2]).assertEqual(1);
      expect(converted.anchors[converted.anchors.length - 1]).assertEqual(4);
    });
  });
}

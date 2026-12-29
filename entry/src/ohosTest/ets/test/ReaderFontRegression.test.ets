import { describe, it, expect } from '@ohos/hypium';
import { BlockTextLayout, measureBlockHeight } from '../../../main/ets/service/TextLayout';
import { SystemFontCatalog, ReaderFontOption } from '../../../main/ets/service/FontCatalog';

export default function readerFontRegressionTest(): void {
  describe('ReaderFontRegression', () => {
    it('catalogOffersInstalledChineseReadingFonts', 0, async () => {
      const options: ReaderFontOption[] = await SystemFontCatalog.available();
      console.info('JYFONT installed=' + options.map((option: ReaderFontOption) => option.detail).join(' | '));
      expect(options.length > 1).assertTrue();
      expect(options[0].family).assertEqual('');
      expect(options.some((option: ReaderFontOption) => option.family === 'HarmonyOS Sans SC')).assertTrue();
      expect(SystemFontCatalog.supports('', options)).assertTrue();
      expect(SystemFontCatalog.supports('Not installed CJK face', options)).assertFalse();
      expect(SystemFontCatalog.labelFor('', options)).assertEqual('系统字体');
      expect(SystemFontCatalog.renderFamily('')).assertEqual('HarmonyOS Sans');
    });
    it('paragraphMeasurementUsesChosenFamily', 0, () => {
      const sample = '山风与书页，HarmonyOS 中文排版 1234567890。清晨的山路通向远方，阅读让平静的日子有了新的方向。';
      const measure = (family: string, width: number): number => {
        const layout = new BlockTextLayout();
        layout.fontSize = 32; layout.lineHeight = 52; layout.width = width; layout.indent = 64; layout.fontFamily = family;
        return measureBlockHeight(sample, layout);
      };
      // The same paragraph occupies a different number of fixed-height lines
      // at these widths, proving the measurement really used the chosen face.
      const system = measure('', 340);
      expect(system).assertEqual(measure('HarmonyOS Sans', 340));
      expect(system).assertEqual(312);
      expect(measure('HarmonyOS Sans SC', 340)).assertEqual(260);
      expect(measure('HarmonyOS Sans TC', 436)).assertEqual(208);
      expect(measure('Noto Sans CJK JP', 436)).assertEqual(260);
      expect(measure('Noto Sans CJK KR', 436)).assertEqual(260);
      console.info('JYFONT measured system=' + system + ' sc340=' + measure('HarmonyOS Sans SC', 340) + ' sc436=' + measure('HarmonyOS Sans SC', 436) + ' jp436=' + measure('Noto Sans CJK JP', 436));
    });
  });
}

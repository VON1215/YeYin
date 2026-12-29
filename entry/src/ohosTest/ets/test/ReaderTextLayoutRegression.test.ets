import { describe, it, expect } from '@ohos/hypium';
import { BlockTextLayout, measureBlockHeight, RichBlockLayout, RichTextSpanLayout, measureRichBlock } from '../../../main/ets/service/TextLayout';

export default function readerTextLayoutRegressionTest(): void {
  describe('ReaderTextLayoutRegression', () => {
    it('paragraphMeasurementAppliesLeadingCompressionAndHangingPunctuation', 0, () => {
      const layout = new BlockTextLayout();
      layout.fontSize = 100; layout.lineHeight = 120; layout.width = 250; layout.indent = 0;
      layout.hangingPunctuation = false; layout.leadingCompression = false;
      const plainLeading = measureBlockHeight('「甲甲甲。', layout);
      layout.leadingCompression = true;
      const compressedLeading = measureBlockHeight('「甲甲甲。', layout);
      expect(compressedLeading < plainLeading).assertTrue();
      expect(compressedLeading % layout.lineHeight).assertEqual(0);
      expect(plainLeading % layout.lineHeight).assertEqual(0);
      layout.leadingCompression = false; layout.hangingPunctuation = false; layout.width = 300;
      const plainHanging = measureBlockHeight('甲甲甲。', layout);
      layout.hangingPunctuation = true;
      const hanging = measureBlockHeight('甲甲甲。', layout);
      expect(hanging < plainHanging).assertTrue();
      expect(plainHanging - hanging).assertEqual(layout.lineHeight);
    });
    it('richMixedFontMeasureNeverUnderbudgetsVisibleLineHeight', 0, () => {
      const layout = new RichBlockLayout(); layout.fontSize = 48; layout.lineHeight = 82;
      layout.width = 340; layout.indent = 96; layout.align = 'right';
      const span = new RichTextSpanLayout(); span.start = 5; span.end = 14; span.fontSize = 70; span.weight = 700; span.italic = true;
      layout.spans = [span];
      const sample: string = '原创青石桥图文校验中的第二行正文需要完整显示，纸船经过波纹后继续驶向岸边。';
      const measurement = measureRichBlock(sample, layout);
      expect(measurement.lineCount > 1).assertTrue();
      expect(measurement.height >= measurement.lineCount * layout.lineHeight).assertTrue();
      expect(Number.isInteger(measurement.height)).assertTrue();
      const continuation = measureRichBlock(sample.substring(7), layout, 7);
      expect(continuation.lineCount > 0 && continuation.height >= continuation.lineCount * layout.lineHeight).assertTrue();
    });
    it('blockMeasurementHonorsLineHeightIndentAndEmptyText', 0, () => {
      const layout = new BlockTextLayout();
      layout.fontSize = 70; layout.lineHeight = 126; layout.width = 1140; layout.indent = 140;
      const text = '清晨的山路通向远方，阅读让平静的日子有了新的方向。清晨的山路通向远方，阅读让平静的日子有了新的方向。';
      const height = measureBlockHeight(text, layout);
      expect(height > 0).assertTrue();
      expect(height % layout.lineHeight).assertEqual(0);
      layout.indent = 0;
      expect(measureBlockHeight(text, layout) <= height).assertTrue();
      expect(measureBlockHeight('', layout)).assertEqual(0);
    });
  });
}

import { text } from '@kit.ArkGraphics2D';
import { deviceInfo } from '@kit.BasicServicesKit';
import { BlockMeasurement } from './Pagination';

export class BlockTextLayout {
  fontSize: number = 0;
  lineHeight: number = 0;
  letterSpacing: number = 0;
  indent: number = 0;
  width: number = 0;
  weight: number = 400;
  justify: boolean = true;
  leadingCompression: boolean = true;
  hangingPunctuation: boolean = true;
  fontFamily: string = '';
}

export function measureBlock(content: string, layout: BlockTextLayout, room?: number): BlockMeasurement {
  if (!content) { return { height: 0, lineCount: 0 }; }
  const weight = layout.weight >= 600 ? text.FontWeight.W600 : layout.weight >= 500 ? text.FontWeight.W500 : text.FontWeight.W400;
  const style: text.TextStyle = {
    fontSize: layout.fontSize,
    fontWeight: weight,
    lineHeightMaximum: layout.lineHeight,
    lineHeightMinimum: layout.lineHeight,
    letterSpacing: layout.letterSpacing,
    locale: 'zh-Hans'
  };
  if (layout.fontFamily) { style.fontFamilies = [layout.fontFamily]; }
  const paragraphStyle: text.ParagraphStyle = {
    textStyle: style,
    align: layout.justify ? text.TextAlign.JUSTIFY : text.TextAlign.START,
    wordBreak: text.WordBreak.NORMAL,
    breakStrategy: text.BreakStrategy.GREEDY,
    firstLineHeadIndent: layout.indent
  };
  // Match the runtime Text modifier; old ParagraphBuilder must not receive unavailable fields.
  if (deviceInfo.sdkApiVersion >= 23) { paragraphStyle.compressHeadPunctuation = layout.leadingCompression; }
  if (deviceInfo.sdkApiVersion >= 26) { paragraphStyle.punctuationOverflow = layout.hangingPunctuation; }
  const builder = new text.ParagraphBuilder(paragraphStyle, text.FontCollection.getGlobalInstance());
  builder.pushStyle(style);
  builder.addText(content);
  const paragraph = builder.build();
  paragraph.layoutSync(layout.width);
  const height = paragraph.getHeight();
  const lineCount = paragraph.getLineCount();
  const result: BlockMeasurement = { height: height, lineCount: lineCount };
  // Native text ranges are candidates only; the paginator validates them.
  if (deviceInfo.sdkApiVersion >= 12 && typeof room === 'number' && height > room && lineCount > 0 &&
      /^[\u0009\u0020-\u007E\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uFF00-\uFFEF]*$/.test(content)) {
    try {
      const line = Math.max(0, Math.min(lineCount, Math.floor(room * lineCount / height)));
      result.fitHint = line <= 0 ? 0 : paragraph.getActualTextRange(line - 1, true).end;
    } catch (_) {}
  }
  return result;
}
export function measureBlockHeight(content: string, layout: BlockTextLayout): number {
  return measureBlock(content, layout).height;
}

// Rich EPUB paragraphs may mix font sizes, weights and italics inside one
// paragraph.  The same ParagraphBuilder is fed one pushStyle/addText pair per
// run so pagination measures exactly what the Text/Span renderer draws.
export class RichTextSpanLayout {
  start: number = 0;
  end: number = 0;
  fontSize: number = 0;
  weight: number = 400;
  italic: boolean = false;
}

export class RichBlockLayout {
  fontSize: number = 0;
  lineHeight: number = 0;
  letterSpacing: number = 0;
  indent: number = 0;
  width: number = 0;
  weight: number = 400;
  italic: boolean = false;
  justify: boolean = true;
  align: string = '';
  leadingCompression: boolean = true;
  hangingPunctuation: boolean = true;
  fontFamily: string = '';
  spans: RichTextSpanLayout[] = [];
}

function richWeight(weight: number): text.FontWeight {
  if (weight >= 700) { return text.FontWeight.W700; }
  if (weight >= 600) { return text.FontWeight.W600; }
  if (weight >= 500) { return text.FontWeight.W500; }
  return text.FontWeight.W400;
}

function richTextStyle(layout: RichBlockLayout, fontSize: number, weight: number, italic: boolean): text.TextStyle {
  const style: text.TextStyle = {
    fontSize: fontSize,
    fontWeight: richWeight(weight),
    // Match ArkUI Text.lineHeight even on API20, where min/max line-height
    // fields are unavailable. The font-sized scale applies to each run.
    heightOnly: true,
    heightScale: fontSize > 0 && layout.lineHeight > 0 ? layout.lineHeight / fontSize : 1,
    letterSpacing: layout.letterSpacing,
    locale: 'zh-Hans'
  };
  if (deviceInfo.sdkApiVersion >= 21) {
    style.lineHeightMaximum = layout.lineHeight;
    style.lineHeightMinimum = layout.lineHeight;
  }
  if (italic) { style.fontStyle = text.FontStyle.ITALIC; }
  if (layout.fontFamily) { style.fontFamilies = [layout.fontFamily]; }
  return style;
}
function richTextAlign(layout: RichBlockLayout): text.TextAlign {
  if (layout.align === 'center') { return text.TextAlign.CENTER; }
  if (layout.align === 'end' || layout.align === 'right') { return text.TextAlign.END; }
  if (layout.align === 'start' || layout.align === 'left') { return text.TextAlign.START; }
  if (layout.align === 'justify') { return text.TextAlign.JUSTIFY; }
  return layout.justify ? text.TextAlign.JUSTIFY : text.TextAlign.START;
}

export function measureRichBlock(content: string, layout: RichBlockLayout, offset: number = 0, room?: number): BlockMeasurement {
  if (!content) { return { height: 0, lineCount: 0 }; }
  const baseStyle = richTextStyle(layout, layout.fontSize, layout.weight, layout.italic);
  const paragraphStyle: text.ParagraphStyle = {
    textStyle: baseStyle,
    align: richTextAlign(layout),
    wordBreak: text.WordBreak.NORMAL,
    breakStrategy: text.BreakStrategy.GREEDY,
    firstLineHeadIndent: layout.indent
  };
  // Match the runtime Text modifier; old ParagraphBuilder must not receive unavailable fields.
  if (deviceInfo.sdkApiVersion >= 23) { paragraphStyle.compressHeadPunctuation = layout.leadingCompression; }
  if (deviceInfo.sdkApiVersion >= 26) { paragraphStyle.punctuationOverflow = layout.hangingPunctuation; }
  const builder = new text.ParagraphBuilder(paragraphStyle, text.FontCollection.getGlobalInstance());
  const end = offset + content.length;
  let cursor = 0;
  for (const span of layout.spans) {
    const start = Math.max(span.start, offset) - offset;
    const finish = Math.min(span.end, end) - offset;
    if (finish <= 0 || start >= content.length || finish <= start) { continue; }
    const from = Math.max(cursor, start);
    if (from > cursor) {
      builder.pushStyle(baseStyle);
      builder.addText(content.substring(cursor, from));
      cursor = from;
    }
    if (finish > cursor) {
      builder.pushStyle(richTextStyle(layout, span.fontSize, span.weight, span.italic));
      builder.addText(content.substring(cursor, finish));
      cursor = finish;
    }
  }
  if (cursor < content.length) {
    builder.pushStyle(baseStyle);
    builder.addText(content.substring(cursor));
  }
  const paragraph = builder.build();
  paragraph.layoutSync(layout.width);
  const lineCount = paragraph.getLineCount();
  // A fixed-height ArkUI Text box must not underbudget any of its visible
  // lines; round the native physical-pixel result upward before vp conversion.
  const height = Math.ceil(Math.max(paragraph.getHeight(), Math.max(0, layout.lineHeight) * lineCount));
  const result: BlockMeasurement = { height, lineCount };
  // Called only for the rich paginator's uniform/simple prefix probe. The
  // actual candidate is measured again; this range does not publish a page.
  if (deviceInfo.sdkApiVersion >= 12 && typeof room === 'number' && height > room && lineCount > 0 &&
      /^[\u0009\u0020-\u007E\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uFF00-\uFFEF]*$/.test(content)) {
    try {
      const line = Math.max(0, Math.min(lineCount, Math.floor(room * lineCount / height)));
      result.fitHint = line <= 0 ? 0 : paragraph.getActualTextRange(line - 1, true).end;
    } catch (_) {}
  }
  return result;
}

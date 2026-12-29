import { deviceInfo } from '@kit.BasicServicesKit';

/** Keep the optional Text rendering features aligned with TextLayout's
 * ParagraphStyle capabilities without invoking unavailable methods on API20. */
export class PunctuationModifier implements AttributeModifier<TextAttribute> {
  applyNormalAttribute(instance: TextAttribute): void {
    if (deviceInfo.sdkApiVersion >= 23) { instance.compressLeadingPunctuation(true); }
    if (deviceInfo.sdkApiVersion >= 26) { instance.punctuationOverflow(true); }
  }
}

import { text } from '@kit.ArkGraphics2D';
import { Font } from '@kit.ArkUI';
import { BUNDLED_READER_FONTS, BundledReaderFont, downloadFontForKey } from '../model/ReaderTypography';

/** A reading font that is both offered in the picker and safe to persist. */
export interface ReaderFontOption {
  key: string;
  label: string;
  /** Empty selects the device's default font. */
  family: string;
  detail: string;
  downloadable?: boolean;
  installed?: boolean;
  /** File is installed independently of whether its alias is loaded in this process. */
  registered?: boolean;
}

export const DEFAULT_READER_FONT: string = 'HarmonyOS Sans';

/**
 * N91/N93: the picker offers the device default plus five bundled reading
 * faces (宋体 / 黑体 / 楷体 / 仿宋 / 楷体). The old system-family list was
 * removed because several installed Noto/HarmonyOS faces were visually near
 * duplicates and some Noto CJK families were not usable by the text engine.
 * External fonts imported by the reader are appended by ReaderFontStore.
 */
export class SystemFontCatalog {
  private static cache: ReaderFontOption[] | null = null;
  private static registeredFamilies: Set<string> = new Set<string>();

  static systemOption(): ReaderFontOption {
    return { key: 'system', label: '系统字体', family: '', detail: DEFAULT_READER_FONT, registered: true };
  }

  static async available(): Promise<ReaderFontOption[]> {
    if (SystemFontCatalog.cache) { return SystemFontCatalog.cache; }
    SystemFontCatalog.cache = SystemFontCatalog.enumerate();
    return SystemFontCatalog.cache;
  }

  private static enumerate(): ReaderFontOption[] {
    const options: ReaderFontOption[] = [SystemFontCatalog.systemOption()];
    for (const font of BUNDLED_READER_FONTS) {
      options.push(SystemFontCatalog.downloadOption(font, false));
    }
    return options;
  }

  static downloadOption(font: BundledReaderFont, installed: boolean, registered: boolean = false): ReaderFontOption {
    const asset = downloadFontForKey(font.key);
    const metadata = asset ? (asset.size / 1048576).toFixed(1) + ' MB · ' + asset.license : '';
    return { key: font.key, label: font.label, family: font.family, detail: installed ? font.detail + ' · ' + metadata : metadata,
      downloadable: true, installed: installed, registered: installed && registered };
  }

  /**
   * Registers one font alias for both consumers:
   * - the global FontCollection (synchronous; used by pagination measurement
   *   and by the paragraph builder), and
   * - the ArkUI font manager (used by Text.fontFamily for previews/body).
   * Returns false when the font file itself cannot be loaded.
   */
  static registerFont(uiFont: Font, family: string, source: string | Resource): boolean {
    if (SystemFontCatalog.registeredFamilies.has(family)) { return true; }
    try {
      text.FontCollection.getGlobalInstance().loadFontSync(family, source);
    } catch (_) {
      return false;
    }
    try {
      uiFont.registerFont({ familyName: family, familySrc: source });
    } catch (_) {
      // The text-engine registration above already covers pagination
      // measurement; an ArkUI-side refusal must not make the font unusable.
    }
    SystemFontCatalog.registeredFamilies.add(family);
    return true;
  }

  static supports(family: string, options: ReaderFontOption[]): boolean {
    if (!family) { return true; }
    return options.some((option: ReaderFontOption) => option.family === family && option.installed !== false);
  }

  /** True once the alias has been registered in this process (even if its registry save later failed). */
  static isRegistered(family: string): boolean {
    return SystemFontCatalog.registeredFamilies.has(family);
  }

  static labelFor(family: string, options: ReaderFontOption[]): string {
    if (!family) { return SystemFontCatalog.systemOption().label; }
    const match = options.find((option: ReaderFontOption) => option.family === family);
    return match ? match.label + (match.installed === false ? '（未下载）' : '') : family;
  }

  static renderFamily(family: string): string {
    return family ? family : DEFAULT_READER_FONT;
  }
}

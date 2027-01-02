import { appUiText } from '../service/AppUiText';
import { Library } from '../service/Library';
import { SystemFontCatalog } from '../service/FontCatalog';
import { contrastRatio, readableTextColor } from '../model/ColorContrast';
import { COLOR_WHEEL_GAP, COLOR_WHEEL_PADDING } from '../model/ListeningPanelLayout';
import { normalizeReaderHex } from '../model/HsvColorLayout';
import { AppIcon } from './AppIcon';
import { HsvColorPicker } from './HsvColorPicker';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';

// R2-04 (N101): the speech-highlight editor now uses the same HSV rectangle
// and vertical brightness bar as the background chooser. Back lives at the
// top-left and the confirm action at the top-right; the old bottom cancel/save
// row is gone. The preview deliberately reuses the reader's current font size,
// line height, letter spacing, family and body inset so it reads as the same
// highlighted passage rather than a separate sample chip.
@Component
export struct ColorWheel {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @Prop initialColor: string = '#dce6c9';
  @Prop outerInset: number = 16;
  onSave: (color: string) => void = (): void => {};
  onCancel: () => void = (): void => {};
  @State private draftColor: string = '#dce6c9';
  @Prop themeKey: string = APP_UI_THEME_KEY;
  @StorageProp('appUiResolvedThemeKey') uiThemeKey: string = APP_UI_THEME_KEY;
  private resolvedThemeKey(): string { return this.themeKey === APP_UI_THEME_KEY ? this.uiThemeKey : this.themeKey; }
  private tv(): AppThemeTokens { return appThemeFor(this.resolvedThemeKey()); }

  aboutToAppear(): void {
    this.draftColor = normalizeReaderHex(this.initialColor) || '#dce6c9';
  }

  private previewTextColor(): string {
    return readableTextColor(this.draftColor, '#29382f', '#f1f4eb');
  }

  private previewContrastLabel(): string {
    return contrastRatio(this.previewTextColor(), this.draftColor).toFixed(2) + ':1';
  }

  private previewFontSize(): number {
    return Library.style.fontSize;
  }

  private previewLineHeight(): number {
    return Library.style.fontSize + Library.style.lineSpacing;
  }

  private previewLetterSpacing(): number {
    return Library.style.letterSpacing;
  }

  private previewFontFamily(): string {
    return SystemFontCatalog.renderFamily(Library.style.fontFamily);
  }

  // The preview is the same column width as the reader body: subtract the
  // sheet's current outer inset and this card's padding from horizontalMargin.
  private previewInset(): number {
    return Math.max(0, Library.style.horizontalMargin - this.outerInset - COLOR_WHEEL_PADDING);
  }

  build() {
    Column({ space: COLOR_WHEEL_GAP }) {
      Row({ space: 8 }) {
        Stack() {
          Button({ type: ButtonType.Circle }) {
            AppIcon({ themeKey: this.themeKey, name: 'chevron-left', iconSize: 22 })
          }
          .id('highlightColorClose')
          .width(44).height(44)
          .padding(0).backgroundColor(Color.Transparent)
          .accessibilityText(appUiText('返回高亮颜色列表', this.appUiLanguage))
          .onClick(() => this.onCancel())
        }
        .id('highlightColorCancel')
        .width(44).height(44)

        Column({ space: 2 }) {
          Text(appUiText('朗读高亮颜色', this.appUiLanguage)).fontSize(18).fontWeight(FontWeight.Medium).fontColor(this.tv().text)
          Text(appUiText('拖动色块选区，滑动明度条调深浅', this.appUiLanguage)).fontSize(12).fontColor(this.tv().muted)
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)

        Button({ type: ButtonType.Circle }) {
          AppIcon({ themeKey: this.themeKey, name: 'check', iconSize: 22, light: true })
        }
        .id('highlightColorSave')
        .width(44).height(44)
        .backgroundColor(this.tv().primary)
        .accessibilityText(appUiText('保存朗读高亮颜色', this.appUiLanguage))
        .onClick(() => this.onSave(this.draftColor))
      }.width('100%').alignItems(VerticalAlign.Center)

      HsvColorPicker({
        themeKey: this.themeKey,
        color: $draftColor,
        // Keep the long-standing N73/N84 automation id for the main color
        // target; it now addresses the shared HSV rectangle instead of the
        // retired circular wheel.
        rectId: 'highlightColorWheel',
        brightnessId: 'highlightBrightness',
        hexInputId: 'speechHighlightHex',
        rgbId: 'speechHighlightRgb',
        dotId: 'speechHighlightDot'
      })

      Text() {
        Span('正在朗读这段文字')
          .fontColor(this.previewTextColor())
          .textBackgroundStyle({ color: this.draftColor, radius: 3 })
      }
      .id('speechHighlightDraft')
      .fontSize(this.previewFontSize())
      .fontFamily(this.previewFontFamily())
      .lineHeight(this.previewLineHeight())
      .letterSpacing(this.previewLetterSpacing())
      .fontColor(this.previewTextColor())
      .width('100%')
      .padding({ left: this.previewInset(), right: this.previewInset() })
      .maxLines(3)
      .textOverflow({ overflow: TextOverflow.Ellipsis })
      .accessibilityText(appUiText('正在朗读这段文字预览，背景颜色 ', this.appUiLanguage) + this.draftColor + '，文字对比度 ' +
        this.previewContrastLabel() + '，与正文相同字号行距')
    }
    .id('highlightColorCard')
    .padding(COLOR_WHEEL_PADDING)
    .width('100%')
    .backgroundColor(this.tv().surface)
    .borderRadius(20)
  }
}

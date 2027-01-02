import { appUiText } from '../service/AppUiText';
import { hexHsv, hsvHex, HsvColor } from '../service/ColorValues';
import {
  HSV_PICKER_BAR_HIT_WIDTH,
  HSV_PICKER_BAR_THUMB,
  HSV_PICKER_BAR_WIDTH,
  HSV_PICKER_GAP,
  HSV_PICKER_RECT_HEIGHT,
  HSV_PICKER_RECT_RADIUS,
  HSV_PICKER_RECT_THUMB,
  hsvBrightnessForY,
  hsvBrightnessThumbY,
  hsvRectSelection,
  hsvRectThumb,
  normalizeReaderHex,
  rgbLabel
} from '../model/HsvColorLayout';
import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';

// R2-04 (N99/N101): one compact HSV picker shared by the reader background
// chooser and the speech-highlight color editor. The left rectangle edits hue
// (x) and saturation (y); the right vertical bar edits brightness. A black
// translucent overlay on the rectangle previews the current brightness.
@Component
export struct HsvColorPicker {
  @StorageProp('appUiLanguage') appUiLanguage: string = '';
  @Link color: string;
  @Prop rectId: string = 'hsvColorRect';
  @Prop brightnessId: string = 'hsvBrightnessBar';
  @Prop hexInputId: string = 'hsvHexInput';
  @Prop rgbId: string = 'hsvRgbText';
  @Prop dotId: string = 'hsvColorDot';
  onColorChange?: (color: string) => void = (): void => {};

  @State private hue: number = 0;
  @State private saturation: number = 0.7;
  @State private valueLevel: number = 0.9;
  @State private rectWidth: number = 236;
  @State private hexText: string = '#dce6c9';
  @State private hexError: string = '';
  @Prop themeKey: string = APP_UI_THEME_KEY;
  @StorageProp('appUiResolvedThemeKey') uiThemeKey: string = APP_UI_THEME_KEY;
  private resolvedThemeKey(): string { return this.themeKey === APP_UI_THEME_KEY ? this.uiThemeKey : this.themeKey; }
  private tv(): AppThemeTokens { return appThemeFor(this.resolvedThemeKey()); }

  aboutToAppear(): void {
    const normalized: string = normalizeReaderHex(this.color) || '#dce6c9';
    this.applyColor(normalized);
    if (this.color !== normalized) {
      this.color = normalized;
    }
  }

  private applyColor(normalized: string): void {
    const hsv: HsvColor = hexHsv(normalized);
    this.hue = hsv.h;
    this.saturation = hsv.s;
    this.valueLevel = hsv.v;
    this.hexText = normalized.toUpperCase();
    this.hexError = '';
  }

  private currentColor(): string {
    return hsvHex(this.hue, this.saturation, this.valueLevel);
  }

  private acceptStateColor(): void {
    const next: string = this.currentColor();
    this.color = next;
    this.hexText = next.toUpperCase();
    this.hexError = '';
    if (this.onColorChange) {
      this.onColorChange(next);
    }
  }

  private handleRectTouch(event: TouchEvent): void {
    event.stopPropagation();
    if (event.type === TouchType.Up || event.type === TouchType.Cancel) { return; }
    const point = event.touches[0];
    if (!point) { return; }
    const next = hsvRectSelection(point.x, point.y, this.rectWidth, HSV_PICKER_RECT_HEIGHT);
    this.hue = next.h;
    this.saturation = next.s;
    this.acceptStateColor();
  }

  private handleBrightnessTouch(event: TouchEvent): void {
    event.stopPropagation();
    if (event.type === TouchType.Up || event.type === TouchType.Cancel) { return; }
    const point = event.touches[0];
    if (!point) { return; }
    this.valueLevel = hsvBrightnessForY(point.y, HSV_PICKER_RECT_HEIGHT);
    this.acceptStateColor();
  }

  private onHexChange(value: string): void {
    this.hexText = value;
    const normalized: string = normalizeReaderHex(value);
    if (!normalized) {
      this.hexError = '请输入 6 位十六进制颜色';
      return;
    }
    this.hexError = '';
    const hsv: HsvColor = hexHsv(normalized);
    this.hue = hsv.h;
    this.saturation = hsv.s;
    this.valueLevel = hsv.v;
    this.color = normalized;
    if (this.onColorChange) {
      this.onColorChange(normalized);
    }
  }

  private commitHexInput(): void {
    const normalized: string = normalizeReaderHex(this.hexText);
    if (!normalized) {
      this.hexText = this.currentColor().toUpperCase();
      this.hexError = '';
      return;
    }
    this.applyColor(normalized);
    this.color = normalized;
    if (this.onColorChange) {
      this.onColorChange(normalized);
    }
  }

  build() {
    Column({ space: 8 }) {
      Row({ space: HSV_PICKER_GAP }) {
        Stack({ alignContent: Alignment.TopStart }) {
          Row().width('100%').height('100%').linearGradient({
            angle: 90,
            colors: [['#ff0000', 0], ['#ffff00', 1 / 6], ['#00ff00', 2 / 6], ['#00ffff', 3 / 6], ['#0000ff', 4 / 6], ['#ff00ff', 5 / 6], ['#ff0000', 1]]
          })
          Row().width('100%').height('100%').linearGradient({
            angle: 180,
            colors: [['#00ffffff', 0], ['#ffffffff', 1]]
          })
          Row().width('100%').height('100%').backgroundColor('#000000').opacity(1 - this.valueLevel)
          Circle().width(HSV_PICKER_RECT_THUMB).height(HSV_PICKER_RECT_THUMB).fill(this.currentColor()).stroke('#ffffff').strokeWidth(3)
            .position(hsvRectThumb(this.hue, this.saturation, this.rectWidth, HSV_PICKER_RECT_HEIGHT, HSV_PICKER_RECT_THUMB))
            .hitTestBehavior(HitTestMode.None)
        }
        .id(this.rectId)
        .height(HSV_PICKER_RECT_HEIGHT)
        .layoutWeight(1)
        .borderRadius(HSV_PICKER_RECT_RADIUS)
        .clip(true)
        .accessibilityText(appUiText('色块选区，当前色相 ', this.appUiLanguage) + Math.round(this.hue) + ' 度，饱和度 ' + Math.round(this.saturation * 100) + '%')
        .accessibilityDescription('左右拖动选择色相，上下拖动选择饱和度')
        .onTouch((event: TouchEvent) => this.handleRectTouch(event))
        .onAreaChange((_oldValue: Area, newValue: Area) => {
          const width: number = Number(newValue.width);
          if (width > 0) { this.rectWidth = width; }
        })

        Stack({ alignContent: Alignment.TopStart }) {
          Row().width(HSV_PICKER_BAR_WIDTH).height(HSV_PICKER_RECT_HEIGHT).borderRadius(HSV_PICKER_RECT_HEIGHT / 2)
            .linearGradient({
              angle: 180,
              colors: [[hsvHex(this.hue, this.saturation, 1), 0], [hsvHex(this.hue, this.saturation, 0), 1]]
            })
            .position({ x: (HSV_PICKER_BAR_HIT_WIDTH - HSV_PICKER_BAR_WIDTH) / 2, y: 0 })
          Circle().width(HSV_PICKER_BAR_THUMB).height(HSV_PICKER_BAR_THUMB).fill(this.currentColor()).stroke('#ffffff').strokeWidth(2.5)
            .position({
              x: (HSV_PICKER_BAR_HIT_WIDTH - HSV_PICKER_BAR_THUMB) / 2,
              y: hsvBrightnessThumbY(this.valueLevel, HSV_PICKER_RECT_HEIGHT, HSV_PICKER_BAR_THUMB)
            })
            .hitTestBehavior(HitTestMode.None)
        }
        .id(this.brightnessId)
        .width(HSV_PICKER_BAR_HIT_WIDTH)
        .height(HSV_PICKER_RECT_HEIGHT)
        .accessibilityText(appUiText('明度条，当前 ', this.appUiLanguage) + Math.round(this.valueLevel * 100) + '%')
        .accessibilityDescription('上下滑动调整明度')
        .onTouch((event: TouchEvent) => this.handleBrightnessTouch(event))
      }
      .width('100%')
      .height(HSV_PICKER_RECT_HEIGHT)
      .alignItems(VerticalAlign.Top)

      Row({ space: 6 }) {
        Text('HEX').fontSize(11).fontWeight(FontWeight.Medium).fontColor(this.tv().muted).width(28)
        TextInput({ text: this.hexText })
          .id(this.hexInputId)
          .layoutWeight(1)
          .height(44)
          .fontSize(13)
          .fontColor(this.tv().text)
          .backgroundColor(this.tv().field)
          .borderRadius(10)
          .padding({ left: 10, right: 10 })
          .maxLength(7)
          .border({ width: 1, color: this.hexError ? this.tv().dangerText : this.tv().border })
          .accessibilityText(appUiText('HEX 颜色值，可编辑', this.appUiLanguage))
          .onChange((value: string) => this.onHexChange(value))
          .onBlur(() => this.commitHexInput())
          .onSubmit(() => this.commitHexInput())
        Stack({ alignContent: Alignment.Center }) {
          Circle().width(22).height(22).fill(this.currentColor()).stroke('#ffffff').strokeWidth(1.5)
          Circle().width(22).height(22).fill('#00000000').stroke(this.tv().border).strokeWidth(0.8)
        }
        .id(this.dotId)
        .width(26)
        .height(44)
        .accessibilityText(appUiText('当前颜色圆点 ', this.appUiLanguage) + this.currentColor())
        .accessibilityDescription('修改 HEX 或拖动色块后实时更新')
      }
      .width('100%')
      .height(44)
      .alignItems(VerticalAlign.Center)

      Row({ space: 6 }) {
        Text('RGB').fontSize(11).fontWeight(FontWeight.Medium).fontColor(this.tv().muted).width(28)
        Text(rgbLabel(this.currentColor()))
          .id(this.rgbId)
          .fontSize(11)
          .fontColor(this.tv().muted)
          .layoutWeight(1)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .accessibilityText(appUiText('RGB 颜色值 ', this.appUiLanguage) + rgbLabel(this.currentColor()))
      }
      .width('100%')
      .height(20)
      .alignItems(VerticalAlign.Center)

      if (this.hexError) {
        Text(this.hexError).fontSize(10).fontColor(this.tv().dangerText).width('100%').height(14)
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}

import { APP_UI_THEME_KEY, appIconColor, appThemeFor, iconTintMatrix } from '../model/AppTheme';
import { resolveOfficialIconSymbol } from './SystemIconSymbols';
@Component
export struct AppIcon {
  @Prop name: string = 'list';
  @Prop iconSize: number = 22;
  // Only filled circular back controls opt into the centered vector glyph.
  @Prop centeredBack: boolean = false;
  @Prop centeredChevron: boolean = false;
  // Default neutral; explicit action state can be accent or danger.
  @Prop tone: string = 'normal';
  // Legacy meaning kept: true places a light glyph on an accent/danger fill.
  // Automatic dark-theme icons no longer pass this prop; they follow themeKey.
  @Prop light: boolean = false;
  @Prop themeKey: string = APP_UI_THEME_KEY;
  @StorageProp('appUiResolvedThemeKey') uiThemeKey: string = APP_UI_THEME_KEY;
  private resolvedThemeKey(): string { return this.themeKey === APP_UI_THEME_KEY ? this.uiThemeKey : this.themeKey; }
  private lightAsset(): boolean { return this.light || appThemeFor(this.resolvedThemeKey()).dark; }
  private themeGlyph(): string { const token = appThemeFor(this.resolvedThemeKey()); return appIconColor(token, this.tone, this.light); }
  private tint(): ColorFilter { return new ColorFilter(iconTintMatrix(this.themeGlyph(), this.lightAsset())); }
  private useOfficialSymbol(): boolean {
    return !(this.centeredBack && this.name === 'chevron-left') &&
      !(this.centeredChevron && (this.name === 'chevron-left' || this.name === 'chevron-right')) && resolveOfficialIconSymbol(this.name) !== undefined;
  }
  build() {
    if (this.useOfficialSymbol()) {
      SymbolGlyph(resolveOfficialIconSymbol(this.name)).fontSize(this.iconSize + 'vp').fontWeight(FontWeight.Normal)
        .fontColor([this.themeGlyph()]).renderingStrategy(SymbolRenderingStrategy.SINGLE).effectStrategy(SymbolEffectStrategy.NONE)
        .width(this.iconSize).height(this.iconSize).hitTestBehavior(HitTestMode.None)
    } else {
      Image($rawfile('icons/' + this.name + (this.lightAsset() ? '-light' : '') + '.svg')).width(this.iconSize).height(this.iconSize).objectFit(ImageFit.Contain).colorFilter(this.tint()).draggable(false).hitTestBehavior(HitTestMode.None)
    }
  }
}

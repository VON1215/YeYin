import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';
import { AppIcon } from './AppIcon';
@Component
export struct PageHeader {
  @Prop title: string = '';
  @Prop subtitle: string = '';
  @Prop backSurface: boolean = false;
  @Prop backSurfaceSize: number = 46;
  @Prop backSurfaceContentSize: number = 36;
  @Prop backIconSize: number = 20;
  @Prop bookInfo: boolean = false;
  @Prop progress: string = '';
  @Prop statusLabel: string = '';
  @Prop statusActive: boolean = false;
  @Prop backLabel: string = '返回';
  onBack: () => void = (): void => {};
  @BuilderParam trailing: () => void = this.empty;
  @Builder empty() { Row() {} }
  @Prop themeKey: string = APP_UI_THEME_KEY;
  @StorageProp('appUiResolvedThemeKey') uiThemeKey: string = APP_UI_THEME_KEY;
  private resolvedThemeKey(): string { return this.themeKey === APP_UI_THEME_KEY ? this.uiThemeKey : this.themeKey; }
  private tv(): AppThemeTokens { return appThemeFor(this.resolvedThemeKey()); }
  build() {
    Row({ space: 8 }) {
      Button({ type: ButtonType.Circle }) { Stack({ alignContent: Alignment.Center }) { AppIcon({ themeKey: this.themeKey, name: 'chevron-left', iconSize: this.backIconSize, centeredBack: this.backSurface }) }.width(this.backSurface ? this.backSurfaceContentSize : this.backIconSize).height(this.backSurface ? this.backSurfaceContentSize : this.backIconSize).hitTestBehavior(HitTestMode.None) }.id('pageBack').width(this.backSurface ? this.backSurfaceSize : 44).height(this.backSurface ? this.backSurfaceSize : 44).padding(0).accessibilityText(this.backLabel).backgroundColor(this.backSurface ? this.tv().surface : Color.Transparent).onClick(() => this.onBack())
      if (this.bookInfo) {
        Column({ space: 4 }) {
          Row({ space: 4 }) {
            Text(this.title).id('playerBookTitle').fontSize(19).fontWeight(FontWeight.Medium).fontColor(this.tv().text).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
            if (this.statusLabel) { Text(this.statusLabel).id('playerStatus').fontSize(11).fontWeight(FontWeight.Medium).fontColor(this.statusActive ? this.tv().accent : this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).constraintSize({ maxWidth: 74 }).padding({ left: 5, right: 5, top: 2, bottom: 2 }).backgroundColor(this.statusActive ? this.tv().accentSoft : this.tv().surface).borderRadius(10) }
          }.width('100%').alignItems(VerticalAlign.Center)
          if (this.subtitle || this.progress) {
            Row({ space: 4 }) {
              Text(this.subtitle).id('playerChapterTitle').fontSize(12).fontColor(this.tv().muted).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
              if (this.progress) { Text(this.progress).id('playerProgress').fontSize(12).fontColor(this.tv().muted).maxLines(1) }
            }.width('100%').alignItems(VerticalAlign.Center)
          }
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      } else {
        Column({ space: 4 }) { Text(this.title).fontSize(25).fontWeight(FontWeight.Bold).fontColor(this.tv().text); if (this.subtitle) { Text(this.subtitle).fontSize(12).fontColor(this.tv().muted).maxLines(1) } }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      }
      this.trailing()
    }.constraintSize({ minHeight: this.subtitle ? 72 : 64 }).padding({ left: 8, right: 16, top: 8, bottom: 8 }).width('100%')
  }
}

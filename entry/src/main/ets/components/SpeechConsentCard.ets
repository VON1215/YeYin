import { APP_UI_THEME_KEY, AppThemeTokens, appThemeFor } from '../model/AppTheme';

/** A first-time exact-scope decision lives inside the existing reading panel,
 * not another floating dialog. The caller owns the service grant and cancel. */
@Component
export struct SpeechConsentCard {
  @Prop message: string = '';
  @Prop themeKey: string = APP_UI_THEME_KEY;
  onDecision: (allowed: boolean) => void = (_allowed: boolean): void => {};
  private tv(): AppThemeTokens { return appThemeFor(this.themeKey); }
  build() {
    Column({ space: 12 }) {
      Text('联网文字传输授权').fontSize(18).fontWeight(FontWeight.Medium).fontColor(this.tv().text).width('100%')
      Scroll() {
        Text(this.message).fontSize(14).lineHeight(22).fontColor(this.tv().text).width('100%')
      }.layoutWeight(1).width('100%').align(Alignment.TopStart)
      Row({ space: 10 }) {
        Button('取消').id('speechConsentCancel').layoutWeight(1).height(48).fontSize(15).fontColor(this.tv().text).backgroundColor(this.tv().field).onClick(() => this.onDecision(false))
        Button('允许').id('speechConsentAllow').layoutWeight(1).height(48).fontSize(15).fontColor(this.tv().onPrimary).backgroundColor(this.tv().primary).onClick(() => this.onDecision(true))
      }.width('100%')
    }.id('speechConsentCard').width('100%').height('100%').padding(16).backgroundColor(this.tv().surface)
  }
}

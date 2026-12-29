import { TxtCoverStyle, txtCoverStyle, TxtCoverTitleLayout, txtCoverTitleLayout } from '../model/TxtCovers';

// Every default TXT cover uses the same original low-contrast blue paper artwork. It stays
// decorative and never intercepts clicks/long presses intended for its card.
// Title and mark positions use cover-relative coordinates, not text height.
@Component
export struct TxtCover {
  @Prop title: string = '';
  @Prop bookId: string = '';
  @Prop compact: boolean = false;
  @Prop preview: boolean = false;

  private style(): TxtCoverStyle { return txtCoverStyle(); }
  private layout(): TxtCoverTitleLayout { return txtCoverTitleLayout(this.compact || this.preview); }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      Image($r('app.media.book_txt_blue_paper_v2'))
        .id('txtCoverArt_' + this.bookId)
        .syncLoad(true)
        .autoResize(true)
        .width('100%')
        .height('100%')
        .objectFit(ImageFit.Cover)
        .draggable(false)
        .hitTestBehavior(HitTestMode.None)

      if (!this.compact || this.preview) {
        Text(this.title)
          .id('coverTitle_' + this.bookId)
          .fontSize(this.layout().fontSize)
          .lineHeight(this.layout().lineHeight)
          .fontWeight(FontWeight.Normal)
          .fontColor(this.style().ink)
          .maxLines(this.layout().maxLines)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .textAlign(TextAlign.Center)
          .wordBreak(WordBreak.BREAK_ALL)
          .align(Alignment.Top)
          .width((100 - this.layout().left - this.layout().right) + '%')
          .position({ x: this.layout().left + '%', y: this.layout().top + '%' })
          .hitTestBehavior(HitTestMode.None)
      }

      Row({ space: this.layout().markerGap }) {
        Text('~').fontSize(this.layout().flourishFontSize).fontFamily('serif').fontWeight(FontWeight.Normal).fontColor(this.style().ruleInk).maxLines(1)
        Text('TXT')
          .fontSize(this.layout().markerFontSize)
          .fontFamily('serif')
          .fontWeight(FontWeight.Normal)
          .fontColor(this.style().markerInk)
          .maxLines(1)
        Text('~').fontSize(this.layout().flourishFontSize).fontFamily('serif').fontWeight(FontWeight.Normal).fontColor(this.style().ruleInk).maxLines(1)
      }
      .id('txtCoverMark_' + this.bookId)
      .height(this.layout().markerHeight)
      .width(this.layout().markerWidth + '%')
      .alignItems(VerticalAlign.Center)
      .justifyContent(FlexAlign.Center)
      .position({ x: this.layout().markerLeft + '%', y: this.layout().markerTop + '%' })
      .hitTestBehavior(HitTestMode.None)
    }
    .id('txtCover_' + this.bookId)
    .width('100%')
    .height('100%')
    .backgroundColor(this.style().background)
    .borderRadius(this.compact ? 1 : 2).clip(true)
    .hitTestBehavior(HitTestMode.None)
  }
}

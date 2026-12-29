import { image } from '@kit.ImageKit';

@Component
export struct ReaderPageCurl {
  @Prop snapshot: image.PixelMap | undefined = undefined;
  @Prop turnDirection: number = 1;
  @Prop topCorner: boolean = false;
  @Prop paper: string = '#f5f1e4';
  @Prop @Watch('paint') progress: number = 0;
  private context: CanvasRenderingContext2D = new CanvasRenderingContext2D(new RenderingContextSettings(true));

  private paint(): void {
    const ctx = this.context;
    const w = ctx.width;
    const h = ctx.height;
    if (!this.snapshot || w <= 0 || h <= 0) { return; }
    ctx.clearRect(0, 0, w, h);
    if (this.progress >= 1) { return; }
    const fold = w * (1 - this.progress);
    const roll = Math.min(w * 0.2, w * this.progress, fold);
    const bend = Math.min(roll * 0.7, h * 0.12);
    ctx.save();
    if (this.turnDirection < 0) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    if (this.topCorner) { ctx.translate(0, h); ctx.scale(1, -1); }
    // The new page is already laid out under this shadow and the front/back
    // sheet. Draw the captured page only within the remaining curved edge.
    const shadow = ctx.createLinearGradient(fold - roll, 0, fold + roll, 0);
    shadow.addColorStop(0, '#00000000');
    shadow.addColorStop(0.5, 'rgba(0,0,0,0.26)');
    shadow.addColorStop(1, '#00000000');
    ctx.fillStyle = shadow;
    ctx.fillRect(fold - roll, 0, roll * 2, h);

    ctx.save();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(fold, 0);
    ctx.quadraticCurveTo(fold + bend, h * 0.57, fold - bend, h);
    ctx.lineTo(0, h); ctx.closePath(); ctx.clip();
    if (this.topCorner) { ctx.translate(0, h); ctx.scale(1, -1); }
    if (this.turnDirection < 0) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(this.snapshot, 0, 0, w, h);
    ctx.restore();

    if (roll > 0) {
      ctx.beginPath(); ctx.moveTo(fold, 0);
      ctx.quadraticCurveTo(fold + bend, h * 0.57, fold - bend, h);
      ctx.quadraticCurveTo(fold - roll, h * 0.88, fold - roll, h * 0.57);
      ctx.quadraticCurveTo(fold - roll * 0.75, h * 0.28, fold, 0);
      ctx.closePath();
      ctx.fillStyle = this.paper; ctx.fill();
      const shade = ctx.createLinearGradient(fold - roll, 0, fold + bend, 0);
      shade.addColorStop(0, 'rgba(0,0,0,0.23)');
      shade.addColorStop(0.53, 'rgba(0,0,0,0.04)');
      shade.addColorStop(1, 'rgba(0,0,0,0.34)');
      ctx.fillStyle = shade; ctx.fill();
    }
    ctx.restore();
  }

  build() {
    Canvas(this.context).id('readerCurlCanvas').width('100%').height('100%').onReady(() => this.paint())
      .hitTestBehavior(HitTestMode.None).accessibilityLevel('no-hide-descendants')
  }
}

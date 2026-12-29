import { inputConsumer, KeyCode, KeyEvent } from '@kit.InputKit';

/** Foreground system-key subscription; component key events cannot consume phone volume keys. */
export class VolumeKeys {
  private active: boolean = false;
  private turn: (direction: number) => void = (): void => {};
  private up: inputConsumer.KeyPressedConfig = { key: KeyCode.KEYCODE_VOLUME_UP, action: 1, isRepeat: false };
  private down: inputConsumer.KeyPressedConfig = { key: KeyCode.KEYCODE_VOLUME_DOWN, action: 1, isRepeat: false };
  private onUp: (event: KeyEvent) => void = (): void => this.turn(-1);
  private onDown: (event: KeyEvent) => void = (): void => this.turn(1);
  enable(enabled: boolean, turn: (direction: number) => void): void {
    this.turn = turn; if (this.active === enabled) { return; }
    if (!enabled) { this.disable(); return; }
    try { inputConsumer.on('keyPressed', this.up, this.onUp); inputConsumer.on('keyPressed', this.down, this.onDown); this.active = true; }
    catch (_) { this.remove(); }
  }
  private remove(): void {
    try { inputConsumer.off('keyPressed', this.onUp); } catch (_) {}
    try { inputConsumer.off('keyPressed', this.onDown); } catch (_) {}
  }
  disable(): void { if (this.active) { this.active = false; this.remove(); } }
}

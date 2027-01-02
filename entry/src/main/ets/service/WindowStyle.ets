import { window } from '@kit.ArkUI';
import { Library } from './Library';
import { ScreenAwakeQueue } from '../model/ScreenTimeout';
import { WindowColorQueue, WindowColorState } from '../model/WindowColorQueue';
export class WindowStyle {
  private static colors: WindowColorQueue = new WindowColorQueue();
  private static awakeQueue: ScreenAwakeQueue = new ScreenAwakeQueue();
  private static wanted: WindowColorState = { background: '#f1f3f5', foreground: '#1a1a1a', navigation: '#f1f3f5', navigationForeground: '#1a1a1a', statusVisible: true, windowBackground: '#f1f3f5' };
  private static statusWindowId: number = -1;
  private static appliedStatusVisible: boolean | undefined = undefined;
  private static statusTopPx: number = 0;
  private static statusBottomPx: number = -1;
  private static appliedPalette: WindowColorState | undefined = undefined;
  private static latestColorWrite: Promise<void> = Promise.resolve();
  private static windowWidthPx: number = 0;
  private static windowHeightPx: number = 0;
  private static mainWindow: window.Window | undefined = undefined;
  private static windowEpoch: number = 0;
  private static hasPaletteOwner: boolean = false;
  private static fullLayout: boolean = false;
  private static fullLayoutAttemptEpoch: number = -1;
  static fullWindowLayout(): boolean { return WindowStyle.fullLayout; }
  static async prepareFullWindowLayout(current: window.Window): Promise<void> {
    const epoch = WindowStyle.windowEpoch;
    if (WindowStyle.mainWindow !== current || WindowStyle.fullLayoutAttemptEpoch === epoch) { return; }
    WindowStyle.fullLayoutAttemptEpoch = epoch;
    WindowStyle.fullLayout = false;
    let changed: boolean = false;
    try {
      WindowStyle.captureStatusTop(current);
      if (WindowStyle.statusTopPx <= 0 || WindowStyle.statusBottomPx < 0) { throw new Error('No real safe inset pair'); }
      changed = true;
      await current.setWindowLayoutFullScreen(true);
      if (epoch !== WindowStyle.windowEpoch) { return; }
      if (!current.getWindowProperties().isLayoutFullScreen) { throw new Error('Full layout not confirmed'); }
      WindowStyle.captureStatusTop(current);
      WindowStyle.statusWindowId = current.getWindowProperties().id;
      WindowStyle.fullLayout = true;
    } catch (_) {
      if (epoch !== WindowStyle.windowEpoch) { return; }
      if (changed) { try { await current.setWindowLayoutFullScreen(false); } catch (_) {} }
    }
  }
  private static resetWindowCache(): void {
    WindowStyle.statusWindowId = -1; WindowStyle.appliedStatusVisible = undefined; WindowStyle.appliedPalette = undefined;
    WindowStyle.statusTopPx = 0; WindowStyle.statusBottomPx = -1;
    WindowStyle.windowWidthPx = 0; WindowStyle.windowHeightPx = 0;
  }
  static bindMainWindow(current: window.Window): void {
    if (WindowStyle.mainWindow === current) { return; }
    WindowStyle.relinquishPendingColors(); WindowStyle.windowEpoch++;
    WindowStyle.mainWindow = current; WindowStyle.fullLayout = false; WindowStyle.resetWindowCache(); WindowStyle.captureViewport(current);
  }
  static unbindMainWindow(): void {
    WindowStyle.relinquishPendingColors(); WindowStyle.windowEpoch++;
    WindowStyle.mainWindow = undefined; WindowStyle.fullLayout = false; WindowStyle.resetWindowCache();
  }
  private static async currentWindow(): Promise<window.Window> {
    return WindowStyle.mainWindow ?? await window.getLastWindow(Library.context);
  }
  private static nativeColorMatches(actual: string | undefined, expected: string): boolean {
    if (!actual) { return true; }
    const left = actual.toLowerCase(); const right = expected.toLowerCase();
    return (left.length === 7 ? '#ff' + left.slice(1) : left) === (right.length === 7 ? '#ff' + right.slice(1) : right);
  }
  static reconcileForeground(): void {
    if (!WindowStyle.hasPaletteOwner) { return; }
    const latest = WindowStyle.wanted;
    // Native getter is used only on foreground. Never force a show/hide pulse
    // or repaint already matching bars based on a temporary system inset.
    WindowStyle.apply(latest.background, latest.foreground, latest.navigation, latest.navigationForeground,
      latest.statusVisible !== false, latest.windowBackground ?? latest.navigation, true);
  }
  private static captureViewport(current: window.Window): void {
    try {
      const rect = current.getWindowProperties().windowRect;
      if (rect && Number.isFinite(rect.width) && Number.isFinite(rect.height) && rect.width > 0 && rect.height > 0) {
        WindowStyle.windowWidthPx = rect.width; WindowStyle.windowHeightPx = rect.height;
      }
    } catch (_) {}
  }
  static cachedWindowWidthPx(): number { return WindowStyle.windowWidthPx; }
  static cachedWindowHeightPx(): number { return WindowStyle.windowHeightPx; }
  // Reader-only observer: physical window dimensions are distinct from system
  // bar avoidance and the actual keyboard height. Callers own the unsubscribe.
  static async observeReaderViewport(notify: (width: number, height: number, keyboard: number) => void, insets?: (top: number, bottom: number) => void): Promise<() => void> {
    const epoch = WindowStyle.windowEpoch; const current = await WindowStyle.currentWindow();
    if (epoch !== WindowStyle.windowEpoch) { return (): void => {}; }
    let active = true;
    let keyboard: number = 0;
    try { keyboard = Math.max(0, current.getWindowAvoidArea(window.AvoidAreaType.TYPE_KEYBOARD).bottomRect.height); } catch (_) {}
    const publish = (): void => {
      if (!active || epoch !== WindowStyle.windowEpoch) { return; }
      WindowStyle.captureViewport(current);
      notify(WindowStyle.windowWidthPx, WindowStyle.windowHeightPx, keyboard);
      if (insets && keyboard === 0) {
        // Read system/navigation independently of the physical status visibility.
        try {
          const system = current.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
          const cutout = current.getWindowAvoidArea(window.AvoidAreaType.TYPE_CUTOUT);
          const navigation = current.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
          const top = Math.max(system.topRect.height, cutout.topRect.height);
          const bottom = Math.max(system.bottomRect.height, cutout.bottomRect.height, navigation.bottomRect.height);
          if (system.topRect.height > 0 && Number.isFinite(top) && top > 0) { WindowStyle.statusTopPx = top; }
          if (Number.isFinite(bottom) && bottom >= 0) {
            WindowStyle.statusBottomPx = bottom; insets(WindowStyle.statusTopPx, bottom);
          }
        } catch (_) {}
      }
    };
    const onSize = (_size: window.Size): void => { publish(); };
    const onKeyboard = (height: number): void => { keyboard = Math.max(0, height); publish(); };
    const onAvoid = (options: window.AvoidAreaOptions): void => {
      if (options.type === window.AvoidAreaType.TYPE_SYSTEM || options.type === window.AvoidAreaType.TYPE_CUTOUT ||
        options.type === window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR) { publish(); }
    };
    let sizeSubscribed = false; let keyboardSubscribed = false; let avoidSubscribed = false;
    try { current.on('windowSizeChange', onSize); sizeSubscribed = true; } catch (_) {}
    try { current.on('keyboardHeightChange', onKeyboard); keyboardSubscribed = true; } catch (_) {}
    if (insets) { try { current.on('avoidAreaChange', onAvoid); avoidSubscribed = true; } catch (_) {} }
    publish();
    return (): void => {
      active = false;
      if (avoidSubscribed) { try { current.off('avoidAreaChange', onAvoid); } catch (_) {} }
      if (sizeSubscribed) { try { current.off('windowSizeChange', onSize); } catch (_) {} }
      if (keyboardSubscribed) { try { current.off('keyboardHeightChange', onKeyboard); } catch (_) {} }
    };
  }
  // Fresh native geometry for post-sheet reconciliation; do not replay a
  // cached keyboard animation sample captured under a different page.
  static async readerViewportSnapshot(): Promise<number[]> {
    const current = await WindowStyle.currentWindow();
    const rect = current.getWindowProperties().windowRect;
    const keyboard = Math.max(0, current.getWindowAvoidArea(window.AvoidAreaType.TYPE_KEYBOARD).bottomRect.height);
    return [rect.width, rect.height, keyboard];
  }
  private static captureStatusTop(current: window.Window): number {
    WindowStyle.captureViewport(current);
    try {
      const system = current.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
      const cutout = current.getWindowAvoidArea(window.AvoidAreaType.TYPE_CUTOUT);
      const navigation = current.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
      const status = system.topRect.height;
      const inset = Math.max(status, cutout.topRect.height);
      const bottom = Math.max(system.bottomRect.height, cutout.bottomRect.height, navigation.bottomRect.height);
      // A zero bottom inset is valid; -1 means not measured. Cache paired
      // real edges only while the physical status bar is visible.
      if (status > 0 && Number.isFinite(inset) && inset > 0 && Number.isFinite(bottom) && bottom >= 0) {
        WindowStyle.statusTopPx = inset; WindowStyle.statusBottomPx = bottom;
      }
    } catch (_) { /* no measured safe area: do not assume a device-specific height */ }
    return WindowStyle.statusTopPx;
  }
  static cachedStatusTopInset(): number { return WindowStyle.statusTopPx; }
  static cachedStatusBottomInset(): number { return WindowStyle.statusBottomPx; }
  static settled(): Promise<void> { return WindowStyle.latestColorWrite; }
  static relinquishPendingColors(): void { WindowStyle.hasPaletteOwner = false; WindowStyle.colors.cancelPending(); }
  static async statusTopInset(): Promise<number> {
    const epoch = WindowStyle.windowEpoch;
    try { const current = await WindowStyle.currentWindow(); return epoch === WindowStyle.windowEpoch ? WindowStyle.captureStatusTop(current) : WindowStyle.statusTopPx; }
    catch (_) { return WindowStyle.statusTopPx; }
  }
  static restoreStatusBar(): Promise<void> {
    const latest = WindowStyle.wanted;
    return WindowStyle.apply(latest.background, latest.foreground, latest.navigation, latest.navigationForeground, true, latest.windowBackground ?? latest.navigation);
  }
  static apply(background: string, foreground: string = '#34392e', navigation: string = background,
    navigationForeground: string = foreground, statusVisible: boolean = true, windowBackground: string = navigation, verifyNative: boolean = false): Promise<void> {
    const state: WindowColorState = { background: background, foreground: foreground, navigation: navigation,
      navigationForeground: navigationForeground, statusVisible: statusVisible, windowBackground: windowBackground };
    WindowStyle.wanted = state; WindowStyle.hasPaletteOwner = true;
    const epoch = WindowStyle.windowEpoch;
    const next = WindowStyle.colors.request(state, async (wanted: WindowColorState, active: () => boolean): Promise<void> => {
      const current = await WindowStyle.currentWindow(); if (!active() || epoch !== WindowStyle.windowEpoch) { return; }
      // N143: the navigation band is translucent to the window background.
      // Serialize the pair of native writes so a delayed earlier theme cannot
      // repaint the status/navigation bars after a newer theme is applied.
      const id = current.getWindowProperties().id;
      if (WindowStyle.statusWindowId !== id) {
        WindowStyle.statusWindowId = id; WindowStyle.appliedStatusVisible = undefined;
        WindowStyle.appliedPalette = undefined; WindowStyle.statusTopPx = 0; WindowStyle.statusBottomPx = -1;
        WindowStyle.windowWidthPx = 0; WindowStyle.windowHeightPx = 0;
      }
      WindowStyle.captureViewport(current);
      const palette = WindowStyle.appliedPalette;
      let statusChanged: boolean = !palette || palette.background !== wanted.background || palette.foreground !== wanted.foreground;
      let navigationChanged: boolean = !palette || palette.navigation !== wanted.navigation || palette.navigationForeground !== wanted.navigationForeground;
      if (verifyNative) {
        try {
          const actual = current.getWindowSystemBarProperties();
          statusChanged = statusChanged || !WindowStyle.nativeColorMatches(actual.statusBarColor, wanted.background) || !WindowStyle.nativeColorMatches(actual.statusBarContentColor, wanted.foreground);
          navigationChanged = navigationChanged || !WindowStyle.nativeColorMatches(actual.navigationBarColor, wanted.navigation) || !WindowStyle.nativeColorMatches(actual.navigationBarContentColor, wanted.navigationForeground);
        } catch (_) { /* unsupported/window closing: retain last confirmed cache */ }
      }
      // A navigation-only scrim must neither reset the status paint nor
      // repaint the entire window's backing behind a transparent status bar.
      // Immersive pages supply the matching TOP fallback (Reader paper and
      // Shelf header); the navigation palette remains a separate native field.
      const backing = wanted.windowBackground ?? wanted.navigation;
      const backingChanged: boolean = !palette || (palette.windowBackground ?? palette.navigation) !== backing;
      if (backingChanged) { current.setWindowBackgroundColor(backing); }
      // The SDK supports optional SystemBarProperties fields.
      if (statusChanged || navigationChanged) {
        const properties: window.SystemBarProperties = {};
        if (statusChanged) {
          properties.statusBarColor = wanted.background; properties.statusBarContentColor = wanted.foreground;
          properties.enableStatusBarAnimation = false;
        }
        if (navigationChanged) {
          properties.navigationBarColor = wanted.navigation; properties.navigationBarContentColor = wanted.navigationForeground;
          properties.enableNavigationBarAnimation = false;
        }
        await current.setWindowSystemBarProperties(properties);
      }
      if (epoch !== WindowStyle.windowEpoch) { return; }
      if (backingChanged || statusChanged || navigationChanged) { WindowStyle.appliedPalette = wanted; }
      if (!active()) { return; }
      const visible = wanted.statusVisible !== false;
      // Capture while actually visible; never use the hidden zero-height area
      // as the reader's fixed layout budget. Ordinary pages restore visibility.
      if (WindowStyle.appliedStatusVisible !== false) { WindowStyle.captureStatusTop(current); }
      if (WindowStyle.appliedStatusVisible !== visible) {
        // Specific top bar API, not the legacy combined system-bar switch.
        try { await current.setSpecificSystemBarEnabled('status', visible, false); if (epoch === WindowStyle.windowEpoch) { WindowStyle.appliedStatusVisible = visible; } }
        catch (_) { if (epoch === WindowStyle.windowEpoch) { WindowStyle.appliedStatusVisible = undefined; } }
      }
      if (visible && active() && WindowStyle.statusTopPx <= 0) { WindowStyle.captureStatusTop(current); }
    });
    WindowStyle.latestColorWrite = next; return next;
  }
  static awake(enabled: boolean): Promise<void> {
    // Keep the native writes in call order: a late getLastWindow from an earlier
    // keep-awake request must not re-enable the flag after the page released it.
    return WindowStyle.awakeQueue.request(enabled, async (wanted: boolean): Promise<void> => {
      try {
        const current = await WindowStyle.currentWindow();
        await current.setWindowKeepScreenOn(wanted);
        console.info('JYSCREEN native keepScreenOn=' + (wanted ? '1' : '0'));
      } catch (e) {
        console.warn('JYSCREEN native failed: ' + (e as Error).message);
      }
    });
  }
}

// Page-turn choices and transition geometry, kept free of HarmonyOS
// imports so forward and backward turns can be checked under Node.

// R3: shorter visual travel retains the existing full-page motion geometry.
export const PAGE_TURN_MS: number = 140;
export const PAGE_TURN_CLEANUP_MS: number = PAGE_TURN_MS + 10;

export type PageMotion = 'cover' | 'curl' | 'slide' | 'fade' | 'scroll' | 'none';

export interface PageMotionInfo {
  id: PageMotion;
  label: string;
  hint: string;
}

export const PAGE_MOTIONS: PageMotionInfo[] = [
  { id: 'cover', label: '覆盖', hint: '向前移开当前页，向后滑回上一页' },
  { id: 'curl', label: '仿真', hint: '纸角沿曲线翻起，露出背页和翻页阴影' },
  { id: 'slide', label: '平移', hint: '前后两页沿翻页方向同步平移' },
  { id: 'fade', label: '淡入', hint: '新页逐渐显现' },
  { id: 'scroll', label: '滚动', hint: '页面沿竖直方向连续滚动换页' },
  { id: 'none', label: '无动画', hint: '立即切页，不播放过渡' }
];

export function normalizePageMotion(value: string): PageMotion {
  if (value === 'cover' || value === 'curl' || value === 'slide' || value === 'fade' || value === 'scroll' || value === 'none') { return value; }
  return 'none';
}

export function pageMotionInfo(value: string): PageMotionInfo {
  const id: PageMotion = normalizePageMotion(value);
  for (let i = 0; i < PAGE_MOTIONS.length; i++) {
    if (PAGE_MOTIONS[i].id === id) { return PAGE_MOTIONS[i]; }
  }
  return PAGE_MOTIONS[PAGE_MOTIONS.length - 1];
}

export function pageMotionLabel(value: string): string {
  return pageMotionInfo(value).label;
}

export function pageMotionHint(value: string): string {
  return pageMotionInfo(value).hint;
}

// Active visual timing is proportional to travel; rapid successive actions
// commit the new page without another overlapping visual transition.
export interface PageTurnMotionPlan {
  durationMs: number;
  cleanupMs: number;
  curve: 'none' | 'easeOut' | 'fastOutSlowIn';
}

export function pageTurnMotionPlan(mode: string, interrupted: boolean = false): PageTurnMotionPlan {
  const id: PageMotion = normalizePageMotion(mode);
  if (interrupted || id === 'none') { return { durationMs: 0, cleanupMs: 0, curve: 'none' }; }
  const duration: number = id === 'fade' ? 120 : (id === 'curl' ? 220 : 180);
  return { durationMs: duration, cleanupMs: duration + 10, curve: id === 'fade' ? 'easeOut' : 'fastOutSlowIn' };
}

export interface PageTurnState {
  pageOpacity: number;
  pageShift: number;
  previousShift: number;
  previousAngle: number;
  previousOpacity: number;
  previousOriginX: string;
  // Vertical-only travel for `scroll`: the incoming page starts offscreen above
  // or below and the outgoing page leaves in the opposite direction. Every
  // other motion keeps both at 0 so callers can always translate on both axes.
  pageY: number;
  previousY: number;
}

// `pageWidth` is the full viewport width the outgoing/incoming pages travel.
// `scroll` travels vertically instead, using `pageHeight` (the full viewport
// height); it defaults to `pageWidth` so existing three-argument callers keep
// a full-page distance without passing a new value.
export function pageTurnStart(mode: string, direction: number, pageWidth: number, pageHeight: number = pageWidth): PageTurnState {
  const id: PageMotion = normalizePageMotion(mode);
  const dir: number = direction < 0 ? -1 : 1;
  const width: number = Math.max(0, pageWidth);
  const height: number = Math.max(0, pageHeight);
  const moving: boolean = id === 'slide' || id === 'cover';
  return {
    pageOpacity: id === 'fade' ? 0 : 1,
    pageShift: moving && !(id === 'cover' && dir > 0) ? dir * width : 0,
    previousShift: 0,
    previousAngle: 0,
    previousOpacity: 1,
    previousOriginX: dir < 0 ? '100%' : '0%',
    // Forward (next) rolls the new page in from below; backward (prev) from above.
    pageY: id === 'scroll' && height > 0 ? dir * height : 0,
    previousY: 0
  };
}

export function pageTurnEnd(mode: string, direction: number, pageWidth: number, pageHeight: number = pageWidth): PageTurnState {
  const id: PageMotion = normalizePageMotion(mode);
  const dir: number = direction < 0 ? -1 : 1;
  const width: number = Math.max(0, pageWidth);
  const height: number = Math.max(0, pageHeight);
  return {
    pageOpacity: 1,
    pageShift: 0,
    previousShift: id === 'slide' || (id === 'cover' && dir > 0) ? -dir * width : 0,
    previousAngle: id === 'curl' ? -dir * 84 : 0,
    // The incoming opacity alone reveals the new page; keep the old paper
    // opaque behind it to avoid a flash of the background under both pages.
    previousOpacity: 1,
    previousOriginX: dir < 0 ? '100%' : '0%',
    pageY: 0,
    // Forward (next) rolls the old page out upward; backward (prev) downward.
    previousY: id === 'scroll' && height > 0 ? -dir * height : 0
  };
}

export function pageTurnIncomingOnTop(mode: string, direction: number): boolean {
  return mode !== 'curl' && !(mode === 'cover' && direction > 0);
}

export function pageTurnDragDirection(mode: string, x: number, y: number): number {
  if (mode === 'scroll') { return Math.abs(y) > Math.abs(x) ? (y < 0 ? 1 : -1) : 0; }
  return Math.abs(x) > Math.abs(y) ? (x < 0 ? 1 : -1) : 0;
}

export function pageTurnProgress(mode: string, x: number, y: number, width: number, height: number): number {
  const distance = mode === 'scroll' ? Math.abs(y) : Math.abs(x);
  const extent = mode === 'scroll' ? height : width;
  return extent > 0 ? Math.min(1, distance / extent) : 0;
}

export function pageTurnFrame(mode: string, direction: number, width: number, height: number, progress: number): PageTurnState {
  const start = pageTurnStart(mode, direction, width, height);
  const end = pageTurnEnd(mode, direction, width, height);
  const blend = (a: number, b: number): number => a + (b - a) * progress;
  return {
    pageOpacity: blend(start.pageOpacity, end.pageOpacity), pageShift: blend(start.pageShift, end.pageShift),
    previousShift: blend(start.previousShift, end.previousShift), previousAngle: blend(start.previousAngle, end.previousAngle),
    previousOpacity: blend(start.previousOpacity, end.previousOpacity), previousOriginX: start.previousOriginX,
    pageY: blend(start.pageY, end.pageY), previousY: blend(start.previousY, end.previousY)
  };
}

export interface PageTurnShadow {
  previousShade: number;
  gutterShade: number;
  hingeOnTrailingEdge: boolean;
}

// Curl keeps a visible hinge shadow on the turning sheet and a softer cast
// shadow on the page revealed underneath. Backward turns mirror both to the
// trailing (right) edge.
export function pageTurnShadowStart(mode: string, direction: number): PageTurnShadow {
  const curl: boolean = normalizePageMotion(mode) === 'curl';
  return {
    previousShade: curl ? 0.62 : 0,
    gutterShade: curl ? 0.46 : 0,
    hingeOnTrailingEdge: direction < 0
  };
}

export function pageTurnShadowEnd(mode: string, direction: number): PageTurnShadow {
  const curl: boolean = normalizePageMotion(mode) === 'curl';
  return {
    previousShade: curl ? 0.22 : 0,
    gutterShade: curl ? 0.14 : 0,
    hingeOnTrailingEdge: direction < 0
  };
}

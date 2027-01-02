export class ReadingTimeMeter {
  private startedAt: number = -1;

  get running(): boolean { return this.startedAt >= 0; }

  start(now: number): void {
    if (this.startedAt < 0) { this.startedAt = now; }
  }

  drain(now: number): number {
    if (this.startedAt < 0) { return 0; }
    const elapsed = Math.max(0, now - this.startedAt);
    this.startedAt = now;
    return elapsed;
  }

  pause(now: number): number {
    const elapsed = this.drain(now);
    this.startedAt = -1;
    return elapsed;
  }
}

export function readingDuration(ms: number, display: (source: string) => string = (source: string): string => source): string {
  const seconds = Math.floor(Math.max(0, Number.isFinite(ms) ? ms : 0) / 1000);
  if (seconds === 0) { return '0' + display(' 分钟'); }
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours > 0) { return minutes > 0 ? hours + display(' 小时 ') + minutes + display(' 分钟') : hours + display(' 小时'); }
  if (minutes > 0) { return rest > 0 ? minutes + display(' 分 ') + rest + display(' 秒') : minutes + display(' 分钟'); }
  return rest + display(' 秒');
}

/** Compact shelf label always in hours; truncate rather than inflate actual time.
 * Negative/unknown stays visibly unknown until the real aggregate returns. */
export interface ShelfReadingHoursParts { prefix: string; amount: string; suffix: string; }
export function shelfReadingHoursParts(ms: number, language: string = 'zh-Hans'): ShelfReadingHoursParts {
  let amount: string = '—';
  if (Number.isFinite(ms) && ms >= 0) { amount = String(Math.floor(ms / 36000) / 100); }
  if (language === 'en') { return { prefix: 'Read ', amount: amount, suffix: amount === '1' ? ' hour' : ' hours' }; }
  return language === 'zh-Hant' ? { prefix: '閱讀', amount: amount, suffix: '小時' } : { prefix: '阅读', amount: amount, suffix: '小时' };
}
export function shelfReadingHours(ms: number, language: string = 'zh-Hans'): string {
  const parts = shelfReadingHoursParts(ms, language);
  const gap = language === 'en' ? '' : ' ';
  return parts.prefix + gap + parts.amount + gap + parts.suffix;
}

export function readingPercent(progressBp: number): number {
  const safe = Number.isFinite(progressBp) ? progressBp : 0;
  return Math.max(0, Math.min(100, Math.round(safe / 100)));
}

export function readingStatus(progressBp: number, lastRead: number, readMs: number): string {
  if (lastRead <= 0 && readMs <= 0) { return 'unread'; }
  return progressBp >= 10000 ? 'finished' : 'reading';
}

export function readingDateLabel(timestamp: number, now: number, display: (source: string) => string = (source: string): string => source): string {
  if (timestamp <= 0) { return display('尚未阅读'); }
  const date = new Date(timestamp);
  const today = new Date(now);
  const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const startDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const time = String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
  const day = 86400000;
  if (startDate === startToday) { return display('今天 ') + time; }
  if (startDate === startToday - day) { return display('昨天 ') + time; }
  if (date.getFullYear() === today.getFullYear()) { return display('{month} 月 {day} 日 {time}').replace('{month}', String(date.getMonth()+1)).replace('{day}',String(date.getDate())).replace('{time}',time); }
  return display('{year} 年 {month} 月 {day} 日').replace('{year}',String(date.getFullYear())).replace('{month}',String(date.getMonth()+1)).replace('{day}',String(date.getDate()));
}

// A live narration session gets a separate player action beside the latest read book. A preview
// or stale id without its matching session must not open the player.
export function shelfUsesListeningAction(activeBookId: string, sessionBookId: string): boolean {
  return activeBookId.length > 0 && activeBookId === sessionBookId;
}
export function shelfReadingActionLabel(listening: boolean): string {
  return listening ? '返回听书' : '最近阅读';
}
export const SHELF_RANDOM_SCOPE_KEY = 'shelfRandomReadingScope';
export const SHELF_RANDOM_LOOSE_ROOT = 'root:loose';
export class RandomReadingScope {
  all: boolean = false;
  ids: string[] = [];
}
export class RandomScopeOption {
  id: string = '';
  title: string = '';
  constructor(id: string, title: string) { this.id = id; this.title = title; }
}
export function decodeRandomReadingScope(raw: string): RandomReadingScope {
  const scope = new RandomReadingScope();
  if (raw === 'all') { scope.all = true; return scope; }
  try {
    const ids = JSON.parse(raw) as string[];
    if (!Array.isArray(ids) || ids.length > 256 || ids.some((id: string): boolean => typeof id !== 'string' || !id || id.length > 4096)) { return scope; }
    scope.ids = Array.from(new Set<string>(ids));
  } catch (_) { /* Invalid scope stays empty; never widen to all books. */ }
  return scope;
}
export function encodeRandomReadingScope(all: boolean, ids: string[]): string {
  if (all) { return 'all'; }
  const encoded = JSON.stringify(ids);
  const scope = decodeRandomReadingScope(encoded);
  if (!scope.ids.length) { throw new Error('请选择随机阅读范围'); }
  return JSON.stringify(scope.ids);
}
export function chooseRandomReadingId(ids: string[], last: string = '', random: () => number = (): number => Math.random()): string {
  const unique = Array.from(new Set<string>(ids.filter((id: string): boolean => !!id)));
  if (!unique.length) { return ''; }
  const choices = unique.length > 1 ? unique.filter((id: string): boolean => id !== last) : unique;
  const value = random();
  const index = Number.isFinite(value) ? Math.min(choices.length - 1, Math.max(0, Math.floor(value * choices.length))) : 0;
  return choices[index];
}

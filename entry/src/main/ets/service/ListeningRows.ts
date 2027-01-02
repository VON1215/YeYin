// A single native List consumes the same ordered voice sequence as management.
// No secondary LazyForEach competes for the same scroll container.
export interface ListeningVoiceInput {
  id: string;
  name: string;
  description?: string;
  group?: string;
  provider: string;
}

export interface NarratorVoiceInput {
  id: string;
  provider: string;
  gender?: string;
  enabled?: boolean;
  hidden?: boolean;
  autoDisabled?: boolean;
}

function narratorVoiceAvailable(voice: NarratorVoiceInput): boolean {
  return !!voice.id && voice.id !== 'system:21' && voice.enabled !== false &&
    voice.hidden !== true && voice.autoDisabled !== true;
}

export function narratorVoiceGender(voice?: NarratorVoiceInput): string {
  if (!voice) { return '未知'; }
  // System person 13 is the supported female voice; editing metadata cannot
  // change its actual gender. Person 21 was retired and must not be selected.
  if (voice.id === 'system:13') { return '女'; }
  return voice.gender === '男' || voice.gender === '女' ? voice.gender : '未知';
}

export function chooseNarratorGenderVoice(gender: string, selected: string, voices: NarratorVoiceInput[]): string {
  const enabled = voices.filter((voice: NarratorVoiceInput): boolean => narratorVoiceAvailable(voice));
  if (gender !== '男' && gender !== '女') {
    return enabled.find((voice: NarratorVoiceInput): boolean => voice.id === selected)?.id || '';
  }
  const matching = enabled.filter((voice: NarratorVoiceInput): boolean => narratorVoiceGender(voice) === gender);
  // Preserve a matching explicit choice; otherwise prefer an offline source,
  // then the user's existing voice-management order. No synthesis or grant here.
  return matching.find((voice: NarratorVoiceInput): boolean => voice.id === selected)?.id ||
    matching.find((voice: NarratorVoiceInput): boolean => voice.provider === 'local' || voice.provider === 'system')?.id ||
    matching[0]?.id || '';
}

export function narratorVoiceSelectionError(gender: string, voice?: NarratorVoiceInput): string {
  if (gender !== '男' && gender !== '女') { return ''; }
  return voice && narratorVoiceAvailable(voice) && narratorVoiceGender(voice) === gender ? '' :
    '请选择可用的' + gender + '声音色，可在音色管理中添加或启用。';
}

export interface ListeningRoleInput {
  name: string;
  voice: string;
  speed: number;
  gender: string;
  age: string;
  traits?: string[];
  voiceMatchReason?: string;
}

export class ListeningListRow<T> {
  kind: string;
  key: string;
  value: T | undefined;
  index: number;
  constructor(kind: string, key: string, value: T | undefined = undefined, index: number = -1) {
    this.kind = kind; this.key = key; this.value = value; this.index = index;
  }
}

export function isListeningCustomVoice(voice: ListeningVoiceInput): boolean {
  return voice.provider === 'openai' || voice.provider === 'legacy-tts' || voice.group === '自定义' || voice.group === '自定义音色';
}

export function listeningVoiceFeature(voice: ListeningVoiceInput): string {
  const description = (voice.description || '').trim();
  if (voice.provider === 'system' && ['官方内置 · 离线可用', '官方内置 · 首次使用自动下载'].includes(description)) { return '系统离线'; }
  return description || (isListeningCustomVoice(voice) ? '自定义音色 · 暂无特点描述' : '暂无特点描述');
}

export function listeningRoleRenderKey(role: ListeningRoleInput, index: number, voice?: ListeningVoiceInput): string {
  return 'role:' + index + ':' + encodeURIComponent(role.name) + ':' + encodeURIComponent(role.voice) +
    ':' + role.speed + ':' + encodeURIComponent(role.gender) + ':' + encodeURIComponent(role.age) +
    ':' + encodeURIComponent(JSON.stringify([role.traits||[],role.voiceMatchReason||''])) +
    ':catalog:' + encodeURIComponent(voice ? JSON.stringify([voice.name, voice.description || '', voice.group || '', voice.provider]) : 'missing');
}

// A presentation preference must never reorder the canonical cast:
// Speech uses index zero as narrator, and role edits use the original index.
export function parseListeningRoleOrder(raw: string): string[] {
  try {
    const values = JSON.parse(raw) as string[];
    if (!Array.isArray(values)) { return []; }
    return values.filter((name: string): boolean => typeof name === 'string' && !!name);
  } catch (_) { return []; }
}

export function normalizeListeningRoleOrder<T extends ListeningRoleInput>(roles: T[], order: string[] = []): string[] {
  const names = roles.map((role: T): string => role.name);
  const available = new Set<string>(names);
  const result: string[] = [];
  for (const name of order.concat(names)) {
    if (available.delete(name)) { result.push(name); }
  }
  return result;
}

export function moveListeningRoleOrder(order: string[], from: number, to: number): string[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from === to || from < 0 || to < 0 ||
      from >= order.length || to >= order.length) { return order.slice(); }
  const next = order.slice();
  const item = next.splice(from, 1)[0];
  next.splice(to, 0, item);
  return next;
}

export function listeningRoleRows<T extends ListeningRoleInput>(roles: T[], voices: ListeningVoiceInput[] = [], order: string[] = []): ListeningListRow<T>[] {
  const rows: ListeningListRow<T>[] = [new ListeningListRow<T>('header', 'header')];
  const catalog: Map<string, ListeningVoiceInput> = new Map(); voices.forEach((voice: ListeningVoiceInput) => catalog.set(voice.id, voice));
  const rank = new Map<string, number>();
  normalizeListeningRoleOrder(roles, order).forEach((name: string, index: number): void => { rank.set(name, index); });
  const indices = roles.map((_role: T, index: number): number => index);
  indices.sort((a: number, b: number): number => (rank.get(roles[a].name) || 0) - (rank.get(roles[b].name) || 0) || a - b);
  indices.forEach((index: number): void => {
    const role = roles[index];
    rows.push(new ListeningListRow<T>('role', listeningRoleRenderKey(role, index, catalog.get(role.voice)), role, index));
  });
  rows.push(new ListeningListRow<T>('footer', 'footer'));
  return rows;
}

export function listeningVoiceRows<T extends ListeningVoiceInput>(voices: T[], query: string): ListeningListRow<T>[] {
  const search = query.trim().toLowerCase();
  // The catalog already applies the persisted management order. Filtering is
  // stable, and no provider grouping may reorder mixed voice sources.
  const result: ListeningListRow<T>[] = [];
  for (const voice of voices) {
    if (search && !(voice.name + ' ' + (voice.description || '') + ' ' + (voice.group || '')).toLowerCase().includes(search)) { continue; }
    result.push(new ListeningListRow<T>('voice', 'voice:' + encodeURIComponent(voice.id), voice));
  }
  if (!result.length) { result.push(new ListeningListRow<T>('empty', 'empty')); }
  return result;
}

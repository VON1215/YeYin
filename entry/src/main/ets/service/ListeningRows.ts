// A single native List consumes this flat sequence: heading, then its voices.
// No secondary LazyForEach competes for the same scroll container.
export interface ListeningVoiceInput {
  id: string;
  name: string;
  description?: string;
  group?: string;
  provider: string;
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

export function listeningRoleRows<T extends ListeningRoleInput>(roles: T[], voices: ListeningVoiceInput[] = []): ListeningListRow<T>[] {
  const rows: ListeningListRow<T>[] = [new ListeningListRow<T>('header', 'header')];
  const catalog: Map<string, ListeningVoiceInput> = new Map(); voices.forEach((voice: ListeningVoiceInput) => catalog.set(voice.id, voice));
  roles.forEach((role: T, index: number): void => { rows.push(new ListeningListRow<T>('role', listeningRoleRenderKey(role, index, catalog.get(role.voice)), role, index)); });
  rows.push(new ListeningListRow<T>('footer', 'footer'));
  return rows;
}

export function listeningVoiceRows<T extends ListeningVoiceInput>(voices: T[], query: string): ListeningListRow<T>[] {
  const search = query.trim().toLowerCase();
  const custom: ListeningListRow<T>[] = []; const other: ListeningListRow<T>[] = [];
  for (const voice of voices) {
    if (search && !(voice.name + ' ' + (voice.description || '') + ' ' + (voice.group || '')).toLowerCase().includes(search)) { continue; }
    const row = new ListeningListRow<T>('voice', 'voice:' + encodeURIComponent(voice.id), voice);
    if (isListeningCustomVoice(voice)) { custom.push(row); } else { other.push(row); }
  }
  const result: ListeningListRow<T>[] = [];
  if (custom.length) { result.push(new ListeningListRow<T>('custom', 'heading:custom')); result.push(...custom); }
  if (other.length) { result.push(new ListeningListRow<T>('other', 'heading:other')); result.push(...other); }
  if (!result.length) { result.push(new ListeningListRow<T>('empty', 'empty')); }
  return result;
}

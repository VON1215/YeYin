import { ReadingDataRevision, validateReadingDataRevision, compareReadingDataRevision, readingDataUtf8Bytes } from './ReadingDataArchive';
import { VoiceProfile } from './Voice';

export const SYSTEM_VOICE_DATA_V3_FORMAT: string = 'yueting-system-voice-data';
export const SYSTEM_VOICE_DATA_V3_VERSION: number = 3;
export const SYSTEM_VOICE_DATA_V3_MAX_BYTES: number = 8192;
export const SYSTEM_VOICE_IDS_V3: string[] = ['system:13','system:21'];
export const SYSTEM_VOICE_JOURNAL_V3: string = 'readingDataSystemVoicesV3';

export class SystemVoiceProfileV3 {
  id: string = ''; name: string = ''; speed: number = 1; enabled: boolean = true; hidden: boolean = false;
  revision: ReadingDataRevision = new ReadingDataRevision();
}
export class SystemVoiceOrderV3 {
  ids: string[] = []; revision: ReadingDataRevision = new ReadingDataRevision();
}
export class SystemVoiceDataV3Archive {
  format: string = SYSTEM_VOICE_DATA_V3_FORMAT; version: number = SYSTEM_VOICE_DATA_V3_VERSION;
  profiles: SystemVoiceProfileV3[] = []; order?: SystemVoiceOrderV3;
}
export function systemVoiceIdV3(id: string): boolean { return SYSTEM_VOICE_IDS_V3.includes(id); }
function invalid(): Error { return new Error('Invalid portable system voice data'); }
function conflict(): Error { return new Error('System voice preference conflict requires explicit resolution'); }
function keys(raw: Object, required: string[], optional: string[] = []): void {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { throw invalid(); }
  const actual = Object.keys(raw);
  if (!required.every((key: string): boolean => actual.includes(key)) ||
    actual.some((key: string): boolean => !required.includes(key) && !optional.includes(key))) { throw invalid(); }
}
/** Only short human-readable display names. Never URL, source path, identifier,
 * long token, unbounded metadata or a description copied from mixed profiles. */
export function systemVoiceDisplayNameV3(name: string): string {
  if (typeof name !== 'string' || name.length > 32 ||
    !/^[\p{L}\p{N} ·._()-]*$/u.test(name) || /[A-Za-z0-9]{20,}/.test(name)) { throw invalid(); }
  return name;
}
function profileValue(raw: SystemVoiceProfileV3): SystemVoiceProfileV3 {
  keys(raw,['id','name','speed','enabled','hidden','revision']);
  if (!systemVoiceIdV3(raw.id) || typeof raw.speed !== 'number' || !Number.isFinite(raw.speed) || raw.speed < 0.5 || raw.speed > 2 ||
    typeof raw.enabled !== 'boolean' || typeof raw.hidden !== 'boolean') { throw invalid(); }
  const p = new SystemVoiceProfileV3(); p.id = raw.id; p.name = systemVoiceDisplayNameV3(raw.name);
  p.speed = raw.speed; p.enabled = raw.enabled; p.hidden = raw.hidden; p.revision = validateReadingDataRevision(raw.revision); return p;
}
function orderValue(raw: SystemVoiceOrderV3): SystemVoiceOrderV3 {
  keys(raw,['ids','revision']);
  if (!Array.isArray(raw.ids) || raw.ids.length !== SYSTEM_VOICE_IDS_V3.length ||
    !SYSTEM_VOICE_IDS_V3.every((id: string): boolean => raw.ids.includes(id))) { throw invalid(); }
  const o = new SystemVoiceOrderV3(); o.ids = raw.ids.slice(); o.revision = validateReadingDataRevision(raw.revision); return o;
}
export function parseSystemVoiceDataV3(text: string): SystemVoiceDataV3Archive {
  if (!text || readingDataUtf8Bytes(text,SYSTEM_VOICE_DATA_V3_MAX_BYTES)===0) { throw invalid(); }
  let raw: SystemVoiceDataV3Archive;
  try { raw=JSON.parse(text) as SystemVoiceDataV3Archive; } catch (_) { throw invalid(); }
  keys(raw,['format','version','profiles'],['order']);
  if (raw.format !== SYSTEM_VOICE_DATA_V3_FORMAT || raw.version !== SYSTEM_VOICE_DATA_V3_VERSION ||
    !Array.isArray(raw.profiles) || raw.profiles.length > SYSTEM_VOICE_IDS_V3.length) { throw invalid(); }
  const out = new SystemVoiceDataV3Archive();
  for (const row of raw.profiles) {
    const p=profileValue(row); if (out.profiles.some((old: SystemVoiceProfileV3): boolean => old.id === p.id)) { throw invalid(); }
    out.profiles.push(p);
  }
  out.profiles.sort((a: SystemVoiceProfileV3,b: SystemVoiceProfileV3): number => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  if (Object.keys(raw).includes('order')) { if (!raw.order) { throw invalid(); } out.order=orderValue(raw.order); }
  return out;
}
export function canonicalSystemVoiceDataV3(archive: SystemVoiceDataV3Archive): string { return JSON.stringify(parseSystemVoiceDataV3(JSON.stringify(archive))); }
export function sameVoiceProfileV3(a: SystemVoiceProfileV3,b: SystemVoiceProfileV3): boolean {
  return a.id===b.id && a.name===b.name && a.speed===b.speed && a.enabled===b.enabled && a.hidden===b.hidden;
}
export function sameVoiceOrderV3(a: SystemVoiceOrderV3,b: SystemVoiceOrderV3): boolean { return a.ids.join(',')===b.ids.join(','); }
export function mergeSystemVoiceDataV3(local: SystemVoiceDataV3Archive,remote: SystemVoiceDataV3Archive): SystemVoiceDataV3Archive {
  const a=parseSystemVoiceDataV3(JSON.stringify(local)),b=parseSystemVoiceDataV3(JSON.stringify(remote));
  for (const row of b.profiles) {
    const old=a.profiles.find((p: SystemVoiceProfileV3): boolean => p.id===row.id);
    if (!old) { a.profiles.push(row); continue; }
    const cmp=compareReadingDataRevision(old.revision,row.revision);
    if (cmp===0 && !sameVoiceProfileV3(old,row)) { throw conflict(); }
    if (cmp<0) { a.profiles=a.profiles.filter((p: SystemVoiceProfileV3): boolean => p.id!==row.id); a.profiles.push(row); }
  }
  if (b.order) {
    if (!a.order) { a.order=b.order; }
    else {
      const cmp=compareReadingDataRevision(a.order.revision,b.order.revision);
      if (cmp===0 && !sameVoiceOrderV3(a.order,b.order)) { throw conflict(); }
      if (cmp<0) { a.order=b.order; }
    }
  }
  return parseSystemVoiceDataV3(JSON.stringify(a));
}
export class SystemVoiceLocalMerge {
  archive: SystemVoiceDataV3Archive = new SystemVoiceDataV3Archive();
  conflicts: number = 0;
}
function localVoiceRevisionConflict(a:ReadingDataRevision,b:ReadingDataRevision,same:boolean):boolean {
  if(a.writer&&a.writer===b.writer&&a.counter===b.counter&&a.time!==b.time){return true;}
  return !same&&a.time===b.time&&(a.writer!==b.writer||a.counter===b.counter);
}
/** Explicit local file import: filter only real ambiguous registers; strict
 * format and merge validation remain, and unrelated valid profiles continue. */
export function mergeLocalSystemVoiceDataV3(local:SystemVoiceDataV3Archive,incoming:SystemVoiceDataV3Archive):SystemVoiceLocalMerge {
  const a=parseSystemVoiceDataV3(JSON.stringify(local)),b=parseSystemVoiceDataV3(JSON.stringify(incoming));
  const clean=new SystemVoiceDataV3Archive();const out=new SystemVoiceLocalMerge();
  for(const row of b.profiles){
    const old=a.profiles.find((p:SystemVoiceProfileV3):boolean=>p.id===row.id);
    if(old&&localVoiceRevisionConflict(old.revision,row.revision,sameVoiceProfileV3(old,row))){out.conflicts++;continue;}
    clean.profiles.push(row);
  }
  if(b.order){
    if(a.order&&localVoiceRevisionConflict(a.order.revision,b.order.revision,sameVoiceOrderV3(a.order,b.order))){out.conflicts++;}
    else{clean.order=b.order;}
  }
  out.archive=mergeSystemVoiceDataV3(a,clean);return out;
}
export function voiceProfileProjectionV3(profile: VoiceProfile): SystemVoiceProfileV3 | undefined {
  if (!systemVoiceIdV3(profile.id) || typeof profile.speed !== 'number' || !Number.isFinite(profile.speed) || profile.speed < 0.5 || profile.speed > 2) { return undefined; }
  const p=new SystemVoiceProfileV3();p.id=profile.id;p.speed=profile.speed;p.enabled=profile.enabled!==false;p.hidden=profile.hidden===true;
  try { p.name=systemVoiceDisplayNameV3(profile.name); } catch (_) { p.name=''; }
  return p;
}
export function voiceOrderProjectionV3(ids: string[]): SystemVoiceOrderV3 | undefined {
  const projected: string[]=[];
  for (const id of ids) { if (systemVoiceIdV3(id) && !projected.includes(id)) { projected.push(id); } }
  if (projected.length!==SYSTEM_VOICE_IDS_V3.length) { return undefined; }
  const o=new SystemVoiceOrderV3();o.ids=projected;return o;
}
/** Reorder only official slots; preserve every local non-system ID and its
 * relative order exactly. Missing official IDs append, never invent external IDs. */
export function applySystemVoiceOrderV3(existing: string[], order: SystemVoiceOrderV3): string[] {
  const out:string[]=[];let index=0;
  for (const id of existing) {
    if (!systemVoiceIdV3(id)) { out.push(id); }
    else if (index<order.ids.length) { out.push(order.ids[index++]); }
  }
  while (index<order.ids.length) { out.push(order.ids[index++]); }
  return out;
}
export function applySystemVoiceProfilesV3(existing: VoiceProfile[], updates: SystemVoiceProfileV3[]): VoiceProfile[] {
  const out=existing.slice();
  for (const row of updates) {
    const index=out.findIndex((p: VoiceProfile): boolean => p.id===row.id);
    const p=index>=0?out[index]:new VoiceProfile();
    // Keep local gender/age/description fields; restore exact portable values
    // only. New profile remains legacy to preserve catalogue metadata defaults.
    const next=JSON.parse(JSON.stringify(p)) as VoiceProfile;
    if (index<0) { next.metadataVersion=0; }
    next.id=row.id;next.name=row.name;next.speed=row.speed;next.enabled=row.enabled;next.hidden=row.hidden;
    if (index<0) { out.push(next); } else { out[index]=next; }
  }
  return out;
}

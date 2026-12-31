import type { Voice } from '../model/Voice';

// N74: official Core Speech Kit built-in voices (no plugin / no account required).
// The SDK exposes two mainland-Chinese timbres: 13 (female, usually preinstalled)
// and 21 (male, downloadable through the system TTS service). Nothing here calls
// a private endpoint or embeds a credential; status comes from listVoices().
export const OFFICIAL_LANGUAGE: string = 'zh-CN';
export const OFFICIAL_STYLE: string = 'interaction-broadcast';
export const OFFICIAL_FEMALE_VOICE_ID: string = 'system:13';
export const OFFICIAL_MALE_VOICE_ID: string = 'system:21';

export class RoleVoiceChoice {
  voiceId: string = '';
  reason: string = '';
}

class DownloadFailureRecord {
  token: number = 0;
  message: string = '';
}

// N74 self-review: remember a failed official voice download for the current
// playback session only, so every later male segment does not retry the
// network/download for up to two minutes again. A new Speech.start()/preview()
// increments the token and therefore retries once; old-token entries are pruned.
export class DownloadFailureCache {
  private entries: Map<number, DownloadFailureRecord> = new Map();

  get(person: number, token: number): string {
    const record = this.entries.get(person);
    if (!record) { return ''; }
    if (record.token !== token) {
      if (record.token < token) { this.entries.delete(person); }
      return '';
    }
    return record.message;
  }

  remember(person: number, token: number, message: string): void {
    for (const key of Array.from(this.entries.keys())) {
      const record = this.entries.get(key);
      if (!record || record.token !== token) { this.entries.delete(key); }
    }
    const next = new DownloadFailureRecord(); next.token = token; next.message = message;
    this.entries.set(person, next);
  }

  clear(): void { this.entries.clear(); }
}

export function normalizeOfficialPerson(person: number): number {
  return person === 0 ? 13 : person;
}

export function isMainlandChinese(language: string): boolean {
  return /^zh[-_]CN$/i.test((language || '').trim());
}

// VoiceInfo.status on API 26: INSTALLED (ready), GA (downloadable), EOM (unavailable).
// Empty/missing status stays optimistic for older SDKs that omit the field;
// any other unknown non-empty value is treated as unavailable so a half-ready
// or future status is never offered as playable.
export function officialVoiceState(status: string): string {
  const value = (status || '').trim().toLowerCase();
  if (value === '') { return 'installed'; }
  if (value === 'eom') { return 'unavailable'; }
  if (value === 'ga' || value === 'download' || value === 'downloadable' || value === 'not_installed') { return 'downloadable'; }
  if (value === 'installed' || value === 'downloaded' || value === 'local') { return 'installed'; }
  return 'unavailable';
}

export function officialVoiceConfirmedInstalled(status: string): boolean {
  return (status || '').trim() !== '' && officialVoiceState(status) === 'installed';
}

// API 26 marks the official male voice 21 as GA (download required). If an
// older SDK omits status, an entry that exists is otherwise treated as ready,
// but for 21 we still try the official download first: downloadVoice reports
// "already downloaded" as success, so this is safe when the voice is in fact
// preinstalled.
export function officialNeedsDownload(person: number, status: string): boolean {
  const state = officialVoiceState(status);
  if (state === 'downloadable') { return true; }
  return normalizeOfficialPerson(person) === 21 && state === 'installed' && (status || '').trim() === '';
}

// Keep both installed and downloadable official Chinese voices; EOM and other
// languages are not offered. A missing status stays optimistic so an older SDK
// that omits status still lists an already-installed voice; an unknown
// non-empty status is not offered.
export function isOfficialVoiceListed(language: string, status: string): boolean {
  return isMainlandChinese(language) && officialVoiceState(status) !== 'unavailable';
}

// Person 21 was previously offered and downloaded automatically by the app.
// Keep its stored ID readable for backup compatibility and omit it from playback choices.
export function isExposedSystemVoice(person: number): boolean {
  return normalizeOfficialPerson(person) !== 21;
}

export function officialVoiceId(person: number): string {
  return 'system:' + normalizeOfficialPerson(person);
}

export function officialVoiceName(person: number, description: string = ''): string {
  const text = (description || '').trim();
  if (text) { return text; }
  const normalized = normalizeOfficialPerson(person);
  if (normalized === 13) { return '聆小珊'; }
  return '系统音色';
}

export function officialVoiceGender(gender: string): string {
  const value = (gender || '').trim().toLowerCase();
  if (value === 'female') { return '女'; }
  if (value === 'male') { return '男'; }
  return '未知';
}

export function isOfficialVoiceId(id: string): boolean {
  return id === OFFICIAL_FEMALE_VOICE_ID || id === OFFICIAL_MALE_VOICE_ID;
}

// Built-in fallback order by role gender: male roles try the official male voice
// first; everyone else tries the always-preinstalled female voice first.
export function roleGenderCandidates(gender: string): string[] {
  return gender === '男'
    ? [OFFICIAL_MALE_VOICE_ID, OFFICIAL_FEMALE_VOICE_ID]
    : [OFFICIAL_FEMALE_VOICE_ID, OFFICIAL_MALE_VOICE_ID];
}

// Resolve a role's saved voice id against the currently available voices.
// 1) exact saved voice if it still exists (plugin/custom/built-in);
// 2) official built-in voice matching the role gender;
// 3) narrator's voice if it still exists;
// 4) first available voice.
// The old code went straight from (1) to (3), so without an imported plugin every
// role collapsed to the narrator's voice.
export function chooseRoleVoice(roleVoiceId: string, roleGender: string, narratorVoiceId: string, voices: Voice[], automatic: boolean = false): RoleVoiceChoice {
  voices = voices.filter((voice: Voice): boolean => voice.enabled !== false && voice.hidden !== true && voice.autoDisabled !== true);
  if (automatic) { voices = automaticAssignmentVoices(voices); }
  const available = (id: string): boolean => !!id && voices.some((voice: Voice) => voice.id === id);
  const choice = new RoleVoiceChoice();
  if (available(roleVoiceId)) { choice.voiceId = roleVoiceId; choice.reason = 'assigned'; return choice; }
  for (const candidate of roleGenderCandidates(roleGender)) {
    if (available(candidate)) { choice.voiceId = candidate; choice.reason = 'builtin-gender'; return choice; }
  }
  if (available(narratorVoiceId)) { choice.voiceId = narratorVoiceId; choice.reason = 'narrator'; return choice; }
  if (voices.length) { choice.voiceId = voices[0].id; choice.reason = 'first'; return choice; }
  choice.reason = 'none';
  return choice;
}

// N74 self-review: pick the voice for a role created by "分析本章角色".
// The old analyzeChapter filter required the role age (e.g. 老年/儿童) to be
// present in voice.ages; the two official voices only list 青年/中年, so on a
// clean install every male role with another age fell back to voices[0] (the
// female voice). Prefer gender+age matches (unused first, preserving the old
// plugin/custom behaviour), then same-gender voices (unused first, so plugin
// catalogues still spread roles), then the first voice for unknown genders.
export function chooseAssignmentVoice(roleGender: string, roleAge: string, voices: Voice[], usedVoiceIds: string[]): string {
  if (!voices.length) { return ''; }
  const used = (id: string): boolean => usedVoiceIds.includes(id);
  const gender: Voice[] = roleGender === '男' || roleGender === '女'
    ? voices.filter((voice: Voice) => voice.gender === roleGender)
    : [];
  if (gender.length) {
    const exact: Voice[] = gender.filter((voice: Voice) => !!roleAge && voice.ages.length > 0 && voice.ages.includes(roleAge));
    const exactUnused = exact.find((voice: Voice) => !used(voice.id));
    if (exactUnused) { return exactUnused.id; }
    if (exact.length) { return exact[0].id; }
    const genderUnused = gender.find((voice: Voice) => !used(voice.id));
    if (genderUnused) { return genderUnused.id; }
    return gender[0].id;
  }
  if(roleGender!=='男'&&roleGender!=='女'&&roleAge){
    const ageMatches=voices.filter((voice:Voice):boolean=>voice.ages.length>0&&voice.ages.includes(roleAge)&&!used(voice.id));
    const neutral=ageMatches.find((voice:Voice):boolean=>!voice.gender||voice.gender==='未知');
    if(neutral)return neutral.id;
    if(ageMatches.length)return ageMatches[0].id;
  }
  return voices[0].id;
}

/** Normalize only unambiguous model labels. Broad adult evidence is retained
 * as broad, not guessed as youth or silently made age-unknown. */
export function normalizeRoleGender(value?:string):string{
  if(typeof value!=='string'){return '';}
  const v=value.trim().toLowerCase();
  if(['男','男性','male'].includes(v)){return '男';}
  if(['女','女性','female'].includes(v)){return '女';}
  return '';
}
export function normalizeRoleAge(value?:string):string{
  if(typeof value!=='string'){return '';}
  const v=value.trim().toLowerCase();
  if(['儿童','幼儿','小孩','child','kid'].includes(v)){return '儿童';}
  if(['少年','青少年','teen','teenager','adolescent'].includes(v)){return '少年';}
  if(['青年','青年人','年轻成人','young adult'].includes(v)){return '青年';}
  if(['中年','中年人','middle-aged','middle aged'].includes(v)){return '中年';}
  if(['老年','老年人','老人','elderly','senior'].includes(v)){return '老年';}
  if(['成人','成年人','成年','adult'].includes(v)){return '成人';}
  return '';
}
// Fixed role-characteristic vocabulary; never store arbitrary model prose,
// instructions, or inferred provider metadata. Voice traits use description only.
const CHARACTER_TRAIT_ALIASES:string[][]=[
  ['温柔','温和','柔和','gentle'],['亲切','和蔼','friendly'],['活泼','俏皮','lively'],['开朗','爽朗','cheerful'],
  ['沉稳','稳重','calm'],['冷静','镇定','composed'],['冷淡','冷漠','aloof'],['严肃','serious'],
  ['坚定','果断','firm'],['急躁','impatient'],['幽默','风趣','humorous'],['威严','庄重','authoritative'],
  ['稚嫩','童真','childlike'],['清亮','清脆','bright'],['低沉','deep']
];
export function normalizeCharacterTraits(values?:string[]):string[]{
  const out:string[]=[];if(!Array.isArray(values)){return out;}
  for(const raw of values.slice(0,16)){
    if(typeof raw!=='string'){continue;}
    const value=raw.trim().toLowerCase();const match=CHARACTER_TRAIT_ALIASES.find((row:string[]):boolean=>row.includes(value));
    if(match&&!out.includes(match[0])){out.push(match[0]);if(out.length===4){break;}}
  }
  return out;
}
function characterTraitScore(description:string,traits:string[]):number{
  const text=(description||'').toLowerCase();let score=0;
  for(const trait of normalizeCharacterTraits(traits)){
    const row=CHARACTER_TRAIT_ALIASES.find((a:string[]):boolean=>a[0]===trait);
    if(row&&row.some((word:string):boolean=>text.includes(word)&&!text.includes('不'+word)&&!text.includes('不够'+word)&&!text.includes('缺乏'+word)&&!text.includes('not '+word))){score++;}
  }
  return score;
}
/** Dialogue is not narration: a known demographic must match declared metadata.
 * Input contains only already eligible online candidates, never an authorization. */
export function characterAssignmentMatches(roleGender: string, roleAge: string, voice: Voice): boolean {
  if (!characterVoiceEligible(voice)) { return false; }
  if ((roleGender === '男' || roleGender === '女') && voice.gender !== roleGender) { return false; }
  return (!roleAge || Array.isArray(voice.ages) && voice.ages.includes(roleAge)) && !(/(?:旁白专用|仅(?:用于)?旁白|专用旁白|适合旁白|通用旁白|播音旁白|纯旁白|^旁白$)/i.test(voice.description||''));
}
/** Demographic preference affects ranking, never transport safety. The caller
 * first establishes local eligibility or exact runtime authorization. */
export function characterVoiceEligible(voice:Voice):boolean{
  return !!voice&&voice.enabled!==false&&voice.hidden!==true&&voice.autoDisabled!==true&&['openai','legacy-tts','plugin'].includes(voice.provider);
}
function characterGenderRank(gender:string,voice:Voice):number{
  const expected=normalizeRoleGender(gender),actual=normalizeRoleGender(voice.gender);
  return expected?(actual===expected?2:actual?0:1):(actual?1:2);
}
function characterAgeRank(age:string,voice:Voice):number{
  const expected=normalizeRoleAge(age);if(!expected){return 0;}
  const ages=(voice.ages||[]).map((value:string):string=>normalizeRoleAge(value)).filter((value:string):boolean=>!!value);
  if(ages.includes(expected)){return 10;}
  const order=['儿童','少年','青年','中年','老年'];const index=order.indexOf(expected);
  // An unspecified age is weaker than a neighboring declared age but safer
  // than an explicitly distant age; no missing metadata is invented.
  let best=ages.length?1:6;
  for(const actual of ages){
    const current=order.indexOf(actual);
    if(expected==='成人'){best=Math.max(best,current>=2?8:current>=0?2:1);}
    else if(actual==='成人'){best=Math.max(best,index>=2?7:2);}
    else if(index>=0&&current>=0){best=Math.max(best,9-2*Math.abs(index-current));}
  }
  return best;
}
export function chooseCharacterAssignmentVoice(roleGender:string,roleAge:string,voices:Voice[],usedVoiceIds:string[],traits:string[]=[]):string {
  const candidates=voices.filter((voice:Voice):boolean=>characterVoiceEligible(voice));
  // Exact demographics and described traits come first. Sparse metadata or a
  // finite approved pool must not leave characters unassigned. Variety is only
  // a tie-breaker; reuse the better-fitting voice if necessary.
  const score=(voice:Voice):number=> /旁白|播音|叙事|narrat/i.test(voice.description||'') ? 0 : 1;
  const ordered=candidates.slice().sort((a:Voice,b:Voice):number=>characterGenderRank(roleGender,b)-characterGenderRank(roleGender,a)||
    characterAgeRank(roleAge,b)-characterAgeRank(roleAge,a)||characterTraitScore(b.description,traits)-characterTraitScore(a.description,traits)||score(b)-score(a)||
    Number(usedVoiceIds.includes(a.id))-Number(usedVoiceIds.includes(b.id)));
  return ordered[0]?.id||'';
}
export interface NarratorAssignmentInput {
  voice: string;
  gender: string;
  age: string;
  voiceSelection?: string;
}
// Narration is a role too. Rank declared narration traits before using the same
// gender/age matcher as dialogue. This is metadata suitability, not a claim that
// any vendor/offline voice is objectively better. Never replace manual/legacy picks.
// Service consent is not a request to make every newly analyzed role use a remote provider.
 // Automatic choices use offline providers; manual/legacy exact assignments remain unchanged.
 export function automaticAssignmentVoices(voices: Voice[]): Voice[] {
   return voices.filter((voice: Voice) => (voice.provider === 'system' || voice.provider === 'local') &&
     voice.enabled !== false && voice.hidden !== true && voice.autoDisabled !== true);
 }
 export function chooseNarratorAssignment(role: NarratorAssignmentInput, voices: Voice[], keepExisting: boolean = false): string {
  if (role.voiceSelection !== 'auto') { return ''; }
  const enabled = automaticAssignmentVoices(voices);
  if (enabled.some((voice: Voice) => voice.id === role.voice) && role.voice && (keepExisting || !isOfficialVoiceId(role.voice))) { return ''; }
  const traits = (voice: Voice): number => {
    const description = voice.description || '';
    let score = /旁白|叙事|书卷|播音|narrat/i.test(description) ? 8 : 0;
    if (/清晰|自然|沉稳|平稳|温柔|clear|calm|natural/i.test(description)) { score += 2; }
    if (voice.downloadable) { score -= 1; }
    return score;
  };
  const ranked = enabled.slice().sort((a: Voice, b: Voice) => traits(b) - traits(a));
  return chooseAssignmentVoice(role.gender, role.age, ranked, []);
}

/** A newly explicit analysis may select a consented narration voice with
 * declared narration traits. Automatic chapter analysis only retains its pick. */
export function chooseOnlineNarratorAssignment(role: NarratorAssignmentInput, voices: Voice[]): string {
  if (role.voiceSelection !== 'auto') { return ''; }
  const matches=voices.filter((voice:Voice):boolean=>voice.enabled!==false&&voice.hidden!==true&&voice.autoDisabled!==true&&
    ['openai','legacy-tts','plugin'].includes(voice.provider)&&
    /旁白|叙事|书卷|播音|narrat/i.test(voice.description||'')&&
    (!(role.gender==='男'||role.gender==='女')||voice.gender===role.gender)&&(!role.age||Array.isArray(voice.ages)&&voice.ages.includes(role.age)));
  const traits=(voice:Voice):number=> (/旁白|播音|narrat/i.test(voice.description||'')?8:4)+(/清晰|自然|沉稳|平稳|温柔|clear|calm|natural/i.test(voice.description||'')?2:0);
  const ranked=matches.slice().sort((a:Voice,b:Voice):number=>traits(b)-traits(a));
  return ranked[0]?.id||'';
}
// Choose which official person to synthesize with given a set of ready persons.
// If the requested official voice is not ready and the female voice is, use 13.
export function fallbackOfficialPerson(person: number, readyPersons: number[]): number {
  const normalized = normalizeOfficialPerson(person);
  if (readyPersons.includes(normalized)) { return normalized; }
  if (normalized !== 13 && readyPersons.includes(13)) { return 13; }
  return normalized;
}

// Decide the official person to retry when narration synthesis with `person` failed
// (createEngine/speak rejected) or the voice was unavailable. Narration may use the
// preinstalled female voice as a last resort; preview never substitutes a voice, so
// an empty activeBookId keeps the requested person and the caller rethrows. A return
// value equal to the requested person means "no fallback available".
export function narrationFallbackPerson(person: number, femaleAvailable: boolean, activeBookId: string): number {
  if (!activeBookId) { return normalizeOfficialPerson(person); }
  return fallbackOfficialPerson(person, femaleAvailable ? [13] : []);
}

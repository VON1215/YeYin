import type { Voice, VoiceProfile } from '../model/Voice';
export function managedVoices(voices: Voice[], profiles: VoiceProfile[], order: string[], includeHidden: boolean = false): Voice[] {
  const positions: Map<string, number> = new Map(); order.forEach((id: string, i: number) => positions.set(id, i));
  // Match the former find()/findIndex() semantics, including first occurrence
  // for legacy duplicate IDs, without a full catalogue scan in every comparison.
  const byProfile: Map<string, VoiceProfile> = new Map();
  profiles.forEach((profile: VoiceProfile): void => { if (!byProfile.has(profile.id)) { byProfile.set(profile.id,profile); } });
  const bySourceIndex: Map<string, number> = new Map();
  voices.forEach((voice: Voice,index: number): void => { if (!bySourceIndex.has(voice.id)) { bySourceIndex.set(voice.id,index); } });
  return voices.map((original: Voice): Voice => {
    const voice = JSON.parse(JSON.stringify(original)) as Voice; const profile = byProfile.get(voice.id);
    voice.gender = voice.gender || '未知'; voice.ages = voice.ages || []; voice.description = voice.description || ''; voice.group = managedVoiceSource(voice); voice.speed = voice.speed || 1;
    voice.enabled = profile ? profile.enabled !== false : voice.enabled !== false; voice.hidden = profile ? profile.hidden === true : voice.hidden === true;
    voice.autoDisabled = !voice.enabled && profile?.autoDisabled === true;
    const copiedName = !!profile?.name && profile.nameEdited === undefined && defaultNameKey(profile.name) === defaultNameKey(original.name);
    const catalogName = !profile?.name || (voice.provider !== 'system' && (profile.nameEdited === false || copiedName));
    if (catalogName && (!profile || copiedName || profile.nameEdited === false)) { fillVoiceNameMetadata(voice); }
    if (profile) {
      if (!catalogName) { voice.name = profile.name; }
      // Older switches saved empty profile fields; do not erase the new catalogue data.
      const legacy = profile.metadataVersion !== 1 || copiedName;
      voice.gender = legacy && (!profile.gender || profile.gender === '未知') ? voice.gender : profile.gender || '未知';
      voice.ages = legacy && !profile.ages?.length ? voice.ages : profile.ages || [];
      voice.description = legacy && !profile.description ? voice.description : profile.description || ''; voice.speed = profile.speed || 1;
    }
    return voice;
  }).filter((voice: Voice) => includeHidden || !voice.hidden).sort((a: Voice, b: Voice) => (positions.get(a.id) ?? order.length + (bySourceIndex.get(a.id) ?? -1)) - (positions.get(b.id) ?? order.length + (bySourceIndex.get(b.id) ?? -1)));
}
export function moveVoice(order: string[], id: string, direction: number, visible: string[] = order): string[] {
  const result = order.slice(); const index = visible.indexOf(id); const neighbour = index + Math.sign(direction);
  if (index < 0 || neighbour < 0 || neighbour >= visible.length) { return result; }
  const start = result.indexOf(id); const end = result.indexOf(visible[neighbour]);
  if (start < 0 || end < 0 || end >= result.length) { return result; } const temp = result[start]; result[start] = result[end]; result[end] = temp; return result;
}
// Drop result of a long-press drag: targetIndex is the final index within the visible list.
export function moveVoiceTo(order: string[], id: string, targetIndex: number, visible: string[] = order): string[] {
  const result = order.slice(); const from = visible.indexOf(id);
  if (from < 0 || targetIndex < 0 || targetIndex >= visible.length || targetIndex === from) { return result; }
  const next = visible.slice(); next.splice(from, 1); next.splice(targetIndex, 0, id);
  const slots: number[] = [];
  for (let i = 0; i < result.length; i++) { if (visible.indexOf(result[i]) >= 0) { slots.push(i); } }
  if (slots.length !== next.length) { return result; }
  for (let i = 0; i < slots.length; i++) { result[slots[i]] = next[i]; }
  return result;
}
function defaultNameKey(name: string): string {
  return trimVoiceNameEdges((name || '').normalize('NFKC')).replace(/\s*[·|丨:]\s*/g, '|');
}
// Source rows such as "声桥TTS · 小艺" become the short source users recognise.
export function voiceSourceLabel(group: string): string {
  const label = (group || '').trim();
  if (!label) { return '自定义'; }
  const stripped = label.replace(/^声桥\s*TTS\s*(?:[·•|｜—–-]\s*)?/i, '').trim();
  return stripped !== label ? (stripped || '在线音色') : label;
}
const SOURCE_LABELS: string[][] = [
  ['小艺', '小艺|小藝|celia|xiaoyi'],
  ['华为', '华为|華為|huawei'],
  ['微软', '微软(?:[ ]*azure)?|微軟|microsoft|azure|edge'],
  ['百度', '百度(?:翻译|翻譯)?|baidu'],
  ['腾讯', '腾讯|騰訊|tencent'],
  ['阿里云', '阿里云|阿里雲|aliyun'],
  ['OpenAI', 'openai'],
  ['谷歌', '谷歌|google']
];
const SOURCE_BOUNDARY = '[\\s·•|丨、,，/:：()\\[\\]【】+_.\\-—–]';

export function identifiedVoiceSource(label: string, fileName: boolean = false): string {
  if (!label || label.length > 256) { return ''; }
  const normalized = label.normalize('NFKC').replace(/\.json$/i, '');
  const candidate = fileName ? normalized
    .replace(/音色|声线|聲線|语音|語音|朗读|朗讀|合成|合集|配置|和|与|與|及/g, ' ')
    .replace(/tts(?=$|[\s_.-])/gi, ' ') : normalized;
  const chineseFileLabel = fileName ? normalized.replace(/[^\u3400-\u9fff]+/g, ' ') : '';
  const matches = SOURCE_LABELS.filter((row: string[]): boolean =>
    new RegExp('(?:^|' + SOURCE_BOUNDARY + ')(?:' + row[1] + ')(?=$|' + SOURCE_BOUNDARY + ')', 'i').test(candidate) ||
    (!!chineseFileLabel && new RegExp(row[1], 'i').test(chineseFileLabel)));
  return matches.length === 1 ? matches[0][0] : '';
}
export function voiceSourceMissing(group?: string): boolean {
  const label = (group || '').trim();
  return !label || label === '自定义' || label === '自定义音色';
}
function managedVoiceSource(voice: Voice): string {
  if (voice.provider === 'system') { return '系统离线'; }
  if (voice.provider === 'local') { return '本地离线'; }
  if (voice.provider === 'plugin' && voice.pluginId === 'io.shengqiao.tts') {
    if (voice.voiceId.startsWith('celia:')) { return '小艺'; }
    if (voice.voiceId.startsWith('hw:')) { return '华为'; }
    if (voice.voiceId.startsWith('edge:')) { return '微软'; }
  }
  const source = voiceSourceLabel(voice.group || '');
  if (voice.provider === 'legacy-tts' || voice.provider === 'openai') {
    return identifiedVoiceSource(voice.name) || source;
  }
  return source;
}
export function voiceSubtitle(voice: Voice, displaySource: (source: string) => string = (source: string): string => source): string {
  const source = voiceSourceLabel(voice.group || '');
  const description = (voice.description || '').trim();
  const label = displaySource(source);
  return description && description !== source ? label + ' · ' + description : label;
}
export function moveItemAt<T>(items: T[], from: number, to: number): T[] {
  const result = items.slice();
  if (from === to || from < 0 || to < 0 || from >= result.length || to >= result.length) { return result; }
  const moved = result.splice(from, 1);
  result.splice(to, 0, moved[0]);
  return result;
}
// Keep the drag hint hidden while loading/batching or when there is nothing
// to reorder. In explicit sort mode, point users at the focusable buttons.
export function voiceSortHint(loading: boolean, batch: boolean, sorting: boolean, visibleCount: number): string {
  if (loading || batch || visibleCount < 2) { return ''; }
  return sorting ? '使用上移、下移调整顺序，自动保存' : '长按卡片拖动排序，松手自动保存';
}

const AGES:string[]=['儿童','少年','青年','中年','老年'];
function genderTag(value:string):string {
  const key=value.trim().toLowerCase();
  if(['男','男性','男声','male','m','man','boy'].includes(key))return '男';
  if(['女','女性','女声','female','f','woman','girl'].includes(key))return '女';
  return '未知';
}
function ageTag(value:string):string {
  const key=value.trim().toLowerCase();
  if(AGES.includes(key))return key;
  if(['child','kid','儿童音','童年','幼年','幼儿'].includes(key))return '儿童';
  if(['teen','teenager','adolescent','少年音','少女'].includes(key))return '少年';
  if(['young adult','young','青年音'].includes(key))return '青年';
  if(['middle aged','middle-aged','middle age','中年音'].includes(key))return '中年';
  if(['elderly','senior','old','老年音'].includes(key))return '老年';
  return '';
}
/** Accept validated display metadata only. Explicit unknown/empty is respected. */
export function applyDeclaredVoiceMetadata(voice:Voice,gender?:string,ages?:string[],description?:string,age?:string):Voice {
  const declared:string[]=Array.isArray(voice.metadataDeclared)?voice.metadataDeclared:[];
  if(typeof gender==='string'&&gender.trim()&&gender.length<=40){voice.gender=genderTag(gender);if(!declared.includes('gender'))declared.push('gender');}
  if((Array.isArray(ages)&&ages.some((value:string):boolean=>typeof value==='string'&&!!value.trim()))||(typeof age==='string'&&!!age.trim())){
    const values=Array.isArray(ages)&&ages.length?ages:[age||''];const valid:string[]=[];
    for(const value of values.slice(0,10))if(typeof value==='string'&&value.length<=40){const tag=ageTag(value);if(tag&&!valid.includes(tag))valid.push(tag);}
    voice.ages=valid;if(!declared.includes('ages'))declared.push('ages');
  }
  if(typeof description==='string'&&description.trim()&&description.length<=256&&!/[\u0000-\u001f\u007f]/.test(description)){
    voice.description=description.trim();if(!declared.includes('description'))declared.push('description');
  }
  if(declared.length)voice.metadataDeclared=declared;
  return voice;
}
export function voiceFieldMissing(voice:Voice,field:string):boolean {
  if(Array.isArray(voice.metadataDeclared)&&voice.metadataDeclared.includes(field))return false;
  if(field==='gender')return !voice.gender||voice.gender==='未知';
  if(field==='ages')return !voice.ages?.length;
  return !voice.description?.trim()||(voice.provider==='local'&&/^sherpa-onnx · (VITS|MATCHA)$/.test(voice.description));
}
class VoiceNameHints {
  gender:string=''; ages:string[]=[]; description:string=''; genderConflict:boolean=false; ageConflict:boolean=false;
}
export function voiceNameHints(name:string):VoiceNameHints {
  const result=new VoiceNameHints();
  if(typeof name!=='string'||name.length>256)return result;
  const n=nameLabelEvidence(name).join(' ').toLowerCase().replace(/[_-]+/g,' ');
  const neutral=/(?:中性|\bneutral\b)/.test(n);
  const male=/(?:^|[\s(（\[【·|,，])男(?:$|[\s)）\]】·|,，])|(男(?:声|性|孩|童|生|青年|少年|中年|老年)|青年男|少年男|中年男|老年男|正太|大叔|爷爷|男士|\bmale\b|\bman\b|\bboy\b)/.test(n);
  const female=/(?:^|[\s(（\[【·|,，])女(?:$|[\s)）\]】·|,，])|(女(?:声|性|孩|童|生|青年|少年|中年|老年)|青年女|少年女|中年女|老年女|御姐|萝莉|奶奶|少女|主母|女士|\bfemale\b|\bwoman\b|\bgirl\b)/.test(n);
  result.genderConflict=(male&&female)||(neutral&&(male||female));
  if(!neutral&&male!==female)result.gender=male?'男':'女';
  const ages:string[]=[];
  if(/儿童|幼童|男童|女童|童声|萝莉|正太|\b(?:child|kid|toddler)\b/.test(n))ages.push('儿童');
  if(/少年|少女|青少年|\b(?:teen|teenager|adolescent)\b/.test(n))ages.push('少年');
  if(/(?:^|[^青])青年|御姐|\byoung adult\b/.test(n))ages.push('青年');
  if(/中年|大叔|\bmiddle aged\b|\bmiddle age\b/.test(n))ages.push('中年');
  if(/老年|老人|长者|苍老|爷爷|奶奶|\b(?:elderly|senior)\b/.test(n))ages.push('老年');
  result.ageConflict=ages.length>1;
  if(ages.length===1)result.ages=ages;
  const tokens:string[]=[];
  for(const label of nameLabelEvidence(name))tokens.push(...descriptorTokens(label));
  const features:string[]=[];
  for(const rule of TRAIT_LABELS){
    if(rule.slice(1).some((alias:string):boolean=>tokens.includes(alias))&&!features.includes(rule[0]))features.push(rule[0]);
  }
  result.description=features.join('、');
  return result;
}
/** Inferred display metadata never changes identity, settings or credentials. */
export function fillVoiceNameMetadata(voice:Voice):Voice {
  if(!['plugin','local','legacy-tts','openai'].includes(voice.provider)||voice.inferNameMetadata===false)return voice;
  const hints=voiceNameHints(voice.name);
  // A provider ID is only evidence when it is itself a complete descriptive tag.
  const idHints=descriptorGroup(voice.voiceId||'')?voiceNameHints(voice.voiceId):new VoiceNameHints();
  if(!hints.gender&&!/中性|男|女|\b(?:male|female|neutral)\b/i.test(voice.name))hints.gender=idHints.gender;
  if(!hints.ages.length&&!/儿童|少年|青年|中年|老年|\b(?:child|teen|young|middle|senior)\b/i.test(voice.name))hints.ages=idHints.ages;
  if(!hints.description)hints.description=idHints.description;
  const ageDescription = hints.ages.length === 1 && ['中年', '老年'].includes(hints.ages[0]) ? hints.ages[0] : '';
  if(hints.gender&&voiceFieldMissing(voice,'gender'))voice.gender=hints.gender;
  if(hints.ages.length&&voiceFieldMissing(voice,'ages'))voice.ages=hints.ages;
  if ((hints.description || ageDescription) && voiceFieldMissing(voice, 'description')) {
    voice.description = hints.description || ageDescription;
  }
  else if(hints.description&&voice.catalogDerivedDescription){
    const extra=hints.description.split('、').filter((trait:string):boolean=>!descriptionHasTrait(voice.description||'',trait));
    const joined=[voice.description].concat(extra).filter((text:string):boolean=>!!text).join('、');
    if(joined.length<=256)voice.description=joined;
  }
  // If explicit metadata disagrees or would hide a named characteristic,
  // retain the original name evidence rather than silently dropping it.
  const conflict=hints.genderConflict||hints.ageConflict||(!!hints.gender&&voice.gender!==hints.gender)||
    hints.ages.some((age:string):boolean=>!voice.ages?.includes(age))||
    (!!hints.description&&hints.description.split('、').some((trait:string):boolean=>!descriptionHasTrait(voice.description||'',trait)));
  if(voice.catalogShortName){
    voice.name=voice.catalogShortName;
  }
  else if(!conflict){
    const cleaned=cleanedVoiceDisplayName(voice.name);
    voice.name=cleaned;
  }
  else voice.name=trimVoiceNameEdges(voice.name)||voice.name;
  return voice;
}


// Long, unambiguous demographic/timbre tags can be attached to the
// beginning or end of a name. Single characters or internal hits never count.
const COMPOUND_START=/^(?:中性少年|中性青年|男青年|女青年|男少年|女少年|男中年|女中年|男老年|女老年|男童|女童|男声|女声|男性|女性)/;
const COMPOUND_END=/(?:中性少年|中性青年|男青年|女青年|男少年|女少年|男中年|女中年|男老年|女老年|男童|女童|男声|女声|男性|女性)$/;
const MIDDLE_OR_OLD_AGE_START = /^(?:中年|老年)/;
const MIDDLE_OR_OLD_AGE_END = /(?:中年|老年)$/;
const PROVIDER_PREFIX = new RegExp('^(?:声桥(?:tts)?|' + SOURCE_LABELS.map((row: string[]): string => row[1]).join('|') + ')[\\s·•|｜丨:：-]+(.+)$', 'i');
// One shared registry: [canonical trait, accepted literal aliases...].
const TRAIT_LABELS:string[][] = [
  ["中性","中性","neutral"],
  ["温柔","温柔","柔和","轻柔","gentle","soft"],
  ["沉稳","沉稳","稳重","平稳","calm","steady"],
  ["磁性","磁性","magnetic"],
  ["低沉","低沉","deep"],
  ["清亮","清亮","清澈","bright","clear","crisp"],
  ["明亮","明亮"],
  ["播音","播音腔","播音","新闻播报","announcer","newscaster","broadcast"],
  ["通用旁白","通用旁白"],
  ["旁白","旁白","叙事","朗诵","narrator","narration"],
  ["甜美","甜美","sweet"],
  ["阳光","阳光","sunny"],
  ["活泼","活泼","lively","energetic"],
  ["明快","明快","upbeat"],
  ["爽朗","爽朗","cheerful"],
  ["洪亮","洪亮","resonant"],
  ["清朗","清朗","sonorous"],
  ["温润","温润"],
  ["亲切","亲切","friendly"],
  ["亲和","亲和"],
  ["自然","自然","natural"],
  ["可爱","可爱","cute"],
  ["沙哑","沙哑","hoarse","husky"],
  ["治愈","治愈","soothing"],
  ["浑厚","浑厚","醇厚","full bodied"],
  ["苍老","苍老","aged"],
  ["成熟","成熟","mature"],
  ["童真","童真","童趣","innocent"],
  ["天真","天真"],
  ["理性","理性","rational"],
  ["谦逊","谦逊","谦谦","humble"],
  ["大气","大气"],
  ["文静","文静","quiet"],
  ["邻家","邻家"],
  ["清晰","清晰"],
  ["诵读","诵读"],
  ["故事","故事","storytelling"],
  ["低语","低语","whispering"],
  ["轻快","轻快"],
  ["灵动","灵动"],
  ["俏皮","俏皮"],
  ["调皮","调皮"],
  ["端正","端正"],
  ["从容","从容"],
  ["流畅","流畅"],
  ["稳健","稳健"],
  ["干练","干练"],
  ["率性","率性"],
  ["知性","知性"],
  ["清纯","清纯"],
  ["软萌","软萌"],
  ["书卷气","书卷气"],
  ["温婉","温婉"],
  ["温和","温和"]
];
const DEMOGRAPHIC_LABELS:string[]=['中性','男声','女声','男性','女性','男童','女童','男孩','女孩','男生','女生','男青年','女青年','男少年','女少年','男中年','女中年','男老年','女老年','男士','女士','主母','男','女','儿童','幼童','少年','少女','青少年','青年','中年','老年','老人','长者','御姐','萝莉','正太','大叔','爷爷','奶奶','童声','female','male','man','woman','boy','girl','child','kid','toddler','teenager','teen','adolescent','young adult','middle aged','middle age','elderly','senior','neutral'];
function descriptorPattern():RegExp {
  const words=DEMOGRAPHIC_LABELS.slice();
  for(const row of TRAIT_LABELS)for(const alias of row.slice(1))if(!words.includes(alias))words.push(alias);
  words.sort((a:string,b:string):number=>b.length-a.length);
  return new RegExp('^(?:'+words.join('|')+')','i');
}
const DESCRIPTOR_TOKEN=descriptorPattern();
/** The same explicit alias dictionary drives both extraction and name cleanup. */
function descriptorTokens(value:string):string[] {
  let remaining=value.trim().toLowerCase().replace(/[_-]+/g,' ');const tokens:string[]=[];
  if(!remaining)return tokens;
  while(remaining){
    const match=DESCRIPTOR_TOKEN.exec(remaining);if(!match)return [];
    const token=match[0],after=remaining.substring(token.length);
    if(/[a-z]$/i.test(token)&&/^[a-z]/i.test(after))return [];
    tokens.push(token);remaining=after.replace(/^[\s、,，·•/|｜丨]+/,'');
    if(tokens.length>128)return [];
  }
  return tokens;
}
function descriptorGroup(value:string):boolean { return descriptorTokens(value).length>0; }
/** Canonical synonyms already present in a trusted or explicit description
 * preserve the same evidence; avoid leaving duplicate labels in the name. */
function descriptionHasTrait(description:string,trait:string):boolean {
  const rule=TRAIT_LABELS.find((row:string[]):boolean=>row[0]===trait);
  return !!rule&&[trait].concat(rule.slice(1)).some((alias:string):boolean=>description.toLowerCase().includes(alias.toLowerCase()));
}
const STRONG_NAME_BOUNDARY=/[·•|｜丨、,，/:：()（）\[\]【】〔〕]/;
const NAME_DEMOGRAPHIC=/\b(?:female|male|woman|man|boy|girl|child|kid|toddler|teenager|teen|adolescent|young adult|middle aged|middle age|elderly|senior|neutral)\b/i;
function explicitNameDescriptor(value:string):boolean {
  const normalized=value.replace(/[_-]+/g,' ');
  return descriptorGroup(value)&&(/[\u3400-\u9fff]/.test(value)||NAME_DEMOGRAPHIC.test(normalized));
}
/** Hyphen is a label separator only when either side has a complete clear
 * descriptor and sufficient context. Preserve ordinary Latin compound names. */
function markHyphenLabels(value:string):string {
  return value.replace(/[^\s·•|｜丨、,，/:：()（）\[\]【】〔〕]+/g,(word:string):string=>{
    const pieces=word.split(/[-–—]/);if(pieces.length<2||pieces.some((p:string):boolean=>!p))return word;
    let out=pieces[0],offset=pieces[0].length;
    for(let i=1;i<pieces.length;i++){
      const left=pieces[i-1],right=pieces[i],bothLatin=!/[\u3400-\u9fff]/.test(left+right);
      const marked=explicitNameDescriptor(left)||explicitNameDescriptor(right)||(!bothLatin&&(descriptorGroup(left)||descriptorGroup(right)));
      out+=(marked?' · ':word[offset])+right;
      offset+=right.length+1;
    }
    return out;
  });
}
/** Label evidence is tracked by structural segment, not any word of a name. */
function nameLabelEvidence(value:string):string[] {
  const prepared=markHyphenLabels(value.normalize('NFKC'));
  const segments=prepared.split(/[·•|｜丨、,，/:：()（）\[\]【】〔〕]+/);
  const strong=STRONG_NAME_BOUNDARY.test(prepared),labels:string[]=[];
  for(const segment of segments){
    const part=segment.trim();if(!part)continue;
    // Only a complete independently delimited English feature phrase counts.
    if(descriptorGroup(part)&&(strong||explicitNameDescriptor(part))){labels.push(part);continue;}
    const pieces=part.replace(/\byoung adult\b/gi,'young-adult').replace(/\bmiddle aged\b/gi,'middle-aged').replace(/\bmiddle age\b/gi,'middle-age').split(/\s+/);
    for(const piece of pieces){
      if(explicitNameDescriptor(piece)){labels.push(piece);continue;}
      const prefix = COMPOUND_START.exec(piece) || MIDDLE_OR_OLD_AGE_START.exec(piece);
      const suffix = COMPOUND_END.exec(piece) || MIDDLE_OR_OLD_AGE_END.exec(piece);
      if(prefix)labels.push(prefix[0]);if(suffix)labels.push(suffix[0]);
    }
  }
  return labels;
}

/** Strip decorative edge delimiters, never internal name punctuation. */
function trimVoiceNameEdges(value:string):string {
  return value.replace(/^[\s·•|｜丨、,，/:：\-–—]+|[\s·•|｜丨、,，/:：\-–—]+$/g,'').trim();
}
export function cleanedVoiceDisplayName(name:string):string {
  if(typeof name!=='string'||!name.trim()||name.length>256)return name;
  const original=trimVoiceNameEdges(name)||name;
  let value=original;
  const prefix = PROVIDER_PREFIX.exec(value);
  if (prefix) {
    value = trimVoiceNameEdges(prefix[1]);
    if (/^(?:中文|普通话|粤语|英文|日文|韩文|法文|德文)$/.test(value)) { return original; }
  }
  // Explicit compound followed by a hyphen is a label separator. Attached
  // suffix removal requires a recognized provider prefix as corroboration.
  const head=COMPOUND_START.exec(value);
  if(head&&/^[\s-]+/.test(value.substring(head[0].length))){
    const rest=trimVoiceNameEdges(value.substring(head[0].length));
    if(rest&&!descriptorGroup(rest))value=rest;
  }
  if(prefix){
    const tail=COMPOUND_END.exec(value);
    if(tail){const rest=trimVoiceNameEdges(value.substring(0,value.length-tail[0].length));if(rest&&!descriptorGroup(rest))value=rest;}
  }
  // Parenthesized metadata is removed only when the complete group is known.
  value=value.replace(/[（(]([^（）()]+)[）)]|[【\[]([^【】\[\]]+)[】\]]|〔([^〔〕]+)〕/g,(whole:string,inner:string,bracket:string,lenticular:string):string=>descriptorGroup(inner||bracket||lenticular||'')?' ':whole);
  value=markHyphenLabels(value);
  // Keep structural context per occurrence. A repeated English word in a
  // real name is not the same occurrence as a separately delimited label.
  const parts=value.split(/([·•|｜丨、,，/:：]+)/),strong=parts.length>1;
  let output='',previous=-2;
  for(let i=0;i<parts.length;i+=2){
    const part=parts[i],trimmed=part.trim();if(!trimmed)continue;
    if(descriptorGroup(trimmed)&&(strong||explicitNameDescriptor(trimmed)))continue;
    const reduced=part.replace(/\byoung adult\b|\bmiddle aged\b|\bmiddle age\b|[^\s]+/gi,
      (token:string):string=>explicitNameDescriptor(token)?' ':token);
    if(!reduced.trim())continue;
    if(output)output+=i===previous+2?parts[i-1]:' ';
    output+=reduced;previous=i;
  }
  // A description can be the voice's entire name, so preserve it in that case.
  return trimVoiceNameEdges(output) || original;
}

/** Display order only: stable partition without mutating saved user order. */
export function automaticFailureTail(voices:Voice[]):Voice[] {
  return voices.filter((v:Voice):boolean=>!v.autoDisabled||v.enabled).concat(voices.filter((v:Voice):boolean=>v.autoDisabled===true&&!v.enabled));
}

// Uniform adjustment only changes speed on the currently installed catalogue.
// Existing profile flags, edited metadata and hidden identities are preserved.
export function uniformVoiceSpeedProfiles(voices: Voice[], profiles: VoiceProfile[], value: number): VoiceProfile[] {
  if (!Number.isFinite(value) || value < 0.5 || value > 2) { throw new Error('语速须为 0.5～2.0 倍'); }
  const speed = Math.round(value * 10) / 10;
  const visible = new Map<string, Voice>();
  for (const voice of voices) {
    if (!voice.id || voice.hidden) { continue; }
    if (visible.has(voice.id)) { throw new Error('音色列表已变更，请重新加载'); }
    visible.set(voice.id, voice);
  }
  const existing = new Set<string>();
  const result = profiles.map((profile: VoiceProfile): VoiceProfile => {
    if (!visible.has(profile.id)) { return profile; }
    if (existing.has(profile.id)) { throw new Error('音色配置重复，请重新加载'); }
    existing.add(profile.id);
    if (profile.hidden || profile.speed === speed) { return profile; }
    const next = JSON.parse(JSON.stringify(profile)) as VoiceProfile;
    next.speed = speed;
    return next;
  });
  visible.forEach((voice: Voice, id: string): void => {
    if (existing.has(id) || voice.speed === speed) { return; }
    const profile: VoiceProfile = { metadataVersion: 1, nameEdited: false, id: id, name: voice.name,
      gender: voice.gender || '未知', ages: (voice.ages || []).slice(), description: voice.description || '',
      speed: speed, enabled: voice.enabled !== false, hidden: false,
      autoDisabled: voice.enabled === false && voice.autoDisabled === true ? true : undefined };
    result.push(profile);
  });
  return result;
}

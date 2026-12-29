// Best-effort author extraction from bounded TXT heads and EPUB package metadata.
// Pure and dependency-free so the heuristics can run under Node tests.

export const TXT_AUTHOR_VERSION: number = 5;
export const EPUB_AUTHOR_VERSION: number = 1;
export const TXT_AUTHOR_PREVIEW_BYTES: number = 32768;
export const TXT_AUTHOR_SCAN_CHARS: number = 6000;
export const TXT_AUTHOR_SCAN_LINES: number = 80;

// A cached record without the current TXT extraction revision needs one quiet rescan.
// EPUB keeps using its embedded creator, so its cache validity is unaffected here.
export function epubAuthorNeedsScan(format: string, authorVersion: number): boolean {
  return format === 'epub' && (!Number.isFinite(authorVersion) || authorVersion < EPUB_AUTHOR_VERSION);
}

export function txtAuthorNeedsScan(format: string, authorVersion: number): boolean {
  return format !== 'epub' && authorVersion !== TXT_AUTHOR_VERSION;
}

const RE_ROLE_SUFFIX = /^(.{1,80}?)\s*(?:[,，]\s*)?(?:等\s*)?(?:[/／,，]\s*)?(?:[（(〔【\[]\s*)?(?:编著|主编|原著|编译|著|编)\s*(?:[）)〕】\]])?$/;
const RE_ROLE_ONLY = /^(?:编著|主编|原著|编译|著|编)$/;
const RE_LABEL_ONLY = /^(?:著|着)\s*[:：]\s*$|^(?:(?:本书|作品|原文|本文|小说)\s*)?(?:作\s*者|著\s*者|编\s*者|编\s*著|主\s*编|原\s*著|编\s*译|author)\s*[:：]?\s*$/i;
const RE_LABEL_VALUE = /^(?:(?:本书|作品|原文|本文|小说)\s*)?(?:作\s*者|著\s*者|编\s*者|编\s*著|主\s*编|原\s*著|编\s*译|author)\s*(?:[:：]\s*|\s+)(.+)$/i;
const RE_TITLE_PREFIX = /^(?:书名\s*[:：]\s*)?(?:《[^》\n]{1,60}》|〈[^〉\n]{1,60}〉|“[^”\n]{1,60}”|"[^"\n]{1,60}"|『[^』\n]{1,60}』|「[^」\n]{1,60}」|【[^】\n]{1,60}】|\[[^\]\n]{1,60}\])\s*/;
const RE_NATIONALITY = /^[（(\[【〔]\s*[\u3400-\u9fffA-Za-z]{1,3}\s*[）)\]】〕]\s*/;
const RE_DECORATION_EDGE = /^[\s\-—–―─━═~～*＊_＿=＝|｜\/／\\#＃·•・…<>＜＞]+|[\s\-—–―─━═~～*＊_＿=＝|｜\/／\\#＃·•・…<>＜＞]+$/g;
const RE_NAME_PART = /^[\u3400-\u4dbf\u4e00-\u9fffA-Za-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u00ff\u0100-\u017f'’·•・.．\- ]+$/;
const RE_HAS_HAN = /[\u3400-\u4dbf\u4e00-\u9fff]/;
const RE_LATIN_WORD = /^[A-Z\u00c0-\u00de][A-Za-z\u00c0-\u00ff\u0100-\u017f'’.\-]*$/;
const RE_LATIN_PARTICLE = /^(?:de|van|von|da|del|della|la|le|di|bin|al|el|y|ter|ten|dos|das|do)$/;
const RE_REJECT_LATIN = /^(?:this|the|a|an|it|we|they|he|she|our|my|your|his|her|their|there|here|hello|unknown|anonymous|author|contents?)$/i;
const RE_REJECT_NAME = /^(?:作\s*者|著\s*者|编\s*著|主\s*编|原\s*著|编\s*译|编者|译者|记者|编辑|责任编辑|责任|出版|发行|版权|ISBN|简介|前言|序言|后记|目录|正文|书名|内容|定价|版次|印次|开本|字数|书号|策划|监制|封面|装帧|校对|印刷|作品|本书|本文|笔者|读者|大家|人们|我们|你们|他们|她们|咱们|自己|认为|指出|表示|写道|声明|寄语|小传|介绍|的话|照片|自序|序|按|注|说|著|编|主|我|你|他|她|它|这|那|此|该|其|咱|您)/;
const RE_REJECT_SUFFIX = /(?:说|道|表示|认为|指出|写道|强调|补充|回答|问|译|记者|编辑|译者|翻译|摄影|整理|口述|校对|插图|插画|绘图|绘|写|创作|讲述|分享|提到|透露|序|序言|作序|前言|后记|跋|导读|点评|校注|注释|注|推荐|推荐人|题词|寄语|审订|审校|工作室|出版社|编辑部|编委会|委员会|公司|集团|中心|协会|学会|大学|学院|研究所|研究院|书店|杂志社|报社|网站|平台|传媒)$/;
const RE_BODY_PARTICLE = /[的吗呢吧啊呀哦嗯]/;
// Long un-dotted Han names are usually transliterations; prose sentences are caught by this.
const RE_PROSE_HINT = /(?:自己|我们|你们|他们|她们|大家|人们|本书|本文|读者|作者|这个|那个|这些|那些|一个|一段|一句|一篇|一本|一章|一节|一种|一些|什么|怎么|怎样|为什么|因为|所以|但是|可是|然后|如果|虽然|已经|正在|曾经|开始|结束|时候|故事|经历|生活|世界|人生|知道|觉得|认为|希望|喜欢|看到|相信|告诉|问题|事情|东西|事情|时间|今天|明天|昨天|现在|过去|未来|一直|非常|其实|当然|可能|应该|需要|可以|没有|不是|就是|还是|只是|而且|或者|不过|于是|后来|最后|总之|讲述|写道|谈到|论及|介绍|分享|记录|描述|回忆|分析|研究|探讨|阐述|揭示|呈现|展示|描写|刻画|工作)/;
const WRAPPER_PAIRS: string[][] = [
  ['【', '】'], ['[', ']'], ['（', '）'], ['(', ')'], ['〔', '〕'], ['〖', '〗'],
  ['“', '”'], ['‘', '’'], ['"', '"'], ['「', '」'], ['『', '』']
];

function stripOuterWrappers(raw: string): string {
  let value: string = raw.trim();
  for (let round = 0; round < 5; round++) {
    const before: string = value;
    value = value.replace(RE_DECORATION_EDGE, '').trim();
    for (const pair of WRAPPER_PAIRS) {
      if (value.length >= 2 && value.startsWith(pair[0]) && value.endsWith(pair[1])) {
        value = value.slice(1, value.length - 1).trim();
      }
    }
    if (value === before) { break; }
  }
  return value;
}

// Exported catalogue headers often put a person/pen emoji before an
// explicit author field. Strip only a short symbol prefix and only when the
// remaining text is an existing byline label, not arbitrary decorated prose.
const RE_METADATA_ICON_PREFIX = /^(?:(?:[\uD83C-\uD83E][\uDC00-\uDFFF]|[\u2600-\u27BF]|[\uFE0E\uFE0F])\s*){1,6}/;
function labeledValue(raw: string): string {
  const explicitRole = /^(?:著|着)\s*[:：]\s*(.+)$/.exec(raw);
  const ordinary = RE_LABEL_VALUE.exec(raw);
  return explicitRole ? explicitRole[1] : ordinary ? ordinary[1] : '';
}
function stripBylineIcon(raw: string): string {
  const candidate = raw.replace(RE_METADATA_ICON_PREFIX, '').trim();
  return (candidate !== raw && (RE_LABEL_ONLY.test(candidate) || !!labeledValue(candidate))) ? candidate : raw;
}

function cleanLine(raw: string): string {
  const compact: string = raw.replace(/[\u200b-\u200d\u2060\ufeff\u200e\u200f]/g, '')
    .replace(/[\u00a0\u3000\t ]+/g, ' ').trim();
  const edge: string = compact.replace(/[。，,；;!！?？]+$/g, '').trim();
  return stripBylineIcon(stripOuterWrappers(edge).replace(/[。，,；;!！?？]+$/g, '').trim());
}

function stripTitlePrefixes(raw: string): string {
  let value: string = raw.trim();
  for (let round = 0; round < 4; round++) {
    if (!RE_TITLE_PREFIX.test(value)) { break; }
    value = stripOuterWrappers(value.replace(RE_TITLE_PREFIX, '').trim());
    if (!value) { break; }
  }
  return value;
}

function isLatinName(name: string): boolean {
  if (!/^[A-Za-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u00ff\u0100-\u017f.'’\- ]+$/.test(name)) { return false; }
  if (name.replace(/[^A-Za-z\u00c0-\u00ff\u0100-\u017f]/g, '').length < 2) { return false; }
  const words: string[] = name.split(/\s+/).filter((word: string): boolean => word.length > 0);
  if (!words.length || words.length > 6) { return false; }
  let named: number = 0;
  for (const word of words) {
    if (RE_LATIN_PARTICLE.test(word)) { continue; }
    if (!RE_LATIN_WORD.test(word) || RE_REJECT_LATIN.test(word)) { return false; }
    named++;
  }
  return named > 0;
}

function isExplicitLatinHandle(name: string): boolean {
  // Bounded one-token pen names are common in TXT fiction; require a genuine
  // byline marker, not an arbitrary lowercase word from the opening prose.
  if (!/^[A-Za-z0-9\u3400-\u9fff]+(?:[._-][A-Za-z0-9\u3400-\u9fff]+)*$/.test(name) || name.length < 2 ||
    !/[A-Za-z\u3400-\u9fff]/.test(name) || RE_REJECT_LATIN.test(name)) { return false; }
  // Relax only numeric mixed handles; plain Han names still use prose checks.
  if (!/[0-9]/.test(name) && (RE_HAS_HAN.test(name) || !/[a-z]/.test(name))) { return false; }
  if (RE_HAS_HAN.test(name) && (name.length > 12 || RE_REJECT_NAME.test(name) || RE_REJECT_SUFFIX.test(name) ||
      RE_BODY_PARTICLE.test(name) || RE_PROSE_HINT.test(name))) { return false; }
  return !/^(?:www\.|http|https|ftp|mailto)/i.test(name) &&
    !/\.(?:com|net|org|cn|io|html?|txt|epub)$/i.test(name);
}

function isValidAuthor(value: string, allowHandle: boolean = false): boolean {
  if (!value || value.length < 2 || value.length > 40) { return false; }
  const parts: string[] = value.split('、');
  if (parts.length > 6) { return false; }
  for (const raw of parts) {
    const name: string = raw.trim();
    if (/^(?:不详|不詳|未知|不明|无名|無名|暂无|暫無|未署名|未注明|未註明|待定|无|無|none|n\/a|unknown)$/i.test(name)) { return false; }
    if (allowHandle && isExplicitLatinHandle(name)) { continue; }
    if (RE_HAS_HAN.test(name) && /[A-Za-z]/.test(name) && /\s+[a-z][a-z]+(?:\s|$)/.test(name)) { return false; }
    if (!name || !RE_NAME_PART.test(name)) { return false; }
    if (RE_HAS_HAN.test(name)) {
      const compact: string = name.replace(/[^A-Za-z\u3400-\u4dbf\u4e00-\u9fff\u00c0-\u00ff\u0100-\u017f]/g, '');
      if (compact.length < 2) { return false; }
      // Long un-dotted Han runs are usually transliterations; only prose-shaped ones are rejected.
      if (/^[\u3400-\u4dbf\u4e00-\u9fff·•・]+$/.test(compact) && !/[·•・]/.test(compact)) {
        if (compact.length > 10 || (compact.length > 6 && RE_PROSE_HINT.test(compact))) { return false; }
      }
    } else if (!isLatinName(name)) {
      return false;
    }
    if (RE_REJECT_NAME.test(name) || (RE_REJECT_SUFFIX.test(name) && name.length >= 3) || RE_BODY_PARTICLE.test(name)) { return false; }
    // “了” can occur in a real name (袁了凡) but is mostly prose at four or more characters.
    if (name.includes('了') && name.length >= 4) { return false; }
  }
  return true;
}

function normalizePerson(raw: string, allowHandle: boolean = false): string {
  let value: string = stripOuterWrappers(raw);
  for (let round = 0; round < 3; round++) {
    if (!RE_NATIONALITY.test(value)) { break; }
    value = stripOuterWrappers(value.replace(RE_NATIONALITY, '').trim());
  }
  // Layouts such as “张 三” or “作 者：张 三” should still yield one compact name.
  value = value.replace(/([\u3400-\u4dbf\u4e00-\u9fff·•・])\s+(?=[\u3400-\u4dbf\u4e00-\u9fff·•・])/g, '$1');
  value = value.replace(/\s*、\s*/g, '、').replace(/\s+/g, ' ').trim();
  value = value.replace(/[,，]?\s*等\s*$/, '').trim();
  // Some explicit bylines pair a network handle with a pen name. Both
  // sides must independently pass the author validator; never accept notes.
  if (allowHandle && value.length <= 40) {
    const alias = /^([^()（）]+?)\s*([（(])\s*([^()（）]+?)\s*([）)])$/.exec(value);
    if (alias && (alias[2] === '（' && alias[4] === '）' || alias[2] === '(' && alias[4] === ')')) {
      const main = normalizePerson(alias[1], true);
      const alternate = normalizePerson(alias[3], true);
      return main && alternate ? main + alias[2] + alternate + alias[4] : '';
    }
  }
  return isValidAuthor(value, allowHandle) ? value : '';
}

// Only exact, well-known trailing publication labels in square brackets are
// disposable. Unknown text is never removed just because it is bracketed.
function isTxtPublicationToken(value: string): boolean {
  if (!value) { return false; }
  if (/^(?:已完结|完结|未完结|完本|已完本|未完本|未完|已完|全本|全集|连载|连载中|持续连载|更新中|已停更|停更|断更|暂停更新)$/.test(value)) { return true; }
  // Upper/middle/lower or front/middle/back volume sequences, plus
  // explicitly named numbered volumes. Never accept arbitrary suffix text.
  return /^(?:(?:上|中|下|前|后|上下|上中|中下|上中下|中后|上后|上中后|前后|前中|前中后)(?:册|卷|部|篇|集)?|第[零〇一二三四五六七八九十百千万两\d０-９]{1,8}(?:册|卷|部|篇|集))$/.test(value);
}
function isTxtPublicationAnnotation(raw: string): boolean {
  const value = raw.replace(/後/g, '后').replace(/結/g, '结').replace(/連/g, '连')
    .replace(/載/g, '载').replace(/冊/g, '册').replace(/續/g, '续')
    .replace(/暫/g, '暂').replace(/斷/g, '断');
  const separators = /[\s,，、﹑\/／|｜·•;；\-－—–]+/;
  const parts = value.trim().split(separators).filter((part: string): boolean => part.length > 0);
  // A separated group is known only if every piece is an exact token. A
  // single "上中下" is also valid, as is a spaced spelling of the same token.
  return parts.length > 0 && (isTxtPublicationToken(parts.join('')) ||
    parts.every((part: string): boolean => isTxtPublicationToken(part)));
}
function stripTxtPublicationAnnotations(raw: string): string {
  let value = raw.trim();
  // Bound chained annotation removal. Any unknown bracket remains intact
  // and therefore still has to pass the author/alias validator.
  for (let round = 0; round < 8; round++) {
    const tail = /(?:\[([^\[\]]{1,40})\]|［([^［］]{1,40})］|【([^【】]{1,40})】|〔([^〔〕]{1,40})〕|\(([^()]{1,40})\)|（([^（）]{1,40})）)$/.exec(value);
    if (!tail || !isTxtPublicationAnnotation(tail[1] || tail[2] || tail[3] || tail[4] || tail[5] || tail[6])) { break; }
    value = value.substring(0, tail.index).trim();
  }
  return value;
}
function normalizeTxtLabeledPerson(raw: string): string {
  // Preserve genuine bracket pen names only if each side independently looks
  // like a name. A status-like narrative is neither an alias nor a strip target.
  const value = raw.trim();
  if (value.length <= 40) {
    const alias = /^([^\[\]［］【】〔〕]+?)\s*(\[|［|【|〔)\s*([^\[\]［］【】〔〕]+?)\s*(\]|］|】|〕)$/.exec(value);
    if (alias && (alias[2] === '[' && alias[4] === ']' || alias[2] === '［' && alias[4] === '］' ||
        alias[2] === '【' && alias[4] === '】' || alias[2] === '〔' && alias[4] === '〕')) {
      if (isTxtPublicationAnnotation(alias[3]) || /^(?:已完[结結]|未完[结結]|[连連][载載]|完本|更新)/.test(alias[3])) { return ''; }
      const primary = normalizePerson(alias[1], true);
      const alternate = normalizePerson(alias[3], true);
      return primary && alternate ? primary + alias[2] + alternate + alias[4] : '';
    }
  }
  return normalizePerson(value, true);
}
function normalizeLabelValue(raw: string): string {
  let value: string = stripTxtPublicationAnnotations(raw);
  value = stripOuterWrappers(value);
  value = stripTitlePrefixes(value);
  value = value.replace(/\s*(?:[,，]\s*)?(?:等\s*)?(?:[/／,，]\s*)?[（(〔【\[]?\s*(?:编著|主编|原著|编译|著|编)\s*[）)〕】\]]?\s*$/, '').trim();
  value = stripTxtPublicationAnnotations(value);
  const cleaned = stripOuterWrappers(value);
  if (/[\/／＆&]/.test(cleaned)) {
    if (/[:：]|\/\/|@/.test(cleaned)) { return ''; }
    const parts = cleaned.split(/\s*[\/／＆&]\s*/);
    if (parts.length < 2 || parts.length > 6) { return ''; }
    const authors = parts.map((part: string): string => normalizeTxtLabeledPerson(part));
    if (authors.some((author: string): boolean => !author)) { return ''; }
    const merged = authors.join('、');
    return merged.length <= 40 ? merged : '';
  }
  return normalizeTxtLabeledPerson(cleaned);
}

// Compact exported file headers may join a title, edition/category and a
// chapter range with dot/vertical-bar delimiters before an explicit byline.
// Require title metadata structure, never a loose mid-sentence author match.
const RE_INLINE_TXT_BYLINE = /^(.{2,96}?)(?:[.．|｜·;；]|\s[-–—]\s)\s*((?:(?:作者|著者|原作者|原著|編著|编著|著|着|author)\s*[:：]\s*).{1,80})$/i;
const RE_INLINE_TITLE_FIELD = /^(?:书\s*名|書\s*名|作品名|小说名|小說名)\s*[:：]\s*[^\n]{1,80}$/;
const RE_INLINE_EDITION_RANGE = /^(?:第)?[0-9０-９]{1,8}(?:[-~～—–至到][0-9０-９]{1,8})?(?:章|节|節|卷|集|部|篇)?$/;
function inlineHeaderAuthor(raw: string): string {
  const inline = RE_INLINE_TXT_BYLINE.exec(raw);
  if (!inline) { return ''; }
  const rawTitle = inline[1].trim();
  const iconTitle = rawTitle.replace(RE_METADATA_ICON_PREFIX, '').trim();
  const title = RE_INLINE_TITLE_FIELD.test(iconTitle) ? iconTitle : rawTitle;
  if (!title || /^[A-Za-z]+:\/\//i.test(title) || /[，,。！？!?；;“”‘’]/.test(title)) { return ''; }
  const explicitTitle = RE_INLINE_TITLE_FIELD.test(title) || RE_TITLE_PREFIX.test(title);
  const explicitFilename = /^[^\/:：\\<>?*|]{1,80}\.(?:txt|epub)$/i.test(title);
  if (!explicitTitle && !explicitFilename) {
    if (/[：:\s]/.test(title)) { return ''; }
    const fields = title.split(/[.．|｜·]/);
    if (fields.length < 2 || fields.length > 6 || fields.some((part: string): boolean => !part || part.length > 60)) { return ''; }
    const metadata = fields.slice(1).some((part: string): boolean => RE_INLINE_EDITION_RANGE.test(part) || isTxtPublicationAnnotation(part));
    if (!metadata) { return ''; }
  }
  const label = labeledValue(inline[2]);
  return label ? normalizeLabelValue(label) : '';
}

function matchAuthorLine(raw: string, allowInline: boolean = false): string {
  const line: string = stripTitlePrefixes(raw);
  const label = labeledValue(line);
  if (label) { return normalizeLabelValue(label); }
  if (allowInline) { const inline = inlineHeaderAuthor(line); if (inline) { return inline; } }
  const role = RE_ROLE_SUFFIX.exec(line);
  if (role) { return normalizePerson(role[1], true); }
  return '';
}

function parseBareName(raw: string, explicitLabel: boolean = false): string {
  const line: string = stripTitlePrefixes(raw);
  if (!line || RE_LABEL_ONLY.test(line) || !!labeledValue(line) || RE_ROLE_ONLY.test(line) || RE_ROLE_SUFFIX.test(line)) { return ''; }
  return explicitLabel ? normalizeLabelValue(raw) : normalizePerson(line, true);
}

function contentLines(source: string): string[] {
  const result: string[] = [];
  const rawLines: string[] = source.split('\n');
  for (let i = 0; i < rawLines.length && result.length < TXT_AUTHOR_SCAN_LINES; i++) {
    const line: string = cleanLine(rawLines[i]);
    if (line) { result.push(line); }
  }
  return result;
}

// Reads only a bounded prefix of the book head. `stopAt` is the character offset of the
// first body heading in `text` (or -1); nothing at or after it is considered.
export function extractTxtAuthor(text: string, stopAt: number = -1): string {
  if (!text || !text.length) { return ''; }
  let limit: number = Math.min(text.length, TXT_AUTHOR_SCAN_CHARS);
  if (stopAt >= 0 && stopAt < limit) { limit = stopAt; }
  if (limit <= 0) { return ''; }
  const source: string = text.substring(0, limit).replace(/\r\n?/g, '\n')
    .replace(/[\u200b-\u200d\u2060\ufeff\u200e\u200f]/g, '');
  const lines: string[] = contentLines(source);
  for (let i = 0; i < lines.length; i++) {
    const line: string = lines[i];
    // The inline variant is confined to the very early nonblank title block.
    const direct: string = matchAuthorLine(line, i < 8);
    if (direct) { return direct; }
    if (RE_ROLE_ONLY.test(line)) {
      if (i > 0) {
        const previous: string = parseBareName(lines[i - 1]);
        if (previous) { return previous; }
      }
      continue;
    }
    if (RE_LABEL_ONLY.test(line) && i + 1 < lines.length) {
      const next: string = lines[i + 1];
      const nextAuthor: string = matchAuthorLine(next);
      if (nextAuthor) { return nextAuthor; }
      const nextBare: string = parseBareName(next, true);
      if (nextBare) { return nextBare; }
    }
  }
  return '';
}

// EPUB explicitly declares creators in package metadata. Unlike TXT heuristic
// extraction, preserve legitimate international and organizational names.
// Only repair the unmistakable case where a valid byline precedes a long
// comma-separated prose annotation. Never split ordinary Last, First or coauthors.
class EpubCreator {
  id: string = '';
  role: string = '';
  name: string = '';
}

function epubMetadataAttr(attributes: string, key: string): string {
  const pattern = new RegExp('(?:^|\\s)(?:[\\w.-]+:)?' + key + '\\s*=\\s*["\x27]([^"\x27]*)["\x27]', 'i');
  const match = pattern.exec(attributes);
  return match ? match[1].trim() : '';
}
function authorRole(role: string): boolean {
  const value = role.trim().toLowerCase();
  return value === 'aut' || value === 'author' || /\/aut$/.test(value);
}
function cleanCreator(value: string): string {
  const name = value.replace(/[\u0000-\u001f\u007f\u200b-\u200d\u2060\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!name) { return ''; }
  const comma = /[,，]/.exec(name);
  if (comma && comma.index > 0) {
    const byline = name.substring(0, comma.index).trim();
    const tail = name.substring(comma.index + 1).trim();
    const hanProse = tail.length >= 16 && /[\u3400-\u9fff]/.test(tail) &&
      (/[。！？；…]/.test(tail) || tail.length >= 24 && (RE_PROSE_HINT.test(tail) || RE_BODY_PARTICLE.test(tail)));
    const latinProse = tail.length >= 48 && tail.split(/\s+/).length >= 9 && /[.!?;]/.test(tail);
    if ((hanProse || latinProse) && normalizePerson(byline, true)) { return byline; }
  }
  // Set a generous display bound without guessing the names from an arbitrary
  // long field. A malformed package with no usable creator reports no author.
  return name.length <= 256 ? name : '';
}

export function extractEpubAuthor(opf: string, decodeText: (text: string) => string): string {
  // OPF is already bounded by the authorized reader. Remove comments and
  // protect CDATA content from masquerading as XML creator or role elements.
  if (!opf || opf.length > 4194304) { return ''; }
  const safe = opf.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,
    (_: string, data: string): string => data.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  const block = /<(?:[\w.-]+:)?metadata\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?metadata\s*>/i.exec(safe);
  if (!block) { return ''; }
  const metadata = block[1].replace(/<(?:[\w.-]+:)?(?:meta|creator)\b[^>]*\/\s*>/gi, '');
  const refined: Map<string, string> = new Map();
  const metas = /<(?:[\w.-]+:)?meta\b([^>]*)>([\s\S]*?)<\/(?:[\w.-]+:)?meta\s*>/gi;
  let meta = metas.exec(metadata);
  while (meta) {
    const target = epubMetadataAttr(meta[1], 'refines');
    const property = epubMetadataAttr(meta[1], 'property').toLowerCase();
    if (target.startsWith('#') && property === 'role') {
      const role = decodeText(meta[2]).trim();
      const key = target.substring(1);
      if (role && (!refined.has(key) || authorRole(role))) { refined.set(key, role); }
    }
    meta = metas.exec(metadata);
  }
  const found: EpubCreator[] = [];
  const creators = /<(?:[\w.-]+:)?creator\b([^>]*)>([\s\S]*?)<\/(?:[\w.-]+:)?creator\s*>/gi;
  let creator = creators.exec(metadata);
  while (creator && found.length < 64) {
    const record = new EpubCreator();
    record.id = epubMetadataAttr(creator[1], 'id');
    record.role = refined.get(record.id) || epubMetadataAttr(creator[1], 'role');
    record.name = cleanCreator(decodeText(creator[2]));
    found.push(record);
    creator = creators.exec(metadata);
  }
  const names: string[] = [];
  for (const item of found) {
    if (item.name && (!item.role || authorRole(item.role)) && !names.includes(item.name)) { names.push(item.name); }
  }
  return names.join('、');
}
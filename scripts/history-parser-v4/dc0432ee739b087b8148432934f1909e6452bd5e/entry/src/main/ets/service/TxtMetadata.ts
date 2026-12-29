// Best-effort author extraction from the opening pages of a plain-text book.
// Pure and dependency-free so the heuristics can run under Node tests.

export const TXT_AUTHOR_VERSION: number = 2;
export const TXT_AUTHOR_PREVIEW_BYTES: number = 32768;
export const TXT_AUTHOR_SCAN_CHARS: number = 6000;
export const TXT_AUTHOR_SCAN_LINES: number = 80;

// A cached record without the current TXT extraction revision needs one quiet rescan.
// EPUB keeps using its embedded creator, so its cache validity is unaffected here.
export function txtAuthorNeedsScan(format: string, authorVersion: number): boolean {
  return format !== 'epub' && authorVersion !== TXT_AUTHOR_VERSION;
}

const RE_ROLE_SUFFIX = /^(.{1,80}?)\s*(?:[,，]\s*)?(?:等\s*)?(?:[/／,，]\s*)?(?:[（(〔【\[]\s*)?(?:编著|主编|原著|编译|著|编)\s*(?:[）)〕】\]])?$/;
const RE_ROLE_ONLY = /^(?:编著|主编|原著|编译|著|编)$/;
const RE_LABEL_ONLY = /^(?:(?:本书|作品|原文|本文|小说)\s*)?(?:作\s*者|著\s*者|编\s*者|编\s*著|主\s*编|原\s*著|编\s*译|author)\s*[:：]?\s*$/i;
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

function cleanLine(raw: string): string {
  const compact: string = raw.replace(/[\u200b-\u200d\u2060\ufeff\u200e\u200f]/g, '')
    .replace(/[\u00a0\u3000\t ]+/g, ' ').trim();
  const edge: string = compact.replace(/[。，,；;!！?？]+$/g, '').trim();
  return stripOuterWrappers(edge).replace(/[。，,；;!！?？]+$/g, '').trim();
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
  if (!/^[A-Za-z][A-Za-z0-9]*(?:[._-][A-Za-z0-9]+)*$/.test(name) || name.length < 2 ||
    !/[a-z]/.test(name) || RE_REJECT_LATIN.test(name)) { return false; }
  return !/^(?:www\.|http|https|ftp|mailto)/i.test(name) &&
    !/\.(?:com|net|org|cn|io|html?|txt|epub)$/i.test(name);
}

function isValidAuthor(value: string, allowHandle: boolean = false): boolean {
  if (!value || value.length < 2 || value.length > 40) { return false; }
  const parts: string[] = value.split('、');
  if (parts.length > 6) { return false; }
  for (const raw of parts) {
    const name: string = raw.trim();
    if (allowHandle && isExplicitLatinHandle(name)) { continue; }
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
  return isValidAuthor(value, allowHandle) ? value : '';
}

function normalizeLabelValue(raw: string): string {
  let value: string = stripOuterWrappers(raw);
  value = stripTitlePrefixes(value);
  value = value.replace(/\s*(?:[,，]\s*)?(?:等\s*)?(?:[/／,，]\s*)?[（(〔【\[]?\s*(?:编著|主编|原著|编译|著|编)\s*[）)〕】\]]?\s*$/, '').trim();
  return normalizePerson(value, true);
}

function matchAuthorLine(raw: string): string {
  const line: string = stripTitlePrefixes(raw);
  const label = RE_LABEL_VALUE.exec(line);
  if (label) { return normalizeLabelValue(label[1]); }
  const role = RE_ROLE_SUFFIX.exec(line);
  if (role) { return normalizePerson(role[1], true); }
  return '';
}

function parseBareName(raw: string): string {
  const line: string = stripTitlePrefixes(raw);
  if (!line || RE_LABEL_ONLY.test(line) || RE_LABEL_VALUE.test(line) || RE_ROLE_ONLY.test(line) || RE_ROLE_SUFFIX.test(line)) { return ''; }
  return normalizePerson(line, true);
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
    const direct: string = matchAuthorLine(line);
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
      const nextBare: string = parseBareName(next);
      if (nextBare) { return nextBare; }
    }
  }
  return '';
}

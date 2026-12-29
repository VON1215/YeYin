// Pure EPUB text extraction shared by chapter loading and TOC fragment
// anchoring.  Marker-free/anchor-free output must stay byte-for-byte identical
// to the previous htmlText() so existing pagination, bookmarks and search hits
// keep their positions.
class EpubTextSlice {
  offset: number = 0;
  text: string = '';
}

export class EpubTextAnchor {
  paragraph: number = 0;
  character: number = 0;
}

export class EpubTextResult {
  paragraphs: string[] = [];
  anchors: Map<string, EpubTextAnchor> = new Map();
}

function entityCode(code: number): string {
  if (!(code > 0 && code <= 0x10ffff) || (code >= 0xd800 && code <= 0xdfff)) { return ''; }
  return String.fromCodePoint(code);
}

function entity(text: string): string {
  return text.replace(/&#x([0-9a-f]+);/gi, (_: string, code: string) => entityCode(parseInt(code, 16)))
    .replace(/&#([0-9]+);/g, (_: string, code: string) => entityCode(parseInt(code, 10)))
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

class HtmlTag {
  start: number = 0;
  end: number = 0;
  name: string = '';
  attrs: string = '';
  closing: boolean = false;
  declaration: boolean = false;
  selfClosing: boolean = false;
}

// Locate one tag while respecting quoted attribute values.  The old regex
// ended a tag at the first ">", even inside title="1 > 0": that leaked the
// remainder as text and made following ids invisible to fragment anchoring.
function readHtmlTag(html: string, start: number): HtmlTag | null {
  if (start < 0 || start >= html.length || html.charAt(start) !== '<') { return null; }
  // Reject text such as "1 < 2" before scanning the rest of a long document.
  // Otherwise many literal "<" characters without a closing ">" turn the
  // caller's one-character retry into quadratic work on malformed input.
  let leadCursor: number = start + 1;
  if (html.charAt(leadCursor) === '/') { leadCursor++; }
  if (leadCursor >= html.length) { return null; }
  const lead: string = html.charAt(leadCursor);
  if (lead !== '!' && lead !== '?' && lead !== '>' && !/[A-Za-z]/.test(lead)) { return null; }
  let quote: string = '';
  let end: number = start + 1;
  while (end < html.length) {
    const ch: string = html.charAt(end);
    if (quote) {
      if (ch === quote) { quote = ''; }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      break;
    }
    end++;
  }
  if (end >= html.length) { return null; }
  const tag: HtmlTag = new HtmlTag();
  tag.start = start;
  tag.end = end + 1;
  let cursor: number = start + 1;
  if (html.charAt(cursor) === '/') { tag.closing = true; cursor++; }
  if (cursor >= end) { tag.declaration = true; return tag; }
  const first: string = html.charAt(cursor);
  if (first === '!' || first === '?') { tag.declaration = true; return tag; }
  if (!/[A-Za-z]/.test(first)) { return null; }
  let nameEnd: number = cursor;
  while (nameEnd < end) {
    const ch: string = html.charAt(nameEnd);
    if (/\s/.test(ch) || ch === '/') { break; }
    nameEnd++;
  }
  tag.name = html.substring(cursor, nameEnd).toLowerCase();
  if (!tag.name) { return null; }
  let attrEnd: number = end;
  let tail: number = end - 1;
  while (tail >= nameEnd && /\s/.test(html.charAt(tail))) { tail--; }
  if (tail >= nameEnd && html.charAt(tail) === '/') { tag.selfClosing = true; attrEnd = tail; }
  tag.attrs = html.substring(nameEnd, attrEnd);
  return tag;
}

function findClosingTagEnd(html: string, from: number, name: string): number {
  let cursor: number = from;
  while (cursor < html.length) {
    const lt: number = html.indexOf('<', cursor);
    if (lt < 0) { return -1; }
    const tag: HtmlTag | null = readHtmlTag(html, lt);
    if (tag === null) { cursor = lt + 1; continue; }
    if (tag.closing && tag.name === name) { return tag.end; }
    cursor = tag.end;
  }
  return -1;
}

function cleanedHtml(html: string): string {
  const withoutComments: string = html.replace(/<!--[\s\S]*?-->/g, '');
  const pieces: string[] = [];
  let cursor: number = 0;
  while (cursor < withoutComments.length) {
    const lt: number = withoutComments.indexOf('<', cursor);
    if (lt < 0) { pieces.push(withoutComments.substring(cursor)); break; }
    pieces.push(withoutComments.substring(cursor, lt));
    const tag: HtmlTag | null = readHtmlTag(withoutComments, lt);
    if (tag === null) { pieces.push('<'); cursor = lt + 1; continue; }
    if (!tag.closing && !tag.declaration && !tag.selfClosing &&
      (tag.name === 'script' || tag.name === 'style' || tag.name === 'head')) {
      const closeEnd: number = findClosingTagEnd(withoutComments, tag.end, tag.name);
      if (closeEnd >= 0) { cursor = closeEnd; continue; }
    }
    pieces.push(withoutComments.substring(lt, tag.end));
    cursor = tag.end;
  }
  return pieces.join('');
}

function normalizeHtml(cleaned: string): string {
  const pieces: string[] = [];
  let cursor: number = 0;
  while (cursor < cleaned.length) {
    const lt: number = cleaned.indexOf('<', cursor);
    if (lt < 0) { pieces.push(cleaned.substring(cursor)); break; }
    pieces.push(cleaned.substring(cursor, lt));
    const tag: HtmlTag | null = readHtmlTag(cleaned, lt);
    if (tag === null) { pieces.push('<'); cursor = lt + 1; continue; }
    if (!tag.declaration) {
      if (!tag.closing && (tag.name === 'br' || tag.name === 'hr')) {
        pieces.push('\n');
      } else if (tag.closing && /^(?:p|div|h[1-6]|li|section|tr)$/.test(tag.name)) {
        pieces.push('\n');
      }
    }
    cursor = tag.end;
  }
  return entity(pieces.join(''))
    .replace(/[\t\u00a0 ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n');
}

export function htmlText(html: string): string {
  return normalizeHtml(cleanedHtml(html)).trim();
}

function anchorPosition(anchor: EpubTextAnchor, offset: number, plain: string, slices: EpubTextSlice[]): void {
  let target: number = Math.max(0, Math.min(plain.length, offset));
  // Opening-tag anchors sit immediately before their element's content.  Skip
  // layout whitespace so a heading after "\n\n" lands at the first text line,
  // not on an empty separator or the previous paragraph.
  while (target < plain.length && /\s/.test(plain.charAt(target))) { target++; }
  if (!slices.length) { return; }
  let paragraph: number = 0;
  for (let index = 0; index < slices.length; index++) {
    if (slices[index].offset <= target) { paragraph = index; } else { break; }
  }
  const slice: EpubTextSlice = slices[paragraph];
  anchor.paragraph = paragraph;
  anchor.character = Math.max(0, Math.min(slice.text.length, target - slice.offset));
}

function anchorId(raw: string): string {
  try { return entity(raw).trim(); } catch (_) { return raw.trim(); }
}

// Keep this in lockstep with TxtStructure.paragraphSlices; EpubText stays a
// self-contained pure module so Node tests can load it without the ArkTS
// extensionless-import resolver.
function textSlices(text: string): EpubTextSlice[] {
  const result: EpubTextSlice[] = []; let offset = 0;
  for (const line of text.split('\n')) {
    const trimmed = line.trim(); const leading = trimmed ? line.indexOf(trimmed) : 0;
    for (let index = 0; index < trimmed.length; index += 1000) {
      const slice = new EpubTextSlice(); slice.offset = offset + leading + index;
      slice.text = trimmed.substring(index, index + 1000); result.push(slice);
    }
    offset += line.length + 1;
  }
  return result;
}

// Extract paragraphs plus the location of every id/xml:id and legacy <a name>
// anchor in the same pass.  Anchors sharing one XHTML chapter can therefore
// point at distinct paragraphs/characters instead of all resolving to page 0.
export function extractEpubText(html: string): EpubTextResult {
  const cleaned: string = cleanedHtml(html);
  const normalized: string = normalizeHtml(cleaned);
  const plain: string = normalized.trim();
  const leading = /^\s*/.exec(normalized)?.[0].length || 0;
  const slices: EpubTextSlice[] = textSlices(plain);
  const result: EpubTextResult = new EpubTextResult();
  result.paragraphs = slices.map((slice: EpubTextSlice): string => slice.text);
  let cursor: number = 0;
  while (cursor < cleaned.length) {
    const lt: number = cleaned.indexOf('<', cursor);
    if (lt < 0) { break; }
    const tag: HtmlTag | null = readHtmlTag(cleaned, lt);
    if (tag === null) { cursor = lt + 1; continue; }
    if (tag.declaration || tag.closing) { cursor = tag.end; continue; }
    const name: string = tag.name;
    const attrs: string = tag.attrs;
    const ids: string[] = [];
    const idMatch = /(?:^|\s)(?:xml:)?id\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    if (idMatch) {
      const id: string = anchorId(idMatch[1] !== undefined ? idMatch[1] : (idMatch[2] || ''));
      if (id) { ids.push(id); }
    }
    if (name === 'a') {
      const nameMatch = /(?:^|\s)name\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
      if (nameMatch) {
        const legacy: string = anchorId(nameMatch[1] !== undefined ? nameMatch[1] : (nameMatch[2] || ''));
        if (legacy && ids.indexOf(legacy) < 0) { ids.push(legacy); }
      }
    }
    if (ids.length) {
      const before: string = normalizeHtml(cleaned.substring(0, tag.start));
      const offset: number = before.length - leading;
      for (let index = 0; index < ids.length; index++) {
        if (result.anchors.has(ids[index])) { continue; }
        const anchor: EpubTextAnchor = new EpubTextAnchor();
        anchorPosition(anchor, offset, plain, slices);
        result.anchors.set(ids[index], anchor);
      }
    }
    cursor = tag.end;
  }
  return result;
}

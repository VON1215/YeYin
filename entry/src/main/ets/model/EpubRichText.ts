// Pure EPUB rich-text extraction, CSS inlining and rich pagination.
// Kept self-contained (no imports) so Node tests can load it without ArkTS's
// extensionless import resolver.  The plain-text projection returned here must
// stay byte-for-byte identical to EpubText.extractEpubText(); callers verify
// that before using the rich data and fall back to plain text on mismatch.

export class EpubRichRun {
  start: number = 0;
  end: number = 0;
  color: string = '';
  background: string = '';
  bold: boolean = false;
  italic: boolean = false;
  underline: boolean = false;
  strike: boolean = false;
  fontScale: number = 0;
  href: string = '';
}

export class EpubRichParagraph {
  paragraph: number = 0;
  text: string = '';
  runs: EpubRichRun[] = [];
  color: string = '';
  fontScale: number = 1;
  bold: boolean = false;
  italic: boolean = false;
  underline: boolean = false;
  strike: boolean = false;
  align: string = '';
  indentEm: number = -1;
  insetLeft: number = 0;
  headingLevel: number = 0;
  quote: boolean = false;
}

export class EpubRichExtra {
  kind: string = '';
  paragraph: number = 0;
  src: string = '';
  alt: string = '';
  path: string = '';
  imageWidth: number = 0;
  imageHeight: number = 0;
  widthRatio: number = 1;
  decorative: boolean = false;
  ruleStyle: string = 'solid';
  ruleColor: string = '';
  rawPos: number = 0;
}

export class EpubRichChapter {
  valid: boolean = false;
  // Canonical plain fallback is populated by source-validated chapter workers only.
  plainFallback?: string[];
  // Validated private extraction dependencies; optional worker-only metadata.
  cacheDependencies?: string[];
  paragraphs: string[] = [];
  items: EpubRichParagraph[] = [];
  extras: EpubRichExtra[] = [];
}

export class EpubImageSize {
  width: number = 0;
  height: number = 0;
}

export class EpubRichPageBlock {
  kind: string = 'text';
  text: string = '';
  paragraph: number = 0;
  start: number = 0;
  end: number = 0;
  indent: boolean = false;
  heading: boolean = false;
  endsHeading: boolean = false;
  height: number = 0;
  lineCount: number = 1;
  lineHeight: number = 0;
  continues: boolean = false;
  runs: EpubRichRun[] = [];
  color: string = '';
  fontScale: number = 1;
  bold: boolean = false;
  italic: boolean = false;
  underline: boolean = false;
  strike: boolean = false;
  align: string = '';
  indentEm: number = -1;
  insetLeft: number = 0;
  headingLevel: number = 0;
  quote: boolean = false;
  imageSrc: string = '';
  imageAlt: string = '';
  imagePath: string = '';
  imageWidth: number = 0;
  imageHeight: number = 0;
  imageAspect: number = 0; // original raster height / width, for sealed singleton fit
  ruleStyle: string = 'solid';
  ruleColor: string = '';
}

export class EpubRichPage {
  blocks: EpubRichPageBlock[] = [];
  height: number = 0;
}

export class EpubPaintSpan {
  text: string = '';
  color: string = '';
  background: string = '';
  fontSize: number = 0;
  bold: boolean = false;
  italic: boolean = false;
  underline: boolean = false;
  strike: boolean = false;
  highlight: boolean = false;
  href: string = '';
}

export interface EpubRichMeasureResult {
  height: number;
  lineCount: number;
  fitHint?: number;
}

export function epubRichFontSize(base: number, ratio: number): number {
  const scale = ratio > 0 ? ratio : 1;
  return Math.max(10, Math.round(base * scale));
}

// ---------------------------------------------------------------------------
// Image headers (dimensions only; no image data is decoded here).

function be16(bytes: Uint8Array, offset: number): number {
  return bytes.length > offset + 1 ? (bytes[offset] << 8) | bytes[offset + 1] : 0;
}

function le16(bytes: Uint8Array, offset: number): number {
  return bytes.length > offset + 1 ? bytes[offset] | (bytes[offset + 1] << 8) : 0;
}

function be32(bytes: Uint8Array, offset: number): number {
  if (bytes.length <= offset + 3) { return 0; }
  return ((bytes[offset] * 0x1000000) + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3]) >>> 0;
}

function jpegDimensions(bytes: Uint8Array): EpubImageSize {
  const size = new EpubImageSize();
  let index = 2;
  while (index + 9 < bytes.length) {
    if (bytes[index] !== 0xff) { index++; continue; }
    let marker = bytes[index + 1];
    while (marker === 0xff && index + 2 < bytes.length) { index++; marker = bytes[index + 1]; }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { index += 2; continue; }
    if (marker === 0xd9 || marker === 0xda) { break; }
    if (index + 3 >= bytes.length) { break; }
    const length = be16(bytes, index + 2);
    if (length < 2) { break; }
    const isSof = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf);
    if (isSof && index + 8 < bytes.length) {
      size.height = be16(bytes, index + 5);
      size.width = be16(bytes, index + 7);
      return size;
    }
    index += 2 + length;
  }
  return size;
}

function webpDimensions(bytes: Uint8Array): EpubImageSize {
  const size = new EpubImageSize();
  if (bytes.length < 30) { return size; }
  const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (chunk === 'VP8X') {
    size.width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
    size.height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
  } else if (chunk === 'VP8 ') {
    size.width = le16(bytes, 26) & 0x3fff;
    size.height = le16(bytes, 28) & 0x3fff;
  } else if (chunk === 'VP8L') {
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
    size.width = (bits & 0x3fff) + 1;
    size.height = ((bits >> 14) & 0x3fff) + 1;
  }
  return size;
}

export function imageDimensions(bytes: Uint8Array): EpubImageSize {
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const png = new EpubImageSize();
    png.width = be32(bytes, 16);
    png.height = be32(bytes, 20);
    return png;
  }
  if (bytes.length >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    const gif = new EpubImageSize();
    gif.width = le16(bytes, 6);
    gif.height = le16(bytes, 8);
    return gif;
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return jpegDimensions(bytes);
  }
  if (bytes.length >= 16 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return webpDimensions(bytes);
  }
  return new EpubImageSize();
}

// ---------------------------------------------------------------------------
// HTML cleanup — same rules as EpubText so plain text output can match.

function richEntityCode(code: number): string {
  if (!(code > 0 && code <= 0x10ffff) || (code >= 0xd800 && code <= 0xdfff)) { return ''; }
  return String.fromCodePoint(code);
}

function richEntity(text: string): string {
  return text.replace(/&#x([0-9a-f]+);/gi, (_: string, code: string) => richEntityCode(parseInt(code, 16)))
    .replace(/&#([0-9]+);/g, (_: string, code: string) => richEntityCode(parseInt(code, 10)))
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

class RichHtmlTag {
  start: number = 0;
  end: number = 0;
  name: string = '';
  attrs: string = '';
  closing: boolean = false;
  declaration: boolean = false;
  selfClosing: boolean = false;
}

function richReadHtmlTag(html: string, start: number): RichHtmlTag | null {
  if (start < 0 || start >= html.length || html.charAt(start) !== '<') { return null; }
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
  const tag: RichHtmlTag = new RichHtmlTag();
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

function richFindClosingTagEnd(html: string, from: number, name: string): number {
  let cursor: number = from;
  while (cursor < html.length) {
    const lt: number = html.indexOf('<', cursor);
    if (lt < 0) { return -1; }
    const tag: RichHtmlTag | null = richReadHtmlTag(html, lt);
    if (tag === null) { cursor = lt + 1; continue; }
    if (tag.closing && tag.name === name) { return tag.end; }
    cursor = tag.end;
  }
  return -1;
}

function richCleanedHtml(html: string): string {
  const withoutComments: string = html.replace(/<!--[\s\S]*?-->/g, '');
  const pieces: string[] = [];
  let cursor: number = 0;
  while (cursor < withoutComments.length) {
    const lt: number = withoutComments.indexOf('<', cursor);
    if (lt < 0) { pieces.push(withoutComments.substring(cursor)); break; }
    pieces.push(withoutComments.substring(cursor, lt));
    const tag: RichHtmlTag | null = richReadHtmlTag(withoutComments, lt);
    if (tag === null) { pieces.push('<'); cursor = lt + 1; continue; }
    if (!tag.closing && !tag.declaration && !tag.selfClosing &&
      (tag.name === 'script' || tag.name === 'style' || tag.name === 'head')) {
      const closeEnd: number = richFindClosingTagEnd(withoutComments, tag.end, tag.name);
      if (closeEnd >= 0) { cursor = closeEnd; continue; }
    }
    pieces.push(withoutComments.substring(lt, tag.end));
    cursor = tag.end;
  }
  return pieces.join('');
}

function attrValue(attrs: string, name: string): string {
  const pattern = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i');
  const match = pattern.exec(attrs);
  if (!match) { return ''; }
  return match[1] !== undefined ? match[1] : (match[2] || '');
}

function classList(raw: string): string[] {
  const result: string[] = [];
  const parts = raw.split(/\s+/);
  for (const part of parts) { if (part) { result.push(part); } }
  return result;
}

// ---------------------------------------------------------------------------
// CSS: small desktop-style subset (type/class/id compound selectors, descendant
// combinators, specificity, order, !important, inline style) sufficient for
// common novel styling.  Unsupported selectors are ignored, not misapplied.

class CssDecl {
  prop: string = '';
  value: string = '';
  important: boolean = false;
}

class CssSelectorPart {
  tag: string = '';
  id: string = '';
  classes: string[] = [];
}

class CssRule {
  parts: CssSelectorPart[] = [];
  decls: CssDecl[] = [];
  spec: number = 0;
  order: number = 0;
}

function stripCssComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

function splitTopLevel(text: string, separator: string): string[] {
  const pieces: string[] = [];
  let quote = '';
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (quote) {
      if (ch === quote) { quote = ''; }
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '(') { depth++; continue; }
    if (ch === ')') { if (depth > 0) depth--; continue; }
    if (ch === separator && depth === 0) {
      pieces.push(text.substring(start, i));
      start = i + 1;
    }
  }
  pieces.push(text.substring(start));
  return pieces;
}

function parseCssDeclarations(body: string): CssDecl[] {
  const result: CssDecl[] = [];
  const entries = splitTopLevel(body, ';');
  for (const entry of entries) {
    const colon = entry.indexOf(':');
    if (colon <= 0) { continue; }
    const prop = entry.substring(0, colon).trim().toLowerCase();
    let value = entry.substring(colon + 1).trim();
    if (!prop || !value) { continue; }
    let important = false;
    if (/!important\s*$/i.test(value)) {
      important = true;
      value = value.replace(/!important\s*$/i, '').trim();
    }
    if (!value) { continue; }
    const decl = new CssDecl();
    decl.prop = prop; decl.value = value; decl.important = important;
    result.push(decl);
  }
  return result;
}

function parseSelectorPart(raw: string): CssSelectorPart | null {
  const text = raw.trim();
  if (!text || text === '*') {
    const star = new CssSelectorPart(); star.tag = '*'; return star;
  }
  if (text.indexOf(':') >= 0 || text.indexOf('[') >= 0 || text.indexOf('+') >= 0 || text.indexOf('~') >= 0) { return null; }
  const part = new CssSelectorPart();
  let cursor = 0;
  if (text.charAt(0) !== '.' && text.charAt(0) !== '#') {
    while (cursor < text.length && /[A-Za-z0-9_*-]/.test(text.charAt(cursor))) { cursor++; }
    part.tag = text.substring(0, cursor).toLowerCase();
    if (!part.tag) { return null; }
  }
  while (cursor < text.length) {
    const marker = text.charAt(cursor);
    if (marker !== '.' && marker !== '#') { return null; }
    cursor++;
    let end = cursor;
    while (end < text.length && /[A-Za-z0-9_-]/.test(text.charAt(end))) { end++; }
    const name = text.substring(cursor, end);
    if (!name) { return null; }
    if (marker === '.') { part.classes.push(name); } else { part.id = name; }
    cursor = end;
  }
  return part;
}

function parseSelector(raw: string): CssSelectorPart[] | null {
  let text = raw.trim();
  if (!text || text.indexOf('[') >= 0 || text.indexOf(':') >= 0) { return null; }
  text = text.replace(/\s*>\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) { return null; }
  const tokens = text.split(' ');
  const parts: CssSelectorPart[] = [];
  for (const token of tokens) {
    const part = parseSelectorPart(token);
    if (part === null) { return null; }
    parts.push(part);
  }
  return parts.length ? parts : null;
}

function parseStylesheets(cssTexts: string[]): CssRule[] {
  const rules: CssRule[] = [];
  let order = 0;
  for (const original of cssTexts) {
    const text = stripCssComments(original || '');
    let cursor = 0;
    while (cursor < text.length) {
      const open = text.indexOf('{', cursor);
      if (open < 0) { break; }
      const prelude = text.substring(cursor, open).trim();
      // Find the matching closing brace (balancing nested blocks for @media etc.).
      let depth = 1;
      let end = open + 1;
      while (end < text.length && depth > 0) {
        const ch = text.charAt(end);
        if (ch === '{') { depth++; } else if (ch === '}') { depth--; }
        end++;
      }
      if (depth !== 0) { break; }
      const body = text.substring(open + 1, end - 1);
      cursor = end;
      if (!prelude || prelude.charAt(0) === '@') { continue; }
      const decls = parseCssDeclarations(body);
      if (!decls.length) { continue; }
      const selectors = splitTopLevel(prelude, ',');
      for (const selector of selectors) {
        const parts = parseSelector(selector);
        if (parts === null) { continue; }
        let spec = 0;
        for (const part of parts) {
          if (part.id) { spec += 100; }
          spec += part.classes.length * 10;
          if (part.tag && part.tag !== '*') { spec += 1; }
        }
        const rule = new CssRule();
        rule.parts = parts; rule.decls = decls; rule.spec = spec; rule.order = order;
        order++;
        rules.push(rule);
      }
    }
  }
  return rules;
}

// ---------------------------------------------------------------------------
// Color parsing / normalization.  CSS #RRGGBBAA / rgba() become ArkUI's
// #AARRGGBB so textBackgroundStyle and fontColor receive a valid string.

interface NamedColor {
  name: string;
  value: string;
}

const NAMED_COLORS: NamedColor[] = [
  { name: 'black', value: '#000000' }, { name: 'silver', value: '#c0c0c0' },
  { name: 'gray', value: '#808080' }, { name: 'grey', value: '#808080' },
  { name: 'white', value: '#ffffff' }, { name: 'maroon', value: '#800000' },
  { name: 'red', value: '#ff0000' }, { name: 'purple', value: '#800080' },
  { name: 'fuchsia', value: '#ff00ff' }, { name: 'green', value: '#008000' },
  { name: 'lime', value: '#00ff00' }, { name: 'olive', value: '#808000' },
  { name: 'yellow', value: '#ffff00' }, { name: 'navy', value: '#000080' },
  { name: 'blue', value: '#0000ff' }, { name: 'teal', value: '#008080' },
  { name: 'aqua', value: '#00ffff' }, { name: 'orange', value: '#ffa500' },
  { name: 'brown', value: '#a52a2a' }, { name: 'pink', value: '#ffc0cb' },
  { name: 'gold', value: '#ffd700' }, { name: 'beige', value: '#f5f5dc' },
  { name: 'ivory', value: '#fffff0' }, { name: 'khaki', value: '#f0e68c' },
  { name: 'crimson', value: '#dc143c' }, { name: 'indigo', value: '#4b0082' },
  { name: 'violet', value: '#ee82ee' }, { name: 'plum', value: '#dda0dd' },
  { name: 'orchid', value: '#da70d6' }, { name: 'salmon', value: '#fa8072' },
  { name: 'coral', value: '#ff7f50' }, { name: 'tomato', value: '#ff6347' },
  { name: 'tan', value: '#d2b48c' }, { name: 'wheat', value: '#f5deb3' },
  { name: 'snow', value: '#fffafa' }, { name: 'linen', value: '#faf0e6' },
  { name: 'goldenrod', value: '#daa520' }, { name: 'chocolate', value: '#d2691e' }
];

function namedColor(lower: string): string {
  for (const entry of NAMED_COLORS) { if (entry.name === lower) { return entry.value; } }
  return '';
}

function hexByte(value: number): string {
  const clamped = Math.max(0, Math.min(255, Math.round(value)));
  const digits = clamped.toString(16);
  return digits.length < 2 ? '0' + digits : digits;
}

function normalizeCssColor(raw: string): string {
  const value = (raw || '').trim().toLowerCase();
  if (!value) { return ''; }
  if (value.charAt(0) === '#') {
    const hex = value.substring(1);
    if (/^[0-9a-f]{3}$/.test(hex)) {
      return '#' + hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
    }
    if (/^[0-9a-f]{4}$/.test(hex)) {
      return '#' + hex.charAt(3) + hex.charAt(3) + hex.charAt(0) + hex.charAt(0) +
        hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
    }
    if (/^[0-9a-f]{6}$/.test(hex)) { return '#' + hex; }
    if (/^[0-9a-f]{8}$/.test(hex)) {
      // CSS #RRGGBBAA → ARGB
      return '#' + hex.substring(6, 8) + hex.substring(0, 6);
    }
    return '';
  }
  const rgb = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+%?))?\s*\)$/.exec(value);
  if (rgb) {
    const r = Number(rgb[1]); const g = Number(rgb[2]); const b = Number(rgb[3]);
    let alpha = 1;
    if (rgb[4] !== undefined) {
      alpha = rgb[4].charAt(rgb[4].length - 1) === '%' ? Number(rgb[4].substring(0, rgb[4].length - 1)) / 100 : Number(rgb[4]);
    }
    const a = hexByte(alpha * 255);
    return (a === 'ff' ? '#' : '#' + a) + hexByte(r) + hexByte(g) + hexByte(b);
  }
  return namedColor(value);
}

function colorFromBackgroundShorthand(raw: string): string {
  const value = (raw || '').trim();
  if (!value || value.indexOf('url(') >= 0) { return ''; }
  const direct = normalizeCssColor(value);
  if (direct) { return direct; }
  // A shorthand like "none #fff" or "transparent" — try each token.
  const tokens = value.split(/\s+/);
  for (const token of tokens) {
    const color = normalizeCssColor(token);
    if (color) { return color; }
  }
  return '';
}

function colorFromBorder(raw: string): string {
  const tokens = (raw || '').trim().split(/\s+/);
  for (const token of tokens) {
    const color = normalizeCssColor(token);
    if (color) { return color; }
  }
  return '';
}

function resolveFontWeight(raw: string, parent: number): number {
  const value = raw.trim().toLowerCase();
  if (value === 'bold') { return 700; }
  if (value === 'normal') { return 400; }
  if (value === 'bolder') { return parent >= 600 ? 900 : 700; }
  if (value === 'lighter') { return parent <= 400 ? 300 : 400; }
  const numeric = Number(value);
  if (isFinite(numeric) && numeric > 0) { return Math.max(100, Math.min(900, Math.round(numeric))); }
  return 0;
}

function resolveFontScale(raw: string, parent: number): number {
  const value = raw.trim().toLowerCase();
  if (!value || value === 'inherit' || value === 'initial') { return 0; }
  if (value === 'xx-small') { return 0.6; }
  if (value === 'x-small') { return 0.75; }
  if (value === 'small') { return 0.89; }
  if (value === 'medium') { return 1; }
  if (value === 'large') { return 1.2; }
  if (value === 'x-large') { return 1.5; }
  if (value === 'xx-large') { return 2; }
  if (value === 'smaller') { return parent * 0.8; }
  if (value === 'larger') { return parent * 1.2; }
  const match = /^([0-9]*\.?[0-9]+)(em|rem|%|px|pt)?$/.exec(value);
  if (!match) { return 0; }
  const n = Number(match[1]);
  const unit = match[2] || 'px';
  if (unit === 'em') { return parent * n; }
  if (unit === 'rem') { return n; }
  if (unit === '%') { return parent * n / 100; }
  if (unit === 'pt') { return n / 12; }
  return n / 16;
}

function resolveIndentEm(raw: string): number {
  const value = raw.trim().toLowerCase();
  if (!value || value === 'inherit' || value === 'initial') { return -1; }
  const match = /^([0-9]*\.?[0-9]+)(em|rem|%|px|pt)?$/.exec(value);
  if (!match) { return -1; }
  const n = Number(match[1]);
  const unit = match[2] || 'px';
  if (unit === 'em' || unit === 'rem') { return Math.max(0, n); }
  if (unit === '%') { return Math.max(0, n / 100); }
  if (unit === 'pt') { return Math.max(0, n / 12); }
  return Math.max(0, n / 16);
}

function resolveAlign(raw: string): string {
  const value = raw.trim().toLowerCase();
  if (!value) { return ''; }
  if (value === 'center') { return 'center'; }
  if (value === 'right' || value === 'end') { return 'end'; }
  if (value === 'justify') { return 'justify'; }
  if (value === 'left' || value === 'start') { return 'start'; }
  return '';
}

function resolveWidthRatio(raw: string): number {
  const value = (raw || '').trim().toLowerCase();
  const percent = /^([0-9]*\.?[0-9]+)%$/.exec(value);
  if (percent) { return Math.max(0.05, Math.min(1, Number(percent[1]) / 100)); }
  const px = /^([0-9]*\.?[0-9]+)(px|pt|em|rem)?$/.exec(value);
  if (px && Number(px[1]) > 0) { return 1; }
  return 1;
}

// ---------------------------------------------------------------------------
// Computed style.

class RichStyle {
  color: string = '';
  background: string = '';
  weight: number = 400;
  italic: boolean = false;
  underline: boolean = false;
  strike: boolean = false;
  fontScale: number = 1;
  align: string = '';
  indentEm: number = -1;
  insetLeft: number = 0;
  headingLevel: number = 0;
  quote: boolean = false;
  href: string = '';
}

class RichFrame {
  tag: string = '';
  id: string = '';
  classes: string[] = [];
  style: RichStyle = new RichStyle();
}

const HEADING_SCALES: number[] = [1, 1.6, 1.4, 1.25, 1.15, 1.05, 1];
const VOID_TAGS: string = ',area,base,br,col,embed,hr,img,input,link,meta,param,source,track,wbr,';
const BLOCK_TAGS: string = ',body,p,div,h1,h2,h3,h4,h5,h6,li,section,tr,td,th,blockquote,ul,ol,table,figure,pre,header,footer,article,aside,main,nav,dl,dt,dd,figcaption,';
const CLOSING_BREAKS: RegExp = /^(?:p|div|h[1-6]|li|section|tr)$/;

function isBlockTag(tag: string): boolean {
  return BLOCK_TAGS.indexOf(',' + tag + ',') >= 0;
}

function headingLevelOf(tag: string): number {
  const match = /^h([1-6])$/.exec(tag);
  return match ? Number(match[1]) | 0 : 0;
}

function partMatches(part: CssSelectorPart, frame: RichFrame): boolean {
  if (part.tag && part.tag !== '*' && part.tag !== frame.tag) { return false; }
  if (part.id && part.id !== frame.id) { return false; }
  for (const name of part.classes) { if (frame.classes.indexOf(name) < 0) { return false; } }
  return true;
}

function ruleMatches(rule: CssRule, ancestors: RichFrame[], tag: string, id: string, classes: string[]): boolean {
  if (!rule.parts.length) { return false; }
  const last = rule.parts[rule.parts.length - 1];
  if (last.tag && last.tag !== '*' && last.tag !== tag) { return false; }
  if (last.id && last.id !== id) { return false; }
  for (const name of last.classes) { if (classes.indexOf(name) < 0) { return false; } }
  let cursor = rule.parts.length - 2;
  for (let i = ancestors.length - 1; i >= 0 && cursor >= 0; i--) {
    if (partMatches(rule.parts[cursor], ancestors[i])) { cursor--; }
  }
  return cursor < 0;
}

function collectWinning(rules: CssRule[], tag: string, id: string, classes: string[],
  inlineStyle: string, ancestors: RichFrame[]): Map<string, string> {
  const best = new Map<string, number>();
  const values = new Map<string, string>();
  const offer = (prop: string, value: string, score: number): void => {
    const previous = best.get(prop);
    if (previous === undefined || score >= previous) { best.set(prop, score); values.set(prop, value); }
  };
  for (const rule of rules) {
    if (!ruleMatches(rule, ancestors, tag, id, classes)) { continue; }
    for (const decl of rule.decls) {
      const score = (decl.important ? 50000000 : 0) + rule.spec * 1000 + rule.order;
      offer(decl.prop, decl.value, score);
    }
  }
  const inline = parseCssDeclarations(inlineStyle || '');
  for (const decl of inline) {
    offer(decl.prop, decl.value, decl.important ? 200000000 : 100000000);
  }
  return values;
}

function valueOf(values: Map<string, string>, prop: string): string {
  const value = values.get(prop);
  return value === undefined ? '' : value;
}

function buildStyle(values: Map<string, string>, parent: RichStyle, tag: string): RichStyle {
  const style = new RichStyle();
  style.background = '';
  style.color = parent.color;
  style.weight = parent.weight;
  style.italic = parent.italic;
  style.underline = parent.underline;
  style.strike = parent.strike;
  style.fontScale = parent.fontScale;
  style.align = parent.align;
  style.indentEm = parent.indentEm;
  style.insetLeft = parent.insetLeft;
  style.headingLevel = parent.headingLevel;
  style.quote = parent.quote;
  style.href = parent.href;

  const color = normalizeCssColor(valueOf(values, 'color'));
  if (color) { style.color = color; }
  const background = normalizeCssColor(valueOf(values, 'background-color')) || colorFromBackgroundShorthand(valueOf(values, 'background'));
  if (background) { style.background = background; }

  const rawSize = valueOf(values, 'font-size');
  let scale = rawSize ? resolveFontScale(rawSize, parent.fontScale) : 0;
  if (scale <= 0 && !rawSize) {
    const level = headingLevelOf(tag);
    if (level > 0) { scale = parent.fontScale * HEADING_SCALES[level]; }
  }
  if (scale <= 0) { scale = parent.fontScale; }
  style.fontScale = scale;

  const rawWeight = valueOf(values, 'font-weight');
  let weight = rawWeight ? resolveFontWeight(rawWeight, parent.weight) : 0;
  if (weight <= 0) {
    if (tag === 'b' || tag === 'strong' || tag === 'th' || headingLevelOf(tag) > 0) { weight = 700; }
  }
  if (weight > 0) { style.weight = weight; }

  const rawFontStyle = valueOf(values, 'font-style').trim().toLowerCase();
  if (rawFontStyle === 'italic' || rawFontStyle === 'oblique') { style.italic = true; }
  else if (rawFontStyle === 'normal') { style.italic = false; }
  else if (tag === 'i' || tag === 'em' || tag === 'cite' || tag === 'var') { style.italic = true; }

  const decoration = (valueOf(values, 'text-decoration') + ' ' + valueOf(values, 'text-decoration-line')).trim().toLowerCase();
  if (decoration) {
    if (/\bnone\b/.test(decoration)) { style.underline = false; style.strike = false; }
    if (/\bunderline\b/.test(decoration)) { style.underline = true; }
    if (/\bline-through\b/.test(decoration)) { style.strike = true; }
  }
  if (tag === 'u' || tag === 'ins') { style.underline = true; }
  if (tag === 's' || tag === 'del' || tag === 'strike') { style.strike = true; }

  const rawAlign = valueOf(values, 'text-align');
  const align = rawAlign ? resolveAlign(rawAlign) : '';
  if (align) { style.align = align; }

  const rawIndent = valueOf(values, 'text-indent');
  if (rawIndent) {
    const indent = resolveIndentEm(rawIndent);
    if (indent >= 0) { style.indentEm = indent; }
  }

  if (tag === 'blockquote') { style.insetLeft = parent.insetLeft + 14; style.quote = true; }
  const heading = headingLevelOf(tag);
  if (heading > 0) { style.headingLevel = heading; }
  return style;
}

// ---------------------------------------------------------------------------
// Raw text normalization with a map back to raw offsets.  Equivalent to
// EpubText's entity()+regex normalization so plain output can be compared
// byte-for-byte.

class RawNorm {
  text: string = '';
  map: number[] = [];
}

function normalizeRaw(raw: string): RawNorm {
  const chars: string[] = [];
  const map: number[] = [];
  let i = 0;
  while (i < raw.length) {
    const ch = raw.charAt(i);
    if (ch === '\t' || ch === '\u00a0' || ch === ' ') {
      const start = i;
      while (i < raw.length && (raw.charAt(i) === '\t' || raw.charAt(i) === '\u00a0' || raw.charAt(i) === ' ')) { i++; }
      const last = chars.length ? chars[chars.length - 1] : '';
      if (last !== '' && last !== '\n' && last !== ' ') { chars.push(' '); map.push(start); }
      continue;
    }
    if (ch === '\n') {
      if (chars.length && chars[chars.length - 1] === ' ') { chars.pop(); map.pop(); }
      let newlines = 0;
      for (let k = chars.length - 1; k >= 0 && chars[k] === '\n'; k--) { newlines++; }
      if (newlines < 2) { chars.push('\n'); map.push(i); }
      i++;
      continue;
    }
    chars.push(ch);
    map.push(i);
    i++;
  }
  const norm = new RawNorm();
  norm.text = chars.join('');
  norm.map = map;
  return norm;
}

class RichSlice {
  offset: number = 0;
  text: string = '';
}

function richTextSlices(text: string): RichSlice[] {
  const result: RichSlice[] = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    const leading = trimmed ? line.indexOf(trimmed) : 0;
    for (let index = 0; index < trimmed.length; index += 1000) {
      const slice = new RichSlice();
      slice.offset = offset + leading + index;
      slice.text = trimmed.substring(index, index + 1000);
      result.push(slice);
    }
    offset += line.length + 1;
  }
  return result;
}

function internStyle(styles: RichStyle[], keys: string[], index: Map<string, number>, style: RichStyle): number {
  const key = style.color + '\u0001' + style.background + '\u0001' + style.weight + '\u0001' +
    (style.italic ? '1' : '0') + (style.underline ? '1' : '0') + (style.strike ? '1' : '0') + '\u0001' +
    style.fontScale + '\u0001' + style.align + '\u0001' + style.indentEm + '\u0001' + style.insetLeft +
    '\u0001' + style.headingLevel + '\u0001' + (style.quote ? '1' : '0') + '\u0001' + style.href;
  const existing = index.get(key);
  if (existing !== undefined) { return existing; }
  const id = styles.length;
  styles.push(style);
  keys.push(key);
  index.set(key, id);
  return id;
}

function assignBlockStyle(item: EpubRichParagraph, style: RichStyle): void {
  item.color = style.color;
  item.fontScale = style.fontScale > 0 ? style.fontScale : 1;
  item.bold = style.weight >= 600;
  item.italic = style.italic;
  item.underline = style.underline;
  item.strike = style.strike;
  item.align = style.align;
  item.indentEm = style.indentEm;
  item.insetLeft = style.insetLeft;
  item.headingLevel = style.headingLevel;
  item.quote = style.quote;
}

function assignRunStyle(run: EpubRichRun, style: RichStyle): void {
  run.color = style.color;
  run.background = style.background;
  run.bold = style.weight >= 600;
  run.italic = style.italic;
  run.underline = style.underline;
  run.strike = style.strike;
  run.fontScale = style.fontScale > 0 ? style.fontScale : 1;
  run.href = style.href;
}

export function epubInternalHref(raw: string): string {
  const href = raw.trim();
  if (!href || href.length > 2048 || /[\u0000-\u0020\u007f-\u009f\\]|^[a-z][a-z0-9+.-]*:|^\/|^\?/i.test(href)) { return ''; }
  try {
    const hash = href.indexOf('#');
    const path = decodeURIComponent(hash < 0 ? href : href.substring(0, hash));
    const fragment = hash < 0 ? '' : decodeURIComponent(href.substring(hash + 1));
    if (/[\u0000-\u001f\u007f-\u009f\\]|^[a-z][a-z0-9+.-]*:|^\//i.test(path) ||
      /[\u0000-\u001f\u007f-\u009f\\]/.test(fragment)) { return ''; }
  } catch (_) { return ''; }
  return href;
}

// The source CSS remains intact in item.indentEm. This separate reading policy
// gives ordinary body paragraphs the same two-character first line as TXT,
// while headings, centered/right-aligned blocks and navigation links keep their
// structural alignment. Positive author indentation still works.
export function epubReaderIndentEm(item: EpubRichParagraph): number {
  const navigation = item.runs.length > 0 && item.runs.every((run: EpubRichRun) => !!run.href);
  if (item.headingLevel > 0 || item.quote || navigation || /^(?:center|right|end)$/.test(item.align)) { return 0; }
  return item.indentEm > 0 ? item.indentEm : 2;
}

// Extract rich paragraphs, inline runs and block extras (images / rules).
// cssTexts are raw stylesheet contents collected from <link> and <style>.
export function extractEpubRich(html: string, cssTexts: string[] = []): EpubRichChapter {
  const rules = parseStylesheets(cssTexts);
  const cleaned = richCleanedHtml(html);
  const rootStyle = new RichStyle();
  const styles: RichStyle[] = [];
  const styleKeys: string[] = [];
  const styleIndex = new Map<string, number>();
  const frames: RichFrame[] = [];
  const extras: EpubRichExtra[] = [];
  let raw = '';
  const runRaw: number[] = [];
  const blockRaw: number[] = [];

  const nearestBlockStyle = (): RichStyle => {
    for (let i = frames.length - 1; i >= 0; i--) {
      if (isBlockTag(frames[i].tag)) { return frames[i].style; }
    }
    return rootStyle;
  };
  const currentStyle = (): RichStyle => frames.length ? frames[frames.length - 1].style : rootStyle;
  const emitText = (text: string): void => {
    if (!text) { return; }
    const runId = internStyle(styles, styleKeys, styleIndex, currentStyle());
    const blockId = internStyle(styles, styleKeys, styleIndex, nearestBlockStyle());
    raw += text;
    for (let k = 0; k < text.length; k++) { runRaw.push(runId); blockRaw.push(blockId); }
  };
  const emitNewline = (): void => {
    const runId = internStyle(styles, styleKeys, styleIndex, currentStyle());
    const blockId = internStyle(styles, styleKeys, styleIndex, nearestBlockStyle());
    raw += '\n';
    runRaw.push(runId); blockRaw.push(blockId);
  };
  const recordImage = (tag: RichHtmlTag): void => {
    const id = attrValue(tag.attrs, 'id');
    const classes = classList(attrValue(tag.attrs, 'class'));
    const imageTag = tag.name === 'img' ? 'img' : 'image';
    const values = collectWinning(rules, imageTag, id, classes, attrValue(tag.attrs, 'style'), frames);
    const extra = new EpubRichExtra();
    extra.kind = 'image';
    extra.src = richEntity(imageTag === 'img' ? attrValue(tag.attrs, 'src') :
      (attrValue(tag.attrs, 'href') || attrValue(tag.attrs, 'xlink:href'))).trim();
    extra.alt = richEntity(attrValue(tag.attrs, 'alt')).trim();
    extra.widthRatio = resolveWidthRatio(valueOf(values, 'width') || attrValue(tag.attrs, 'width'));
    for (const frame of frames) {
      if (frame.classes.indexOf('logo') >= 0 || frame.id === 'logo') { extra.decorative = true; }
    }
    extra.rawPos = raw.length;
    extras.push(extra);
  };
  const recordRule = (tag: RichHtmlTag): void => {
    const id = attrValue(tag.attrs, 'id');
    const classes = classList(attrValue(tag.attrs, 'class'));
    const values = collectWinning(rules, 'hr', id, classes, attrValue(tag.attrs, 'style'), frames);
    const borderRaw = (valueOf(values, 'border-style') + ' ' + valueOf(values, 'border') + ' ' +
      valueOf(values, 'border-top') + ' ' + valueOf(values, 'border-top-style')).toLowerCase();
    const extra = new EpubRichExtra();
    extra.kind = 'hr';
    extra.ruleStyle = borderRaw.indexOf('dashed') >= 0 ? 'dashed' : (borderRaw.indexOf('dotted') >= 0 ? 'dotted' : 'solid');
    extra.ruleColor = normalizeCssColor(valueOf(values, 'border-color')) ||
      colorFromBorder(valueOf(values, 'border')) || colorFromBorder(valueOf(values, 'border-top')) || '#999999';
    extra.rawPos = raw.length;
    extras.push(extra);
  };

  let cursor = 0;
  while (cursor < cleaned.length) {
    const lt = cleaned.indexOf('<', cursor);
    if (lt < 0) { emitText(richEntity(cleaned.substring(cursor))); break; }
    if (lt > cursor) { emitText(richEntity(cleaned.substring(cursor, lt))); }
    const tag = richReadHtmlTag(cleaned, lt);
    if (tag === null) { emitText('<'); cursor = lt + 1; continue; }
    if (tag.declaration) { cursor = tag.end; continue; }
    const name = tag.name;
    if (tag.closing) {
      let match = -1;
      for (let i = frames.length - 1; i >= 0; i--) { if (frames[i].tag === name) { match = i; break; } }
      while (match >= 0 && frames.length > match) { frames.pop(); }
      if (CLOSING_BREAKS.test(name)) { emitNewline(); }
      cursor = tag.end;
      continue;
    }
    if (name === 'br') { emitNewline(); cursor = tag.end; continue; }
    if (name === 'img' || ((name === 'image' || name.endsWith(':image')) &&
      frames.some((frame: RichFrame): boolean => frame.tag === 'svg' || frame.tag.endsWith(':svg')))) {
      recordImage(tag); cursor = tag.end; continue;
    }
    if (name === 'hr') { recordRule(tag); emitNewline(); cursor = tag.end; continue; }
    if (VOID_TAGS.indexOf(',' + name + ',') >= 0) { cursor = tag.end; continue; }
    const id = attrValue(tag.attrs, 'id');
    const classes = classList(attrValue(tag.attrs, 'class'));
    const values = collectWinning(rules, name, id, classes, attrValue(tag.attrs, 'style'), frames);
    const parentStyle = frames.length ? frames[frames.length - 1].style : rootStyle;
    const frame = new RichFrame();
    frame.tag = name; frame.id = id; frame.classes = classes; frame.style = buildStyle(values, parentStyle, name);
    if (name === 'a') { frame.style.href = epubInternalHref(attrValue(tag.attrs, 'href')); }
    frames.push(frame);
    cursor = tag.end;
  }

  const normalized = normalizeRaw(raw);
  const plain = normalized.text.trim();
  const leadingRegex = /^\s*/.exec(normalized.text);
  const leading = leadingRegex ? leadingRegex[0].length : 0;
  const slices = richTextSlices(plain);
  const result = new EpubRichChapter();
  result.paragraphs = slices.map((slice: RichSlice): string => slice.text);
  const normRaw = normalized.map;
  for (let p = 0; p < slices.length; p++) {
    const slice = slices[p];
    const startNorm = leading + slice.offset;
    const endNorm = Math.min(normRaw.length, startNorm + slice.text.length);
    const item = new EpubRichParagraph();
    item.paragraph = p;
    item.text = slice.text;
    if (startNorm < normRaw.length) {
      const blockStyle = styles[blockRaw[normRaw[startNorm]]];
      assignBlockStyle(item, blockStyle);
      if (startNorm < endNorm) {
        let runStart = startNorm;
        let previousRun = runRaw[normRaw[startNorm]];
        for (let ni = startNorm + 1; ni < endNorm; ni++) {
          const runId = runRaw[normRaw[ni]];
          if (runId !== previousRun) {
            const run = new EpubRichRun();
            run.start = runStart - startNorm; run.end = ni - startNorm;
            assignRunStyle(run, styles[previousRun]);
            item.runs.push(run);
            runStart = ni; previousRun = runId;
          }
        }
        const lastRun = new EpubRichRun();
        lastRun.start = runStart - startNorm; lastRun.end = endNorm - startNorm;
        assignRunStyle(lastRun, styles[previousRun]);
        item.runs.push(lastRun);
      }
    }
    result.items.push(item);
  }
  for (const extra of extras) {
    let normBefore = 0;
    while (normBefore < normRaw.length && normRaw[normBefore] < extra.rawPos) { normBefore++; }
    let paragraph = 0;
    for (let i = 0; i < slices.length; i++) {
      if (leading + slices[i].offset < normBefore) { paragraph = i + 1; } else { break; }
    }
    extra.paragraph = paragraph;
    result.extras.push(extra);
  }
  // Extraction itself succeeded; callers additionally verify the plain-text
  // projection against EpubText before trusting the rich styling.
  result.valid = true;
  return result;
}

// ---------------------------------------------------------------------------
// Remap rich runs through Replacements / traditional conversion anchors.
// anchors[i] is the original offset of transformed character i.

function cloneRunAt(source: EpubRichRun, start: number, end: number): EpubRichRun {
  const run = new EpubRichRun();
  run.start = start; run.end = end;
  run.color = source.color; run.background = source.background;
  run.bold = source.bold; run.italic = source.italic; run.underline = source.underline; run.strike = source.strike;
  run.fontScale = source.fontScale;
  run.href = source.href;
  return run;
}

export function remapEpubRichRuns(runs: EpubRichRun[], anchors: number[], newLength: number): EpubRichRun[] {
  const result: EpubRichRun[] = [];
  if (!runs.length || newLength <= 0) { return result; }
  let active: EpubRichRun | null = null;
  let activeStart = 0;
  let activeEnd = 0;
  for (let i = 0; i < newLength; i++) {
    const original = i < anchors.length ? anchors[i] : -1;
    let found: EpubRichRun | null = null;
    for (const run of runs) {
      if (original >= run.start && original < run.end) { found = run; break; }
    }
    if (found === active) { if (active !== null) { activeEnd = i + 1; } continue; }
    if (active !== null) { result.push(cloneRunAt(active, activeStart, activeEnd)); }
    active = found; activeStart = i; activeEnd = i + 1;
  }
  if (active !== null) { result.push(cloneRunAt(active, activeStart, activeEnd)); }
  return result;
}

// ---------------------------------------------------------------------------
// Paint spans for ArkUI <Span> children: a full, gap-free partition of the
// visible block text with highlight and inline styles already resolved.

class PaintDraft {
  start: number = 0;
  end: number = 0;
  color: string = '';
  background: string = '';
  fontSize: number = 0;
  bold: boolean = false;
  italic: boolean = false;
  underline: boolean = false;
  strike: boolean = false;
  href: string = '';
}

function mergeSpan(target: EpubPaintSpan[], span: EpubPaintSpan): void {
  if (span.text.length === 0) { return; }
  if (target.length) {
    const last = target[target.length - 1];
    if (last.color === span.color && last.background === span.background && last.fontSize === span.fontSize &&
      last.bold === span.bold && last.italic === span.italic && last.underline === span.underline &&
      last.strike === span.strike && last.highlight === span.highlight && last.href === span.href) {
      last.text += span.text;
      return;
    }
  }
  target.push(span);
}

export function buildEpubRichSpans(block: EpubRichPageBlock, runs: EpubRichRun[], readerSize: number,
  defaultColor: string, highlightBegin: number, highlightEnd: number,
  highlightInk: string, highlightBackground: string): EpubPaintSpan[] {
  const result: EpubPaintSpan[] = [];
  const blockStart = block.start;
  const blockEnd = block.end;
  if (blockEnd <= blockStart) { return result; }
  const blockScale = block.fontScale > 0 ? block.fontScale : 1;
  const baseSize = epubRichFontSize(readerSize, blockScale);
  const blockColor = block.color || defaultColor;
  const drafts: PaintDraft[] = [];

  const draftDefault = (start: number, end: number): PaintDraft => {
    const draft = new PaintDraft();
    draft.start = start; draft.end = end;
    draft.color = blockColor; draft.background = ''; draft.fontSize = baseSize;
    draft.bold = block.bold; draft.italic = block.italic; draft.underline = block.underline; draft.strike = block.strike;
    return draft;
  };
  const draftRun = (start: number, end: number, run: EpubRichRun): PaintDraft => {
    const draft = new PaintDraft();
    draft.start = start; draft.end = end;
    draft.color = run.color || blockColor;
    draft.background = run.background || '';
    draft.fontSize = run.fontScale > 0 ? epubRichFontSize(readerSize, run.fontScale) : baseSize;
    draft.bold = run.bold || block.bold;
    draft.italic = run.italic || block.italic;
    draft.underline = run.underline || block.underline;
    draft.strike = run.strike || block.strike;
    draft.href = run.href;
    return draft;
  };
  let cursor = blockStart;
  for (const run of runs) {
    if (run.end <= blockStart) { continue; }
    if (run.start >= blockEnd) { break; }
    const start = Math.max(blockStart, run.start);
    const end = Math.min(blockEnd, run.end);
    if (start > cursor) { drafts.push(draftDefault(cursor, start)); cursor = start; }
    if (end > cursor) { drafts.push(draftRun(Math.max(cursor, start), end, run)); cursor = end; }
  }
  if (cursor < blockEnd) { drafts.push(draftDefault(cursor, blockEnd)); }

  const highlightActive = highlightBegin >= 0 && highlightEnd > highlightBegin;
  const absHighlightStart = blockStart + highlightBegin;
  const absHighlightEnd = blockStart + highlightEnd;
  const emit = (draft: PaintDraft, from: number, to: number, highlighted: boolean): void => {
    if (to <= from) { return; }
    const span = new EpubPaintSpan();
    span.text = block.text.substring(from - blockStart, to - blockStart);
    span.color = highlighted ? highlightInk : draft.color;
    span.background = highlighted ? highlightBackground : draft.background;
    span.fontSize = draft.fontSize;
    span.bold = draft.bold; span.italic = draft.italic;
    span.underline = draft.underline; span.strike = draft.strike;
    span.highlight = highlighted;
    span.href = draft.href;
    mergeSpan(result, span);
  };
  for (const draft of drafts) {
    if (!highlightActive || draft.end <= absHighlightStart || draft.start >= absHighlightEnd) {
      emit(draft, draft.start, draft.end, false);
      continue;
    }
    if (draft.start < absHighlightStart) { emit(draft, draft.start, absHighlightStart, false); }
    emit(draft, Math.max(draft.start, absHighlightStart), Math.min(draft.end, absHighlightEnd), true);
    if (draft.end > absHighlightEnd) { emit(draft, absHighlightEnd, draft.end, false); }
  }
  if (!result.length) {
    const fallback = new EpubPaintSpan();
    fallback.text = block.text; fallback.color = blockColor; fallback.fontSize = baseSize;
    fallback.bold = block.bold; fallback.italic = block.italic;
    fallback.underline = block.underline; fallback.strike = block.strike;
    result.push(fallback);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Rich pagination: same prefix-search/punctuation rules as Pagination.paginate,
// plus atomic image/rule blocks and per-paragraph rich alignment/indent.

function extraBlock(extra: EpubRichExtra, width: number, available: number, maxImageHeight: number): EpubRichPageBlock {
  const block = new EpubRichPageBlock();
  block.paragraph = extra.paragraph;
  block.indent = false;
  if (extra.kind === 'hr') {
    block.kind = 'hr';
    block.height = 18; block.lineCount = 1; block.lineHeight = 18;
    block.ruleStyle = extra.ruleStyle || 'solid';
    block.ruleColor = extra.ruleColor || '#999999';
    return block;
  }
  block.kind = 'image';
  block.imageAlt = extra.alt;
  block.imagePath = extra.path;
  let ratio = extra.widthRatio > 0 ? extra.widthRatio : 1;
  if (extra.decorative) { ratio = Math.min(ratio, 0.26); }
  else { ratio = Math.max(0.1, Math.min(1, ratio)); }
  let imageWidth = width * ratio;
  const naturalWidth = extra.imageWidth;
  const naturalHeight = extra.imageHeight;
  block.imageAspect = naturalWidth > 0 && naturalHeight > 0 ? naturalHeight / naturalWidth : 0.75;
  let imageHeight = imageWidth * block.imageAspect;
  const cap = extra.decorative ? Math.min(112, available * 0.22) :
    (maxImageHeight > 0 ? Math.min(maxImageHeight, available) : available);
  if (imageHeight > cap && imageHeight > 0) {
    const factor = cap / imageHeight;
    imageHeight *= factor;
    imageWidth *= factor;
  }
  if (imageHeight > available && imageHeight > 0) {
    const factor = available / imageHeight;
    imageHeight *= factor; imageWidth *= factor;
  }
  block.imageWidth = Math.round(imageWidth * 100) / 100;
  block.imageHeight = Math.round(imageHeight * 100) / 100;
  block.height = block.imageHeight;
  block.lineCount = 1;
  block.lineHeight = block.imageHeight;
  return block;
}

// Assignment of mixed text/images uses its original conservative image cap.
// Only a sealed page known to contain exactly one actual image can expand.
// Do not reflow text, join/split pages, change extra identity, or alter anchors.
function sealEpubRichPage(page: EpubRichPage,width: number,available: number): EpubRichPage {
  if (page.blocks.length !== 1 || page.blocks[0].kind !== 'image') { return page; }
  const block=page.blocks[0]; const aspect=block.imageAspect;
  if (!Number.isFinite(aspect) || aspect<=0 || !Number.isFinite(width) || width<=0 ||
      !Number.isFinite(available) || available<=0) { return page; }
  const fittedWidth=Math.min(width,available/aspect); const fittedHeight=fittedWidth*aspect;
  // Floor hundredths of a vp so rounding can never overflow the viewport.
  const imageWidth=Math.floor(fittedWidth*100)/100; const imageHeight=Math.floor(fittedHeight*100)/100;
  if (imageWidth<=0 || imageHeight<=0) { return page; }
  block.imageWidth=imageWidth; block.imageHeight=imageHeight; block.height=imageHeight;
  block.lineHeight=imageHeight; page.height=imageHeight; return page;
}

export async function paginateEpubRich(chapter: EpubRichChapter, width: number, available: number, spacing: number,
  measure: (item: EpubRichParagraph, text: string, start: number, room?: number) => EpubRichMeasureResult,
  yieldWork?: () => Promise<void>, maxImageHeight: number = 0): Promise<EpubRichPage[]> {
  if (available <= 0) { throw new Error('阅读区域高度不足'); }
  const checkedMeasure = (item: EpubRichParagraph, text: string, start: number, room?: number): EpubRichMeasureResult => {
    const result = measure(item, text, start, room);
    if (!Number.isFinite(result.height) || result.height <= 0 || !Number.isFinite(result.lineCount) || result.lineCount <= 0) {
      throw new Error('Invalid EPUB text measurement');
    }
    return result;
  };
  const pages: EpubRichPage[] = [];
  const items = chapter.items;
  // Bucket once instead of scanning all illustrations for every paragraph.
  // Push in existing order so repeated images/rules retain their visual ordinal.
  const extrasAt = new Map<number, EpubRichExtra[]>();
  for (const extra of chapter.extras) {
    if (!Number.isInteger(extra.paragraph) || extra.paragraph < 0 || extra.paragraph > items.length) { continue; }
    const bucket = extrasAt.get(extra.paragraph);
    if (bucket) { bucket.push(extra); } else { extrasAt.set(extra.paragraph, [extra]); }
  }
  let page = new EpubRichPage();
  let operations = 0;
  let lastYield = Date.now();
  const tick = async (): Promise<void> => {
    if (operations >= 32 || Date.now() - lastYield >= 4) {
      if (yieldWork) { await yieldWork(); }
      else { await new Promise<void>((done) => setTimeout(done, 0)); }
      operations = 0;
      lastYield = Date.now();
    }
  };
  for (let paragraph = 0; paragraph <= items.length; paragraph++) {
    const extras = extrasAt.get(paragraph) || [];
    for (const extra of extras) {
      const block = extraBlock(extra, width, available, maxImageHeight);
      const gap = page.blocks.length ? spacing : 0;
      if (page.blocks.length && page.height + gap + block.height > available + 0.01) {
        pages.push(sealEpubRichPage(page, width, available)); page = new EpubRichPage();
      }
      page.height += (page.blocks.length ? spacing : 0) + block.height;
      page.blocks.push(block);
      operations++;
      await tick();
    }
    if (paragraph >= items.length) { break; }
    const item = items[paragraph];
    const text = item.text;
    const heading = item.headingLevel > 0;
    // Same simple-text shaping domain as TXT. A single uniform run cannot
    // shift the native line-height budget with a different sized later span.
    // Complex scripts, multiple/variable spans and headings keep the old search.
    const simple = !heading && /^[\u0009\u0020-\u007E\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uFF00-\uFFEF]*$/.test(text) &&
      (item.runs.length === 0 || (item.runs.length === 1 && item.runs[0].start === 0 && item.runs[0].end === text.length &&
        (item.runs[0].fontScale <= 0 || item.runs[0].fontScale === item.fontScale) &&
        (!item.runs[0].bold || item.bold) && (!item.runs[0].italic || item.italic)));
    let start = 0;
    const boundaries: number[] = [0];
    let offset = 0;
    for (const character of text) { offset += character.length; boundaries.push(offset); }
    while (start < boundaries.length - 1) {
      const gap = page.blocks.length ? spacing : 0;
      const room = available - page.height - gap;
      let low = start;
      let high = boundaries.length - 1;
      const indentAtStart = (index: number): boolean => index === 0 && !heading;
      let fitted: EpubRichMeasureResult;
      let bounded = false;
      if (simple && high - start > 4096) {
        const remaining = high - start;
        let points = 2048;
        let probeEnd = start + points;
        fitted = checkedMeasure(item, text.substring(boundaries[start], boundaries[probeEnd]), boundaries[start], room);
        while (probeEnd < high && fitted.height <= room) {
          points = Math.min(remaining, points * 2);
          probeEnd = start + points;
          fitted = checkedMeasure(item, text.substring(boundaries[start], boundaries[probeEnd]), boundaries[start], room);
        }
        if (probeEnd < high) {
          const hint = fitted.fitHint;
          const fittingLines = Math.floor(Math.max(0, room) * fitted.lineCount / fitted.height);
          // A rejected prefix with two extra lines and a valid native range is
          // a conservative upper bound. Otherwise preserve full shaping.
          if (fitted.height > room && fitted.lineCount - fittingLines >= 2 &&
            typeof hint === 'number' && Number.isSafeInteger(hint) && hint >= 0 &&
            hint < boundaries[probeEnd] - boundaries[start]) { high = probeEnd; bounded = true; }
          else { fitted = checkedMeasure(item, text.substring(boundaries[start]), boundaries[start]); }
        }
      } else { fitted = checkedMeasure(item, text.substring(boundaries[start]), boundaries[start]); }
      if (fitted.height <= room) { low = high; }
      else {
        const hint = fitted.fitHint;
        high--; fitted = { height: 0, lineCount: 0 };
        // A native range is only a candidate. Measure it and the next character,
        // then continue the existing binary fit and punctuation safety checks.
        if (bounded && typeof hint === 'number' && Number.isSafeInteger(hint) && hint >= 0 && high > start) {
          const candidate = Math.min(high, Math.max(start + 1, start + hint));
          const prefix = checkedMeasure(item, text.substring(boundaries[start], boundaries[candidate]), boundaries[start]);
          if (prefix.height <= room) {
            low = candidate; fitted = prefix;
            if (candidate < high) {
              const next = checkedMeasure(item, text.substring(boundaries[start], boundaries[candidate + 1]), boundaries[start]);
              if (next.height <= room) { low = candidate + 1; fitted = next; }
              else { high = candidate; }
            }
          } else { high = candidate - 1; }
        }
      }
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        const measured = checkedMeasure(item, text.substring(boundaries[start], boundaries[middle]), boundaries[start]);
        if (measured.height <= room) { low = middle; fitted = measured; }
        else { high = middle - 1; }
      }
      if (low === start) {
        if (!page.blocks.length) { throw new Error('字号或行距超出阅读区域'); }
        pages.push(sealEpubRichPage(page, width, available)); page = new EpubRichPage(); continue;
      }
      const safeBoundary = (candidate: number): number => {
        let safe = candidate;
        if (candidate < boundaries.length - 1) {
        while (safe > start + 1) {
          const nextClosing = /^[，。！？；：、,.!?;:%）)》〉」』】〕〗〙〛’”"…]/.test(text.substring(boundaries[safe], boundaries[safe + 1]));
          const lastOpening = /[（(《〈「『【〔〖〘〚‘“]$/.test(text.substring(boundaries[safe - 1], boundaries[safe]));
          if (!nextClosing && !lastOpening) { break; }
          safe--;
        }
        }
        return safe;
      };
      const safe = safeBoundary(low);
      if (safe !== low) {
        low = safe;
        fitted = checkedMeasure(item, text.substring(boundaries[start], boundaries[low]), boundaries[start]);
      }
      // Boundary punctuation adjustment can change native wrapping (the
      // shorter prefix is not guaranteed to have a smaller measured height).
      // Never publish a clipped block or advance the text cursor until the
      // final candidate independently fits the remaining budget.
      while (low > start && fitted.height > room) {
        low = safeBoundary(low - 1);
        if (low > start) { fitted = checkedMeasure(item, text.substring(boundaries[start], boundaries[low]), boundaries[start]); }
      }
      if (low === start) {
        if (!page.blocks.length) { throw new Error('字号或行距超出阅读区域'); }
        pages.push(sealEpubRichPage(page, width, available)); page = new EpubRichPage(); continue;
      }
      const block = new EpubRichPageBlock();
      block.kind = 'text';
      block.paragraph = paragraph;
      block.start = boundaries[start]; block.end = boundaries[low];
      block.text = text.substring(block.start, block.end);
      block.indent = indentAtStart(start);
      block.heading = heading;
      block.endsHeading = false;
      block.lineCount = fitted.lineCount;
      block.lineHeight = fitted.lineCount > 0 ? fitted.height / fitted.lineCount : 0;
      block.height = fitted.height;
      block.continues = !heading && low < boundaries.length - 1;
      block.runs = item.runs;
      block.color = item.color; block.fontScale = item.fontScale;
      block.bold = item.bold; block.italic = item.italic; block.underline = item.underline; block.strike = item.strike;
      block.align = item.align; block.indentEm = epubReaderIndentEm(item); block.insetLeft = item.insetLeft;
      block.headingLevel = item.headingLevel; block.quote = item.quote;
      page.height += gap + fitted.height;
      page.blocks.push(block);
      start = low;
      if (start < boundaries.length - 1) { pages.push(sealEpubRichPage(page, width, available)); page = new EpubRichPage(); }
      operations++;
      await tick();
    }
  }
  if (page.blocks.length) { pages.push(sealEpubRichPage(page, width, available)); }
  return pages;
}

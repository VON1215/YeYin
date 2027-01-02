export const TXT_TOC_VERSION: number = 1;
export class HeadingMatch { offset: number = 0; title: string = ''; }
export class ParagraphSlice { offset: number = 0; text: string = ''; }
export class TxtChapterRange { title: string = ''; start: number = 0; end: number = 0; }

// Parse only explicit numbered structural prefixes. Keep source labels intact;
// normalize whitespace solely when comparing repeated volume closure markers.
function txtNumberedPrefix(title: string): RegExpExecArray | null {
  return /^(\u7b2c[ \t\u3000]*[\u96f6\u3007\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u5343\u4e07\u842c\u4e24\u5169\u58f9\u8d30\u8cb3\u53c1\u53c3\u8086\u4f0d\u9646\u9678\u67d2\u634c\u7396\u62fe\u4f70\u4edf\d\uff10-\uff19]+[ \t\u3000]*([\u7ae0\u8282\u7bc0\u5377\u56de\u90e8\u7bc7\u96c6]))(.*)$/.exec(title);
}
function txtTitleSeparated(tail: string): boolean {
  return /^[\s:\uff1a\u3001\-\u2014]+[^\s].*$/.test(tail);
}
function txtVolumePrefix(line: string): string {
  const title = line.trim();
  if (!title || title.length > 60) { return ''; }
  const match = txtNumberedPrefix(title);
  if (!match || !/[\u5377\u90e8\u7bc7\u96c6]/.test(match[2]) ||
      (match[3] && !/^[\s:\uff1a\u3001\-\u2014]/.test(match[3])) ||
      /[\uff0c,\u3002\uff1b;\uff01\uff1f!?]/.test(match[3])) { return ''; }
  return match[1];
}
export function isTxtVolumeHeading(line: string): boolean { return !!txtVolumePrefix(line); }
function txtVolumeClosingMarker(title: string, active: string): boolean {
  const prefix = txtVolumePrefix(title);
  if (!active || !prefix || prefix.replace(/[\s\u3000]/g,'') !== active.replace(/[\s\u3000]/g,'')) { return false; }
  // Retain distinct real titles and numbered terminal chapters. Only exact
  // end words following a repeated current volume label are closure prose.
  const tail = title.trim().substring(prefix.length).trim();
  return /^(?:\u5b8c|\u5b8c\u7ed3|\u5b8c\u7d50|\u5b8c\u6bd5|\u5b8c\u7562|\u7ec8|\u7d42|\u7ec8\u7ae0|\u7d42\u7ae0|\u7ed3\u675f|\u7d50\u675f|\u5168\u6587\u5b8c)$/.test(tail);
}
export function isChapterHeading(line: string): boolean {
  const title = line.trim();
  if (!title || title.length > 80) { return false; }
  // Strong title grammar: explicit structural label, optionally a clearly
  // separated name, never an arbitrary continuation of a body sentence.
  const special = /^(\u5e8f\u7ae0|\u5377\u5e8f|\u5e8f\u8a00|\u5e8f\u5e55|\u6954\u5b50|\u5c3e\u58f0|\u5c3e\u8072|\u540e\u8bb0|\u5f8c\u8a18|\u7ec8\u7ae0|\u7d42\u7ae0|\u756a\u5916|\u5916\u4f20|\u5916\u50b3|\u5377\u9996\u8bed|\u5377\u9996\u8a9e|\u524d\u8a00)(.*)$/.exec(title);
  // A long, colon-led prefatory/afterword note with an internal clause and
  // sentence end is body prose, not a standalone directory heading. Keep
  // short named prefaces, ordinary numbered literary headings and subparts.
  if (special && /^(?:\u524d\u8a00|\u5e8f\u8a00|\u540e\u8bb0|\u5f8c\u8a18|\u5377\u9996\u8bed|\u5377\u9996\u8a9e)$/.test(special[1])) {
    const note = /^[ \t\u3000]*[:\uff1a][ \t\u3000]*(.*)$/.exec(special[2]);
    if (note && note[1].length >= 24 && /[\uff0c,\uff1b;]/.test(note[1]) && /[\u3002\uff01\uff1f]$/.test(note[1])) { return false; }
  }
  if (special && (!special[2] || txtTitleSeparated(special[2]) ||
      (/^(?:\u756a\u5916|\u5916\u4f20|\u5916\u50b3)$/.test(special[1]) &&
       /^[\u96f6\u3007\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u5343\d\uff10-\uff19]+$/.test(special[2])))) { return true; }
  const numbered = txtNumberedPrefix(title);
  if (numbered && /[\u7ae0\u8282\u7bc0\u56de]/.test(numbered[2]) && txtTitleSeparated(numbered[3])) { return true; }
  if (title.length > 60) { return false; }
  if (/^Chapter\s+\d+(?:\s|[:.\-]|$)[^\n]{0,40}$/i.test(title)) { return true; }
  if (!numbered || /\u3002/.test(numbered[3])) { return false; }
  if (/[\u5377\u90e8\u7bc7\u96c6]/.test(numbered[2])) { return !!txtVolumePrefix(title); }
  // Retain historical compact numbered headings without a delimiter, but
  // never extend their punctuation or length allowances.
  return true;
}

export function chapterHeadings(text: string, startsAtLineBoundary: boolean = true): HeadingMatch[] {
  const result: HeadingMatch[] = [];
  // Skip long body lines using a single native LF search; only complete lines
  // up to the historical 80-code-unit ceiling can contain a heading.
  let start = 0;
  while (start < text.length) {
    const lf = text.indexOf('\n', start);
    const end = lf >= 0 ? lf : text.length;
    if ((start > 0 || startsAtLineBoundary) && end > start && end - start <= 80) {
      const line = text.substring(start, end);
      if (isChapterHeading(line)) {
        const heading = new HeadingMatch(); heading.offset = start; heading.title = line.trim(); result.push(heading);
      }
    }
    if (lf < 0) { break; }
    start = lf + 1;
  }
  return result;
}
// Offsets may be UTF-16 positions in a pure test or encoded byte offsets in the
// file scanner. Only actual headings create visible chapters; I/O block size is
// deliberately absent from this function.
export function txtChapterRanges(headings: HeadingMatch[], start: number, end: number, hasPreface: boolean): TxtChapterRange[] {
  if (!(end > start)) { return []; }
  const sections: TxtChapterRange[] = [];
  for (let i = 0; i < headings.length; i++) {
    const heading = headings[i];
    if (heading.offset < start || heading.offset >= end || (i > 0 && heading.offset <= headings[i - 1].offset)) { throw new Error('TXT 章节位置无效'); }
  }
  // Context survives file/chunk boundaries. End markers stay in the preceding
  // source range; no text is removed or manufactured.
  const actual: HeadingMatch[] = []; let activeVolume = '';
  for (const heading of headings) {
    if (txtVolumeClosingMarker(heading.title, activeVolume)) { continue; }
    const volume = txtVolumePrefix(heading.title);
    if (volume) { activeVolume = volume; }
    actual.push(heading);
  }
  headings = actual;
  if (!headings.length || (hasPreface && headings[0].offset > start)) {
    const preface = new TxtChapterRange(); preface.title = '正文'; preface.start = start; preface.end = headings.length ? headings[0].offset : end; sections.push(preface);
  }
  for (let i = 0; i < headings.length; i++) {
    const section = new TxtChapterRange(); section.title = headings[i].title; section.start = headings[i].offset;
    section.end = i + 1 < headings.length ? headings[i + 1].offset : end; sections.push(section);
  }
  return sections;
}
export function paragraphSlices(text: string): ParagraphSlice[] {
  const result: ParagraphSlice[] = []; let offset = 0;
  for (const line of text.split('\n')) {
    const trimmed = line.trim(); const leading = trimmed ? line.indexOf(trimmed) : 0;
    for (let index = 0; index < trimmed.length; index += 1000) { const slice = new ParagraphSlice(); slice.offset = offset + leading + index; slice.text = trimmed.substring(index, index + 1000); result.push(slice); }
    offset += line.length + 1;
  }
  return result;
}

export class TxtLineAnchor { byteOffset: number = 0; column: number = 0; line: string = ''; }
export class TxtTextAnchor { paragraph: number = 0; character: number = 0; }
export class TxtRemapSource { bytes: Uint8Array = new Uint8Array(0); text: string = ''; points: ParagraphSlice[] = []; }
// LF is one byte in UTF-8 and GB18030, one aligned code unit in UTF-16.
// Never search for a bare 0x0a inside UTF-16 source bytes.
export function txtLfWidth(encoding: string): number {
  return encoding === 'utf-16le' || encoding === 'utf-16be' ? 2 : 1;
}
export function txtFindLf(bytes: Uint8Array, from: number, length: number, encoding: string): number {
  if (txtLfWidth(encoding) === 1) {
    const found = bytes.indexOf(10, from); return found >= 0 && found < length ? found : -1;
  }
  const little = encoding === 'utf-16le';
  for (let i = from + (from % 2); i + 1 < length; i += 2) {
    if (bytes[i] === (little ? 10 : 0) && bytes[i + 1] === (little ? 0 : 10)) { return i; }
  }
  return -1;
}
export function txtLastLf(bytes: Uint8Array, encoding: string): number {
  if (txtLfWidth(encoding) === 1) { return bytes.lastIndexOf(10); }
  const little = encoding === 'utf-16le';
  for (let i = bytes.length - (bytes.length % 2) - 2; i >= 0; i -= 2) {
    if (bytes[i] === (little ? 10 : 0) && bytes[i + 1] === (little ? 0 : 10)) { return i; }
  }
  return -1;
}
export function txtBomLength(bytes: Uint8Array, encoding: string): number {
  if (encoding === 'utf-8' && bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191) { return 3; }
  if (encoding === 'utf-16le' && bytes[0] === 255 && bytes[1] === 254) { return 2; }
  if (encoding === 'utf-16be' && bytes[0] === 254 && bytes[1] === 255) { return 2; }
  return 0;
}
// Pair decoded LF with its original encoded boundary, not a re-encoded prefix.
export function txtAnchorLine(bytes: Uint8Array, text: string, paragraph: number, character: number, points: ParagraphSlice[] = paragraphSlices(text), encoding: string = 'utf-8'): TxtLineAnchor {
  const point = points[Math.min(Math.max(0, Math.floor(paragraph)), points.length - 1)];
  const offset = point ? point.offset + Math.min(point.text.length, Math.max(0, character)) : 0;
  const lineStart = offset > 0 ? text.lastIndexOf('\n', Math.floor(offset) - 1) + 1 : 0;
  let textAt = 0; let byteAt = 0;
  while (textAt < lineStart) {
    const nextText = text.indexOf('\n', textAt); const nextByte = txtFindLf(bytes, byteAt, bytes.length, encoding);
    if (nextText < 0 || nextByte < 0 || nextText >= lineStart) { throw new Error('Invalid TXT source line anchor'); }
    textAt = nextText + 1; byteAt = nextByte + txtLfWidth(encoding);
  }
  const next = text.indexOf('\n', lineStart); const out = new TxtLineAnchor();
  out.byteOffset = byteAt; out.column = offset - lineStart; out.line = text.substring(lineStart, next < 0 ? text.length : next); return out;
}
export function txtAnchorAtLine(bytes: Uint8Array, text: string, byteOffset: number, anchor: TxtLineAnchor, points: ParagraphSlice[] = paragraphSlices(text), encoding: string = 'utf-8'): TxtTextAnchor {
  if (!Number.isSafeInteger(byteOffset) || byteOffset < 0 || byteOffset >= bytes.length) { throw new Error('Invalid TXT destination line anchor'); }
  let textAt = 0; let byteAt = 0;
  while (byteAt < byteOffset) {
    const nextText = text.indexOf('\n', textAt); const nextByte = txtFindLf(bytes, byteAt, bytes.length, encoding);
    if (nextText < 0 || nextByte < 0 || nextByte + txtLfWidth(encoding) > byteOffset) { throw new Error('Invalid TXT destination line boundary'); }
    textAt = nextText + 1; byteAt = nextByte + txtLfWidth(encoding);
  }
  const end = text.indexOf('\n', textAt); const line = text.substring(textAt, end < 0 ? text.length : end);
  if (line !== anchor.line || !Number.isFinite(anchor.column) || anchor.column < 0 || anchor.column > line.length) { throw new Error('TXT source line changed during migration'); }
  const position = textAt + anchor.column; const result = new TxtTextAnchor();
  for(let index=0; index<points.length && points[index].offset<=position; index++){ result.paragraph=index; }
  const point=points[result.paragraph]; result.character=point ? Math.min(point.text.length, Math.max(0, position-point.offset)) : 0;
  return result;
}

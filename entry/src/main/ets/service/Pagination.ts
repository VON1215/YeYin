export interface BlockMeasurement {
  height: number;
  lineCount: number;
  fitHint?: number;
}
function readMeasurement(value: number | BlockMeasurement): BlockMeasurement {
  if (typeof value === 'number') { return { height: value, lineCount: value > 0 ? 1 : 0 }; }
  return { height: value.height, lineCount: Math.max(0, value.lineCount), fitHint: value.fitHint };
}
export class PageBlock {
  text: string = '';
  paragraph: number = 0;
  start: number = 0;
  end: number = 0;
  indent: boolean = true;
  heading: boolean = false;
  endsHeading: boolean = false;
  height: number = 0;
  lineCount: number = 1;
  lineHeight: number = 0;
  continues: boolean = false;
  sourceStart: number = -1;
  sourceEnd: number = -1;
  // Reserved for rich EPUB blocks.  Plain TXT/EPUB chapters leave rich=false
  // and render through the original text path unchanged.
  rich: boolean = false;
  richKind: string = '';
  richExtraIndex: number = -1;
  runs: PageTextRun[] = [];
  richColor: string = '';
  richAlign: string = '';
  richFontScale: number = 1;
  richBold: boolean = false;
  richItalic: boolean = false;
  richUnderline: boolean = false;
  richStrike: boolean = false;
  richIndentEm: number = -1;
  richInsetLeft: number = 0;
  richQuote: boolean = false;
  richHeadingLevel: number = 0;
  imageSrc: string = '';
  imageAlt: string = '';
  imageWidth: number = 0;
  imageHeight: number = 0;
  ruleStyle: string = '';
  ruleColor: string = '';
}
export class PageTextRun {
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
export class ReadingPage {
  blocks: PageBlock[] = [];
  height: number = 0;
}
export function bottomAlignmentGap(page: ReadingPage, available: number, enabled: boolean, headingDecoration: number = 0): number {
  if (!enabled || !page.blocks.length || available <= page.height) { return 0; }
  let rows = 0;
  for (const block of page.blocks) { rows += Math.max(1, block.lineCount); }
  if (rows <= 1) { return 0; }
  const last = page.blocks[page.blocks.length - 1];
  const lastRowHeight = last.lineHeight > 0 ? last.lineHeight : Math.max(1, last.height / Math.max(1, last.lineCount));
  const lastRowBottom = page.height - (last.endsHeading ? headingDecoration : 0);
  // A short chapter-ending page should stay at the top instead of opening a huge gap between its last lines.
  // Reserve one ordinary line after the last row before deciding that a whole additional line could fit.
  if (available - lastRowBottom - lastRowHeight >= lastRowHeight) { return 0; }
  return (available - page.height) / (rows - 1);
}
export async function paginate(paragraphs: string[], available: number, spacing: number,
  measure: (text: string, indent: boolean, heading: boolean, room?: number) => number | BlockMeasurement, yieldWork?: () => Promise<void>, headingParagraph: number = -1, headingDecoration: number = 0, publishPage?: (page: ReadingPage, index: number) => Promise<void>): Promise<ReadingPage[]> {
  if (available <= 0) { throw new Error('阅读区域高度不足'); }
  const pages: ReadingPage[] = [];
  let page = new ReadingPage(); let operations = 0; let lastYield = Date.now();
  for (let paragraph = 0; paragraph < paragraphs.length; paragraph++) {
    const text = paragraphs[paragraph]; const heading = paragraph === headingParagraph; let start = 0;
    // Same domain as the original native line-range hint fast path. Determine
    // it once per paragraph rather than repeatedly scanning a huge text.
    const simpleHintText = /^[\u0009\u0020-\u007E\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uFF00-\uFFEF]*$/.test(text);
    // Search by Unicode code point boundaries so a page cannot split a surrogate pair.
    const boundaries: number[] = [0]; let offset = 0;
    for (const character of text) { offset += character.length; boundaries.push(offset); }
    while (start < boundaries.length - 1) {
      const gap = page.blocks.length ? spacing : 0;
      const room = available - page.height - gap;
      let low = start; let high = boundaries.length - 1;
      // For ordinary paragraphs the former full-remainder probe is cheap. On
      // an unusually long simple paragraph, that probe would shape almost
      // the whole book synchronously for every page. A measured non-fitting
      // prefix is already an upper bound in the *existing* prefix-fit search.
      // Only admit that bound when the native simple-string line hint is
      // present and valid; all complex shaping / heading / non-hint paths
      // keep the original full measure. The subsequent candidate and next
      // code point are still independently measured below.
      let fitted: BlockMeasurement;
      const indent = start === 0 && !heading;
      if (simpleHintText && !heading && high - start > 4096) {
        const remaining = high - start;
        let probePoints = 2048;
        let probeEnd = start + probePoints;
        fitted = readMeasurement(measure(text.substring(boundaries[start], boundaries[probeEnd]), indent, heading, room));
        while (probeEnd < high && fitted.height <= room) {
          probePoints = Math.min(remaining, probePoints * 2);
          probeEnd = start + probePoints;
          fitted = readMeasurement(measure(text.substring(boundaries[start], boundaries[probeEnd]), indent, heading, room));
        }
        if (probeEnd < high) {
          const probeHint = fitted.fitHint;
          // Keep one extra complete line as a conservative guard against the
          // clipped paragraph's final word / punctuation affecting its last
          // line. If the hint is too close to the clip, use the full path.
          const fittingLineEstimate = fitted.height > 0 ? Math.floor(Math.max(0, room) * fitted.lineCount / fitted.height) : fitted.lineCount;
          if (fitted.height > room && fitted.lineCount - fittingLineEstimate >= 2 &&
              typeof probeHint === 'number' && Number.isSafeInteger(probeHint) &&
              probeHint >= 0 && probeHint < boundaries[probeEnd] - boundaries[start]) {
            high = probeEnd;
          } else {
            fitted = readMeasurement(measure(text.substring(boundaries[start]), indent, heading, room));
          }
        }
      } else {
        fitted = readMeasurement(measure(text.substring(boundaries[start]), indent, heading, room));
      }
      let fittedHeight = fitted.height + (heading ? headingDecoration : 0);
      if (fittedHeight <= room) { low = high; }
      else {
        const hint = fitted.fitHint;
        high--; fitted = { height: 0, lineCount: 0 }; fittedHeight = 0;
        // Native ranges are candidates, not page borders. As in the original
        // binary fit search, a measured fitting prefix is a lower bound; a
        // measured rejected prefix is an upper bound. Reuse that probe directly.
        // Complex shaping (combining marks, bidi, surrogate pairs etc.) retains
        // the original search order; native range hints cannot change it.
        if (typeof hint === 'number' && Number.isSafeInteger(hint) && hint >= 0 &&
            simpleHintText) {
          const offset = boundaries[start] + hint;
          let left = start; let right = high;
          while (left < right) {
            const middle = Math.floor((left + right) / 2);
            if (boundaries[middle] < offset) { left = middle + 1; } else { right = middle; }
          }
          if (boundaries[left] === offset && high > start) {
            const candidate = Math.max(start + 1, left);
            const prefix = readMeasurement(measure(text.substring(boundaries[start], boundaries[candidate]), start === 0 && !heading, heading));
            if (prefix.height <= room) {
              low = candidate; fitted = prefix; fittedHeight = prefix.height;
              // Native line ends often are exact. Probe the next code point
              // once, and retain whichever bound it proves (never discard work).
              if (candidate < high) {
                const next = readMeasurement(measure(text.substring(boundaries[start], boundaries[candidate + 1]), start === 0 && !heading, heading));
                if (next.height <= room) { low = candidate + 1; fitted = next; fittedHeight = next.height; }
                else { high = candidate; }
              }
            } else { high = candidate - 1; }
          }
        }
      }
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        const raw = readMeasurement(measure(text.substring(boundaries[start], boundaries[middle]), start === 0 && !heading, heading));
        const measured = raw.height + (heading && middle === boundaries.length - 1 ? headingDecoration : 0);
        if (measured <= room) { low = middle; fitted = raw; fittedHeight = measured; }
        else { high = middle - 1; }
      }
      if (low === start) {
        if (!page.blocks.length) { throw new Error('字号或行距超出阅读区域'); }
        pages.push(page); if (publishPage) { await publishPage(page, pages.length - 1); } page = new ReadingPage(); continue;
      }
      // Do not strand closing punctuation at the start of the next page or an opening mark at this page's end.
      let safe = low;
      if (low < boundaries.length - 1) {
        while (safe > start + 1) {
          const nextClosing = /^[，。！？；：、,.!?;:%）)》〉」』】〕〗〙〛’”"…]/.test(text.substring(boundaries[safe], boundaries[safe + 1]));
          const lastOpening = /[（(《〈「『【〔〖〘〚‘“]$/.test(text.substring(boundaries[safe - 1], boundaries[safe]));
          if (!nextClosing && !lastOpening) { break; } safe--;
        }
        if (safe !== low) {
          low = safe;
          fitted = readMeasurement(measure(text.substring(boundaries[start], boundaries[low]), start === 0 && !heading, heading));
          fittedHeight = fitted.height;
        }
      }
      const block = new PageBlock();
      block.paragraph = paragraph; block.start = boundaries[start]; block.end = boundaries[low];
      block.text = text.substring(block.start, block.end); block.indent = start === 0 && !heading; block.heading = heading; block.endsHeading = heading && low === boundaries.length - 1;
      block.lineCount = fitted.lineCount; block.lineHeight = fitted.lineCount > 0 ? fitted.height / fitted.lineCount : 0;
      block.height = fittedHeight - (block.endsHeading ? headingDecoration : 0);
      block.continues = !heading && low < boundaries.length - 1;
      page.height += gap + fittedHeight; page.blocks.push(block); start = low;
      if (start < boundaries.length - 1) { pages.push(page); if (publishPage) { await publishPage(page, pages.length - 1); } page = new ReadingPage(); }
      if (++operations >= 32 || Date.now() - lastYield >= 4) {
        if (yieldWork) { await yieldWork(); }
        else { await new Promise<void>((done) => setTimeout(done, 0)); }
        operations = 0; lastYield = Date.now();
      }
    }
  }
  if (page.blocks.length) { pages.push(page); if (publishPage) { await publishPage(page, pages.length - 1); } }
  return pages;
}
export function chapterHeading(paragraphs: string[], title: string): number {
  const normalize = (text: string): string => text.replace(/[\s\uFEFF]/g, '');
  return paragraphs.length && normalize(title) && normalize(paragraphs[0]) === normalize(title) ? 0 : -1;
}
/** True only if the actual rendered page covers the requested source anchor.
 * Keep an imported/resume coordinate instead of rewriting it to the page head.
 * Visual extras retain their zero-length structural anchor. */
export function sourceAnchorOnPage(page: ReadingPage, paragraph: number, character: number): boolean {
  if (!Number.isSafeInteger(paragraph) || paragraph < 0 || !Number.isFinite(character) || character < 0) { return false; }
  return page.blocks.some((block: PageBlock): boolean => {
    if (block.paragraph !== paragraph) { return false; }
    const start = block.sourceStart >= 0 ? block.sourceStart : block.start;
    const end = block.sourceEnd >= 0 ? block.sourceEnd : block.end;
    const visualOnly = block.rich && block.richKind !== 'text';
    return start <= character && (character < end || (visualOnly && start === end && character === start));
  });
}
export function pageAt(pages: ReadingPage[], paragraph: number, character: number, preferText: boolean = false): number {
  for (let i = 0; i < pages.length; i++) {
    if (pages[i].blocks.some((block: PageBlock): boolean => {
      const visualOnly = block.rich && block.richKind !== 'text';
      if (preferText && visualOnly) { return false; }
      if (block.paragraph > paragraph) { return true; }
      if (block.paragraph !== paragraph) { return false; }
      const start = block.sourceStart >= 0 ? block.sourceStart : block.start;
      const end = block.sourceEnd >= 0 ? block.sourceEnd : block.end;
      // An illustration or rule has a real chapter/paragraph position but no
      // source text length. It can be resumed at its zero-length anchor.
      return end > character || (visualOnly && start === end && character === start);
    })) { return i; }
  }
  return Math.max(0, pages.length - 1);
}
export interface GlobalPageTarget { chapter: number; page: number; }
// Global page numbers are one-based; chapter and local page are zero-based.
// Never infer a page target from partial chapter counts.
export function globalPageTarget(counts: number[], wholePage: number): GlobalPageTarget | null {
  if (!Number.isSafeInteger(wholePage) || wholePage < 1 || !counts.length) { return null; }
  let total = 0;
  for (const count of counts) {
    if (!Number.isSafeInteger(count) || count <= 0) { return null; }
    total += count; if (!Number.isSafeInteger(total)) { return null; }
  }
  if (wholePage > total) { return null; }
  let remaining = wholePage - 1;
  for (let chapter = 0; chapter < counts.length; chapter++) {
    if (remaining < counts[chapter]) { return { chapter: chapter, page: remaining }; }
    remaining -= counts[chapter];
  }
  return null;
}
export function restorePageCounts(raw: string, chapterCount: number): number[] {
  try {
    const saved = JSON.parse(raw) as number[];
    if (Array.isArray(saved) && saved.length === chapterCount && saved.every((count: number) => Number.isSafeInteger(count) && count >= 0 && count <= 2147483647) && Number.isSafeInteger(saved.reduce((sum: number, count: number) => sum + count, 0))) { return saved; }
  } catch (_) {}
  const empty: number[] = []; for (let i = 0; i < chapterCount; i++) { empty.push(0); } return empty;
}


// TXT-only disposable geometry cache. No book text, title, URI or anchors
// are written: the caller loads/transforms the source again before restoring.
export const TXT_PAGE_CACHE_MAX_BYTES: number = 2 * 1024 * 1024;
const TXT_PAGE_CACHE_MAX_CHARS: number = 2000000;
const TXT_PAGE_CACHE_MAX_BLOCKS: number = 30000;
const TXT_PAGE_CACHE_MAX_PAGES: number = 10000;
const TXT_PAGE_CACHE_REV: number = 1;
class TxtPageCacheRecord {
  revision: number = TXT_PAGE_CACHE_REV;
  key: string = '';
  content: string = '';
  checksum: string = '';
  pages: number[][][] = [];
}
function cacheHash(value: string, seed: number): number {
  let hash = seed;
  for (let i = 0; i < value.length; i++) { hash = Math.imul(hash ^ value.charCodeAt(i), 16777619); }
  return hash;
}
function txtContentSignature(paragraphs: string[]): string {
  if (paragraphs.length > TXT_PAGE_CACHE_MAX_BLOCKS) { return ''; }
  let chars = 0; let first = 2166136261; let second = 0x7f4a7c15;
  for (const p of paragraphs) {
    chars += p.length; if (chars > TXT_PAGE_CACHE_MAX_CHARS) { return ''; }
    first = cacheHash(p, first ^ p.length); second = cacheHash(p, second ^ (p.length * 31 + chars));
  }
  return paragraphs.length + ':' + chars + ':' + (first >>> 0).toString(16) + ':' + (second >>> 0).toString(16);
}
function geometryChecksum(pages: number[][][]): string {
  const raw = JSON.stringify(pages);
  return (cacheHash(raw, 2166136261) >>> 0).toString(16) + ':' + raw.length;
}
function validCacheBoundary(value: string, offset: number): boolean {
  if (offset <= 0 || offset >= value.length) { return true; }
  const before = value.charCodeAt(offset - 1); const after = value.charCodeAt(offset);
  return !(before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff);
}
export function encodeTxtPageGeometry(key: string, paragraphs: string[], pages: ReadingPage[],
  available: number, spacing: number, heading: number, decoration: number): string {
  if (!key || key.length > 1024 || !pages.length || pages.length > TXT_PAGE_CACHE_MAX_PAGES) { return ''; }
  const signature = txtContentSignature(paragraphs); if (!signature) { return ''; }
  const record = new TxtPageCacheRecord(); record.key = key; record.content = signature;
  let count = 0;
  for (const page of pages) {
    const rows: number[][] = [[page.height]];
    for (const b of page.blocks) {
      if (b.rich || ++count > TXT_PAGE_CACHE_MAX_BLOCKS) { return ''; }
      rows.push([b.paragraph, b.start, b.end, b.height, b.lineCount, b.lineHeight,
        (b.indent ? 1 : 0) | (b.heading ? 2 : 0) | (b.endsHeading ? 4 : 0) | (b.continues ? 8 : 0)]);
    }
    record.pages.push(rows);
  }
  record.checksum = geometryChecksum(record.pages);
  const raw = JSON.stringify(record);
  // The same restore path validates all geometry before writing.
  if (raw.length > TXT_PAGE_CACHE_MAX_BYTES || !validTxtPageGeometry(record, paragraphs, available, spacing, heading, decoration, false)) { return ''; }
  return raw;
}
/** Validate complete coverage, code-point and page boundaries before using any cached layout. */
function validTxtPageGeometry(record: TxtPageCacheRecord, paragraphs: string[], available: number,
  spacing: number, heading: number, decoration: number, materialize: boolean): ReadingPage[] | null {
  if (!Array.isArray(record.pages) || !record.pages.length || record.pages.length > TXT_PAGE_CACHE_MAX_PAGES ||
    !Number.isFinite(available) || available <= 0 || !Number.isFinite(spacing) || spacing < 0 ||
    !Number.isFinite(decoration) || decoration < 0) { return null; }
  const output: ReadingPage[] = []; let count = 0; let p = 0; let at = 0;
  while (p < paragraphs.length && !paragraphs[p].length) { p++; }
  for (const rows of record.pages) {
    if (!Array.isArray(rows) || rows.length < 2 || !Array.isArray(rows[0]) || rows[0].length !== 1 ||
      !Number.isFinite(rows[0][0]) || rows[0][0] <= 0 || rows[0][0] > available + 0.1) { return null; }
    const page = new ReadingPage(); const height = rows[0][0]; let sum = 0;
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i]; if (!Array.isArray(row) || row.length !== 7 || ++count > TXT_PAGE_CACHE_MAX_BLOCKS || p >= paragraphs.length) { return null; }
      const para = row[0]; const start = row[1]; const end = row[2]; const blockHeight = row[3]; const lines = row[4]; const lineHeight = row[5]; const flags = row[6];
      const paragraph = paragraphs[p];
      if (para !== p || start !== at || !Number.isSafeInteger(end) || end <= at || end > paragraph.length ||
        !validCacheBoundary(paragraph, start) || !validCacheBoundary(paragraph, end) || !Number.isSafeInteger(lines) || lines < 1 || lines > end - start ||
        !Number.isFinite(blockHeight) || blockHeight <= 0 || !Number.isFinite(lineHeight) || lineHeight <= 0 ||
        Math.abs(blockHeight - lineHeight * lines) > 0.1) { return null; }
      const title = p === heading; const indent = start === 0 && !title; const endsHeading = title && end === paragraph.length; const continues = !title && end < paragraph.length;
      if (flags !== ((indent ? 1 : 0) | (title ? 2 : 0) | (endsHeading ? 4 : 0) | (continues ? 8 : 0))) { return null; }
      if (end < paragraph.length && i !== rows.length - 1) { return null; }
      sum += (i > 1 ? spacing : 0) + blockHeight + (endsHeading ? decoration : 0);
      if (materialize) {
        const b = new PageBlock(); b.paragraph = para; b.start = start; b.end = end; b.text = paragraph.substring(start, end);
        b.height = blockHeight; b.lineCount = lines; b.lineHeight = lineHeight;
        b.indent = indent; b.heading = title; b.endsHeading = endsHeading; b.continues = continues; page.blocks.push(b);
      }
      at = end;
      if (at === paragraph.length) { p++; at = 0; while (p < paragraphs.length && !paragraphs[p].length) { p++; } }
    }
    if (Math.abs(sum - height) > 0.1) { return null; }
    if (materialize) { page.height = height; output.push(page); }
  }
  return p === paragraphs.length && at === 0 ? output : null;
}
export function restoreTxtPageGeometry(raw: string, key: string, paragraphs: string[],
  available: number, spacing: number, heading: number, decoration: number): ReadingPage[] | null {
  if (!raw || raw.length > TXT_PAGE_CACHE_MAX_BYTES || !key || key.length > 1024) { return null; }
  const signature = txtContentSignature(paragraphs); if (!signature) { return null; }
  try {
    const record = JSON.parse(raw) as TxtPageCacheRecord;
    if (record.revision !== TXT_PAGE_CACHE_REV || record.key !== key || record.content !== signature ||
      !Array.isArray(record.pages) || record.pages.length > TXT_PAGE_CACHE_MAX_PAGES ||
      record.checksum !== geometryChecksum(record.pages)) { return null; }
    return validTxtPageGeometry(record, paragraphs, available, spacing, heading, decoration, true);
  } catch (_) { return null; }
}

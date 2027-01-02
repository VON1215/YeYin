export const BOOKMARK_PREVIEW_LIMIT = 100;
/** Local-only preference: affect future bookmark quotes, never stored anchors. */
export const BOOKMARK_PAGE_SENTENCE_KEY = 'bookmarkPageSentenceStart';

/** The first visible text may begin midway through a sentence on an earlier
 * page. Use the actual paginated paragraph and its display offset, not the
 * saved reading anchor (which can be elsewhere on that page). */
export function bookmarkPageSentencePreview(paragraphs: string[], paragraph: number, offset: number, fallback: string): string {
  if (!Number.isInteger(paragraph) || paragraph < 0 || paragraph >= paragraphs.length ||
    !Number.isInteger(offset) || offset < 0 || offset >= paragraphs[paragraph].length) { return fallback; }
  const text = paragraphs[paragraph];
  let visible = offset;
  while (visible < text.length && /\s/.test(text[visible])) { visible++; }
  if (visible === text.length) { return fallback; }
  let start = 0;
  // A paragraph is the natural lower bound; walk back across physical pages
  // without loading previous page geometry or truncating long sentences.
  for (let i = visible - 1; i >= 0; i--) {
    const ch = text[i];
    if (!/[。！？!?…]/.test(ch) && !(ch === '.' && /\s/.test(text[i + 1] || ''))) { continue; }
    let next = i + 1;
    while (next <= visible && /[\s。！？!?…\u201d\u2019」』）】》]/.test(text[next])) { next++; }
    if (next <= visible) { start = next; break; }
    // A page may start on punctuation closing the same sentence. Skip its
    // entire closing run before looking for the prior sentence boundary.
    while (i > 0 && /[\s。！？!?…\u201d\u2019」』）】》]/.test(text[i - 1])) { i--; }
  }
  while (start < text.length && /\s/.test(text[start])) { start++; }
  return clippedSource(paragraphs, paragraph, start) || fallback;
}


export class BookmarkPreviewRequest {
  id: string = '';
  chapter: number = 0;
  paragraph: number = 0;
  character: number = 0;
  quote: string = '';
}
export class BookmarkPreviewResult {
  id: string = '';
  quote: string = '';
}
export function bookmarkNeedsContext(request: BookmarkPreviewRequest): boolean {
  return !!request.id && typeof request.quote === 'string' && request.quote.trim().length > 0 &&
    request.quote.length <= 200 && Number.isInteger(request.paragraph) &&
    request.paragraph >= 0 && Number.isInteger(request.character) && request.character >= 0;
}
function clippedSource(paragraphs: string[], paragraph: number, start: number, limit: number = BOOKMARK_PREVIEW_LIMIT,
  formatted: boolean = true, preserveContent: boolean = false): string {
  let result = ''; let used = 0;
  // Keep paragraph breaks, not screen-width wrapping. Bound both text and
  // paragraph visits so even old full-length rows remain cheap and safe.
  for (let i = paragraph; i < paragraphs.length && i < paragraph + limit && used < limit; i++) {
    const value = paragraphs[i];
    const separator = formatted && i > paragraph && result.length > 0 ? '\n' : '';
    const available = limit - used - (preserveContent ? 0 : separator.length);
    if (available <= 0) { break; }
    const offset = i === paragraph ? start : 0;
    const part = value.substring(offset, offset + available);
    result += separator + part;
    used += part.length + (preserveContent ? 0 : separator.length);
  }
  return /[\ud800-\udbff]$/.test(result) ? result.substring(0, result.length - 1) : result;
}
/** Existing quotes may have concatenated paragraphs. Match the exact legacy
 * projection before restoring separators, and preserve every saved character
 * even for a full 100/200-character bookmark. Never guess from text alone. */
function verifiedFormattedPreview(paragraphs: string[], paragraph: number, start: number, original: string): string | undefined {
  const limit = Math.max(BOOKMARK_PREVIEW_LIMIT, original.length);
  const formatted = clippedSource(paragraphs,paragraph,start,limit);
  if (formatted.startsWith(original)) { return formatted; }
  const flat = clippedSource(paragraphs,paragraph,start,limit,false);
  const content = original.replace(/\r?\n/g,'');
  if (!flat.replace(/\r?\n/g,'').startsWith(content)) { return undefined; }
  // If new separators use the entire preview budget, reconstruct at least the
  // original verified content (bounded by the existing 200-character limit).
  if (original.length >= BOOKMARK_PREVIEW_LIMIT ||
    formatted.replace(/\r?\n/g,'').length < content.length) {
    const recovered = clippedSource(paragraphs,paragraph,start,content.length,true,true);
    if (recovered.replace(/\r?\n/g,'').startsWith(content)) { return recovered; }
    // Embedded line breaks may also be a part of an existing paragraph.
    const extended = clippedSource(paragraphs,paragraph,start,limit,true,true);
    return extended.replace(/\r?\n/g,'').startsWith(content) ? extended : original;
  }
  return formatted;
}
/** Preserve the saved quote unless an exact source candidate is witnessed at
 * its anchor, or the known Duokan sentence-start projection containing it.
 * Never search unrelated chapters/occurrences or alter the anchor. */
export function bookmarkDisplayPreview(paragraphs: string[], request: BookmarkPreviewRequest): string {
  const original = request.quote;
  if (!bookmarkNeedsContext(request) || request.paragraph >= paragraphs.length) { return original; }
  const para = paragraphs[request.paragraph];
  if (request.character > para.length) { return original; }
  const at = request.character;
  const candidates: string[] = [];
  const direct = verifiedFormattedPreview(paragraphs, request.paragraph, at, original);
  if (direct !== undefined) { candidates.push(direct); }
  // Mirror the existing Duokan sentence-start calculation without altering its
  // persisted quote. Only a candidate spanning the anchor is admissible.
  const left = Math.max(0, at - Math.max(BOOKMARK_PREVIEW_LIMIT, original.length));
  let start = 0;
  for (let i = left; i < at; i++) {
    if (/[。！？!?]/.test(para[i]) || (para[i] === '.' && /\s/.test(para[i + 1] || ''))) {
      let next = i + 1;
      while (next < at && /[\s。！？!?\u201d\u2019」』）】》]/.test(para[next])) { next++; }
      start = next;
    }
  }
  if (left === 0 || start >= left) {
    while (start < at && /\s/.test(para[start])) { start++; }
    if (start < at && start + original.length > at) {
      const sentence = verifiedFormattedPreview(paragraphs, request.paragraph, start, original);
      if (sentence !== undefined) { candidates.push(sentence); }
    }
  }
  if (candidates.length !== 1) { return original; }
  return candidates[0];
}
/** Display formatting belongs to the visible preview, never the stored quote,
 * source anchor, migration matcher or sync journal. Empty lines do not spend
 * a line of the native four-line Text layout; each real paragraph is indented. */
export function formatBookmarkPreviewText(quote: string, forceFirstIndent: boolean = true, firstAtParagraphStart: boolean = false): string {
  const paragraphs: string[] = [];
  for (const row of quote.split(/\r\n|[\n\r\u2028\u2029]/)) {
    const text = row.trim();
    if (text.length > 0) { const indent = paragraphs.length > 0 || forceFirstIndent || firstAtParagraphStart || /^[\t \u3000]/.test(row); paragraphs.push((indent ? '\u3000\u3000' : '') + text); }
  }
  return paragraphs.join('\n');
}
export function bookmarkPreviewKey(id: string, fingerprint: string, parserVersion: number, request: BookmarkPreviewRequest): string {
  return JSON.stringify([id, fingerprint, parserVersion, request.id, request.chapter, request.paragraph, request.character, request.quote]);
}
export function rememberBookmarkPreview(cache: Map<string,string>, key: string, quote: string): Map<string,string> {
  const next = new Map<string,string>(cache);
  next.delete(key); next.set(key, quote);
  while (next.size > 128) {
    const first = next.keys().next();
    if (first.done) { break; }
    next.delete(first.value);
  }
  return next;
}

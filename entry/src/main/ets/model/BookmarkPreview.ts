export const BOOKMARK_PREVIEW_LIMIT = 100;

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
    request.quote.length < BOOKMARK_PREVIEW_LIMIT && Number.isInteger(request.paragraph) &&
    request.paragraph >= 0 && Number.isInteger(request.character) && request.character >= 0;
}
function clippedSource(paragraphs: string[], paragraph: number, start: number): string {
  let result = '';
  // Same contiguous paragraph projection used by locally created bookmarks.
  // Bound the returned text and the number of following paragraphs inspected.
  for (let i = paragraph; i < paragraphs.length && i < paragraph + BOOKMARK_PREVIEW_LIMIT && result.length < BOOKMARK_PREVIEW_LIMIT; i++) {
    const value = paragraphs[i];
    result += value.substring(i === paragraph ? start : 0, (i === paragraph ? start : 0) + BOOKMARK_PREVIEW_LIMIT - result.length);
  }
  return /[\ud800-\udbff]$/.test(result) ? result.substring(0, result.length - 1) : result;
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
  const direct = clippedSource(paragraphs, request.paragraph, at);
  if (direct.startsWith(original)) { candidates.push(direct); }
  // Mirror the existing Duokan sentence-start calculation without altering its
  // persisted quote. Only a candidate spanning the anchor is admissible.
  const left = Math.max(0, at - BOOKMARK_PREVIEW_LIMIT);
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
      const sentence = clippedSource(paragraphs, request.paragraph, start);
      if (sentence.startsWith(original)) { candidates.push(sentence); }
    }
  }
  if (candidates.length !== 1 || candidates[0].length <= original.length) { return original; }
  return candidates[0];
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

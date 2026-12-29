export class SearchHit {
  isChapterTitle: boolean = false;
  chapter: number = 0;
  paragraph: number = 0;
  character: number = 0;
  length: number = 0;
  before: string = '';
  match: string = '';
  after: string = '';
}
// ASCII folding preserves source offsets; full Unicode lowercasing can change string length.
function fold(text: string): string { return text.replace(/[A-Z]/g, (letter: string) => letter.toLowerCase()); }
export function searchParagraphs(paragraphs: string[], chapter: number, query: string, limit: number, shouldCancel: () => boolean = (): boolean => false): SearchHit[] {
  const keyword = fold(query.trim()); const hits: SearchHit[] = [];
  if (!keyword || limit <= 0) { return hits; }
  const asciiInsensitive = /[a-z]/i.test(keyword);
  for (let paragraph = 0; paragraph < paragraphs.length && hits.length < limit; paragraph++) {
    if (shouldCancel()) { return hits; }
    const text = paragraphs[paragraph]; const searchable = asciiInsensitive ? fold(text) : text; let offset = 0;
    while (hits.length < limit) {
      if (shouldCancel()) { return hits; }
      const start = searchable.indexOf(keyword, offset); if (start < 0) { break; }
      const hit = new SearchHit(); hit.chapter = chapter; hit.paragraph = paragraph; hit.character = start; hit.length = keyword.length;
      let left = Math.max(0, start - 26); let right = Math.min(text.length, start + keyword.length + 48);
      if (left > 0 && /[\uDC00-\uDFFF]/.test(text.charAt(left))) { left--; }
      if (right < text.length && /[\uDC00-\uDFFF]/.test(text.charAt(right))) { right++; }
      hit.before = (left ? '…' : '') + text.substring(left, start); hit.match = text.substring(start, start + keyword.length);
      hit.after = text.substring(start + keyword.length, right) + (right < text.length ? '…' : ''); hits.push(hit); offset = start + keyword.length;
    }
  }
  return hits;
}

/** A title can exist only in metadata (EPUB); navigate to chapter start. Limit
 * these independently so many similarly named chapters cannot starve text hits. */
export function searchChapterTitles(titles: string[], query: string, limit: number): SearchHit[] {
  const keyword = fold(query.trim()); const hits: SearchHit[] = [];
  if (!keyword || limit <= 0) { return hits; }
  for (let chapter = 0; chapter < titles.length && hits.length < limit; chapter++) {
    const title = titles[chapter];
    const start = fold(title).indexOf(keyword);
    if (start < 0) { continue; }
    const hit = new SearchHit();
    hit.isChapterTitle = true; hit.chapter = chapter; hit.length = keyword.length;
    hit.before = title.substring(0, start); hit.match = title.substring(start, start + keyword.length);
    hit.after = title.substring(start + keyword.length); hits.push(hit);
  }
  return hits;
}

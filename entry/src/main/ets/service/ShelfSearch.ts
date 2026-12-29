/** Search metadata rather than concatenating unrelated fields. Normalize common
 * book-title punctuation, whitespace and fullwidth forms without changing display. */
function searchText(value: string): string {
  return (value || '').normalize('NFKC').trim().toLowerCase();
}
function compactSearchText(value: string): string {
  return value.replace(/[\s\p{P}]/gu, '');
}
export function shelfSearchMatches(title: string, author: string, filename: string, query: string): boolean {
  const needle = searchText(query);
  if (!needle) { return true; }
  const compactNeedle = compactSearchText(needle);
  for (const field of [title, author, filename]) {
    const text = searchText(field);
    if (text.includes(needle) || (compactNeedle.length > 0 && compactSearchText(text).includes(compactNeedle))) { return true; }
  }
  return false;
}

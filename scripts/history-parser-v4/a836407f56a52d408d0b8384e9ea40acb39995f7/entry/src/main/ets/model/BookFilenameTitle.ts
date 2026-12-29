export const BOOK_TITLE_FILENAME: string = 'filename';
export const BOOK_TITLE_METADATA: string = 'metadata';
export const BOOK_TITLE_PRESERVED: string = 'preserved';
export const BOOK_TITLE_MANUAL: string = 'manual';
export class BookTitleChoice { title: string = ''; source: string = ''; }

export function bookTitleFromName(name: string): string { const title=name.replace(/\.(txt|epub)$/i,'');return title||name; }
export function filenameFromUriFallback(uri: string): string {
  const normalized=uri.replace(/\\/g,'/');
  const isUri=/^[a-z][a-z0-9+.-]*:\/\//i.test(normalized);
  const clean=isUri?normalized.replace(/[?#][\s\S]*$/,''):normalized;
  const last=clean.substring(clean.lastIndexOf('/')+1);
  if (!isUri) { return last; }
  try { return decodeURIComponent(last); } catch (_) { return last; }
}
function editionSuffix(raw: string): boolean {
  const s=raw.trim().replace(/^[\[【（(]\s*|\s*[\]】）)]$/g,'').trim();
  return /^(?:(?:经|經)典(?:成人|文学|文學|言情|武侠|武俠|科幻)(?:书籍|書籍|小说|小說|作品)|完整版|完整本|精校版|珍藏版|电子书|電子書|(?:已)?完[结結]|全本|修[订訂]版|校[订訂]版|典藏版|EPUB|TXT)$/i.test(s);
}
/** Keep the literal work title unless a clear pair of book-title marks is
 * followed only by known publication/category or explicit byline metadata.
 * A colon/subtitle, unknown words, multi-book volumes and ambiguous hyphens
 * remain intact. */
export function cleanWorkTitle(raw: string): string {
  const value=raw.trim(); if (!value) { return ''; }
  const wrapped=/^《([^》\r\n]{1,512})》\s*([\s\S]*)$/.exec(value);
  if (wrapped) {
    const title=wrapped[1].trim(),suffix=wrapped[2].trim().replace(/^[-—_｜|：:\s]+/,'');
    if (title && (!suffix || editionSuffix(suffix) || /^(?:作\s*者|著\s*者|原\s*著|author)\s*[:：]\s*[^\r\n]{1,80}$/i.test(suffix))) { return title; }
    return value;
  }
  // Explicit byline only, preceded by a real separator. Never guess a title
  // such as "X - Y" or trim a legitimate subtitle.
  const byline=/^(.{1,512}?)(?:\s+|\s*[-—_｜|]\s*|\s*[（(\[【]\s*)(?:作\s*者|著\s*者|原\s*著|author)\s*[:：]\s*[^\r\n]{1,80}$/i.exec(value);
  if (byline && byline[1].trim()) { return byline[1].trim(); }
  const version=/^(.{1,512}?)\s*([\[【（(][^\r\n\]】）)]{1,20}[\]】）)])$/.exec(value);
  if (version && editionSuffix(version[2]) && version[1].trim()) { return version[1].trim(); }
  return value;
}
export function selectWorkTitle(metadata: string, fileName: string): BookTitleChoice {
  const result=new BookTitleChoice();
  const extracted=cleanWorkTitle(metadata);
  result.title=extracted||cleanWorkTitle(bookTitleFromName(fileName))||bookTitleFromName(fileName);
  result.source=extracted?BOOK_TITLE_METADATA:BOOK_TITLE_FILENAME;return result;
}
/** At most the opening twenty lines, and explicit metadata label only. No
 * guessing from ordinary prose, chapter heading or an unlabeled first line. */
export function explicitTxtWorkTitle(preview: string): string {
  for (const line of preview.substring(0,4096).split(/\r?\n/).slice(0,20)) {
    if (/^\s*第.{1,20}[章节節回卷]/.test(line)) { break; }
    const m=/^\s*(?:书名|書名|作品名称|作品名稱|作品名|小说名|小說名)\s*[:：]\s*(.{1,160})\s*$/.exec(line);
    if (m) { return cleanWorkTitle(m[1]); }
  }
  return '';
}
export function legacyTitleChoice(current: string,source: string,fileName: string,format: string,originalEpubTitle?: string): BookTitleChoice {
  const result=new BookTitleChoice();result.title=current;result.source=source||'';
  if (source===BOOK_TITLE_MANUAL || source===BOOK_TITLE_PRESERVED || !current) { return result; }
  const clean=cleanWorkTitle(current);
  if (clean===current || !clean) { return result; }
  // A manual/synced legacy name is not proved generated unless it matches
  // the original OPF title or exact historical filename-derived title.
  if ((format==='epub' && originalEpubTitle!==undefined && current===originalEpubTitle) ||
      (format==='txt' && current===bookTitleFromName(fileName))) {
    result.title=clean;result.source=format==='epub'?BOOK_TITLE_METADATA:BOOK_TITLE_FILENAME;
  } else if (format==='epub' && originalEpubTitle!==undefined) { result.source=BOOK_TITLE_PRESERVED;
  }
  return result;
}

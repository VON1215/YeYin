export const BOOK_TITLE_FILENAME: string = 'filename';
export const BOOK_TITLE_METADATA: string = 'metadata';
export const BOOK_TITLE_PRESERVED: string = 'preserved';
export const BOOK_TITLE_MANUAL: string = 'manual';
export class BookTitleChoice { title: string = ''; source: string = ''; }

export function bookTitleFromName(name: string): string { const title=name.replace(/\.(txt|epub|pdf|cbz|zip|mobi|azw3)$/i,'');return title||name; }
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
    const m=/^\s*(?:(?:[\uD83C-\uD83E][\uDC00-\uDFFF]|[\u2600-\u27BF]|[\uFE0E\uFE0F])\s*){0,6}(?:书名|書名|作品名称|作品名稱|作品名|小说名|小說名)\s*[:：]\s*(.{1,160})\s*$/.exec(line);
    if (m) {
      // Explicit title plus explicit delimited author metadata. Do not infer
      // unmarked names, strip genuine subtitles or alter existing provenance.
      const combined = /^(.{1,160}?)(?:[;；|｜]|\s[-–—]\s)\s*(?:作\s*者|著\s*者|著|着|原\s*著|author)\s*[:：]\s*[^\r\n]{1,80}$/i.exec(m[1]);
      return cleanWorkTitle(combined ? combined[1] : m[1]);
    }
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

/** Comic filename byline is metadata, never the source filename or SHA identity. */
export const COMIC_FILENAME_AUTHOR_VERSION: number = 1;
export class ComicFilenameMetadata { title:string='';author:string='';matched:boolean=false; }
export function comicFilenameMetadata(fileName:string,format:string):ComicFilenameMetadata {
  const result=new ComicFilenameMetadata();
  if(format!=='zip'&&format!=='cbz'){return result;}
  const name=fileName.trim();if(!/\.(zip|cbz)$/i.test(name)){return result;}
  const stem=bookTitleFromName(name).trim();
  // A matched bracket pair at the beginning is the only evidence. Multiple
  // leading groups or nested/mismatched brackets are ambiguous and stay intact.
  const opening=stem.charAt(0),closing=opening==='['?']':opening==='［'?'］':opening==='【'?'】':'';
  if(!closing){return result;}const end=stem.indexOf(closing,1);if(end<2){return result;}
  const author=stem.substring(1,end).trim(),title=stem.substring(end+1).trim();
  if(!author||!title||author.length>256||title.length>512||/[\x00-\x1f\x7f\[\]［］【】]/.test(author)||/^[\[\]［］【】]/.test(title)||/[\x00-\x1f\x7f]/.test(title)){return result;}
  // A pure numbered tag or a recognizable edition/translation label is not
  // evidence of a creator. Preserve uncertain filenames instead of guessing.
  if(/^[\s0-9０-９._+\-]+$/.test(author)||/^(?:vol(?:ume)?\.?\s*[0-9０-９]+|ch(?:apter)?\.?\s*[0-9０-９]+|第\s*[0-9０-９一二三四五六七八九十百]+\s*[卷章节册話话]|全彩|黑白|完结|連載|连载|全集|合集|汉化|漢化|生肉|熟肉|无修|無修|高清|重制|重製|更新|单行本|單行本|翻译|翻譯|扫描|掃描|中文版|日文版|英文版)$/i.test(author)){return result;}
  result.title=title;result.author=author;result.matched=true;return result;
}
export class ComicMetadataCorrection { title:string='';author:string='';titleSource:string='';authorSource:string='';authorVersion:number=0;changed:boolean=false; }
/** Only parser-proven legacy filename metadata can be corrected. A remote or
 * manually edited title/author (including an explicitly cleared author) wins. */
export function comicMetadataCorrection(fileName:string,format:string,title:string,titleSource:string,author:string,authorSource:string,authorVersion:number):ComicMetadataCorrection {
  const result=new ComicMetadataCorrection();result.title=title;result.author=author||'';result.titleSource=titleSource||'';result.authorSource=authorSource||'';result.authorVersion=authorVersion||0;
  const parsed=comicFilenameMetadata(fileName,format);if(!parsed.matched||titleSource!==BOOK_TITLE_FILENAME){return result;}
  const oldGenerated=selectWorkTitle('',fileName).title;
  if(title!==oldGenerated&&title!==parsed.title){return result;}
  if(title===oldGenerated&&title!==parsed.title){result.title=parsed.title;result.changed=true;}
  // An old comic scanner never inferred an author, but a nonempty value or
  // explicit provenance from user/portable metadata is never overwritten.
  if(!author&&!authorSource&&(!Number.isFinite(authorVersion)||authorVersion===0)){
    result.author=parsed.author;result.authorSource=BOOK_TITLE_FILENAME;result.authorVersion=COMIC_FILENAME_AUTHOR_VERSION;result.changed=true;
  }
  return result;
}
/** A verified same-content file move changes only an exact prior filename fallback.
 * Metadata and user/preserved titles never follow an arbitrary new filename. */
export function movedFilenameTitle(oldName:string,newName:string,format:string,title:string,source:string):string {
  if(oldName===newName||source!==BOOK_TITLE_FILENAME){return title;}
  const previous=comicFilenameMetadata(oldName,format);const next=comicFilenameMetadata(newName,format);
  const oldFallback=selectWorkTitle('',oldName).title;
  if(title!==oldFallback&&(!previous.matched||title!==previous.title)){return title;}
  return next.matched?next.title:selectWorkTitle('',newName).title;
}

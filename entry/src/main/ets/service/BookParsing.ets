import { selectWorkTitle, explicitTxtWorkTitle, BOOK_TITLE_METADATA, BOOK_TITLE_FILENAME, comicFilenameMetadata, COMIC_FILENAME_AUTHOR_VERSION } from '../model/BookFilenameTitle';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { zlib, BusinessError } from '@kit.BasicServicesKit';
import { Book, Chapter, BookAnchor, EPUB_PARSER_VERSION } from '../model/Books';
import { MobiBookService, MobiReadSession } from './MobiBookService';
import { MOBI_PARSER_VERSION, MOBI_TOC_VERSION } from '../model/MobiBookModel';
import { mobiChapterPath, mobiChapterIndex, mobiRecordIndex, mobiCacheOwned, mobiImageSuffix } from '../model/MobiReadingRoute';
import { bookFormatFromName, BOOK_EXTENSIONS, validateBookSize, isComicFormat, isMobiFormat, textBookFormat, equivalentBookFormat } from '../model/BookFormats';
import { scanComicBook } from './ComicBook';
import { LARGE_IDENTITY_BLOCK,largeIdentityChunk } from './ShelfImport';
import { filenameFromUriFallback } from '../model/BookFilenameTitle';
import {
  EPUB_TOC_VERSION, EPUB_TOC_LAYOUT_VERSION,
  decodeNcxText,
  EpubTocEntry,
  EpubTocLanding,
  EpubTocNode,
  flatTocEntries,
  groupedTxtTocEntries,
  flattenEpubTocCandidate,
  generatedEpubTitle,
  parseNavNodes,
  parseNcxNodes
} from '../model/EpubToc';
import { EpubTextAnchor, extractEpubText, htmlText } from './EpubText';
import { EpubRichChapter, EpubRichExtra, extractEpubRich, imageDimensions, epubInternalHref } from '../model/EpubRichText';
import { HeadingMatch, chapterHeadings, paragraphSlices, txtChapterRanges, isTxtVolumeHeading, TXT_TOC_VERSION, txtAnchorLine, txtAnchorAtLine, TxtLineAnchor, TxtTextAnchor, TxtRemapSource, txtFindLf, txtLastLf, txtLfWidth, txtBomLength } from './TxtStructure';
import { extractTxtAuthor, extractEpubAuthor, TXT_AUTHOR_PREVIEW_BYTES, TXT_AUTHOR_VERSION, EPUB_AUTHOR_VERSION } from './TxtMetadata';

function readBytes(fd: number, start: number, length: number): Uint8Array {
  const buffer = new ArrayBuffer(length);
  const count = fs.readSync(fd, buffer, { offset: start, length: length });
  return new Uint8Array(buffer, 0, count);
}
function decode(bytes: Uint8Array, encoding: string = 'utf-8'): string {
  return util.TextDecoder.create(encoding).decodeToString(bytes);
}
export function readText(path: string, max: number = 4194304): string {
  const file = fs.openSync(path, fs.OpenMode.READ_ONLY);
  try {
    const size = fs.statSync(file.fd).size;
    if (size > max) { throw new Error('章节文件过大，暂不支持'); }
    return decode(readBytes(file.fd, 0, size));
  } finally { fs.closeSync(file); }
}
function attr(text: string, name: string): string {
  const match = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*["\x27]([^"\x27]*)["\x27]', 'i').exec(text);
  return match ? decodeNcxText(match[1]) : '';
}
function resolve(root: string, base: string, relative: string): string {
  const path = decodeURIComponent(relative.split('#')[0]);
  if (/^[a-z][a-z0-9+.-]*:|^\/|\\|[\u0000-\u001f\u007f]/i.test(path)) { throw new Error('EPUB 路径不安全'); }
  const parts = (base + '/' + path).split('/');
  const safe: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') { continue; }
    if (part === '..') { if (!safe.length) { throw new Error('EPUB 路径越界'); } safe.pop(); }
    else { safe.push(part); }
  }
  return root + '/' + safe.join('/');
}
// Validate the central directory before passing an untrusted archive to the platform extractor.
export function checkZip(fd: number, size: number): void {
  const tailStart = Math.max(0, size - 65557);
  const tail = readBytes(fd, tailStart, size - tailStart);
  const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50 && i + 22 + view.getUint16(i + 20, true) === tail.length) { eocd = i; break; }
  }
  if (eocd < 0 || view.getUint16(eocd + 4, true) !== 0 || view.getUint16(eocd + 6, true) !== 0) { throw new Error('不支持此 EPUB 压缩格式'); }
  const count = view.getUint16(eocd + 10, true);
  const length = view.getUint32(eocd + 12, true);
  const start = view.getUint32(eocd + 16, true);
  if (count > 4096 || length > 2097152 || start + length > size) { throw new Error('EPUB 目录过大'); }
  const bytes = readBytes(fd, start, length);
  const directory = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let position = 0;
  let expanded = 0;
  for (let i = 0; i < count; i++) {
    if (position + 46 > length || directory.getUint32(position, true) !== 0x02014b50) { throw new Error('EPUB 目录损坏'); }
    const nameLength = directory.getUint16(position + 28, true);
    const next = position + 46 + nameLength + directory.getUint16(position + 30, true) + directory.getUint16(position + 32, true);
    if (next > length) { throw new Error('EPUB 目录损坏'); }
    const name = decode(bytes.subarray(position + 46, position + 46 + nameLength));
    const unpacked = directory.getUint32(position + 24, true);
    const mode = directory.getUint32(position + 38, true) >>> 16;
    if (/^\/|^[a-z]:|\\|\u0000/i.test(name) || name.split('/').includes('..') || (mode & 0xf000) === 0xa000 || (directory.getUint16(position + 8, true) & 1) !== 0) { throw new Error('EPUB 包含不支持的路径或加密条目'); }
    expanded += unpacked;
    if (unpacked > 33554432 || expanded > 268435456) { throw new Error('EPUB 解压后体积过大'); }
    position = next;
  }
}
class TxtHeadInfo {
  encoding: string = 'utf-8';
  contentStart: number = 0;
}
// A valid multibyte UTF-8 sequence may straddle the bounded initial probe.
function validUtf8Head(bytes: Uint8Array, complete: boolean): boolean {
  let i = 0;
  while (i < bytes.length) {
    const lead = bytes[i++];
    if (lead < 128) { continue; }
    const n = lead >= 194 && lead <= 223 ? 1 : lead >= 224 && lead <= 239 ? 2 : lead >= 240 && lead <= 244 ? 3 : 0;
    if (!n) { return false; }
    for (let k = 0; k < n; k++) {
      if (i >= bytes.length) { return !complete; }
      const value = bytes[i++];
      const minimum = k === 0 && lead === 224 ? 160 : k === 0 && lead === 240 ? 144 : 128;
      const maximum = k === 0 && lead === 237 ? 159 : k === 0 && lead === 244 ? 143 : 191;
      if (value < minimum || value > maximum) { return false; }
    }
  }
  return true;
}
function inferredUtf16(sample: Uint8Array): string {
  let leLf = 0; let beLf = 0; let leAscii = 0; let beAscii = 0; let doubleZero = 0;
  for (let i = 0; i + 1 < sample.length; i += 2) {
    if (sample[i] === 0) { if (sample[i + 1] === 0) { doubleZero++; } if (sample[i + 1] === 10) { beLf++; } if (sample[i + 1] >= 32 && sample[i + 1] <= 126) { beAscii++; } }
    if (sample[i + 1] === 0) { if (sample[i] === 10) { leLf++; } if (sample[i] >= 32 && sample[i] <= 126) { leAscii++; } }
  }
  // BOM-less UTF-16 requires repeated aligned LF or a sustained ASCII pattern.
  // Do not mistake UTF-32 or a binary NUL run for ASCII-heavy UTF-16.
  if (doubleZero > 1) { return ''; }
  const le = (leAscii >= 6 && leAscii >= 4 * (beAscii + 1) && leAscii * 4 >= sample.length) || (leLf >= 2 && beLf === 0);
  const be = (beAscii >= 6 && beAscii >= 4 * (leAscii + 1) && beAscii * 4 >= sample.length) || (beLf >= 2 && leLf === 0);
  return le === be ? '' : le ? 'utf-16le' : 'utf-16be';
}
function readTxtHead(fd: number, size: number): TxtHeadInfo {
  const sample = readBytes(fd, 0, Math.min(size, 4096));
  const head = new TxtHeadInfo();
  if ((sample[0] === 255 && sample[1] === 254 && sample[2] === 0 && sample[3] === 0) ||
      (sample[0] === 0 && sample[1] === 0 && sample[2] === 254 && sample[3] === 255)) {
    throw new Error('TXT 编码暂不支持（UTF-32）');
  }
  if (txtBomLength(sample, 'utf-16le')) { head.encoding = 'utf-16le'; }
  else if (txtBomLength(sample, 'utf-16be')) { head.encoding = 'utf-16be'; }
  else if (txtBomLength(sample, 'utf-8')) { head.encoding = 'utf-8'; }
  else {
    const inferred = inferredUtf16(sample.subarray(0, Math.min(32, sample.length))) || inferredUtf16(sample);
    if (!inferred && sample.indexOf(0) >= 0) { throw new Error('TXT 编码无法可靠识别，请检查原文件'); }
    head.encoding = inferred || (validUtf8Head(sample, sample.length === size) ? 'utf-8' : 'gb18030');
  }
  head.contentStart = txtBomLength(sample, head.encoding);
  if (size <= head.contentStart || (txtLfWidth(head.encoding) === 2 && (size - head.contentStart) % 2 !== 0)) {
    throw new Error('TXT 文件编码损坏或内容为空');
  }
  return head;
}
function txtAuthorFromPreview(bytes: Uint8Array, encoding: string): string {
  if (!bytes.length) { return ''; }
  const authorPreview = decode(bytes, encoding);
  const authorHeadings = chapterHeadings(authorPreview);
  return extractTxtAuthor(authorPreview, authorHeadings.length ? authorHeadings[0].offset : -1);
}
function txtAuthorFromHead(fd: number, size: number, head: TxtHeadInfo): string {
  const authorPreviewSize = Math.min(TXT_AUTHOR_PREVIEW_BYTES, size - head.contentStart);
  if (authorPreviewSize <= 0) { return ''; }
  return txtAuthorFromPreview(readBytes(fd, head.contentStart, authorPreviewSize), head.encoding);
}
// Metadata-only migrations must not hash, index or remap an unchanged book.
export function scanTxtAuthor(uri: string): string {
  const file = fs.openSync(uri, fs.OpenMode.READ_ONLY);
  try {
    const before = fs.statSync(file.fd);
    if (before.size <= 0 || before.size > 67108864) { throw new Error('首版支持 64 MB 以内的 TXT/EPUB'); }
    const author = txtAuthorFromHead(file.fd, before.size, readTxtHead(file.fd, before.size));
    const after = fs.statSync(file.fd);
    if (before.size !== after.size || before.mtime !== after.mtime) { throw new Error('文件发生变化，请重试'); }
    return author;
  } finally { fs.closeSync(file); }
}
function scanTxt(book: Book, fd: number, size: number, active:()=>boolean=():boolean=>true): void {
  const head = readTxtHead(fd, size);
  book.encoding = head.encoding;
  let position = head.contentStart;
  // Reuse the first scan block for the title/author preview. Do not change
  // the exact 64KiB chapter scanner partition or encoded byte boundaries.
  const firstChunk = readBytes(fd, position, Math.min(65536, size - position));
  const titlePreviewSize = Math.min(4096, size-head.contentStart);
  if (titlePreviewSize > 0) {
    let preview=decode(titlePreviewSize<=firstChunk.length?firstChunk.subarray(0,titlePreviewSize):readBytes(fd,head.contentStart,titlePreviewSize),head.encoding);
    if (titlePreviewSize<size-head.contentStart) { preview=preview.substring(0,Math.max(0,preview.lastIndexOf('\n')+1)); }
    const title=explicitTxtWorkTitle(preview);
    if (title) { book.title=title;book.titleSource=BOOK_TITLE_METADATA; }
  }
  const authorPreviewSize=Math.min(TXT_AUTHOR_PREVIEW_BYTES,size-head.contentStart);
  const author=authorPreviewSize<=firstChunk.length?txtAuthorFromPreview(firstChunk.subarray(0,authorPreviewSize),head.encoding):txtAuthorFromHead(fd,size,head);
  if (author) { book.author = author; }
  book.authorVersion = TXT_AUTHOR_VERSION;
  const contentStart = position; const headings: HeadingMatch[] = [];
  const lfWidth = txtLfWidth(book.encoding);
  let hasPreface = false; let startsAtLineBoundary = true;
  while (position < size) { if(!active()){throw new Error("Import canceled");}
    const chunk = position===contentStart?firstChunk:readBytes(fd, position, Math.min(65536, size - position));
    let length = chunk.length;
    // Finish at the aligned encoded LF boundary (one byte or one UTF-16 unit).
    // Stop at the
    // last full line even when it is near the beginning of this block.
    // A line longer than a complete block can never be a heading.
    if (position + length < size) {
      const lastLF = txtLastLf(chunk, book.encoding);
      if (lastLF >= 0) { length = lastLF + lfWidth; }
    }
    if (length <= 0) { throw new Error('无法解析 TXT'); }
    const endsAtLineBoundary = position + length === size ||
      (length >= lfWidth && txtFindLf(chunk, length - lfWidth, length, book.encoding) === length - lfWidth);
    let start = 0;
    if (!startsAtLineBoundary) {
      const firstLF = txtFindLf(chunk, 0, length, book.encoding);
      start = firstLF >= 0 && firstLF < length ? firstLF + lfWidth : length;
      // This prefix belongs to an overlong line, not to a chapter title.
      if (!headings.length && !hasPreface && decode(chunk.subarray(0, start), book.encoding).trim()) { hasPreface = true; }
    }
    const text = decode(chunk.subarray(start, length), book.encoding);
    const foundHeadings = endsAtLineBoundary ? chapterHeadings(text) : [];
    if (!headings.length && !hasPreface && text.substring(0, foundHeadings.length ? foundHeadings[0].offset : text.length).trim()) { hasPreface = true; }
    let textAt = 0; let byteAt = start;
    for (const found of foundHeadings) {
      // Locate LF bytes instead of re-encoding a decoded prefix: a replaced
      // malformed code unit (or a split preceding character) cannot move the
      // next chapter's byte offset. Each line boundary is visited only once.
      while (textAt < found.offset) {
        const nextText = text.indexOf('\n', textAt);
        const nextByte = txtFindLf(chunk, byteAt, length, book.encoding);
        if (nextText < 0 || nextText >= found.offset || nextByte < 0 || nextByte >= length) { throw new Error('TXT 章节位置无效'); }
        textAt = nextText + 1; byteAt = nextByte + lfWidth;
      }
      const heading = new HeadingMatch(); heading.title = found.title; heading.offset = position + byteAt; headings.push(heading);
    }
    startsAtLineBoundary = endsAtLineBoundary;
    position += length;
  }
  for (const section of txtChapterRanges(headings, contentStart, size, hasPreface)) {
    const chapter = new Chapter(); chapter.title = section.title; chapter.start = section.start; chapter.end = section.end; book.chapters.push(chapter);
  }
  if (!book.chapters.length) { throw new Error('文件中没有可阅读的文字'); }
  const titles = book.chapters.map((chapter: Chapter): string => chapter.title);
  const volumes = titles.map((title: string): boolean => isTxtVolumeHeading(title));
  book.tocVersion = TXT_TOC_VERSION;
  // Retain the normal lazy flat TOC for books without any volume headings.
  if (volumes.some((volume: boolean): boolean => volume)) { book.toc = groupedTxtTocEntries(titles, volumes); }
}
function epubPackagePath(cache: string): string {
  const container = readText(cache + '/META-INF/container.xml', 131072);
  const rootfile = /<(?:\w+:)?rootfile\b([^>]+)>/i.exec(container);
  if (!rootfile) { throw new Error('EPUB 缺少正文目录'); }
  const path = attr(rootfile[1], 'full-path');
  if (!path) { throw new Error('EPUB 缺少正文目录'); }
  return resolve(cache, '', path);
}
function readEpubPackage(cache: string): string {
  return readText(epubPackagePath(cache));
}
// Only the already-validated and successfully extracted book's package can
// participate in an author-only migration; no decompression, spine or anchors.
export function scanCachedEpubAuthor(id: string, cache: string, cacheRoot: string): string {
  if (!/^[a-f0-9]{64}$/.test(id) || cache !== cacheRoot + '/' + id || !fs.accessSync(cache + '/.ready')) {
    throw new Error('EPUB 元数据缓存尚不可用');
  }
  return extractEpubAuthor(readEpubPackage(cache), htmlText);
}
// Exact prior parser title extraction used only to identify old generated
// shelf names without inspecting any chapter or overwriting unknown titles.
export function scanCachedEpubTitle(id: string, cache: string, cacheRoot: string): string {
  if (!/^[a-f0-9]{64}$/.test(id) || cache !== cacheRoot + '/' + id || !fs.accessSync(cache + '/.ready')) {
    throw new Error('EPUB metadata cache unavailable');
  }
  const opf=readEpubPackage(cache);
  const title = /<(?:\w+:)?title\b[^>]*>([\s\S]*?)<\/(?:\w+:)?title>/i.exec(opf);
  return title ? htmlText(title[1]) : '';
}
async function scanEpub(book: Book, filePath: string, fd: number, size: number, cacheRoot: string,active:()=>boolean=():boolean=>true): Promise<void> {
  checkZip(fd, size);
  book.parserVersion = EPUB_PARSER_VERSION;
  book.cache = cacheRoot + '/' + book.id;
  if (!fs.accessSync(book.cache + '/.ready')) {
    // Only a complete extraction is reusable after a process interruption.
    if (!/^[a-f0-9]{64}$/.test(book.id)) { throw new Error('EPUB 缓存标识无效'); }
    if (fs.accessSync(book.cache)) { fs.rmdirSync(book.cache); }
    fs.mkdirSync(book.cache, true);
    await zlib.decompressFile(filePath, book.cache);
  }
  if(!active()){throw new Error('Import canceled');}
  const opfPath = epubPackagePath(book.cache);
  const base = opfPath.substring(book.cache.length + 1, opfPath.lastIndexOf('/'));
  const opf = readText(opfPath);
  const title = /<(?:\w+:)?title\b[^>]*>([\s\S]*?)<\/(?:\w+:)?title>/i.exec(opf);
  if (title) {
    const metadataTitle = selectWorkTitle(htmlText(title[1]),'');
    if (metadataTitle.title) { book.title=metadataTitle.title; book.titleSource=BOOK_TITLE_METADATA; }
  }
  book.author = extractEpubAuthor(opf, htmlText);
  book.authorVersion = EPUB_AUTHOR_VERSION;
  const paths: Map<string, string> = new Map();
  const media: Map<string, string> = new Map();
  let coverId = '';
  for (const tag of opf.match(/<(?:\w+:)?meta\b[^>]*>/gi) || []) {
    if (attr(tag, 'name').toLowerCase() === 'cover') { coverId = attr(tag, 'content'); }
  }
  const items = opf.match(/<(?:\w+:)?item\b[^>]*>/gi) || [];
  let ncxByMedia = '';
  let navPath = '';
  for (const item of items) {
    const id = attr(item, 'id');
    paths.set(id, resolve(book.cache, base, attr(item, 'href')));
    const contentType = attr(item, 'media-type');
    media.set(id, contentType);
    if (contentType.toLowerCase() === 'application/x-dtbncx+xml') { ncxByMedia = id; }
    if (attr(item, 'properties').toLowerCase().split(/\s+/).includes('nav')) { navPath = paths.get(id) || ''; }
    if (attr(item, 'properties').split(' ').includes('cover-image')) { coverId = id; }
  }
  if (/^image\/(jpeg|png|webp|gif|svg\+xml)$/.test(media.get(coverId) || '')) { book.cover = paths.get(coverId) || ''; }
  const spine = /<(?:\w+:)?spine\b([^>]*)>/i.exec(opf);
  const ncxPath = paths.get(spine ? attr(spine[1], 'toc') : '') || paths.get(ncxByMedia) || '';
  const chapterPaths: string[] = [];
  const chapterTitles: string[] = [];
  const titleOnly: boolean[] = [];
  const chapterAnchors: Map<number, Map<string, EpubTextAnchor>> = new Map();
  const refs = opf.match(/<(?:\w+:)?itemref\b[^>]*>/gi) || [];
  for (const ref of refs) { if(!active()){throw new Error("Import canceled");}
    const id = attr(ref, 'idref');
    const path = paths.get(id);
    if (!path || attr(ref, 'linear') === 'no') { continue; }
    if (!/html|xhtml/.test(media.get(id) || '')) { continue; }
    const chapter = new Chapter(); chapter.path = path;
    chapter.title = '第 ' + (book.chapters.length + 1) + ' 节';
    const html = readText(path);
    if (!book.cover) {
      const image = /<(?:img|image)\b[^>]*>/i.exec(html);
      if (image && (/cover/i.test(id) || book.chapters.length === 0)) {
        const src = attr(image[0], 'src') || attr(image[0], 'href') || attr(image[0], 'xlink:href');
        if (src && !/^[a-z]+:/i.test(src)) { book.cover = resolve(book.cache, path.substring(book.cache.length + 1, path.lastIndexOf('/')), src); }
      }
    }
    const extracted = extractEpubText(html);
    if (!extracted.paragraphs.length && !enrichRichExtras(book, chapter, extractEpubRich(html).extras).some((extra: EpubRichExtra): boolean => extra.kind === 'image')) { continue; }
    const authoredHeading = /<(?:\w+:)?h[1-3]\b[^>]*>([\s\S]*?)<\/(?:\w+:)?h[1-3]>/i.exec(html);
    const heading = authoredHeading || /<(?:\w+:)?title\b[^>]*>([\s\S]*?)<\/(?:\w+:)?title>/i.exec(html);
    if (heading && htmlText(heading[1])) { chapter.title = htmlText(heading[1]).substring(0, 80); }
    book.chapters.push(chapter);
    chapterAnchors.set(book.chapters.length - 1, extracted.anchors);
    chapterPaths.push(chapter.path);
    chapterTitles.push(chapter.title);
    titleOnly.push(!authoredHeading && !!heading);
  }
  if (!book.chapters.length) { throw new Error('EPUB 没有可阅读的文字正文'); }
  const resolveTocAnchor = (fragment: string, chapter: number): EpubTocLanding | null => {
    const anchor: EpubTextAnchor | undefined = chapterAnchors.get(chapter)?.get(fragment);
    if (!anchor) { return null; }
    const landing: EpubTocLanding = new EpubTocLanding();
    landing.paragraph = anchor.paragraph; landing.character = anchor.character;
    return landing;
  };
  let tocEntries: EpubTocEntry[] | null = null;
  if (ncxPath) {
    try {
      const ncxBase = ncxPath.substring(book.cache.length + 1, ncxPath.lastIndexOf('/'));
      const resolveTocHref = (href: string): string => {
        try { return resolve(book.cache, ncxBase, href); } catch (_) { return ''; }
      };
      const ncxNodes: EpubTocNode[] = parseNcxNodes(readText(ncxPath, 2097152));
      tocEntries = flattenEpubTocCandidate(ncxNodes, resolveTocHref, chapterPaths, chapterTitles, resolveTocAnchor, titleOnly);
    } catch (_) { tocEntries = null; }
  }
  // NCX remains the primary source for compatibility.  EPUB3-only books (or
  // books whose NCX is empty or maps none of the spine chapters) fall back to
  // the Navigation Document's toc <nav>, including nested groups and fragment
  // hrefs.  A non-null candidate means NCX mapping succeeded.
  if (tocEntries === null && navPath) {
    try {
      const navBase = navPath.substring(book.cache.length + 1, navPath.lastIndexOf('/'));
      const resolveNavHref = (href: string): string => {
        try { return resolve(book.cache, navBase, href); } catch (_) { return ''; }
      };
      const navNodes: EpubTocNode[] = parseNavNodes(readText(navPath, 2097152));
      tocEntries = flattenEpubTocCandidate(navNodes, resolveNavHref, chapterPaths, chapterTitles, resolveTocAnchor, titleOnly);
    } catch (_) { tocEntries = null; }
  }
  // A damaged or missing navigation source must never make a readable book fail to import.
  book.toc = tocEntries !== null ? tocEntries : flatTocEntries(chapterTitles);
  for (const entry of book.toc) {
    if (entry.chapter >= 0 && entry.paragraph === 0 && entry.character === 0 && !entry.group && generatedEpubTitle(book.chapters[entry.chapter].title) && !generatedEpubTitle(entry.title)) { book.chapters[entry.chapter].title = entry.title; }
  }
  book.tocVersion = EPUB_TOC_VERSION; book.tocLayoutVersion = EPUB_TOC_LAYOUT_VERSION;
  if(!active()){throw new Error("Import canceled");} const ready = fs.openSync(book.cache + '/.ready', fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY);
  fs.closeSync(ready);
}
/** The original URI remains the authoritative book; only raster resources that
 * a visible native chapter actually needs are materialized in private cache. */
function cacheMobiImage(book:Book,record:number):string {
  if(!mobiCacheOwned(book.cache,book.id)||record<0){return '';}
  const root=book.cache,bytes=MobiBookService.readImage(book.uri,book.id,book.fingerprint,record),suffix=mobiImageSuffix(bytes);
  if(!suffix||bytes.length>16*1024*1024){return '';}
  const dimensions=imageDimensions(bytes.subarray(0,Math.min(bytes.length,262144)));
  if(dimensions.width<=0||dimensions.height<=0||dimensions.width>32768||dimensions.height>32768||dimensions.width*dimensions.height>80000000){return '';}
  if(!fs.accessSync(root)){fs.mkdirSync(root,true);}
  const directory=fs.lstatSync(root);if(!directory.isDirectory()||directory.isSymbolicLink()){return '';}
  const target=root+'/image-'+record+suffix;
  if(fs.accessSync(target)){const stat=fs.lstatSync(target);return stat.isFile()&&!stat.isSymbolicLink()&&stat.size===bytes.length?target:'';}
  let budget=0;for(const name of fs.listFileSync(root)){if(/^image-[0-9]+\.(png|jpg|gif|webp)$/.test(name)){const stat=fs.lstatSync(root+'/'+name);if(stat.isFile()&&!stat.isSymbolicLink()){budget+=stat.size;}}}
  if(budget+bytes.length>64*1024*1024){return '';}
  const temporary=target+'.'+util.generateRandomUUID(true)+'.tmp';let out:fs.File|undefined;
  try{if(fs.accessSync(temporary)){return '';}out=fs.openSync(temporary,fs.OpenMode.CREATE|fs.OpenMode.WRITE_ONLY);const count=fs.writeSync(out.fd,bytes.buffer as ArrayBuffer,{offset:0,length:bytes.length});if(count!==bytes.length){throw new Error('Incomplete illustration write');}fs.closeSync(out);out=undefined;if(fs.accessSync(target)){return target;}fs.renameSync(temporary,target);return target;}
  finally{if(out){try{fs.closeSync(out);}catch(_){}}if(fs.accessSync(temporary)){try{fs.unlinkSync(temporary);}catch(_){}}}
}
function scanMobiBook(book:Book,cacheRoot:string,name:string,fingerprint:string,active:()=>boolean=():boolean=>true):void {
  const indexed=MobiBookService.inspect(book.uri,book.id,fingerprint,active);book.fingerprint=fingerprint;book.parserVersion=MOBI_PARSER_VERSION;book.tocVersion=MOBI_TOC_VERSION;
  const title=selectWorkTitle(indexed.title,name);book.title=title.title;book.titleSource=title.source;book.author=indexed.author;
  book.cache=cacheRoot.substring(0,cacheRoot.lastIndexOf('/'))+'/mobi/'+book.id;
  for(let i=0;i<indexed.sections.length;i++){const section=indexed.sections[i];const chapter=new Chapter();chapter.title=section.title;chapter.path=mobiChapterPath(i);chapter.start=section.start;chapter.end=section.end;book.chapters.push(chapter);}
  if(!book.chapters.length){throw new Error('MOBI/AZW3 has no readable sections');}book.toc=flatTocEntries(book.chapters.map((chapter:Chapter):string=>chapter.title));
  if(!active()){throw new Error("Import canceled");}if(indexed.coverRecord>=0){try{book.cover=cacheMobiImage(book,indexed.coverRecord);}catch(_){}}
}
function loadMobiRich(book:Book,index:number,session?:MobiReadSession):EpubRichChapter {
  const empty=new EpubRichChapter();if(index<0||index>=book.chapters.length){return empty;}
  const section=mobiChapterIndex(book.chapters[index].path);
  const data=session?session.chapter(section):MobiBookService.readChapter(book.uri,book.id,book.fingerprint,section);
  const rich=extractEpubRich(data.html,[]);if(!rich.valid||rich.paragraphs.length!==data.paragraphs.length){rich.valid=false;rich.plainFallback=data.paragraphs;return rich;}
  for(let i=0;i<data.paragraphs.length;i++){if(data.paragraphs[i]!==rich.paragraphs[i]){rich.valid=false;rich.plainFallback=data.paragraphs;return rich;}}
  // Internal anchor links from MOBI-specific filepos/kindle:pos are not yet
  // resolved by the EPUB spine router. Never route them to arbitrary URIs.
  for(const paragraph of rich.items){for(const run of paragraph.runs){run.href='';}}
  const extras:EpubRichExtra[]=[];
  for(const extra of rich.extras){if(extra.kind!=='image'){extras.push(extra);continue;}const record=mobiRecordIndex(extra.src);if(record<0){continue;}try{const path=cacheMobiImage(book,record);if(!path){continue;}const dims=imageDimensions(richImageHeader(path,fs.statSync(path).size));if(dims.width<=0||dims.height<=0){continue;}extra.path=path;extra.imageWidth=dims.width;extra.imageHeight=dims.height;extras.push(extra);}catch(_){}}
  rich.extras=extras;if(!rich.paragraphs.length&&!rich.extras.some((extra:EpubRichExtra):boolean=>extra.kind==='image')){rich.valid=false;rich.plainFallback=data.paragraphs;}return rich;
}
async function contentId(fd: number, size: number, largeWorker: boolean = false,
  active:()=>boolean=():boolean=>true, progress:(done:number,total:number)=>void=(_done:number,_total:number):void=>{}): Promise<string> {
  const md = cryptoFramework.createMd('SHA256');
  // The large worker owns exactly one reusable 4MiB buffer. Synchronous
  // digest updates are safe here only because the caller is an isolated worker.
  if(largeWorker){
    const buffer=new ArrayBuffer(Math.min(size,LARGE_IDENTITY_BLOCK));const bytes=new Uint8Array(buffer);
    let reported=0,lastReport=Date.now();
    for(let position=0;position<size;){
      if(!active()){throw new Error('导入已停止');}
      const length=largeIdentityChunk(size,position),count=await fs.read(fd,buffer,{offset:position,length:length});
      if(count!==length){throw new Error('导入期间文件发生变化，请重试');}
      if(!active()){throw new Error('导入已停止');}
      md.updateSync({data:length===bytes.length?bytes:bytes.subarray(0,length)});
      position+=length;
      const now=Date.now();
      if(position===size||position-reported>=64*1024*1024&&now-lastReport>=250){
        progress(position,size);reported=position;lastReport=now;
      }
    }
    if(!active()){throw new Error('导入已停止');}
    return Array.from(md.digestSync().data).map((value:number):string=>value.toString(16).padStart(2,'0')).join('');
  }
  const block=1024*1024;
  for (let position = 0; position < size; position += block) {
    if(!active()){throw new Error('导入已停止');}
    const length=Math.min(block,size-position),bytes=readBytes(fd,position,length);
    if(bytes.length!==length){throw new Error('导入期间文件发生变化，请重试');}
    await md.update({data:bytes});
  }
  if(!active()){throw new Error('导入已停止');}
  return Array.from((await md.digest()).data).map((value: number) => value.toString(16).padStart(2, '0')).join('');
}
export async function bookIdentity(uri: string, format: string = '',largeWorker:boolean=false,
  active:()=>boolean=():boolean=>true,progress:(done:number,total:number)=>void=(_done:number,_total:number):void=>{}): Promise<string> {
  const file = fs.openSync(uri, fs.OpenMode.READ_ONLY);
  try {
    const before = fs.statSync(file.fd); const size = before.size;
    validateBookSize(format || bookFormatFromName(filenameFromUriFallback(uri)),size);
    const id = await contentId(file.fd, size,largeWorker,active,progress); const after = fs.statSync(file.fd);
    if (size !== after.size || before.mtime !== after.mtime) { throw new Error('导入期间文件发生变化，请重试'); }
    return id;
  } finally { fs.closeSync(file); }
}
export async function indexBook(uri: string, name: string, cacheRoot: string, identity: string = '',active:()=>boolean=():boolean=>true,phase:(value:string)=>void=(_value:string):void=>{}): Promise<Book> {
  if(!active()){throw new Error('导入已停止');}phase('index');
  const format = bookFormatFromName(name);
  const file = fs.openSync(uri, fs.OpenMode.READ_ONLY);
  try {
    const before = fs.statSync(file.fd); const size = before.size;
    validateBookSize(format,size);
    const book = new Book();
    book.id = /^[a-f0-9]{64}$/.test(identity) ? identity : await contentId(file.fd, size,false,active);
    book.uri = uri; const initialTitle = selectWorkTitle('',name); book.title=initialTitle.title; book.titleSource=initialTitle.source;
    book.format = format;
    if(isComicFormat(format)){
      const byline=comicFilenameMetadata(name,format);
      if(byline.matched){book.title=byline.title;book.titleSource=BOOK_TITLE_FILENAME;book.author=byline.author;book.authorSource=BOOK_TITLE_FILENAME;book.authorVersion=COMIC_FILENAME_AUTHOR_VERSION;}
    }
    if (book.format === 'txt') { scanTxt(book, file.fd, size,active); }
    else if (book.format === 'epub') { await scanEpub(book, file.path, file.fd, size, cacheRoot,active); }
    else if (isMobiFormat(book.format)) { scanMobiBook(book, cacheRoot, name, before.size + ':' + before.mtime,active); }
    else if (isComicFormat(book.format)) { await scanComicBook(book, cacheRoot.substring(0,cacheRoot.lastIndexOf('/')) + '/comic', before.size + ':' + before.mtime,file.fd,active,phase); }
    else { throw new Error('不支持此书籍格式'); }
    if(!active()){throw new Error('导入已停止');}
    const after=fs.statSync(file.fd);
    if (after.size !== size || after.mtime !== before.mtime) { throw new Error('导入期间文件发生变化，请重试'); }
    return book;
  } finally { fs.closeSync(file); }
}
export function loadChapter(book: Book, index: number): string[] {
  if (!textBookFormat(book.format)) { throw new Error('固定分页书籍不能按文本章节读取'); }
  const chapter = book.chapters[index];
  if (isMobiFormat(book.format)) { return MobiBookService.readChapter(book.uri,book.id,book.fingerprint,mobiChapterIndex(chapter.path)).paragraphs; }
  if (book.format === 'epub') {
    const observed = book.fingerprint ? sourceInfo(book.uri) : '';
    if (book.fingerprint && observed !== book.fingerprint) { throw new Error('原文件已更改，请重新导入以更新索引'); }
    const extracted = extractEpubText(readText(chapter.path));
    return extracted.paragraphs;
  }
  let text = '';
  const file = fs.openSync(book.uri, fs.OpenMode.READ_ONLY);
  try {
    // Validate and read the same open source, rather than opening it once
    // for sourceInfo and again for the payload. Also reject a mid-read change.
    if (book.fingerprint) {
      const before=fs.statSync(file.fd);
      if (before.size+':'+before.mtime!==book.fingerprint) { throw new Error('原文件已更改，请重新导入以更新索引'); }
    }
    const length=chapter.end-chapter.start;
    const bytes = readBytes(file.fd, chapter.start, length);
    if (bytes.length!==length) { throw new Error('原文件已更改，请重新导入以更新索引'); }
    if (book.fingerprint) {
      const after=fs.statSync(file.fd);
      if (after.size+':'+after.mtime!==book.fingerprint) { throw new Error('原文件已更改，请重新导入以更新索引'); }
    }
    text = decode(bytes, book.encoding);
  }
  finally { fs.closeSync(file); }
  const result = paragraphSlices(text).map((slice) => slice.text);
  return result.length ? result : ['本节没有文字内容。'];
}
// ---- Rich EPUB reading -----------------------------------------------------
// The plain-text pipeline above stays the single source of truth for search,
// speech, progress and character offsets.  Rich chapters are an additive view
// built for the reader only, and are accepted only when their paragraph list
// is byte-identical to extractEpubText() for the same XHTML document.
const RICH_CSS_MAX_BYTES = 524288;
const RICH_IMAGE_MAX_BYTES = 16 * 1024 * 1024;
const RICH_IMAGE_HEADER_BYTES = 262144;
// Per TaskPool worker, bound cached dimensions and invalidate on source stat.
const richImageSizeCache: Map<string, number[]> = new Map();
const RICH_IMAGE_CACHE_LIMIT = 512;
class RichImageAsset {
  path: string = '';
  width: number = 0;
  height: number = 0;
}


function chapterDir(book: Book, chapter: Chapter): string {
  const prefix = book.cache.endsWith('/') ? book.cache : book.cache + '/';
  const relative = chapter.path.startsWith(prefix) ? chapter.path.substring(prefix.length) : chapter.path;
  const slash = relative.lastIndexOf('/');
  return slash >= 0 ? relative.substring(0, slash) : '';
}

function richStyles(book: Book, chapter: Chapter, html: string, proofPaths?: string[]): string[] {
  const styles: string[] = [];
  const inline = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let match: RegExpExecArray | null = inline.exec(html);
  while (match !== null) { styles.push(match[1]); match = inline.exec(html); }
  const base = chapterDir(book, chapter);
  const links = /<link\b[^>]*>/gi;
  let link: RegExpExecArray | null = links.exec(html);
  while (link !== null) {
    const tag = link[0];
    const rel = attr(tag, 'rel').toLowerCase();
    const href = attr(tag, 'href');
    if (rel === 'stylesheet' && href) {
      try {
        const path = resolve(book.cache, base, href);
        if (proofPaths && proofPaths.length<=32 && !proofPaths.includes(path)) { proofPaths.push(path); }
        if (fs.accessSync(path)) { styles.push(readText(path, RICH_CSS_MAX_BYTES)); }
      } catch (_) { /* missing or unsafe stylesheet: fall back to default styling */ }
    }
    link = links.exec(html);
  }
  return styles;
}

function richImageHeader(path: string, size: number): Uint8Array {
  const file = fs.openSync(path, fs.OpenMode.READ_ONLY);
  try {
    const limit = Math.min(size, RICH_IMAGE_HEADER_BYTES);
    // Common PNG/GIF/WebP and JPEG SOF headers fit here: avoid pulling 256 KiB of
    // compressed pixel data into every cold chapter task. Preserve the previous
    // full bounded probe for JPEGs with long EXIF/ICC metadata or short reads.
    const prefix = readBytes(file.fd, 0, Math.min(limit, 4096));
    if (prefix.length >= limit) { return prefix; }
    const parsed = imageDimensions(prefix);
    if (prefix.length >= 30 && parsed.width > 0 && parsed.height > 0) { return prefix; }
    return readBytes(file.fd, 0, limit);
  } finally { fs.closeSync(file); }
}

// ArkUI loads `Image('file://' + path)` most reliably from an ASCII-only URI.
// Many EPUBs name illustrations in Chinese; keep those originals in the
// extracted cache but decode into a stable ASCII sibling for the Image source.
function richImageAsciiPath(book: Book, path: string): string {
  let hash = 5381;
  for (let i = 0; i < path.length; i++) { hash = ((hash * 33) + path.charCodeAt(i)) >>> 0; }
  const dot = path.lastIndexOf('.');
  let ext = dot >= 0 ? path.substring(dot).toLowerCase() : '';
  if (!/^\.[a-z0-9]{1,5}$/.test(ext)) { ext = '.img'; }
  return book.cache + '/.rich/' + hash.toString(16) + '-' + path.length + ext;
}

function richImageDisplayPath(book: Book, path: string): string {
  if (!/[^\x21-\x7e]|[#?%]/.test(path)) { return path; }
  try {
    const dest = richImageAsciiPath(book, path);
    if (!fs.accessSync(dest)) {
      fs.mkdirSync(book.cache + '/.rich', true);
      fs.copyFileSync(path, dest);
    }
    if (fs.accessSync(dest) && fs.statSync(dest).size > 0) { return dest; }
  } catch (_) { /* fall back to the original path */ }
  return path;
}

function enrichRichExtras(book: Book, chapter: Chapter, extras: EpubRichExtra[], proofPaths?: string[]): EpubRichExtra[] {
  const base = chapterDir(book, chapter);
  const kept: EpubRichExtra[] = [];
  // Repeated image tags (or different source spellings resolving to one path)
  // keep their individual anchors/order while sharing successful file metadata.
  const assets: Map<string, RichImageAsset> = new Map();
  for (const extra of extras) {
    if (extra.kind !== 'image') { kept.push(extra); continue; }
    try {
      const src = extra.src.split('?')[0].split('#')[0];
      if (!src) { continue; }
      const path = resolve(book.cache, base, src);
      if (proofPaths && proofPaths.length<=32 && !proofPaths.includes(path)) { proofPaths.push(path); }
      let asset = assets.get(path);
      if (!asset) {
        const stat = fs.statSync(path);
        if (stat.size <= 0 || stat.size > RICH_IMAGE_MAX_BYTES) { continue; }
        const stamp = path + '\u0000' + stat.size + ':' + stat.mtime + ':' + stat.ino;
        let dims = richImageSizeCache.get(stamp);
        if (dims === undefined) {
          const size = imageDimensions(richImageHeader(path, stat.size));
          dims = [size.width, size.height];
          if (dims[0] > 0 && dims[1] > 0) {
            if (richImageSizeCache.size >= RICH_IMAGE_CACHE_LIMIT) {
              const oldest = richImageSizeCache.keys().next();
              if (!oldest.done) { richImageSizeCache.delete(oldest.value); }
            }
            richImageSizeCache.set(stamp, dims);
          }
        }
        if (dims[0] <= 0 || dims[1] <= 0) { continue; }
        asset = new RichImageAsset();
        asset.path = richImageDisplayPath(book, path);
        asset.width = dims[0]; asset.height = dims[1];
        if (assets.size < RICH_IMAGE_CACHE_LIMIT) { assets.set(path, asset); }
      }
      extra.path = asset.path;
      extra.imageWidth = asset.width;
      extra.imageHeight = asset.height;
      kept.push(extra);
    } catch (_) { /* an unreadable illustration must never hide the chapter text */ }
  }
  return kept;
}

/** Bounded background-only range: one native MOBI decode and no plaintext persistence. */
export function loadMobiRichBatch(book: Book, active:()=>boolean): EpubRichChapter[] {
  if (!isMobiFormat(book.format) || book.chapters.length<2 || book.chapters.length>4) { throw new Error('Invalid MOBI chapter batch'); }
  let bytes=0;
  for (const chapter of book.chapters) {
    const size=chapter.end-chapter.start;
    if (!Number.isSafeInteger(size)||size<=0) { throw new Error('Invalid MOBI chapter range'); }
    bytes+=size;
  }
  if (bytes>2*1024*1024 || !active()) { throw new Error('MOBI batch unavailable'); }
  const session=new MobiReadSession(book.uri,book.id,book.fingerprint,active);const result:EpubRichChapter[]=[];
  try {
    for(let i=0;i<book.chapters.length;i++) {
      if(!active()){throw new Error('MOBI batch canceled');}
      result.push(loadMobiRich(book,i,session));
    }
    if(!active()){throw new Error('MOBI batch canceled');}
    return result;
  } finally { session.close(); }
}
export function loadChapterRich(book: Book, index: number): EpubRichChapter {
  const empty = new EpubRichChapter();
  if (isMobiFormat(book.format)) { return loadMobiRich(book,index); }
  if (book.format !== 'epub' || index < 0 || index >= book.chapters.length) { return empty; }
  const observed = book.fingerprint ? sourceInfo(book.uri) : '';
  if (book.fingerprint && observed !== book.fingerprint) { throw new Error('原文件已更改，请重新导入以更新索引'); }
  const chapter = book.chapters[index];
  const html = readText(chapter.path);
  const cacheDependencies:string[]=[];
  const rich = extractEpubRich(html, richStyles(book, chapter, html, cacheDependencies));
  const plain = extractEpubText(html).paragraphs;
  if (!rich.valid) { rich.plainFallback = plain; return rich; }
  if (plain.length !== rich.paragraphs.length) { rich.valid = false; rich.plainFallback = plain; return rich; }
  for (let i = 0; i < plain.length; i++) {
    if (plain[i] !== rich.paragraphs[i]) { rich.valid = false; rich.plainFallback = plain; return rich; }
  }
  rich.extras = enrichRichExtras(book, chapter, rich.extras, cacheDependencies);
  rich.cacheDependencies=cacheDependencies;
  if (!rich.paragraphs.length && !rich.extras.some((extra: EpubRichExtra): boolean => extra.kind === 'image')) { rich.valid = false; rich.plainFallback = plain; }
  return rich;
}

/** Resolve only links into this book's indexed spine; never launch URLs or files. */
export function resolveEpubLink(book: Book, currentChapter: number, rawHref: string): BookAnchor | null {
  if (book.format !== 'epub' || currentChapter < 0 || currentChapter >= book.chapters.length) { return null; }
  const href = epubInternalHref(rawHref); if (!href) { return null; }
  try {
    const source = book.chapters[currentChapter]; const hash = href.indexOf('#');
    const relative = hash >= 0 ? href.substring(0, hash) : href;
    const path = relative ? resolve(book.cache, chapterDir(book, source), relative) : source.path;
    const index = book.chapters.findIndex((chapter: Chapter) => chapter.path === path);
    if (index < 0) { return null; }
    const result = new BookAnchor(); result.chapter = index;
    if (hash >= 0 && href.substring(hash + 1)) {
      const fragment = decodeURIComponent(href.substring(hash + 1));
      const target = extractEpubText(readText(path)).anchors.get(fragment);
      if (!target) { return null; }
      result.paragraph = target.paragraph; result.character = target.character;
    }
    return result;
  } catch (_) { return null; }
}
/** Preserve actual source positions when stricter heading rules merge old false chapters. */
export function remapBookAnchors(old: Book, rebuilt: Book, anchors: BookAnchor[]): BookAnchor[] {
  if (!textBookFormat(old.format) || !textBookFormat(rebuilt.format)) {
    if (old.id !== rebuilt.id || !(old.format===rebuilt.format || isComicFormat(old.format)&&isComicFormat(rebuilt.format))) { throw new Error('Fixed-page source identity mismatch'); }
    const byPath=new Map<string,number>();
    for(let i=0;i<rebuilt.chapters.length;i++){byPath.set(rebuilt.chapters[i].path,i);}
    return anchors.map((anchor:BookAnchor):BookAnchor=>{
      const source=old.chapters[anchor.chapter];const index=source?byPath.get(source.path):undefined;
      if(index===undefined||anchor.paragraph!==0||anchor.character!==0){throw new Error('Fixed-page position missing');}
      const result=new BookAnchor();result.chapter=index;return result;
    });
  }
  if (isMobiFormat(old.format) || isMobiFormat(rebuilt.format)) {
    // Immutable source SHA + exact section and same parser epoch; never
    // pretend a new parser's paragraph coordinates match old annotations.
    if(old.id!==rebuilt.id||!equivalentBookFormat(old.format,rebuilt.format)||old.parserVersion!==rebuilt.parserVersion){throw new Error('MOBI source position cannot be remapped');}
    const paths=new Map<string,number>();for(let i=0;i<rebuilt.chapters.length;i++){paths.set(rebuilt.chapters[i].path,i);}
    return anchors.map((anchor:BookAnchor):BookAnchor=>{const prior=old.chapters[anchor.chapter];const mapped=prior?paths.get(prior.path):undefined;if(mapped===undefined||prior.start!==rebuilt.chapters[mapped].start||prior.end!==rebuilt.chapters[mapped].end){throw new Error('MOBI section changed');}const next=new BookAnchor();next.chapter=mapped;next.paragraph=anchor.paragraph;next.character=anchor.character;return next;});
  }
  if (old.format === 'epub') {
    // EPUB v5 adds image-only spine entries. Match each previous occurrence
    // by its exact relative package path; duplicate itemrefs may be intentional.
    const relative = (book: Book, path: string): string => {
      const prefix = book.cache ? book.cache + '/' : '';
      return prefix && path.startsWith(prefix) ? path.substring(prefix.length) : path;
    };
    const destinations = new Map<string, number[]>();
    for (let i = 0; i < rebuilt.chapters.length; i++) {
      const key = relative(rebuilt, rebuilt.chapters[i].path);
      const indices = destinations.get(key) || [];
      indices.push(i); destinations.set(key, indices);
    }
    const consumed = new Map<string, number>();
    const mapping: number[] = [];
    for (const chapter of old.chapters) {
      const key = relative(old, chapter.path);
      const occurrence = consumed.get(key) || 0;
      const indices = destinations.get(key);
      if (indices === undefined || occurrence >= indices.length) { throw new Error('EPUB chapter mapping failed'); }
      mapping.push(indices[occurrence]); consumed.set(key, occurrence + 1);
    }
    return anchors.map((anchor: BookAnchor): BookAnchor => {
      const next = new BookAnchor();
      if (!mapping.length) { return next; }
      if (!Number.isInteger(anchor.chapter) || anchor.chapter < 0 || anchor.chapter >= mapping.length) { throw new Error('EPUB reading anchor mapping failed'); }
      next.chapter = mapping[anchor.chapter]; next.paragraph = anchor.paragraph; next.character = anchor.character;
      return next;
    });
  }
  const file = fs.openSync(rebuilt.uri, fs.OpenMode.READ_ONLY);
  // Identical byte ranges need no text read or remap (common for v4→v6).
  const unchanged: Map<string, number> = new Map();
  for (let i = 0; i < rebuilt.chapters.length; i++) { unchanged.set(rebuilt.chapters[i].start + ':' + rebuilt.chapters[i].end, i); }
  const cache: Map<string, TxtRemapSource> = new Map();
  const read = (chapter: Chapter): TxtRemapSource => {
    const key = chapter.start + ':' + chapter.end; const prior = cache.get(key);
    if (prior) { cache.delete(key); cache.set(key, prior); return prior; }
    const next = new TxtRemapSource(); next.bytes = readBytes(file.fd, chapter.start, chapter.end - chapter.start);
    if (next.bytes.length !== chapter.end - chapter.start) { throw new Error('TXT source changed during migration'); }
    next.text = decode(next.bytes, rebuilt.encoding); next.points = paragraphSlices(next.text);
    if (cache.size >= 2) { const first = cache.keys().next().value as string; cache.delete(first); }
    cache.set(key, next); return next;
  };
  try {
    if (old.id && rebuilt.id && old.id !== rebuilt.id) { throw new Error('TXT source identity changed during migration'); }
    if (rebuilt.fingerprint) { const stat = fs.statSync(file.fd); if (stat.size + ':' + stat.mtime !== rebuilt.fingerprint) { throw new Error('TXT source changed during migration'); } }
    const result = anchors.map((anchor: BookAnchor): BookAnchor => {
      const next = new BookAnchor(); const previous = old.chapters[anchor.chapter];
      if (!previous || !rebuilt.chapters.length) { throw new Error('TXT reading anchor mapping failed'); }
      const same = unchanged.get(previous.start + ':' + previous.end);
      if (same !== undefined) { next.chapter = same; next.paragraph = anchor.paragraph; next.character = anchor.character; return next; }
      const original = read(previous);
      const line: TxtLineAnchor = txtAnchorLine(original.bytes, original.text, anchor.paragraph, anchor.character, original.points, rebuilt.encoding);
      const absolute = previous.start + line.byteOffset;
      next.chapter = rebuilt.chapters.findIndex((chapter: Chapter): boolean => chapter.start <= absolute && chapter.end > absolute);
      if (next.chapter < 0) { throw new Error('TXT reading anchor source range missing'); }
      const chapter = rebuilt.chapters[next.chapter]; const current = read(chapter);
      const located: TxtTextAnchor = txtAnchorAtLine(current.bytes, current.text, absolute - chapter.start, line, current.points, rebuilt.encoding);
      next.paragraph = located.paragraph; next.character = located.character; return next;
    });
    if (rebuilt.fingerprint) { const stat = fs.statSync(file.fd); if (stat.size + ':' + stat.mtime !== rebuilt.fingerprint) { throw new Error('TXT source changed during migration'); } }
    return result;
  } finally { fs.closeSync(file); }
}
export function scanFolder(uri: string,active:()=>boolean=():boolean=>true): string[] {
  if(!active()){throw new Error('导入已停止');}
  const root = fs.openSync(uri, fs.OpenMode.READ_ONLY);
  try {
    let files:string[];
    try {
      // Native suffix filtering avoids materializing unrelated files in JS.
      // OR-match every ASCII case spelling; keep recursion unrestricted.
      files=fs.listFileSync(root.path,{recursion:true,listNum:0,filter:{suffix:bookFileSuffixes()}});
    } catch (e) {
      const code=(e as BusinessError).code;
      if(code!==undefined&&code!==13900020&&code!==801){throw e as Error;}
      // A provider that cannot apply a native filter still enumerates every
      // entry, never silently reverting to the obsolete 2000-entry cap.
      files=fs.listFileSync(root.path,{recursion:true,listNum:0});
    }
    const books:string[]=[];
    for(const path of files){if(!active()){throw new Error('导入已停止');}if(bookFormatFromName(path))books.push(joinSource(uri,path));}
    return books;
  } finally { fs.closeSync(root); }
}
function bookFileSuffixes():string[] {
  const suffixes:string[]=[];
  for(const extension of BOOK_EXTENSIONS){
    let variants:string[]=['.'];
    for(let i=0;i<extension.length;i++){
      const next:string[]=[];const ch=extension[i];
      for(const prefix of variants){next.push(prefix+ch);next.push(prefix+ch.toUpperCase());}
      variants=next;
    }
    variants.forEach((value:string):void=>{suffixes.push(value);});
  }
  return suffixes;
}
function joinSource(root: string, relative: string): string {
  const path = relative.replace(/^\/+/, '');
  return root.replace(/\/$/, '') + '/' + (root.startsWith('/') ? path : path.split('/').map((segment: string) => encodeURIComponent(segment)).join('/'));
}
export function authorizedSource(uri: string, rootUri: string): string {
  if (!rootUri || !uri.startsWith('/')) { return uri; }
  const root = fs.openSync(rootUri, fs.OpenMode.READ_ONLY);
  try {
    const prefix = root.path.replace(/\/$/, '') + '/';
    if (!uri.startsWith(prefix)) { throw new Error('书籍不在已连接文件夹中'); }
    return joinSource(rootUri, uri.substring(prefix.length));
  } finally { fs.closeSync(root); }
}
export function sourceInfo(uri: string): string {
  const file = fs.openSync(uri, fs.OpenMode.READ_ONLY);
  try { const stat = fs.statSync(file.fd); return stat.size + ':' + stat.mtime; }
  finally { fs.closeSync(file); }
}
/** Reconstruct and verify a cached EPUB's manifest identity against actual
 * current app chapter paths; never trust Duokan-provided paths as file paths. */
export class DuokanEpubIdentity {
  manifestId:string=''; path:string=''; rawSpineIndex:number=-1;
}
export function duokanEpubSpine(book: Book, cacheRoot: string): DuokanEpubIdentity[] {
  if(!/^[a-f0-9]{64}$/.test(book.id)||book.cache!==cacheRoot+'/'+book.id||!fs.accessSync(book.cache+'/.ready'))throw new Error('EPUB cache unavailable');
  const opfPath=epubPackagePath(book.cache),opf=readText(opfPath),base=opfPath.substring(book.cache.length+1,opfPath.lastIndexOf('/'));
  const paths=new Map<string,string>();
  for(const item of opf.match(/<(?:\w+:)?item\b[^>]*>/gi)||[]){
    const id=attr(item,'id');if(!id||paths.has(id))throw new Error('Ambiguous EPUB manifest');
    paths.set(id,resolve(book.cache,base,attr(item,'href')));
  }
  const refs=opf.match(/<(?:\w+:)?itemref\b[^>]*>/gi)||[],result:DuokanEpubIdentity[]=[];
  for(const c of book.chapters){
    let match=-1;let id='';
    for(let i=0;i<refs.length;i++){
      if(attr(refs[i],'linear')==='no')continue;
      const refId=attr(refs[i],'idref');if(paths.get(refId)!==c.path)continue;
      if(match>=0)throw new Error('Ambiguous EPUB spine');
      match=i;id=refId;
    }
    if(match<0||!c.path.startsWith(book.cache+'/'))throw new Error('EPUB chapter not verified');
    const row=new DuokanEpubIdentity();
    row.manifestId=id;row.path=c.path.substring(book.cache.length+1);row.rawSpineIndex=match;result.push(row);
  }
  return result;
}

// Export owns one read-only TXT source descriptor and checks its identity
// before/after traversal. Reuse exactly the ordinary chapter parser here.
export function loadTxtExportChapter(book: Book, index: number, fd: number): string[] {
  if (book.format !== 'txt' || index < 0 || index >= book.chapters.length) { throw new Error('Invalid TXT export chapter'); }
  const chapter=book.chapters[index];
  const length=chapter.end-chapter.start;
  if (!Number.isSafeInteger(chapter.start)||chapter.start<0||!Number.isSafeInteger(length)||length<0||length>67108864) {
    throw new Error('Invalid TXT export chapter range');
  }
  if(length===0){return ['本节没有文字内容。'];}
  const bytes=readBytes(fd,chapter.start,length);
  if(bytes.length!==length){throw new Error('Incomplete TXT export chapter');}
  const result=paragraphSlices(decode(bytes,book.encoding)).map((slice):string=>slice.text);
  return result.length?result:['本节没有文字内容。'];
}

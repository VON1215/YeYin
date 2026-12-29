import { selectWorkTitle, explicitTxtWorkTitle, BOOK_TITLE_METADATA } from '../model/BookFilenameTitle';
import { fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { zlib } from '@kit.BasicServicesKit';
import { Book, Chapter, BookAnchor, EPUB_PARSER_VERSION } from '../model/Books';
import {
  EPUB_TOC_VERSION,
  decodeNcxText,
  EpubTocEntry,
  EpubTocLanding,
  EpubTocNode,
  flatTocEntries,
  flattenEpubTocCandidate,
  generatedEpubTitle,
  parseNavNodes,
  parseNcxNodes
} from '../model/EpubToc';
import { EpubTextAnchor, extractEpubText, htmlText } from './EpubText';
import { EpubRichChapter, EpubRichExtra, extractEpubRich, imageDimensions, epubInternalHref } from '../model/EpubRichText';
import { HeadingMatch, chapterHeadings, paragraphSlices, txtChapterRanges } from './TxtStructure';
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
function readTxtHead(fd: number, size: number): TxtHeadInfo {
  const sample = readBytes(fd, 0, Math.min(size, 4096));
  if (sample[0] === 0xff || sample[0] === 0xfe) { throw new Error('请先将 TXT 转为 UTF-8 或 GB18030 编码'); }
  const probe = decode(sample);
  const head = new TxtHeadInfo();
  head.encoding = probe.substring(0, Math.max(0, probe.length - 4)).includes('\ufffd') ? 'gb18030' : 'utf-8';
  head.contentStart = sample[0] === 0xef && sample[1] === 0xbb && sample[2] === 0xbf ? 3 : 0;
  return head;
}
function txtAuthorFromHead(fd: number, size: number, head: TxtHeadInfo): string {
  const authorPreviewSize = Math.min(TXT_AUTHOR_PREVIEW_BYTES, size - head.contentStart);
  if (authorPreviewSize <= 0) { return ''; }
  const authorPreview = decode(readBytes(fd, head.contentStart, authorPreviewSize), head.encoding);
  const authorHeadings = chapterHeadings(authorPreview);
  return extractTxtAuthor(authorPreview, authorHeadings.length ? authorHeadings[0].offset : -1);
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
function scanTxt(book: Book, fd: number, size: number): void {
  const head = readTxtHead(fd, size);
  book.encoding = head.encoding;
  let position = head.contentStart;
  const titlePreviewSize = Math.min(4096, size-head.contentStart);
  if (titlePreviewSize > 0) {
    let preview=decode(readBytes(fd,head.contentStart,titlePreviewSize),head.encoding);
    if (titlePreviewSize<size-head.contentStart) { preview=preview.substring(0,Math.max(0,preview.lastIndexOf('\n')+1)); }
    const title=explicitTxtWorkTitle(preview);
    if (title) { book.title=title;book.titleSource=BOOK_TITLE_METADATA; }
  }
  const author = txtAuthorFromHead(fd, size, head);
  if (author) { book.author = author; }
  book.authorVersion = TXT_AUTHOR_VERSION;
  const contentStart = position; const headings: HeadingMatch[] = [];
  let hasPreface = false; let startsAtLineBoundary = true;
  while (position < size) {
    const chunk = readBytes(fd, position, Math.min(65536, size - position));
    let length = chunk.length;
    // LF is a standalone byte in both supported encodings. Finish at the
    // last full line even when it is near the beginning of this block.
    // A line longer than a complete block can never be a heading.
    if (position + length < size) {
      const lastLF = chunk.lastIndexOf(10);
      if (lastLF >= 0) { length = lastLF + 1; }
    }
    if (length <= 0) { throw new Error('无法解析 TXT'); }
    const endsAtLineBoundary = chunk[length - 1] === 10 || position + length === size;
    let start = 0;
    if (!startsAtLineBoundary) {
      const firstLF = chunk.indexOf(10);
      start = firstLF >= 0 && firstLF < length ? firstLF + 1 : length;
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
        const nextByte = chunk.indexOf(10, byteAt);
        if (nextText < 0 || nextText >= found.offset || nextByte < 0 || nextByte >= length) { throw new Error('TXT 章节位置无效'); }
        textAt = nextText + 1; byteAt = nextByte + 1;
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
async function scanEpub(book: Book, filePath: string, fd: number, size: number, cacheRoot: string): Promise<void> {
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
  const chapterAnchors: Map<number, Map<string, EpubTextAnchor>> = new Map();
  const refs = opf.match(/<(?:\w+:)?itemref\b[^>]*>/gi) || [];
  for (const ref of refs) {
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
    const heading = /<(?:\w+:)?h[1-3]\b[^>]*>([\s\S]*?)<\/(?:\w+:)?h[1-3]>/i.exec(html) || /<(?:\w+:)?title\b[^>]*>([\s\S]*?)<\/(?:\w+:)?title>/i.exec(html);
    if (heading && htmlText(heading[1])) { chapter.title = htmlText(heading[1]).substring(0, 80); }
    book.chapters.push(chapter);
    chapterAnchors.set(book.chapters.length - 1, extracted.anchors);
    chapterPaths.push(chapter.path);
    chapterTitles.push(chapter.title);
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
      tocEntries = flattenEpubTocCandidate(ncxNodes, resolveTocHref, chapterPaths, chapterTitles, resolveTocAnchor);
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
      tocEntries = flattenEpubTocCandidate(navNodes, resolveNavHref, chapterPaths, chapterTitles, resolveTocAnchor);
    } catch (_) { tocEntries = null; }
  }
  // A damaged or missing navigation source must never make a readable book fail to import.
  book.toc = tocEntries !== null ? tocEntries : flatTocEntries(chapterTitles);
  for (const entry of book.toc) {
    if (entry.chapter >= 0 && entry.paragraph === 0 && entry.character === 0 && !entry.group && generatedEpubTitle(book.chapters[entry.chapter].title) && !generatedEpubTitle(entry.title)) { book.chapters[entry.chapter].title = entry.title; }
  }
  book.tocVersion = EPUB_TOC_VERSION;
  const ready = fs.openSync(book.cache + '/.ready', fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY);
  fs.closeSync(ready);
}
async function contentId(fd: number, size: number): Promise<string> {
  const md = cryptoFramework.createMd('SHA256');
  for (let position = 0; position < size; position += 262144) { await md.update({ data: readBytes(fd, position, Math.min(262144, size - position)) }); }
  return Array.from((await md.digest()).data).map((value: number) => value.toString(16).padStart(2, '0')).join('');
}
export async function bookIdentity(uri: string): Promise<string> {
  const file = fs.openSync(uri, fs.OpenMode.READ_ONLY);
  try {
    const before = fs.statSync(file.fd); const size = before.size;
    if (size <= 0 || size > 67108864) { throw new Error('首版支持 64 MB 以内的 TXT/EPUB'); }
    const id = await contentId(file.fd, size); const after = fs.statSync(file.fd);
    if (size !== after.size || before.mtime !== after.mtime) { throw new Error('导入期间文件发生变化，请重试'); }
    return id;
  } finally { fs.closeSync(file); }
}
export async function indexBook(uri: string, name: string, cacheRoot: string, identity: string = ''): Promise<Book> {
  const file = fs.openSync(uri, fs.OpenMode.READ_ONLY);
  try {
    const size = fs.statSync(file.fd).size;
    if (size <= 0 || size > 67108864) { throw new Error('首版支持 64 MB 以内的 TXT/EPUB'); }
    const book = new Book();
    book.id = /^[a-f0-9]{64}$/.test(identity) ? identity : await contentId(file.fd, size);
    book.uri = uri; const initialTitle = selectWorkTitle('',name); book.title=initialTitle.title; book.titleSource=initialTitle.source;
    book.format = /\.epub$/i.test(name) ? 'epub' : 'txt';
    if (book.format === 'txt') { scanTxt(book, file.fd, size); }
    else { await scanEpub(book, file.path, file.fd, size, cacheRoot); }
    if (fs.statSync(file.fd).size !== size) { throw new Error('导入期间文件发生变化，请重试'); }
    return book;
  } finally { fs.closeSync(file); }
}
export function loadChapter(book: Book, index: number): string[] {
  const observed = book.fingerprint ? sourceInfo(book.uri) : '';
  if (book.fingerprint && observed !== book.fingerprint) { throw new Error('原文件已更改，请重新导入以更新索引'); }
  const chapter = book.chapters[index];
  if (book.format === 'epub') {
    const extracted = extractEpubText(readText(chapter.path));
    return extracted.paragraphs;
  }
  let text = '';
  const file = fs.openSync(book.uri, fs.OpenMode.READ_ONLY);
  try {
    const bytes = readBytes(file.fd, chapter.start, chapter.end - chapter.start);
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
const richImageSizeCache: Map<string, number[]> = new Map();

function chapterDir(book: Book, chapter: Chapter): string {
  const prefix = book.cache.endsWith('/') ? book.cache : book.cache + '/';
  const relative = chapter.path.startsWith(prefix) ? chapter.path.substring(prefix.length) : chapter.path;
  const slash = relative.lastIndexOf('/');
  return slash >= 0 ? relative.substring(0, slash) : '';
}

function richStyles(book: Book, chapter: Chapter, html: string): string[] {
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
        if (fs.accessSync(path)) { styles.push(readText(path, RICH_CSS_MAX_BYTES)); }
      } catch (_) { /* missing or unsafe stylesheet: fall back to default styling */ }
    }
    link = links.exec(html);
  }
  return styles;
}

function richImageHeader(path: string, size: number): Uint8Array {
  const file = fs.openSync(path, fs.OpenMode.READ_ONLY);
  try { return readBytes(file.fd, 0, Math.min(size, RICH_IMAGE_HEADER_BYTES)); }
  finally { fs.closeSync(file); }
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

function enrichRichExtras(book: Book, chapter: Chapter, extras: EpubRichExtra[]): EpubRichExtra[] {
  const base = chapterDir(book, chapter);
  const kept: EpubRichExtra[] = [];
  for (const extra of extras) {
    if (extra.kind !== 'image') { kept.push(extra); continue; }
    try {
      const src = extra.src.split('?')[0].split('#')[0];
      if (!src) { continue; }
      const path = resolve(book.cache, base, src);
      if (!fs.accessSync(path)) { continue; }
      const stat = fs.statSync(path);
      if (stat.size <= 0 || stat.size > RICH_IMAGE_MAX_BYTES) { continue; }
      let dims = richImageSizeCache.get(path);
      if (dims === undefined) {
        const size = imageDimensions(richImageHeader(path, stat.size));
        dims = [size.width, size.height];
        richImageSizeCache.set(path, dims);
      }
      if (dims[0] <= 0 || dims[1] <= 0) { continue; }
      extra.path = richImageDisplayPath(book, path);
      extra.imageWidth = dims[0];
      extra.imageHeight = dims[1];
      kept.push(extra);
    } catch (_) { /* an unreadable illustration must never hide the chapter text */ }
  }
  return kept;
}

export function loadChapterRich(book: Book, index: number): EpubRichChapter {
  const empty = new EpubRichChapter();
  if (book.format !== 'epub' || index < 0 || index >= book.chapters.length) { return empty; }
  const observed = book.fingerprint ? sourceInfo(book.uri) : '';
  if (book.fingerprint && observed !== book.fingerprint) { throw new Error('原文件已更改，请重新导入以更新索引'); }
  const chapter = book.chapters[index];
  const html = readText(chapter.path);
  const rich = extractEpubRich(html, richStyles(book, chapter, html));
  if (!rich.valid) { return rich; }
  const plain = extractEpubText(html).paragraphs;
  if (plain.length !== rich.paragraphs.length) { rich.valid = false; return rich; }
  for (let i = 0; i < plain.length; i++) {
    if (plain[i] !== rich.paragraphs[i]) { rich.valid = false; return rich; }
  }
  rich.extras = enrichRichExtras(book, chapter, rich.extras);
  if (!rich.paragraphs.length && !rich.extras.some((extra: EpubRichExtra): boolean => extra.kind === 'image')) { rich.valid = false; }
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
  const file = fs.openSync(rebuilt.uri, fs.OpenMode.READ_ONLY); const texts: Map<string, string> = new Map(); const encoder = util.TextEncoder.create(rebuilt.encoding);
  const read = (chapter: Chapter): string => { const key = chapter.start + ':' + chapter.end; let text = texts.get(key); if (text === undefined) { text = decode(readBytes(file.fd, chapter.start, chapter.end - chapter.start), rebuilt.encoding); texts.set(key, text); } return text; };
  try {
    return anchors.map((anchor: BookAnchor): BookAnchor => {
      const next = new BookAnchor(); const previous = old.chapters[anchor.chapter]; if (!previous) { return next; }
      const text = read(previous); const spans = paragraphSlices(text); const span = spans[Math.min(Math.max(0, anchor.paragraph), spans.length - 1)];
      const offset = span ? span.offset + Math.min(span.text.length, Math.max(0, Math.floor(anchor.character))) : 0;
      const absolute = previous.start + (offset > 0 ? encoder.encodeInto(text.substring(0, offset)).length : 0);
      if (!rebuilt.chapters.length) { return next; }
      const last = rebuilt.chapters[rebuilt.chapters.length - 1];
      // A reading position at EOF belongs to the final chapter. end is
      // exclusive for ranges but a character anchor may equal that end.
      next.chapter = absolute >= last.end ? rebuilt.chapters.length - 1 :
        Math.max(0, rebuilt.chapters.findIndex((chapter: Chapter) => chapter.start <= absolute && chapter.end > absolute));
      const chapter = rebuilt.chapters[next.chapter];
      const prefixEnd = Math.min(chapter.end, absolute);
      const prefix = prefixEnd > chapter.start ? decode(readBytes(file.fd, chapter.start, prefixEnd - chapter.start), rebuilt.encoding).length : 0;
      const positions = paragraphSlices(read(chapter));
      for (let index = 0; index < positions.length && positions[index].offset <= prefix; index++) { next.paragraph = index; }
      const position = positions[next.paragraph]; next.character = position ? Math.min(position.text.length, Math.max(0, prefix - position.offset)) : 0; return next;
    });
  } finally { fs.closeSync(file); }
}
export function scanFolder(uri: string): string[] {
  const root = fs.openSync(uri, fs.OpenMode.READ_ONLY);
  try {
    const files = fs.listFileSync(root.path, { recursion: true, listNum: 2000 });
    return files.filter((path: string) => /\.(txt|epub)$/i.test(path)).map((path: string) => joinSource(uri, path));
  } finally { fs.closeSync(root); }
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

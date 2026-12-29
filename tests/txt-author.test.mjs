import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractTxtAuthor,
  TXT_AUTHOR_PREVIEW_BYTES,
  TXT_AUTHOR_VERSION,
  txtAuthorNeedsScan,
} from '../entry/src/main/ets/service/TxtMetadata.ts';
import { chapterHeadings } from '../entry/src/main/ets/service/TxtStructure.ts';

const sourceRoot = fileURLToPath(new URL('../entry/src/main/ets/', import.meta.url));
const readSource = (...parts) => readFileSync(join(sourceRoot, ...parts), 'utf8').replace(/\r\n/g, '\n');
const parsing = readSource('service', 'BookParsing.ets');
const library = readSource('service', 'Library.ets');
const books = readSource('model', 'Books.ets');
const index = readSource('pages', 'Index.ets');
const metadata = readSource('service', 'TxtMetadata.ts');

function between(source, startToken, endToken) {
  const start = source.indexOf(startToken);
  const end = source.indexOf(endToken, start + startToken.length);
  assert.ok(start >= 0 && end > start, `could not slice ${startToken}`);
  return source.slice(start, end);
}

function firstHeadingStop(text) {
  const headings = chapterHeadings(text);
  return headings.length ? headings[0].offset : -1;
}

function extractAtBookHead(text) {
  return extractTxtAuthor(text, firstHeadingStop(text));
}

test('TXT author labels and role suffixes accept common Chinese bylines', () => {
  const cases = [
    ['作者：余华', '余华'], ['作者: 余华', '余华'], ['作者 余华', '余华'],
    ['作 者：余 华', '余华'], ['作　者：余　华', '余华'], ['本书作者：余华', '余华'],
    ['著者：钱钟书', '钱钟书'], ['编者：巴金', '巴金'], ['主编：张三', '张三'], ['编著：李四', '李四'],
    ['余华 著', '余华'], ['余华著', '余华'], ['余华 编著', '余华'], ['余华 主编', '余华'],
    ['余华主编', '余华'], ['李四 原著', '李四'], ['王五 编译', '王五'],
    ['赵六 等 著', '赵六'], ['钱七等编著', '钱七'], ['余华（著）', '余华'], ['余华/著', '余华'],
    ['作者：余华。', '余华'], ['余华 著。', '余华'], ['作者：余华，著', '余华'], ['作者：袁了凡', '袁了凡'],
    ['作者：余华，等', '余华'], ['作者：余华,等著', '余华'], ['作者：张三、李四等', '张三、李四'],
    ['余华〔著〕', '余华'], ['作者：余华【著】', '余华'],
  ];
  for (const [text, expected] of cases) { assert.equal(extractTxtAuthor(text), expected, text); }
});

test('TXT author titles, quotes, decorations and multiline layouts stay readable', () => {
  const cases = [
    ['《活着》 余华 著', '余华'], ['《活着》作者：余华', '余华'], ['“活着” 余华 著', '余华'],
    ['作者：“余华”', '余华'], ['【作者：余华】', '余华'], ['——— 余华 著 ———', '余华'],
    ['…… 余华 著 ……', '余华'], ['作者：余华（著）', '余华'],
    ['书名：《活着》\n作者：余华', '余华'], ['作者：\n\n张三', '张三'], ['作者\n张三', '张三'],
    ['余华\n著', '余华'], ['\ufeff作者：余华\r\n', '余华'],
    ['（美）海明威 著', '海明威'], ['[美] 海明威 著', '海明威'], ['作者：[美] 海明威', '海明威'],
    ['作者：【美】海明威', '海明威'], ['作者：J.K.罗琳', 'J.K.罗琳'], ['作者：乔治·奥威尔', '乔治·奥威尔'],
    ['Author: Jane Austen', 'Jane Austen'], ['author: J. K. Rowling', 'J. K. Rowling'],
    ['J. K. Rowling 著', 'J. K. Rowling'], ['张三、李四 著', '张三、李四'], ['作者：张三、李四', '张三、李四'],
    ['作者：张三丰', '张三丰'], ['作者：佚名', '佚名'],
    ['作者：“余华”。', '余华'], ['【作者：余华】。', '余华'], ['《活着》 余华 著。', '余华'],
    ["Author: O'Brien", "O'Brien"],
    ['作者：陀思妥耶夫斯基', '陀思妥耶夫斯基'], ['作者：奥斯特洛夫斯基', '奥斯特洛夫斯基'],
  ];
  for (const [text, expected] of cases) { assert.equal(extractTxtAuthor(text), expected, text); }
});

test('TXT body mentions and non-author credits are not mistaken for the author', () => {
  const cases = [
    '作者说：“读书是好事。”', '作者认为这本书值得一读。', '作者在书中讲述了自己的经历。',
    '作者：在书中讲述自己经历', '作者：张三认为', '作者：张三 记者', '作者：张三 译',
    '作者：张三，记者', '作者：张三的', '作者：我们', '作者：自己', '作者：123',
    '记者：张三', '责任编辑：李四', '作者简介', '作者的话：余华', '版权信息：作者：余华',
    '某报记者：张三', '张三说', '作者：张三说', '作者：张三工作室', '作者：本书编写组',
    '作者：王小明 绘', '作者：王小明 后记', '作者：王小明 序', '作者：王小明 导读',
    '作者：A Guide to Reading', 'Author: This is a book', 'Author: The Little Prince',
    'Author: Anonymous', '作者：A', '作者：著', '作者：', '著', '《活着》', '', '   ', '\ufeff',
    '作者：张三写了书', 'Author: de la', 'Author: A',
    '作者：在书中讲述自己经历', '作者：这是一个很长的句子', '作者：一段很有意思的话',
    '作者：张三 推荐', '作者：张三 审校', '作者：张三 注',
  ];
  for (const text of cases) { assert.equal(extractTxtAuthor(text), '', JSON.stringify(text)); }
});

test('TXT author scanning is bounded to the book head and stops at the first body heading', () => {
  assert.equal(extractTxtAuthor('正'.repeat(6000) + '\n作者：余华'), '');
  assert.equal(extractTxtAuthor('正'.repeat(5994) + '\n作者：余华'), '余华');
  assert.equal(extractTxtAuthor('正'.repeat(5995) + '\n作者：余华'), '');
  const at80 = Array.from({ length: 79 }, () => '正文。').join('\n') + '\n作者：余华';
  const past80 = Array.from({ length: 80 }, () => '正文。').join('\n') + '\n作者：余华';
  assert.equal(extractTxtAuthor(at80), '余华');
  assert.equal(extractTxtAuthor(past80), '');
  assert.equal(extractTxtAuthor('作者：余华', 0), '');
  assert.equal(extractTxtAuthor('作者：余华', 99999), '余华');
  assert.equal(extractTxtAuthor('作者：余华', 2), '');
  assert.equal(extractAtBookHead('第一章 起点\n作者：张三'), '');
  assert.equal(extractAtBookHead('写在前面\n作者：余华\n\n第一章 起点\n正文'), '余华');
  assert.equal(extractAtBookHead('作者：余华\n第一章 起点\n正文'), '余华');
  const huge = '正文。'.repeat(200000) + '\n作者：余华';
  const started = Date.now();
  assert.equal(extractTxtAuthor(huge), '');
  assert.equal(extractTxtAuthor('作者：余华\n' + '正文。'.repeat(200000)), '余华');
  assert.ok(Date.now() - started < 1000, 'author extraction should not scan a large body');
});

test('TXT metadata module is pure and exposes bounded preview constants', () => {
  assert.equal(TXT_AUTHOR_VERSION, 1);
  assert.equal(TXT_AUTHOR_PREVIEW_BYTES, 32768);
  assert.ok(!/^\s*import\s/m.test(metadata), 'TxtMetadata must stay importable by plain Node');
  assert.match(metadata, /export function extractTxtAuthor\(text: string, stopAt: number = -1\): string/);
  assert.equal(txtAuthorNeedsScan('txt', 0), true);
  assert.equal(txtAuthorNeedsScan('txt', undefined), true);
  assert.equal(txtAuthorNeedsScan('txt', TXT_AUTHOR_VERSION), false);
  assert.equal(txtAuthorNeedsScan('epub', 0), false);
});

test('public-domain TXT head samples keep author extraction independent of private books', () => {
  const samples = [
    ['《爱莲说》\n作者：周敦颐\n\n水陆草木之花，可爱者甚蕃。', '周敦颐'],
    ['《故乡》\n作者：鲁迅\n\n第一章 回乡\n深冬的早晨，我回到故乡。', '鲁迅'],
    ['《红楼梦》\n作者：曹雪芹\n\n第一回 甄士隐梦幻识通灵\n此开卷第一回也。', '曹雪芹'],
    ['Pride and Prejudice\nAuthor: Jane Austen\n\nChapter 1\nIt is a truth universally acknowledged.', 'Jane Austen'],
  ];
  for (const [text, expected] of samples) { assert.equal(extractAtBookHead(text), expected, text); }
});

test('BookParsing scans a bounded TXT head for author without touching EPUB creator', () => {
  assert.match(parsing, /import \{ extractTxtAuthor, TXT_AUTHOR_PREVIEW_BYTES, TXT_AUTHOR_VERSION \} from '\.\/TxtMetadata';/);
  const scanTxt = between(parsing, 'function scanTxt(', 'async function scanEpub(');
  const previewAt = scanTxt.indexOf('const authorPreviewSize = Math.min(TXT_AUTHOR_PREVIEW_BYTES, size - position);');
  const whileAt = scanTxt.indexOf('while (position < size)');
  assert.ok(previewAt > 0 && previewAt < whileAt, 'author preview must be read once before the chapter scan loop');
  assert.match(scanTxt, /const authorPreview = decode\(readBytes\(fd, position, authorPreviewSize\), book\.encoding\);/);
  assert.match(scanTxt, /const authorHeadings = chapterHeadings\(authorPreview\);/);
  assert.match(scanTxt, /const author = extractTxtAuthor\(authorPreview, authorHeadings\.length \? authorHeadings\[0\]\.offset : -1\);/);
  assert.match(scanTxt, /if \(author\) \{ book\.author = author; \}/);
  const versionAt = scanTxt.indexOf('book.authorVersion = TXT_AUTHOR_VERSION;');
  assert.ok(versionAt > previewAt && versionAt < whileAt, 'TXT author version is recorded on every scanned TXT');
  assert.ok(!scanTxt.includes('readBytes(fd, position, size - position)'), 'author extraction must not read the whole file');
  assert.match(scanTxt, /readBytes\(fd, position, Math\.min\(65536, size - position\)\)/, 'chapter scan remains chunked');

  const epub = parsing.slice(parsing.indexOf('async function scanEpub('));
  assert.match(epub, /book\.author = htmlText\(author\[1\]\);/);
  assert.ok(!epub.includes('extractTxtAuthor') && !epub.includes('authorVersion'), 'EPUB creator remains the only EPUB author source');
});

test('authorVersion migration reaches Books, Library cache paths and folder signatures', () => {
  const bookClass = between(books, 'export class Book {', 'export class Mark {');
  assert.match(bookClass, /author: string = '';\n\s*authorVersion: number = 0;/);
  assert.match(books, /export const PARSER_VERSION: number = 3;/);

  assert.match(library, /import \{ txtAuthorNeedsScan \} from '\.\/TxtMetadata';/);
  const importBlock = between(library, 'static async import(', 'private static anchor(');
  assert.match(importBlock, /const tocCurrent = existing\.format !== 'epub' \|\|/);
  assert.match(importBlock, /const authorCurrent = !txtAuthorNeedsScan\(existing\.format, existing\.authorVersion\);/);
  assert.match(importBlock, /if \(previous\.getLong\(4\) === 0 \|\| \(existing\.parserVersion === PARSER_VERSION && tocCurrent && authorCurrent\)\) \{ return existing; \}/);
  const prepareBlock = between(library, 'static async prepare(', 'static async books(');
  assert.match(prepareBlock, /const tocMissing = book\.format === 'epub' &&/);
  assert.match(prepareBlock, /const authorMissing = txtAuthorNeedsScan\(book\.format, book\.authorVersion\);/);
  assert.match(prepareBlock, /if \(book\.parserVersion !== PARSER_VERSION \|\| uri !== book\.uri \|\| fingerprint !== book\.fingerprint \|\| tocMissing \|\| authorMissing\) \{/);
  const writeRebuilt = between(library, 'private static async writeRebuilt(', 'static async find(');
  assert.match(writeRebuilt, /if \(old && old\.parserVersion !== PARSER_VERSION\) \{/);
  assert.ok(!writeRebuilt.includes('authorVersion'), 'author backfill must not clear turns or cast chapters');

  const signatureLine = index.split('\n').find(line => line.includes('private folderSignature(books: Book[]): string'));
  assert.ok(signatureLine, 'folderSignature must still exist');
  assert.match(signatureLine, /book\.title \+ '\\u0000' \+ book\.author \+ '\\u0000' \+ book\.parserVersion/);
  assert.match(index, /shelfModeShowsAuthor\(this\.shelfType\)/, 'N42 displays the N78 author only in list mode');
  assert.ok(!index.includes("shelfType === 'large'"), 'N42 replaces the old large-cover layout');
});

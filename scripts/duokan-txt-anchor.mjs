import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { chapterHeadings, txtChapterRanges, paragraphSlices, isTxtVolumeHeading, TXT_TOC_VERSION, txtFindLf, txtLastLf, txtLfWidth, txtBomLength } from '../entry/src/main/ets/service/TxtStructure.ts';
import { extractTxtAuthor, TXT_AUTHOR_PREVIEW_BYTES, TXT_AUTHOR_VERSION } from '../entry/src/main/ets/service/TxtMetadata.ts';
import { groupedTxtTocEntries } from '../entry/src/main/ets/model/EpubToc.ts';
import { explicitTxtWorkTitle, BOOK_TITLE_METADATA } from '../entry/src/main/ets/model/BookFilenameTitle.ts';

// Execute the production scanner with an in-memory read-only byte source, as
// round3-book-structure tests do. Refuse malformed/unsupported source encoding.
const production = fs.readFileSync(new URL('../entry/src/main/ets/service/BookParsing.ets', import.meta.url), 'utf8');
const start = production.indexOf('class TxtHeadInfo');
const end = production.indexOf('function epubPackagePath(');
if (start < 0 || end <= start) throw new Error('Unsupported TXT scanner source');
const scanner = stripTypeScriptTypes(production.slice(start, end).replace('export function scanTxtAuthor','function scanTxtAuthor'));
const model = fs.readFileSync(new URL('../entry/src/main/ets/model/Books.ets', import.meta.url), 'utf8');
export const TXT_MIGRATION_PARSER_VERSION = Number(/export const PARSER_VERSION:\s*number\s*=\s*(\d+)/.exec(model)?.[1]);
if (TXT_MIGRATION_PARSER_VERSION !== 7) throw new Error('Revalidate migration adapter for new parser version');
const decode = (bytes, encoding = 'utf-8', fatal = false) => new TextDecoder(encoding, { fatal }).decode(bytes);
export const normalizeSample = text => String(text).replace(/\s+/gu,' ').trim();
export function uniqueTextMatch(text, sample) {
  const target = normalizeSample(sample);
  if (!target) return {reason:'empty-sample'};
  const first = text.indexOf(target);
  if (first < 0) return {reason:'sample-not-found'};
  if (text.indexOf(target, first + 1) >= 0) return {reason:'sample-ambiguous'};
  return {index:first,target};
}
export function analyzeTxt(input) {
  const bytes = Buffer.from(input);
  if (!bytes.length || bytes.length > 67108864) throw new Error('Unsupported source size');
  const book = { encoding:'',author:'',title:'',chapters:[] };
  class Chapter {}
  class HeadingMatch {}
  const context = vm.createContext({book,Chapter,HeadingMatch,txtFindLf,txtLastLf,txtLfWidth,txtBomLength,chapterHeadings,txtChapterRanges,isTxtVolumeHeading,TXT_TOC_VERSION,
    groupedTxtTocEntries,decode,readBytes:(_fd,at,len)=>bytes.subarray(at,at+len),
    extractTxtAuthor,TXT_AUTHOR_PREVIEW_BYTES,TXT_AUTHOR_VERSION,explicitTxtWorkTitle,BOOK_TITLE_METADATA,size:bytes.length});
  vm.runInContext(scanner+'\nscanTxt(book,0,size);',context,{timeout:30000});
  const bom = txtBomLength(bytes,book.encoding);
  const text = decode(bytes.subarray(bom),book.encoding,true);
  if (text.includes('\ufffd')) throw new Error('Ambiguous decoded source');
  const chapters = book.chapters.map(ch => {
    const text = decode(bytes.subarray(ch.start,ch.end),book.encoding,true);
    const points = paragraphSlices(text);
    return {start:ch.start,end:ch.end,title:ch.title,text,points,paras:points.map(p=>p.text)};
  });
  return {bytes,bom,encoding:book.encoding,text,normalized:normalizeSample(text),chapters,parserVersion:TXT_MIGRATION_PARSER_VERSION};
}
export function resolveTxtAnchor(analysis, range, sample, type='BOOKMARK', {allowExactRepeatedSpan=false}={}) {
  const {bytes,bom,encoding,text,normalized,chapters} = analysis;
  if (!Array.isArray(range) || range.length !== 2) return {reason:'invalid-range'};
  const offset=range[0]?.byte_offset, finish=range[1]?.byte_offset;
  if (!Number.isSafeInteger(offset)||!Number.isSafeInteger(finish)||offset<bom||offset>=bytes.length||finish<offset||finish>bytes.length) return {reason:'invalid-byte-offset'};
  let match=uniqueTextMatch(normalized,sample);
  if (match.reason==='sample-ambiguous'&&allowExactRepeatedSpan&&finish>offset&&typeof sample==='string') {
    // With exact current content identity separately proven, a positive
    // original selection interval uniquely identifies the occurrence even
    // if its text repeats. No whitespace adjustment, guessed span, or
    // zero-length bookmark is accepted by this exception.
    try {if(decode(bytes.subarray(offset,finish),encoding,true)===sample)match={target:normalizeSample(sample)};} catch {}
  }
  if (match.reason) return match;
  let fullOffset,endOffset;
  try {
    fullOffset=decode(bytes.subarray(bom,offset),encoding,true).length;
    endOffset=decode(bytes.subarray(bom,finish),encoding,true).length;
    // The full source decoded strictly; fatal prefix decoding proves this isn't inside an encoded character.
  } catch { return {reason:'offset-not-character-boundary'}; }
  // A bookmark may begin in indentation/newline. The first nonspace is the
  // anchor; never shift forward across non-whitespace content.
  const probe=text.slice(fullOffset,fullOffset+4096+match.target.length*4);
  const skipped = /^\s*/u.exec(probe)?.[0].length ?? 0;
  if (!normalizeSample(probe).startsWith(match.target)) return {reason:'sample-mismatch-at-offset'};
  if (type==='COMMENT') {
    if (finish===offset || normalizeSample(text.slice(fullOffset,endOffset))!==match.target) return {reason:'note-range-mismatch'};
  }
  const actualOffset=fullOffset+skipped;
  const chapter=chapters.findIndex(ch=>offset>=ch.start&&offset<ch.end);
  if (chapter<0) return {reason:'chapter-not-found'};
  const ch=chapters[chapter];
  let chapterOffset;
  try {chapterOffset=decode(bytes.subarray(ch.start,offset),encoding,true).length+skipped;} catch {return {reason:'invalid-chapter-offset'};}
  if (ch.text[chapterOffset]!==text[actualOffset]) return {reason:'chapter-boundary-mismatch'};
  const paragraph=ch.points.findIndex(p=>chapterOffset>=p.offset&&chapterOffset<p.offset+p.text.length);
  if (paragraph<0) return {reason:'paragraph-not-found'};
  const character=chapterOffset-ch.points[paragraph].offset;
  if (character>0&&/[\udc00-\udfff]/.test(ch.points[paragraph].text[character])) return {reason:'split-surrogate'};
  return {anchor:{chapter,paragraph,character},quote:sample};
}

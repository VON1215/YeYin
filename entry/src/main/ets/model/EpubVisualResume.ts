import type { PageBlock, ReadingPage } from '../service/Pagination';
// Device-local visual hint only; source anchor remains authoritative and portable.
export interface EpubVisualBook {
  id: string; fingerprint: string; parserVersion: number; chapter: number; paragraph: number; character: number; lastRead: number;
}
export class EpubVisualResume {
  id: string = ''; fingerprint: string = ''; parserVersion: number = 0;
  chapter: number = 0; paragraph: number = 0; character: number = 0; lastRead: number = 0;
  ordinal: number = -1; kind: string = '';
}
export function epubVisualResumeKey(id: string): string { return 'epubVisualResumeV1:' + id; }
function valid(h: EpubVisualResume): boolean {
  return !!h && typeof h.id === 'string' && h.id.length > 0 && h.id.length <= 256 &&
    typeof h.fingerprint === 'string' && h.fingerprint.length > 0 && h.fingerprint.length <= 512 &&
    Number.isSafeInteger(h.parserVersion) && h.parserVersion > 0 &&
    Number.isSafeInteger(h.chapter) && h.chapter >= 0 && Number.isSafeInteger(h.paragraph) && h.paragraph >= 0 &&
    Number.isFinite(h.character) && h.character >= 0 && Number.isSafeInteger(h.lastRead) && h.lastRead > 0 &&
    Number.isSafeInteger(h.ordinal) && h.ordinal >= 0 && h.ordinal < 1000000 && (h.kind === 'image' || h.kind === 'hr');
}
export function epubVisualResumeMatches(h: EpubVisualResume | undefined, b: EpubVisualBook): boolean {
  return h !== undefined && valid(h) && h.id === b.id && h.fingerprint === b.fingerprint && h.parserVersion === b.parserVersion &&
    h.chapter === b.chapter && h.paragraph === b.paragraph && h.character === (b.character || 0) && h.lastRead === b.lastRead;
}
function matchVisual(b: PageBlock, h: EpubVisualResume): boolean {
  return b.rich && b.richKind === h.kind && b.richExtraIndex === h.ordinal && b.paragraph === h.paragraph &&
    (b.sourceStart >= 0 ? b.sourceStart : b.start) === h.character;
}
export function captureEpubVisualResume(book: EpubVisualBook, blocks: PageBlock[]): EpubVisualResume | undefined {
  if (blocks.length !== 1 || !blocks[0].rich || (blocks[0].richKind !== 'image' && blocks[0].richKind !== 'hr')) { return undefined; }
  const h = new EpubVisualResume(); h.id=book.id; h.fingerprint=book.fingerprint; h.parserVersion=book.parserVersion;
  h.chapter=book.chapter; h.paragraph=book.paragraph; h.character=book.character || 0; h.lastRead=book.lastRead;
  h.ordinal=blocks[0].richExtraIndex; h.kind=blocks[0].richKind;
  return valid(h) && matchVisual(blocks[0],h) ? h : undefined;
}
export function parseEpubVisualResume(raw: string, book: EpubVisualBook): EpubVisualResume | undefined {
  if (!raw || raw.length > 2048) { return undefined; }
  try { const h=JSON.parse(raw) as EpubVisualResume; return epubVisualResumeMatches(h,book) ? h : undefined; } catch (_) { return undefined; }
}
export function findEpubVisualResumePage(h: EpubVisualResume | undefined, book: EpubVisualBook, pages: ReadingPage[], paragraph:number, character:number): number {
  if (!h || !epubVisualResumeMatches(h,book) || paragraph !== h.paragraph || character !== h.character) { return -1; }
  return pages.findIndex((page:ReadingPage):boolean=>page.blocks.some((block:PageBlock):boolean=>matchVisual(block,h)));
}

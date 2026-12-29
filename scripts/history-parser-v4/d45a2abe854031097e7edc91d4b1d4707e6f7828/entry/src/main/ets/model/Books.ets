import { READER_EDGE_DEFAULT_MARGIN } from './ReaderEdgeLayout';
import { EpubTocEntry } from './EpubToc';

export const PARSER_VERSION: number = 4;
// EPUB v5 retains actual image-only spine documents; the chapter index is different.
export const EPUB_PARSER_VERSION: number = 5;
export class BookAnchor { chapter: number = 0; paragraph: number = 0; character: number = 0; }
export class Chapter {
  title: string = '';
  path: string = '';
  start: number = 0;
  end: number = 0;
}
export class Book {
  id: string = '';
  title: string = '';
  titleSource: string = '';
  author: string = '';
  authorVersion: number = 0;
  uri: string = '';
  sourceRoot: string = '';
  parserVersion: number = PARSER_VERSION;
  fingerprint: string = '';
  folderUri: string = '';
  bookCount: number = 0;
  folderPreview: Book[] = [];
  format: string = 'txt';
  encoding: string = 'utf-8';
  cover: string = '';
  cache: string = '';
  chapters: Chapter[] = [];
  tocVersion: number = 0;
  toc: EpubTocEntry[] = [];
  chapter: number = 0;
  paragraph: number = 0;
  character: number = 0;
  lastRead: number = 0;
  importedOrder: number = 0;
}
export class Mark {
  id: string = '';
  bookId: string = '';
  chapter: number = 0;
  paragraph: number = 0;
  quote: string = '';
  character: number = 0;
}
export class Note extends Mark { text: string = ''; }
export class ReadingStyle {
  fontSize: number = 22;
  letterSpacing: number = 0;
  lineSpacing: number = 10;
  paragraphSpacing: number = 14;
  horizontalMargin: number = 24;
  verticalMargin: number = 12;
  headerMargin: number = READER_EDGE_DEFAULT_MARGIN;
  footerMargin: number = READER_EDGE_DEFAULT_MARGIN;
  animation: string = 'none';
  theme: string = 'paper';
  // N131: validated filename under filesDir/reader-backgrounds; empty means no photo.
  backgroundImage: string = '';
  traditional: boolean = false;
  fontFamily: string = '';
  bottomAlign: boolean = true;
  hideReadingStatusBar: boolean = true;
}
export class ListSource<T> implements IDataSource {
  private items: T[] = [];
  private listeners: DataChangeListener[] = [];
  totalCount(): number { return this.items.length; }
  getData(index: number): T { return this.items[index]; }
  registerDataChangeListener(listener: DataChangeListener): void { this.listeners.push(listener); }
  unregisterDataChangeListener(listener: DataChangeListener): void {
    this.listeners = this.listeners.filter((item: DataChangeListener) => item !== listener);
  }
  replace(items: T[]): void {
    this.items = items;
    this.listeners.forEach((listener: DataChangeListener) => listener.onDataReloaded());
  }
}
export class ShelfSource extends ListSource<Book> {}

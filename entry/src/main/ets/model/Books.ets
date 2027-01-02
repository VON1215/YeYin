import { READER_EDGE_DEFAULT_MARGIN } from './ReaderEdgeLayout';
import { EpubTocEntry } from './EpubToc';
import { ComicZipEntry } from './ComicZip';
import { PdfOutlineEntry } from './PdfBookModel';

// TXT v7 excludes long colon-led prefatory body notes; exact byte ranges can differ.
export const PARSER_VERSION: number = 7;
// EPUB v5 retains actual image-only spine documents; the chapter index is different.
export const EPUB_PARSER_VERSION: number = 5;
export class BookAnchor { chapter: number = 0; paragraph: number = 0; character: number = 0; }
export class Chapter {
  title: string = '';
  path: string = '';
  start: number = 0;
  end: number = 0;
  comicEntry?: ComicZipEntry;
}
export class Book {
  id: string = '';
  title: string = '';
  titleSource: string = '';
  author: string = '';
  authorVersion: number = 0;
  authorSource: string = '';
  uri: string = '';
  sourceRoot: string = '';
  parserVersion: number = PARSER_VERSION;
  fingerprint: string = '';
  folderUri: string = '';
  bookCount: number = 0;
  folderPreview: Book[] = [];
  format: string = 'txt';
  comicDirectoryStart: number = 0;
  pdfOutline: PdfOutlineEntry[] = [];
  pdfOutlineVersion:number=0;
  pdfTextExtractionAvailable: boolean = false;
  encoding: string = 'utf-8';
  cover: string = '';
  cache: string = '';
  chapters: Chapter[] = [];
  // Display-only DB projection marker; full imported/prepared Books omit it.
  shelfChapterCount?: number;
  tocVersion: number = 0;
  tocLayoutVersion: number = 0;
  toc: EpubTocEntry[] = [];
  chapter: number = 0;
  paragraph: number = 0;
  character: number = 0;
  lastRead: number = 0;
  importedOrder: number = 0;
}
export function shelfChapterCount(book: Book): number {
  return book.shelfChapterCount !== undefined ? book.shelfChapterCount : book.chapters.length;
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
  protected items: T[] = [];
  private listeners: DataChangeListener[] = [];
  totalCount(): number { return this.items.length; }
  getData(index: number): T { return this.items[index]; }
  registerDataChangeListener(listener: DataChangeListener): void { this.listeners.push(listener); }
  unregisterDataChangeListener(listener: DataChangeListener): void {
    this.listeners = this.listeners.filter((item: DataChangeListener) => item !== listener);
  }
  append(items: T[]): void {
    items.forEach((item: T) => {
      const index = this.items.length;
      this.items.push(item);
      this.listeners.forEach((listener: DataChangeListener) => listener.onDataAdd(index));
    });
  }
  protected changeAt(index:number,item:T,notify:boolean):void {
    this.items[index]=item;
    if(notify){this.listeners.forEach((listener:DataChangeListener):void=>listener.onDataChange(index));}
  }
  replace(items: T[]): void {
    this.items = items;
    this.listeners.forEach((listener: DataChangeListener) => listener.onDataReloaded());
  }
}
export class ShelfSource extends ListSource<Book> {
  private byId:Map<string,Book>=new Map<string,Book>();
  getById(id:string):Book|undefined{return this.byId.get(id);}
  replaceSnapshot(items:Book[],notify:boolean):void{
    if(!notify&&this.items.length===items.length&&this.items.every((book:Book,i:number):boolean=>book===items[i])){return;}
    this.byId=new Map<string,Book>();for(const book of items){this.byId.set(book.id,book);}
    if(notify){super.replace(items);}else{this.items=items;}
  }
  changeBook(book:Book,notify:boolean):void{
    const index=this.items.findIndex((row:Book):boolean=>row.id===book.id);if(index<0){return;}
    this.byId.set(book.id,book);this.changeAt(index,book,notify);
  }
  replace(items:Book[]):void{this.replaceSnapshot(items,true);}
  append(items:Book[]):void{for(const book of items){this.byId.set(book.id,book);}super.append(items);}
}

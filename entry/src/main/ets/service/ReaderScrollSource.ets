import { ReadingPage } from './Pagination';

export class ReaderScrollPage {
  chapter: number;
  index: number;
  page: ReadingPage;
  key: string;
  constructor(chapter: number, index: number, page: ReadingPage, key: string) {
    this.chapter = chapter;
    this.index = index;
    this.page = page;
    this.key = key;
  }
}

export class ReaderScrollSource implements IDataSource {
  private items: ReaderScrollPage[] = [];
  private listeners: DataChangeListener[] = [];
  totalCount(): number { return this.items.length; }
  getData(index: number): ReaderScrollPage { return this.items[index]; }
  registerDataChangeListener(listener: DataChangeListener): void { this.listeners.push(listener); }
  unregisterDataChangeListener(listener: DataChangeListener): void {
    this.listeners = this.listeners.filter((item: DataChangeListener) => item !== listener);
  }
  position(chapter: number, page: number): number {
    return this.items.findIndex((item: ReaderScrollPage) => item.chapter === chapter && item.index === page);
  }
  reset(pages: ReaderScrollPage[]): void {
    this.items = pages;
    this.listeners.forEach((listener: DataChangeListener) => listener.onDatasetChange([{ type: DataOperationType.RELOAD }]));
  }
  addChapter(chapter: number, pages: ReaderScrollPage[], keepAround: number): void {
    if (!pages.length || this.position(chapter, 0) >= 0) { return; }
    const index = this.items.findIndex((item: ReaderScrollPage) => item.chapter > chapter);
    const insertAt = index < 0 ? this.items.length : index;
    this.items = this.items.slice(0, insertAt).concat(pages, this.items.slice(insertAt));
    this.listeners.forEach((listener: DataChangeListener) => listener.onDatasetChange([
      { type: DataOperationType.ADD, index: insertAt, count: pages.length }
    ]));
    const keepFrom = this.items.findIndex((item: ReaderScrollPage) => item.chapter >= keepAround - 1);
    if (keepFrom > 0) { this.remove(0, keepFrom); }
    const removeFrom = this.items.findIndex((item: ReaderScrollPage) => item.chapter > keepAround + 1);
    if (removeFrom >= 0) { this.remove(removeFrom, this.items.length - removeFrom); }
  }
  private remove(index: number, count: number): void {
    this.items.splice(index, count);
    this.listeners.forEach((listener: DataChangeListener) => listener.onDatasetChange([
      { type: DataOperationType.DELETE, index: index, count: count }
    ]));
  }
}

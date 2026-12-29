import { Book } from './Books';

export class ReadingRecord {
  book: Book = new Book();
  readMs: number = 0;
  progressBp: number = 0;
  marks: number = 0;
  notes: number = 0;
}

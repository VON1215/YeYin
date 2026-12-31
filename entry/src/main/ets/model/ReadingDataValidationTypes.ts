import { ReadingDataArchive, ReadingDataArchiveSummary } from './ReadingDataArchive';
import { UnresolvedAnnotationRecord } from './UnresolvedAnnotations';

export class ReadingDataPreparedDomains {
  books: ReadingDataArchive = new ReadingDataArchive();
  organization: ReadingDataArchive = new ReadingDataArchive();
  rules: ReadingDataArchive = new ReadingDataArchive();
  preferences: ReadingDataArchive = new ReadingDataArchive();
  scope: ReadingDataArchiveSummary = new ReadingDataArchiveSummary();
}
export class UnresolvedMergePlan {
  count: number = 0;
  added: UnresolvedAnnotationRecord[] = [];
  updated: UnresolvedAnnotationRecord[] = [];
  updateCount: number = 0; conflicts: number = 0;
}

export class UnresolvedLocalMergeResult {
  added: number = 0; updated: number = 0; conflicts: number = 0;
}
export class ReadingDataDomainLocalResult {
  changes: number = 0; conflicts: number = 0;
}

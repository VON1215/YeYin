import type { BackupSummary } from './ReadingBackup';

export function hasBackupChanges(s: BackupSummary): boolean {
  return s.addedMarks + s.addedNotes + s.restoredProgress + s.pendingBooks + s.pendingMarks + s.pendingNotes > 0;
}
/** Present confirmed changes without exposing internal pending counters. */
export function backupSummaryText(s: BackupSummary, language: string, applied: boolean): string {
  if (language === 'en') {
    return 'Books: ' + s.books + '. ' + (applied ? 'Added' : 'To add') + ' ' +
      s.addedMarks + ' bookmarks, ' + s.addedNotes + ' notes; ' +
      s.restoredProgress + ' books with restored progress or reading time.';
  }
  if (language === 'zh-Hant') {
    return '共 ' + s.books + ' 本書，' + (applied ? '已新增' : '預計新增') + '書籤 ' + s.addedMarks +
      ' 條、筆記 ' + s.addedNotes + ' 條，補充閱讀進度或時長 ' + s.restoredProgress + ' 本。';
  }
  return '共 ' + s.books + ' 本书，' + (applied ? '已新增' : '预计新增') + '书签 ' + s.addedMarks +
    ' 条、笔记 ' + s.addedNotes + ' 条，补充阅读进度或时长 ' + s.restoredProgress + ' 本。';
}

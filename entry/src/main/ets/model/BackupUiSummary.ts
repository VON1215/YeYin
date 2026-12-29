import type { BackupSummary } from './ReadingBackup';

export function hasBackupChanges(s: BackupSummary): boolean {
  return s.addedMarks + s.addedNotes + s.restoredProgress + s.pendingBooks + s.pendingMarks + s.pendingNotes > 0;
}
/** Pending counts include repeats, not necessarily newly inserted rows. */
export function backupSummaryText(s: BackupSummary, language: string, applied: boolean): string {
  if (language === 'en') {
    return 'Books: ' + s.books + '; matched: ' + s.matched + '. ' + (applied ? 'Added' : 'To add') + ' ' +
      s.addedMarks + ' bookmarks, ' + s.addedNotes + ' notes; ' +
      s.restoredProgress + ' books with restored progress or reading time.\nMissing originals: ' + s.skipped +
      '; incompatible versions or locations: ' + s.incompatible + '.\nPending: ' +
      s.pendingBooks + ' book records, ' + s.pendingMarks + ' bookmarks, ' + s.pendingNotes + ' notes ' +
      (applied ? 'retained on this device.' : 'will be retained on this device.') +
      ' Import matching content with a compatible parser version to restore them. No placeholder books are created and pending records are not uploaded automatically. Existing local progress is preserved; duplicate records are not repeated.';
  }
  if (language === 'zh-Hant') {
    return '共 ' + s.books + ' 本書，配對 ' + s.matched + ' 本；' + (applied ? '已新增' : '預計新增') + '書籤 ' + s.addedMarks +
      ' 條、筆記 ' + s.addedNotes + ' 條，補充閱讀進度或時長 ' + s.restoredProgress +
      ' 本。\n未匯入原書 ' + s.skipped + ' 本，版本或定位不相容 ' + s.incompatible +
      ' 本。\n' + (applied ? '本次已保留' : '本次將保留') + '待配對紀錄：' + s.pendingBooks +
      ' 本書的紀錄、書籤 ' + s.pendingMarks + ' 條、筆記 ' + s.pendingNotes +
      ' 條，僅存於本機。匯入相同內容且解析版本相容的原書後可恢復。不建立虛構書籍，也不自動上傳待配對紀錄；已有本機進度不被覆蓋，重複紀錄不重複匯入。';
  }
  return '共 ' + s.books + ' 本书，匹配 ' + s.matched + ' 本；' + (applied ? '已新增' : '预计新增') + '书签 ' + s.addedMarks +
    ' 条、笔记 ' + s.addedNotes + ' 条，补充阅读进度或时长 ' + s.restoredProgress +
    ' 本。\n未导入原书 ' + s.skipped + ' 本，版本或定位不兼容 ' + s.incompatible +
    ' 本。\n' + (applied ? '本次已保留' : '本次将保留') + '待匹配记录：' + s.pendingBooks +
    ' 本书的记录、书签 ' + s.pendingMarks + ' 条、笔记 ' + s.pendingNotes +
    ' 条，仅存于本机。导入相同内容且解析版本兼容的原书后可恢复。不创建虚构书籍，也不自动上传待匹配记录；已有本机进度不被覆盖，重复记录不重复导入。';
}

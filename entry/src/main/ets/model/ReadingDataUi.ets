import { ReadingDataArchiveSummary } from './ReadingDataArchive';
import { ReadingDataRestorePreview, ReadingDataRestoreResult, ReadingDataApplyStatus } from '../service/ReadingDataArchiveService';

export function readingDataLabel(language: string, simplified: string, traditional: string, english: string): string {
  return language === 'en' ? english : language === 'zh-Hant' ? traditional : simplified;
}
export function readingDataScopeText(language: string): string {
  return readingDataLabel(language,
    '书架、阅读进度与时长、书签、笔记及引文、规则和偏好。\n不含原书、全文、路径、缓存/下载资源、账号、密码、密钥或授权。',
    '書架、閱讀進度與時長、書籤、筆記及引文、規則和偏好。\n不含原書、全文、路徑、快取/下載資源、帳號、密碼、金鑰或授權。',
    'Shelf, progress and time, bookmarks, notes and quotes, rules, preferences.\nExcludes original books, full text, paths, cache/downloads, accounts, passwords, keys and permissions.');
}
export function readingDataNonzero(labels: string[], values: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < labels.length; i++) {
    if (values[i] > 0) { parts.push(labels[i] + ' ' + values[i]); }
  }
  return parts.join(' · ');
}
export function readingDataCounts(s: ReadingDataArchiveSummary, language: string): string {
  const labels = language === 'en' ? ['Books','Groups','Bookmarks','Notes','Rules','Preferences','Progress','Memberships','Rule switches','Deletion/reset records'] :
    language === 'zh-Hant' ? ['書籍','分組','書籤','筆記','規則','偏好','進度','分組關聯','規則開關','刪除/重設記錄'] :
      ['书籍','分组','书签','笔记','规则','偏好','进度','分组关联','规则开关','删除/重置记录'];
  return readingDataNonzero(labels,[s.books,s.groups,s.marks,s.notes,s.rules,s.preferences,s.books?0:s.progress,s.groups?0:s.memberships,s.rules?0:s.ruleFlags,s.tombstones]);
}
export function readingDataChanges(p: ReadingDataRestorePreview | ReadingDataRestoreResult, language: string): string {
  const b = p.books;
  const labels = language === 'en' ? ['Progress','New bookmarks','New notes','Updated annotations','Deleted annotations','Book changes','Group changes','Rule changes','Preference changes'] :
    language === 'zh-Hant' ? ['進度','新增書籤','新增筆記','更新標註','刪除標註','書籍變更','分組變更','規則變更','偏好變更'] :
      ['进度','新增书签','新增笔记','更新标注','删除标注','书籍变更','分组变更','规则变更','偏好变更'];
  return readingDataNonzero(labels,[b?.progress||0,b?.addedMarks||0,b?.addedNotes||0,b?.updatedAnnotations||0,b?.removedAnnotations||0,b?.metadataChanges||0,p.organizationChanges,p.ruleChanges,p.preferenceChanges]);
}
export function readingDataPending(p: ReadingDataRestorePreview | ReadingDataRestoreResult, language: string): string {
  const count = p.books?.pendingBooks || 0;
  if (!count) { return ''; }
  return readingDataLabel(language,'待匹配书籍 ','待匹配書籍 ','Pending books ')+count+
    readingDataLabel(language,'（待原书）','（待原書）',' (source needed)');
}
export function readingDataPreviewText(p: ReadingDataRestorePreview, language: string): string {
  const lines: string[] = [];
  const counts = readingDataCounts(p.scope,language);
  const changes = readingDataChanges(p,language);
  const pending = readingDataPending(p,language);
  if (counts) { lines.push(readingDataLabel(language,'备份：','備份：','Backup: ')+counts); }
  if (changes) { lines.push(readingDataLabel(language,'预计变更：','預計變更：','Planned changes: ')+changes); }
  if (pending) { lines.push(pending); }
  return lines.join('\n');
}
export function readingDataDomainNames(language: string): string[] {
  return language==='en'?['Books','Collections','Rules','Preferences']:language==='zh-Hant'?['書籍資料','分組','替換規則','偏好']:['书籍资料','分组','替换规则','偏好'];
}
export function readingDataDomainStates(s: ReadingDataRestoreResult): ReadingDataApplyStatus[] {
  return [s.booksStatus,s.organizationStatus,s.rulesStatus,s.preferencesStatus];
}
export function readingDataStatusDetails(names: string[], states: ReadingDataApplyStatus[], complete: boolean, language: string): string[] {
  // Empty domains need no line. For partial results explicitly identify
  // committed, failed and unexecuted domains; never hide preserved preferences.
  const lines: string[] = [];
  const statuses: ReadingDataApplyStatus[] = ['failed','canceled','preserved','applied'];
  const labels = language === 'en' ? ['Failed: ','Not applied: ','Kept local: ','Merged: '] :
    language === 'zh-Hant' ? ['失敗：','未執行：','保留本機：','已合併：'] : ['失败：','未执行：','保留本机：','已合并：'];
  for (let k = 0; k < statuses.length; k++) {
    if (complete && statuses[k] === 'applied') { continue; }
    const domains: string[] = [];
    for (let i = 0; i < names.length; i++) { if (states[i] === statuses[k]) { domains.push(names[i]); } }
    if (domains.length) { lines.push(labels[k]+domains.join(' · ')); }
  }
  return lines;
}
export function readingDataResultHeadline(complete: boolean, language: string): string {
  return complete ? readingDataLabel(language,'合并完成','合併完成','Merge complete') :
    readingDataLabel(language,'合并未完成','合併未完成','Merge unfinished');
}
export function readingDataResultText(s: ReadingDataRestoreResult, language: string): string {
  const lines = [readingDataResultHeadline(s.complete,language)].concat(
    readingDataStatusDetails(readingDataDomainNames(language),readingDataDomainStates(s),s.complete,language));
  const changes = readingDataChanges(s,language);
  const pending = readingDataPending(s,language);
  if (changes) { lines.push(changes); }
  if (pending) { lines.push(pending); }
  return lines.join('\n');
}

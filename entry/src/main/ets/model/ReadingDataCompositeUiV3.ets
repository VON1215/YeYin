import { ReadingDataCompositeV3 } from './ReadingDataCompositeV3';
import { CompositeRestorePreviewV3, CompositeRestoreResultV3, CompositeRestoreBlock } from '../service/ReadingDataCompositeOperationsV3';
import { ReadingDataApplyStatus } from '../service/ReadingDataArchiveService';
import { readingDataCounts, readingDataLabel, readingDataNonzero, readingDataDomainNames,
  readingDataDomainStates, readingDataChanges, readingDataResultHeadline, readingDataStatusDetails, readingDataMergeReadyText } from './ReadingDataUi';

export function compositeV3Scope(language:string):string {
  return readingDataLabel(language,
    '书架、阅读与听书（位置/时长）、书签、笔记、引文及定位、规则、系统音色/目录/排序等偏好。\n不含原书全文、路径、缓存/下载、音频/音色模型、远程音色、账号/密码/密钥、第三方配置/授权。',
    '書架、閱讀與聽書（位置/時長）、書籤、筆記、引文及定位、規則、系統音色/目錄/排序等偏好。\n不含原書全文、路徑、快取/下載、音訊/音色模型、遠端音色、帳號/密碼/金鑰、第三方設定/授權。',
    'Shelf, reading/listening position and time, bookmarks, notes, quotes and anchors, rules, preferences (system voices, TOC, sort).\nNo original books/full text, paths, caches/downloads, audio/voice models, remote voices, accounts/passwords/keys or third-party settings/permissions.');
}
export function compositeV3Present(archive:ReadingDataCompositeV3,language:string):string {
  const labels:string[]=[];
  if(archive.listening){labels.push(readingDataLabel(language,'听书记录','聽書記錄','Listening record'));}
  if(archive.systemVoices){labels.push(readingDataLabel(language,'系统音色','系統音色','System voices'));}
  if(archive.toc){labels.push(readingDataLabel(language,'目录折叠','目錄摺疊','TOC collapse'));}
  if(archive.shelfSort){labels.push(readingDataLabel(language,'分组排序','分組排序','Collection sort'));}
  return labels.length?readingDataLabel(language,'另含：','另含：','Also includes: ')+labels.join(' · '):'';
}
function compositeV3Changes(voices:number,toc:number,sort:number,language:string):string {
  const labels = language === 'en' ? ['System voices','TOC','Collection sort'] :
    language === 'zh-Hant' ? ['系統音色','目錄','分組排序'] : ['系统音色','目录','分组排序'];
  return readingDataNonzero(labels,[voices,toc,sort]);
}
function compositeLocalConflicts(p:CompositeRestorePreviewV3|CompositeRestoreResultV3,language:string):string {
  const labels=language==='en'?['Books/annotations','Collections','Rules','Preferences','Listening','System voices','TOC','Collection sort']:
    language==='zh-Hant'?['書籍/標註','分組','規則','偏好','聽書','系統音色','目錄','分組排序']:['书籍/标注','分组','规则','偏好','听书','系统音色','目录','分组排序'];
  const text=readingDataNonzero(labels,[p.reading?.books?.conflicts||0,p.reading?.organizationConflicts||0,p.reading?.ruleConflicts||0,p.reading?.preferenceConflicts||0,p.listening?.conflicts||0,p.systemVoiceConflicts||0,p.tocConflicts||0,p.shelfSortConflicts||0]);
  return text?readingDataLabel(language,'冲突未合并，保留本机与原备份：','衝突未合併，保留本機與原備份：','Conflicts not merged; local data and source backup kept: ')+text:'';
}
export function compositeV3PreviewFailureText(code:string,language:string):string {
  const labels=language==='en'?['Archive validation','Books / annotations','Collections','Rules','Preferences','Listening record','System voices','TOC','Collection sort']:
    language==='zh-Hant'?['備份資料驗證','書籍及標註','分組','規則','偏好','聽書記錄','系統音色','目錄','分組排序']:['备份数据验证','书籍及标注','分组','规则','偏好','听书记录','系统音色','目录','分组排序'];
  const index=['local-preview-validation','local-preview-books','local-preview-organization','local-preview-rules','local-preview-preferences','local-preview-listening','local-preview-systemVoices','local-preview-toc','local-preview-shelfSort'].indexOf(code);
  if(index<0){return readingDataLabel(language,'阅读数据预检未完成，请重试。','閱讀資料預檢未完成，請重試。','Reading data check unfinished. Retry.');}
  return labels[index]+readingDataLabel(language,'预检未完成，请重试。','預檢未完成，請重試。',' check unfinished. Retry.');
}
export function compositeV3PreviewText(p:CompositeRestorePreviewV3,language:string,additionalData:boolean=false):string {
  const lines: string[] = [];
  const scope=readingDataCounts(p.reading.scope,language);
  if(scope){lines.push(readingDataLabel(language,'备份：','備份：','Backup: ')+scope);}
  const changes=[readingDataChanges(p.reading,language),
    p.listening?.changed?readingDataLabel(language,'听书记录','聽書記錄','Listening record'):'',
    compositeV3Changes(p.systemVoiceChanges,p.tocChanges,p.shelfSortChanges,language)].filter((item:string):boolean=>!!item).join(' · ');
  if(changes){lines.push(readingDataLabel(language,'变更：','變更：','Changes: ')+changes);}
  const pending=!!p.listening?.pending || additionalData;
  if(!lines.length&&(p.reading.scope.tombstones>0||pending)){lines.push(readingDataMergeReadyText(language));}
  const conflicts=compositeLocalConflicts(p,language);if(conflicts){lines.push(conflicts);}
  if(!changes&&!pending&&!conflicts&&!(p.reading.scope.tombstones>0)&&!((p.reading.books?.pendingBooks||0)>0)){lines.push(readingDataLabel(language,'无待合并数据','無待合併資料','No data to merge'));}
  return lines.join('\n');
}
export function compositeV3ResultText(s:CompositeRestoreResultV3,language:string):string {
  const names=language==='en'?['Listening','System voices','TOC','Collection sort']:language==='zh-Hant'?['聽書','系統音色','目錄','分組排序']:['听书','系统音色','目录','分组排序'];
  let allNames:string[] = [readingDataLabel(language,'阅读','閱讀','Reading')].concat(names);
  let states:ReadingDataApplyStatus[] = [s.readingStatus,s.listeningStatus,s.systemVoiceStatus,s.tocStatus,s.shelfSortStatus];
  if(s.reading){
    allNames=readingDataDomainNames(language).concat(names);
    states=readingDataDomainStates(s.reading).concat(states.slice(1));
  }
  const lines=[readingDataResultHeadline(s.complete,language)].concat(readingDataStatusDetails(allNames,states,s.complete,language));
  const changes=[s.reading?readingDataChanges(s.reading,language):'',
    s.listening?.changed?readingDataLabel(language,'听书记录已合并','聽書記錄已合併','Listening record merged'):'',
    compositeV3Changes(s.systemVoiceChanges,s.tocChanges,s.shelfSortChanges,language)].filter((item:string):boolean=>!!item).join(' · ');
  if(changes){lines.push(changes);}
  const conflicts=compositeLocalConflicts(s,language);if(conflicts){lines.push(conflicts);}
  return lines.join('\n');
}

export function compositeRestoreBlockText(reason:CompositeRestoreBlock,language:string):string {
  if(reason==='listening'){return readingDataLabel(language,'请先结束听书（含已暂停的会话）。','請先結束聽書（含已暫停的會話）。','End the listening session first (including paused sessions).');}
  if(reason==='preview'){return readingDataLabel(language,'请先结束音色试听。','請先結束音色試聽。','Stop the voice preview first.');}
  if(reason==='huawei'){return readingDataLabel(language,'请关闭华为自动同步，等待当前同步结束。','請關閉華為自動同步，等待目前同步結束。','Turn off Huawei automatic sync and wait for any current sync to finish.');}
  if(reason==='webdav'){return readingDataLabel(language,'请关闭 WebDAV 自动同步。','請關閉 WebDAV 自動同步。','Turn off WebDAV automatic sync.');}
  return '';
}

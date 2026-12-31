import { ReadingDataCompositeV3 } from './ReadingDataCompositeV3';
import { CompositeRestorePreviewV3, CompositeRestoreResultV3, CompositeRestoreBlock } from '../service/ReadingDataCompositeOperationsV3';
import { ReadingDataApplyStatus } from '../service/ReadingDataArchiveService';
import { readingDataCounts, readingDataLabel, readingDataNonzero, readingDataDomainNames,
  readingDataDomainStates, readingDataChanges, readingDataResultHeadline, readingDataStatusDetails, readingDataMergeReadyText } from './ReadingDataUi';

export function compositeV3Scope(language:string):string {
  return readingDataLabel(language,
    '书架、阅读与听书（位置/时长）、书签、笔记、引文及定位（含未匹配）、规则、系统音色/目录/排序等偏好。\n不含原书全文、路径、缓存/下载、音频/音色模型、远程音色、账号/密码/密钥、第三方配置/授权。',
    '書架、閱讀與聽書（位置/時長）、書籤、筆記、引文及定位（含未配對）、規則、系統音色/目錄/排序等偏好。\n不含原書全文、路徑、快取/下載、音訊/音色模型、遠端音色、帳號/密碼/金鑰、第三方設定/授權。',
    'Shelf, reading/listening position and time, bookmarks, notes, quotes and anchors (including unmatched), rules, preferences (system voices, TOC, sort).\nNo original books/full text, paths, caches/downloads, audio/voice models, remote voices, accounts/passwords/keys or third-party settings/permissions.');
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
export function compositeV3PreviewText(p:CompositeRestorePreviewV3,language:string):string {
  const lines: string[] = [];
  const scope=readingDataCounts(p.reading.scope,language);
  if(scope){lines.push(readingDataLabel(language,'备份：','備份：','Backup: ')+scope);}
  const changes=[readingDataChanges(p.reading,language),
    p.listening?.changed?readingDataLabel(language,'听书记录','聽書記錄','Listening record'):'',
    compositeV3Changes(p.systemVoiceChanges,p.tocChanges,p.shelfSortChanges,language)].filter((item:string):boolean=>!!item).join(' · ');
  if(changes){lines.push(readingDataLabel(language,'变更（含待匹配）：','變更（含待匹配）：','Changes (including pending): ')+changes);}
  const pending=[p.listening?.pending?readingDataLabel(language,'保留待匹配听书记录','保留待匹配聽書記錄','Retain pending listening record'):''].filter((item:string):boolean=>!!item).join(' · ');
  if(pending){lines.push(pending);}
  if(!lines.length&&p.reading.scope.tombstones>0){lines.push(readingDataMergeReadyText(language));}
  if(!changes&&!pending&&!(p.reading.scope.tombstones>0)&&!((p.reading.books?.pendingBooks||0)>0)){lines.push(readingDataLabel(language,'无待合并数据','無待合併資料','No data to merge'));}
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
  const pending=[s.listening?.pending?readingDataLabel(language,'已保留待匹配听书记录','已保留待匹配聽書記錄','Pending listening record retained'):''].filter((item:string):boolean=>!!item).join(' · ');
  if(pending){lines.push(pending);}
  return lines.join('\n');
}

export function compositeRestoreBlockText(reason:CompositeRestoreBlock,language:string):string {
  if(reason==='listening'){return readingDataLabel(language,'请先结束听书（含已暂停的会话）。','請先結束聽書（含已暫停的會話）。','End the listening session first (including paused sessions).');}
  if(reason==='preview'){return readingDataLabel(language,'请先结束音色试听。','請先結束音色試聽。','Stop the voice preview first.');}
  if(reason==='huawei'){return readingDataLabel(language,'请关闭华为自动同步，等待当前同步结束。','請關閉華為自動同步，等待目前同步結束。','Turn off Huawei automatic sync and wait for any current sync to finish.');}
  if(reason==='webdav'){return readingDataLabel(language,'请关闭 WebDAV 自动同步。','請關閉 WebDAV 自動同步。','Turn off WebDAV automatic sync.');}
  return '';
}

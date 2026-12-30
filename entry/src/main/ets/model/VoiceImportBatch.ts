// The native picker can return more, but expensive model installs and voice
// records must not create an unbounded batch. Never expose URI or error detail.
export const VOICE_IMPORT_BATCH_LIMIT: number = 20;
export type VoiceImportKind = 'plugin' | 'model' | 'json';
export class VoiceImportFileOutcome {
  committed: number = 0;
  duplicates: number = 0;
  insecureHttp: number = 0;
  httpImported: number = 0;
  unsupported: number = 0;
  sourceUpdated?: number;
  pendingAdded?: number;
  pendingDuplicates?: number;
}
export class VoiceImportBatchReport {
  succeeded: number = 0;
  skipped: number = 0;
  failed: number = 0;
  partial: number = 0;
  importedUnits: number = 0;
  duplicateUnits: number = 0;
  insecureHttp: number = 0;
  httpImported: number = 0;
  unsupported: number = 0;
  sourceUpdated: number = 0;
  pendingAdded: number = 0;
  pendingDuplicates: number = 0;
  structuredJson: boolean = false;
  unclassifiedFailures: number = 0;
}
export async function runVoiceImportBatch(uris: string[], install: (uri: string) => Promise<number | VoiceImportFileOutcome>,
  progress: (done: number, total: number) => void, active: () => boolean = (): boolean => true): Promise<VoiceImportBatchReport> {
  const report = new VoiceImportBatchReport();
  const total = Math.min(uris.length, VOICE_IMPORT_BATCH_LIMIT);
  report.skipped = uris.length - total;
  const seen: Set<string> = new Set();
  for (let index = 0; index < total; index++) {
    if (!active()) { report.skipped += total - index; break; }
    progress(index + 1, total);
    const uri = uris[index];
    if (typeof uri !== 'string' || !uri || seen.has(uri)) { report.skipped++; continue; }
    seen.add(uri);
    try {
      const committed = await install(uri);
      if (typeof committed === 'number') {
        if (!Number.isSafeInteger(committed) || committed < 0) { report.failed++; report.unclassifiedFailures++; }
        else if (committed === 0) { report.skipped++; }
        else { report.succeeded++; report.importedUnits += committed; }
      } else {
        const httpImported=committed.httpImported??0;
        const sourceUpdated = committed.sourceUpdated ?? 0;
        const pendingAdded=committed.pendingAdded??0,pendingDuplicates=committed.pendingDuplicates??0;
        const values: number[] = [committed.committed,committed.duplicates,committed.insecureHttp,committed.unsupported,pendingAdded,pendingDuplicates];
        if (values.some((n: number): boolean=>!Number.isSafeInteger(n)||n<0) ||
            values.reduce((sum: number,n: number): number=>sum+n,0)>100||!Number.isSafeInteger(httpImported)||httpImported<0||httpImported>committed.committed ||
            !Number.isSafeInteger(sourceUpdated) || sourceUpdated < 0 || sourceUpdated > committed.duplicates) { report.failed++; report.unclassifiedFailures++; continue; }
        report.structuredJson=true; report.importedUnits+=committed.committed; report.duplicateUnits+=committed.duplicates;
        report.insecureHttp+=committed.insecureHttp; report.httpImported+=httpImported; report.unsupported+=committed.unsupported;
        report.sourceUpdated += sourceUpdated;
        report.pendingAdded += pendingAdded; report.pendingDuplicates += pendingDuplicates;
        const invalid=committed.insecureHttp+committed.unsupported;
        if(invalid>0) {
          if(committed.committed+committed.duplicates+pendingAdded+pendingDuplicates>0){report.partial++;}else{report.failed++;}
        }else if(committed.committed+pendingAdded>0){report.succeeded++;}else{report.skipped++;}
      }
    } catch (_) {
      // A single rejected file must never abort independent subsequent files.
      // Do not report/log potentially sensitive URI, file content, or raw error.
      report.failed++; report.unclassifiedFailures++;
    }
  }
  return report;
}
export function voiceImportProgress(index: number, total: number, language: string): string {
  const label = language === 'en' ? 'Importing' : language === 'zh-Hant' ? '正在匯入' : '正在导入';
  return label + ' ' + index + '/' + total;
}
export function voiceImportSummary(report: VoiceImportBatchReport, language: string, kind: VoiceImportKind,
  refreshFailed: boolean = false): string {
  if(kind==='json' && report.structuredJson){
    const en=language==='en',traditional=language==='zh-Hant';
    let result=en?'Imported '+report.importedUnits+' voices':(traditional?'已匯入':'已导入')+report.importedUnits+'款音色';
    if(report.pendingAdded>0){result+=en?', '+report.pendingAdded+' catalog-only voices (not playable)':'，'+report.pendingAdded+(traditional?'款待授權目錄（不可朗讀）':'款待授权目录（不可朗读）');}
    if(report.pendingDuplicates>0){result+=en?', '+report.pendingDuplicates+' catalog entries already exist':'，'+report.pendingDuplicates+(traditional?'款目錄已存在':'款目录已存在');}
    if(report.duplicateUnits>0){result+=en?', '+report.duplicateUnits+' already exist':'，'+report.duplicateUnits+(traditional?'款已存在':'款已存在');}
    if (report.sourceUpdated > 0) {
      result += en ? ', updated source for ' + report.sourceUpdated + ' voices' :
        (traditional ? '，已補全' : '，已补全') + report.sourceUpdated + (traditional ? '款音色來源' : '款音色来源');
    }
    if(report.httpImported>0){result+=en?', '+report.httpImported+' HTTP voices require separate approval':'，'+report.httpImported+(traditional?'款HTTP音色需另行授權':'款HTTP音色需单独授权');}
    if(report.insecureHttp>0){result+=en?', '+report.insecureHttp+' unsafe HTTP configurations not imported':'，'+report.insecureHttp+(traditional?'款HTTP設定不支援':'款HTTP配置不支持');}
    if(report.unsupported>0){result+=en?', '+report.unsupported+' unsupported':'，'+report.unsupported+(traditional?'款配置不支援':'款配置不支持');}
    // Malformed/IO/transaction failures are independent of rejected voice rows.
    const unclassified=report.unclassifiedFailures;
    if(unclassified>0){result+=en?', '+unclassified+' files failed':'，'+unclassified+(traditional?'個檔案失敗':'个文件失败');}
    if(refreshFailed){result+=en?' · Reopen to refresh list':traditional?' · 重新開啟以更新清單':' · 重新打开以刷新列表';}
    return result;
  }
  if (language === 'en') {
    let result = 'Files: ' + report.succeeded + ' imported, ' + report.skipped + ' skipped, ' + report.failed + ' failed';
    if (report.partial > 0) { result += ', ' + report.partial + ' partially imported'; }
    if (kind === 'json' && report.importedUnits > 0) { result += ' · ' + report.importedUnits + ' voices'; }
    if (refreshFailed) { result += ' · Reopen to refresh list'; }
    return result;
  }
  const traditional = language === 'zh-Hant';
  let result = (traditional ? '檔案：成功 ' : '文件：成功 ') + report.succeeded + (traditional ? '、略過 ' : '、跳过 ') + report.skipped + (traditional ? '、失敗 ' : '、失败 ') + report.failed;
  if (report.partial > 0) { result += (traditional ? '、部分成功 ' : '、部分成功 ') + report.partial; }
  if (kind === 'json' && report.importedUnits > 0) { result += ' · ' + report.importedUnits + (traditional ? ' 款音色' : ' 款音色'); }
  if (refreshFailed) { result += traditional ? ' · 重新開啟以更新清單' : ' · 重新打开以刷新列表'; }
  return result;
}

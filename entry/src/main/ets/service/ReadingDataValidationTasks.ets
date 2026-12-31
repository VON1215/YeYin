import { taskpool } from '@kit.ArkTS';
import { ReadingDataCompositeV3, parseReadingDataCompositeV3 } from '../model/ReadingDataCompositeV3';
import { ReadingDataArchive, ReadingDataArchiveSummary, parseReadingDataArchive, summarizeReadingDataArchive, mergeReadingDataArchives } from '../model/ReadingDataArchive';
import { UnresolvedAnnotationRecord, UnresolvedAnnotationArchive, parseUnresolvedAnnotationRecord,
  parseUnresolvedAnnotationArchive, mergeUnresolvedAnnotationArchives, mergeLocalUnresolvedHistory } from '../model/UnresolvedAnnotations';

import { ReadingDataPreparedDomains, UnresolvedMergePlan } from '../model/ReadingDataValidationTypes';
@Concurrent
function validateCompositeWorker(value: ReadingDataCompositeV3): ReadingDataCompositeV3 {
  return parseReadingDataCompositeV3(JSON.stringify(value));
}
@Concurrent
function prepareReadingWorker(value: ReadingDataArchive): ReadingDataPreparedDomains {
  const clean=parseReadingDataArchive(JSON.stringify(value));
  const result=new ReadingDataPreparedDomains();
  result.books.books=clean.books;
  result.organization.groups=clean.groups;result.organization.memberships=clean.memberships;
  result.rules.rules=clean.rules;result.rules.globalRulesEnabled=clean.globalRulesEnabled;
  result.preferences.preferences=clean.preferences;
  result.scope=summarizeReadingDataArchive(clean);
  return result;
}
@Concurrent
function mergeSnapshotWorker(base:ReadingDataArchive,extras:ReadingDataArchive[]):ReadingDataArchive {
  if(extras.length!==3){throw new Error('All snapshot domains required');}
  const combined=new ReadingDataArchive();
  for(let i=0;i<extras.length;i++){
    const clean=parseReadingDataArchive(JSON.stringify(extras[i]));
    if(clean.books.length||(i!==0&&(clean.groups.length||clean.memberships.length))||
      (i!==1&&(clean.rules.length||clean.globalRulesEnabled.length))||(i!==2&&clean.preferences.length)){
      throw new Error('Reading data domain returned data outside its allowlist');
    }
    // These sections are disjoint after the allowlist check. Combine them
    // before merging once with the potentially large retained book archive.
    if(i===0){combined.groups=clean.groups;combined.memberships=clean.memberships;}
    else if(i===1){combined.rules=clean.rules;combined.globalRulesEnabled=clean.globalRulesEnabled;}
    else{combined.preferences=clean.preferences;}
  }
  // Keep the former sequential path for a rare combined-input budget
  // failure; a newer retained register may shrink the final merged archive.
  try { parseReadingDataArchive(JSON.stringify(combined)); }
  catch (_) {
    let archive=base;
    for(const extra of extras){archive=mergeReadingDataArchives(archive,extra);}
    return archive;
  }
  return mergeReadingDataArchives(base,combined);
}
@Concurrent
function validateUnresolvedWorker(value: UnresolvedAnnotationArchive): UnresolvedAnnotationArchive {
  return parseUnresolvedAnnotationArchive(JSON.stringify(value));
}
@Concurrent
function validateUnresolvedRowsWorker(ids: string[], payloads: string[]): UnresolvedAnnotationRecord[] {
  if(ids.length!==payloads.length){throw new Error('Invalid unresolved annotation rows');}
  const out:UnresolvedAnnotationRecord[]=[];
  for(let i=0;i<ids.length;i++){
    const row=parseUnresolvedAnnotationRecord(payloads[i]);
    if(row.legacyIdentity!==ids[i]){throw new Error('Invalid unresolved annotation identity');}
    out.push(row);
  }
  return out;
}
@Concurrent
function mergeUnresolvedWorker(prior:UnresolvedAnnotationArchive, incoming:UnresolvedAnnotationArchive, write:boolean, localImport:boolean=false):UnresolvedMergePlan {
  const out=new UnresolvedMergePlan();
  const local=localImport?mergeLocalUnresolvedHistory(prior,incoming):undefined;
  const merged=local?local.archive:mergeUnresolvedAnnotationArchives(prior,incoming);
  out.count=merged.records.length-prior.records.length;
  out.conflicts=local?.conflicts||0;
  if(write||localImport){
    const previous=new Map<string,string>();
    for(const row of prior.records){previous.set(row.legacyIdentity,JSON.stringify(row));}
    for(const row of merged.records){
      const old=previous.get(row.legacyIdentity);
      if(old===undefined){if(write){out.added.push(row);}}
      else if(localImport&&old!==JSON.stringify(row)){out.updateCount++;if(write){out.updated.push(row);}}
    }
  }
  return out;
}
/** Pure, bounded archive CPU tasks. Never pass UI context, RDB transactions,
 * credentials or mutable application services into a worker. */
export class ReadingDataValidationTasks {
  static async composite(value:ReadingDataCompositeV3):Promise<ReadingDataCompositeV3>{
    return await taskpool.execute(new taskpool.Task(validateCompositeWorker,value)) as ReadingDataCompositeV3;
  }
  static async prepare(value:ReadingDataArchive):Promise<ReadingDataPreparedDomains>{
    return await taskpool.execute(new taskpool.Task(prepareReadingWorker,value)) as ReadingDataPreparedDomains;
  }
  static async mergeSnapshot(base:ReadingDataArchive,extras:ReadingDataArchive[]):Promise<ReadingDataArchive>{
    return await taskpool.execute(new taskpool.Task(mergeSnapshotWorker,base,extras)) as ReadingDataArchive;
  }
  static async unresolved(value:UnresolvedAnnotationArchive):Promise<UnresolvedAnnotationArchive>{
    return await taskpool.execute(new taskpool.Task(validateUnresolvedWorker,value)) as UnresolvedAnnotationArchive;
  }
  static async unresolvedRows(ids:string[],payloads:string[]):Promise<UnresolvedAnnotationRecord[]>{
    return await taskpool.execute(new taskpool.Task(validateUnresolvedRowsWorker,ids,payloads)) as UnresolvedAnnotationRecord[];
  }
  static async unresolvedMerge(prior:UnresolvedAnnotationArchive,incoming:UnresolvedAnnotationArchive,write:boolean,localImport:boolean=false):Promise<UnresolvedMergePlan>{
    return await taskpool.execute(new taskpool.Task(mergeUnresolvedWorker,prior,incoming,write,localImport)) as UnresolvedMergePlan;
  }
}

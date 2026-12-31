import { ReadingDataArchive, ReadingDataGroup, ReadingDataMembership, ReadingDataRevision, parseReadingDataArchive, mergeReadingDataArchives, ReadingDataLocalMergeConflicts, projectReadingDataGroups } from '../model/ReadingDataArchive';
import { BookGroup, normalizeGroupName } from './BookGroups';

export class OrganizationBinding {
  localId: string = ''; portableId: string = ''; physical: boolean = false;
}
export class OrganizationJournal {
  archive: ReadingDataArchive = new ReadingDataArchive();
  bindings: OrganizationBinding[] = [];
}
export class OrganizationSource {
  localId: string = ''; name: string = ''; bookIds: string[] = []; physical: boolean = false;
}
function validBook(id: string): boolean { return /^[a-f0-9]{64}$/.test(id); }
function nameOf(name: string): string { return Array.from(normalizeGroupName(name)).slice(0,20).join(''); }
export function organizationOnly(input: ReadingDataArchive): ReadingDataArchive {
  const clean = parseReadingDataArchive(JSON.stringify(input)); const result = new ReadingDataArchive();
  result.groups = clean.groups; result.memberships = clean.memberships; return result;
}
export function parseOrganizationJournal(raw: string): OrganizationJournal {
  const value = JSON.parse(raw) as OrganizationJournal;
  if (!value || !Array.isArray(value.bindings)) { throw new Error('Invalid organization journal'); }
  value.archive = organizationOnly(value.archive);
  const ids = new Set<string>(); const keys = new Set<string>();
  for (const b of value.bindings) {
    const key = String(b.physical)+':'+b.localId;
    if (!b.localId || typeof b.physical !== 'boolean' || !/^[a-zA-Z0-9_-]{1,80}$/.test(b.portableId) || ids.has(b.portableId) || keys.has(key)) { throw new Error('Invalid organization binding'); }
    ids.add(b.portableId); keys.add(key);
  }
  return value;
}
function binding(j: OrganizationJournal, localId: string, physical: boolean): OrganizationBinding | undefined {
  return j.bindings.find((b: OrganizationBinding): boolean => b.localId === localId && b.physical === physical);
}
function journalGroup(j: OrganizationJournal,id: string): ReadingDataGroup | undefined { return j.archive.groups.find((g: ReadingDataGroup): boolean => g.id === id); }
function journalMember(j: OrganizationJournal,id: string): ReadingDataMembership | undefined { return j.archive.memberships.find((m: ReadingDataMembership): boolean => m.bookId === id); }
function setGroup(j: OrganizationJournal,id: string,name: string,rev: ReadingDataRevision,deleted: boolean): void {
  const g = new ReadingDataGroup(); g.id=id; g.name=deleted?'':nameOf(name); g.revision=rev; g.deleted=deleted;
  j.archive.groups = j.archive.groups.filter((x: ReadingDataGroup): boolean => x.id!==id); j.archive.groups.push(g);
}
function setMember(j: OrganizationJournal,id: string,gid: string,pos: number,rev: ReadingDataRevision,deleted: boolean): void {
  const m = new ReadingDataMembership(); m.bookId=id;m.groupId=deleted?'':gid;m.position=deleted?0:pos;m.revision=rev;m.deleted=deleted;
  j.archive.memberships=j.archive.memberships.filter((x: ReadingDataMembership): boolean => x.bookId!==id); j.archive.memberships.push(m);
}
function bind(j: OrganizationJournal,src: OrganizationSource,uuid: ()=>string): OrganizationBinding {
  const existing=binding(j,src.localId,src.physical); if(existing){return existing;}
  const next=new OrganizationBinding();next.localId=src.localId;next.physical=src.physical;next.portableId=uuid();
  if(journalGroup(j,next.portableId)){throw new Error('Duplicate organization identity');} j.bindings.push(next);return next;
}
/** Baseline only: no deletion/rename inferred from a scan or missing source.
 * Virtual assignments take precedence over physical links, one portable group per content. */
export function seedOrganization(j: OrganizationJournal,sources: OrganizationSource[],uuid: ()=>string): void {
  const ordered=sources.slice().sort((a: OrganizationSource,b: OrganizationSource): number => Number(a.physical)-Number(b.physical));
  for(const src of ordered){
    if(!nameOf(src.name)){continue;}const b=bind(j,src,uuid);
    if(!journalGroup(j,b.portableId)){setGroup(j,b.portableId,src.name,new ReadingDataRevision(),false);}
    const g=journalGroup(j,b.portableId); if(!g||g.deleted){continue;}
    for(let p=0;p<src.bookIds.length;p++){const id=src.bookIds[p];if(validBook(id)&&!journalMember(j,id)){setMember(j,id,b.portableId,p,new ReadingDataRevision(),false);}}
  }
  j.archive=organizationOnly(j.archive);
}
function virtualSource(g: BookGroup): OrganizationSource { const s=new OrganizationSource();s.localId=g.id;s.name=g.name;s.bookIds=g.bookIds;return s; }
/** Called only after explicit successful user actions, not visibility pruning.
 * Explicit dissolve includes pending members. Removing the last visible book
 * alone preserves a group with pending members. */
export function mutateOrganization(j: OrganizationJournal,previous: BookGroup[],next: BookGroup[],dissolved: string[],uuid: ()=>string,rev: ReadingDataRevision): void {
  seedOrganization(j,previous.map(virtualSource),uuid);
  for(const g of next){
    let b=binding(j,g.id,false);
    if(b&&(journalGroup(j,b.portableId)?.deleted||(!previous.some((x: BookGroup): boolean=>x.id===g.id)&&journalGroup(j,b.portableId)!==undefined))){j.bindings=j.bindings.filter((x: OrganizationBinding): boolean => x!==b);b=undefined;}
    const current=b||bind(j,virtualSource(g),uuid);const before=previous.find((x: BookGroup): boolean => x.id===g.id);
    if(!before||before.name!==g.name){setGroup(j,current.portableId,g.name,rev,false);}
    for(let i=0;i<g.bookIds.length;i++){const id=g.bookIds[i];if(!validBook(id)){continue;} const old=journalMember(j,id);
      if(!before||!before.bookIds.includes(id)){if(!old||old.deleted||old.groupId!==current.portableId){setMember(j,id,current.portableId,i,rev,false);}}
    }
  }
  for(const g of previous){
    const b=binding(j,g.id,false);if(!b){continue;}const gid=b.portableId;
    const dissolve=dissolved.includes(g.id);
    for(const m of j.archive.memberships.slice()){
      if(m.deleted||m.groupId!==gid){continue;}
      if(dissolve||(g.bookIds.includes(m.bookId)&&!next.some((x: BookGroup): boolean=>x.bookIds.includes(m.bookId)))){setMember(j,m.bookId,'',0,rev,true);}
    }
    if(dissolve||(!next.some((x: BookGroup): boolean=>x.id===g.id)&&!j.archive.memberships.some((m: ReadingDataMembership): boolean=>!m.deleted&&m.groupId===gid))){setGroup(j,gid,'',rev,true);}
  }
  j.archive=organizationOnly(j.archive);
}
export function mergeOrganization(j: OrganizationJournal,input: ReadingDataArchive,local?: ReadingDataLocalMergeConflicts): void { j.archive=mergeReadingDataArchives(j.archive,organizationOnly(input),local); }
/** Pending rows remain in journal; only real visible IDs form virtual shelf cards.
 * Mapped physical groups remain actual local directories, never OS mutations. */
export function projectOrganization(j: OrganizationJournal,visible: string[]): BookGroup[] {
  const known=new Set<string>(visible);const result:BookGroup[]=[];
  for(const g of projectReadingDataGroups(j.archive)){
    const mapped=j.bindings.find((b: OrganizationBinding): boolean=>b.portableId===g.id);
    if(mapped?.physical){continue;}const ids=g.bookIds.filter((id:string):boolean=>known.has(id));if(!ids.length){continue;}
    let localId=mapped?mapped.localId:g.id;
    if(!mapped&&binding(j,localId,false)){localId='sync-'+g.id;while(binding(j,localId,false)){localId='sync-'+localId;}}
    if(!mapped){const b=new OrganizationBinding();b.localId=localId;b.portableId=g.id;j.bindings.push(b);}
    result.push({id:localId,name:g.name,bookIds:ids});
  }
  return result;
}

/** A local physical folder operation affects only its portable logical record,
 * never a remote OS path or a virtual membership owned by another group. */
export function mutatePhysicalOrganization(j: OrganizationJournal,uri: string,name: string,deleted: boolean,rev: ReadingDataRevision): void {
  const b=binding(j,uri,true);if(!b){return;}
  const g=journalGroup(j,b.portableId);if(!g||g.deleted){return;}
  if(deleted){
    setGroup(j,g.id,'',rev,true);
    for(const m of j.archive.memberships.slice()){if(!m.deleted&&m.groupId===g.id){setMember(j,m.bookId,'',0,rev,true);}}
  }else if(g.name!==nameOf(name)){setGroup(j,g.id,name,rev,false);}
  j.archive=organizationOnly(j.archive);
}

/** New explicitly imported physical collections receive revisions for genuinely
 * added group/member rows; automatic discovery remains a baseline only. */
export function markPhysicalImport(j:OrganizationJournal,before:ReadingDataArchive,sources:OrganizationSource[],roots:string[],rev:ReadingDataRevision,uuid:()=>string):void {
  for(const s of sources){if(!s.physical||!roots.includes(s.localId)){continue;}let b=binding(j,s.localId,true);if(!b){continue;}
    if(journalGroup(j,b.portableId)?.deleted){
      const oldId=b.portableId;j.bindings=j.bindings.filter((x:OrganizationBinding):boolean=>x.portableId!==oldId);
      b=bind(j,s,uuid);setGroup(j,b.portableId,s.name,rev,false);
      for(let p=0;p<s.bookIds.length;p++){const id=s.bookIds[p];const m=journalMember(j,id);if(validBook(id)&&(!m||m.deleted)){setMember(j,id,b.portableId,p,rev,false);}}
    }
    const g=journalGroup(j,b.portableId);if(g&&!before.groups.some((x:ReadingDataGroup):boolean=>x.id===g.id)){setGroup(j,g.id,g.name,rev,false);}
    for(const m of j.archive.memberships.slice()){if(!m.deleted&&m.groupId===b.portableId&&!before.memberships.some((x:ReadingDataMembership):boolean=>x.bookId===m.bookId)){setMember(j,m.bookId,m.groupId,m.position,rev,false);}}
  }
  j.archive=organizationOnly(j.archive);
}

/** A successful explicit book removal clears its logical membership but never
 * requires a physical source to exist. Folder scan absence is not passed here. */
export function removeOrganizationBooks(j:OrganizationJournal,ids:string[],rev:ReadingDataRevision):void {
  const affected=new Set<string>();
  for(const id of ids){const m=journalMember(j,id);if(m&&!m.deleted){affected.add(m.groupId);setMember(j,id,'',0,rev,true);}}
  for(const gid of affected){const b=j.bindings.find((x:OrganizationBinding):boolean=>x.portableId===gid);const g=journalGroup(j,gid);
    if(b&&!b.physical&&g&&!g.deleted&&!j.archive.memberships.some((m:ReadingDataMembership):boolean=>!m.deleted&&m.groupId===gid)){setGroup(j,gid,'',rev,true);}}
  j.archive=organizationOnly(j.archive);
}

import { PendingVoiceCatalog, pendingVoiceCatalogs, parsePendingVoiceCatalog } from './PendingVoiceCatalog';
import { Library } from './Library';
// Only a marker for an exact reviewed catalog is persisted. All known metadata
// is restored from the reviewed snapshot. No rights, generated route or
// preference of any existing voice ever enters this store.
export class PendingVoiceCatalogStore {
  private static queue:Promise<void>=Promise.resolve();
  private static key(source:string):string {
    if(source==='小艺')return 'pendingVoiceCatalogV1:celia';
    if(source==='微软（含MAI）')return 'pendingVoiceCatalogV1:edge';
    if(source==='华为')return 'pendingVoiceCatalogV1:hw';
    throw new Error('Unknown pending voice catalog');
  }
  static async list():Promise<PendingVoiceCatalog[]> {
    await PendingVoiceCatalogStore.queue.catch(()=>{});
    const out:PendingVoiceCatalog[]=[];
    for(const doc of pendingVoiceCatalogs()){
      if(await Library.readSettingsPreference(PendingVoiceCatalogStore.key(doc.source),'')===doc.sourceArchiveSha256)out.push(doc);
    }
    return out;
  }
  static async add(value:PendingVoiceCatalog):Promise<number>{
    const doc=parsePendingVoiceCatalog(value);let added=0;
    const task=PendingVoiceCatalogStore.queue.catch(()=>{}).then(async ():Promise<void>=>{
      const key=PendingVoiceCatalogStore.key(doc.source);
      if(await Library.readSettingsPreference(key,'')===doc.sourceArchiveSha256)return;
      await Library.saveSettingsPreference(key,doc.sourceArchiveSha256);added=doc.voiceCount;
    });
    PendingVoiceCatalogStore.queue=task;await task;return added;
  }
  static async remove(source:string):Promise<void>{
    const key=PendingVoiceCatalogStore.key(source);
    const task=PendingVoiceCatalogStore.queue.catch(()=>{}).then(async ():Promise<void>=>{
      if(await Library.readSettingsPreference(key,'')!=='')await Library.saveSettingsPreference(key,'');
    });
    PendingVoiceCatalogStore.queue=task;await task;
  }
}

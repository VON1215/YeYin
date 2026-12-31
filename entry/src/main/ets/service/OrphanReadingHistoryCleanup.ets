import { Library } from './Library';
import { ListeningDataV3Store } from './ListeningDataV3Store';
import { ProgressAutoProvider } from './ProgressAutoProvider';
import { ReadingDataOperations } from './ReadingDataOperations';
import { ReadingRecordsWarm } from './ReadingRecordsWarm';

export class OrphanHistoryCleanupResult {
  readingBooks: number = 0;
  listeningCleared: boolean = false;
  listeningFailed: boolean = false;
}
/** A confirmed local mutation. It never reads book URIs, removes files,
 * switches sync, or touches unresolved legacy annotations/other domains. */
export class OrphanReadingHistoryCleanup {
  static async clear(active:()=>boolean):Promise<OrphanHistoryCleanupResult> {
    const guard=():boolean=>active()&&ReadingDataOperations.idle();
    if(!guard()){throw new Error('Stop reading or listening before cleanup');}
    return ProgressAutoProvider.exclusive(async ():Promise<OrphanHistoryCleanupResult> => {
      if(!guard()||ProgressAutoProvider.accountReadingInFlight()){throw new Error('Cleanup unavailable during synchronization');}
      return Library.withOrphanHistoryMaintenance(async ():Promise<OrphanHistoryCleanupResult>=>{
        const result=new OrphanHistoryCleanupResult();
        result.readingBooks=await Library.clearOrphanReadingHistory(guard);
        ReadingRecordsWarm.clear();
        try{result.listeningCleared=await ListeningDataV3Store.clearOrphan((id:string):Promise<boolean>=>Library.orphanHistoryEligible(id),guard);}
        catch(_){result.listeningFailed=true;}
        return result;
      });
    });
  }
}

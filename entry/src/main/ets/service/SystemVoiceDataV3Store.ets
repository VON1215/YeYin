import { ReadingDataDomainLocalResult } from '../model/ReadingDataValidationTypes';
import { SystemVoiceDataV3Archive } from '../model/SystemVoiceDataV3';
import { VoiceLibrary } from './VoiceLibrary';

/** Explicit V3-only adapter. No provider/network/voice installation calls. */
export class SystemVoiceDataV3Store {
  static snapshot(guard: () => boolean): Promise<SystemVoiceDataV3Archive> { return VoiceLibrary.snapshotSystemVoicesV3(guard); }
  static preview(archive: SystemVoiceDataV3Archive,guard: () => boolean): Promise<number> { return VoiceLibrary.previewSystemVoicesV3(archive,guard); }
  static restore(archive: SystemVoiceDataV3Archive,guard: () => boolean): Promise<number> { return VoiceLibrary.restoreSystemVoicesV3(archive,guard); }
  static previewLocal(archive:SystemVoiceDataV3Archive,guard:()=>boolean):Promise<ReadingDataDomainLocalResult>{return VoiceLibrary.previewSystemVoicesV3Local(archive,guard);}
  static restoreLocal(archive:SystemVoiceDataV3Archive,guard:()=>boolean):Promise<ReadingDataDomainLocalResult>{return VoiceLibrary.restoreSystemVoicesV3Local(archive,guard);}
}

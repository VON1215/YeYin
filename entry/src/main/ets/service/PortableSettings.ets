import { BackupPortableSettings } from '../model/ReadingBackup';
import { Library } from './Library';

/** Local only. DataStorage asks independently before replacing these settings. */
export class PortableSettings {
  static snapshot(): Promise<BackupPortableSettings> { return Library.snapshotPortableSettings(); }
  static restore(settings: BackupPortableSettings): Promise<void> { return Library.restorePortableSettings(settings); }
}

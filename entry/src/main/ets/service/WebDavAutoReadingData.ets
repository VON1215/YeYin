import { WebDavSync } from './WebDavSync';
import { ReadingDataOperations } from './ReadingDataOperations';
import { ProgressAutoProvider } from './ProgressAutoProvider';
import { canonicalReadingDataArchive } from '../model/ReadingDataArchive';
import { ReadingDataRestoreResult } from './ReadingDataArchiveService';

/** V2 auto synchronization is never activated by legacy consent. Only a visible,
 * idle shelf may run. Hiding the shelf invalidates the request generation. */
export class WebDavAutoReadingData {
  private static visible: boolean = false;
  private static generation: number = 0;
  private static running?: Promise<void>;
  private static timer: number = -1;
  private static callback?: () => void;
  private static lastAttempt: number = 0;
  private static retryEntry: boolean = false;
  private static message: string = '';
  static statusMessage(): string { return WebDavAutoReadingData.message; }
  static setShelfVisible(visible: boolean, callback?: () => void): void {
    if (visible && callback) { WebDavAutoReadingData.callback = callback; }
    if (visible === WebDavAutoReadingData.visible) { return; }
    WebDavAutoReadingData.visible = visible; ++WebDavAutoReadingData.generation;
    if (WebDavAutoReadingData.timer >= 0) { clearTimeout(WebDavAutoReadingData.timer); WebDavAutoReadingData.timer = -1; }
    if (!visible) { WebDavAutoReadingData.callback = undefined; WebDavAutoReadingData.retryEntry = false; return; }
    if (WebDavAutoReadingData.running) { WebDavAutoReadingData.retryEntry = true; } else { WebDavAutoReadingData.schedule(); }
  }
  private static schedule(): void {
    if (!WebDavAutoReadingData.visible || WebDavAutoReadingData.timer >= 0) { return; }
    const generation = WebDavAutoReadingData.generation;
    const delay = Math.max(250,15000-(Date.now()-WebDavAutoReadingData.lastAttempt));
    WebDavAutoReadingData.timer = setTimeout((): void => {
      WebDavAutoReadingData.timer = -1;
      if (generation === WebDavAutoReadingData.generation) { WebDavAutoReadingData.requestSync().catch((): void => {}); }
    },delay);
  }
  static requestSync(): Promise<void> {
    if (!WebDavAutoReadingData.visible || !ReadingDataOperations.idle() || Date.now()-WebDavAutoReadingData.lastAttempt < 15000) { return Promise.resolve(); }
    if (WebDavAutoReadingData.running) { return WebDavAutoReadingData.running; }
    const generation = WebDavAutoReadingData.generation;
    const work = WebDavAutoReadingData.run(generation); WebDavAutoReadingData.running = work;
    work.finally((): void => {
      if (WebDavAutoReadingData.running !== work) { return; }
      WebDavAutoReadingData.running = undefined;
      if (WebDavAutoReadingData.visible && WebDavAutoReadingData.retryEntry) { WebDavAutoReadingData.retryEntry = false; WebDavAutoReadingData.schedule(); }
    }).catch((): void => {});
    return work;
  }
  private static async run(generation: number): Promise<void> {
    const current = (): boolean => generation === WebDavAutoReadingData.generation && WebDavAutoReadingData.visible && ReadingDataOperations.idle();
    let token: string = '';
    try {
      if (!current() || !(await WebDavSync.readingDataAutoEnabled()) || !current()) { return; }
      const config = await WebDavSync.readingDataConfiguration();
      if (!current() || !config.key || !config.destination) { return; }
      const guard = (): boolean => current() && WebDavSync.readingDataConfigurationCurrent(config.key);
      WebDavAutoReadingData.lastAttempt = Date.now();
      const local = await ReadingDataOperations.snapshot(guard);
      const preview = await WebDavSync.prepareReadingDataUpload(local,config.key,config.destination,guard,true); token = preview.token;
      if (!guard()) { return; }
      const committed = await WebDavSync.commitReadingDataUpload(token,config.key,config.destination,guard,true);
      if (!guard()) { return; }
      if (canonicalReadingDataArchive(local) !== canonicalReadingDataArchive(committed.archive)) {
        const result = await ProgressAutoProvider.exclusive(async (): Promise<ReadingDataRestoreResult> => {
          if (!guard() || !(await WebDavSync.readingDataAutoEnabled()) || !guard()) { throw new Error('Synchronization canceled'); }
          return ReadingDataOperations.restore(committed.archive,true,guard);
        });
        if (!result.complete) { throw new Error('Some local domains were not restored'); }
        if (guard()) { WebDavAutoReadingData.callback?.(); }
      }
      if (guard()) { WebDavAutoReadingData.message = 'Complete reading data sync finished'; }
    } catch (_) {
      if (current()) { WebDavAutoReadingData.message = 'Complete reading data sync not finished; check configuration or conflicts'; }
    } finally { if (token) { WebDavSync.discard(token); } }
  }
}

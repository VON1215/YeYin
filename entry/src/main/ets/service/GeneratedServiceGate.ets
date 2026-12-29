/** Native AccountKit grant only. No preference, backup, network-consent or plugin login
 * can establish this lease. AccountKit owns installation/process-local identity. */
export const GENERATION_LOGIN_REQUIRED: string = '请先登录华为账号后使用朗读与人物分析';

export class GeneratedServiceGate {
  private static epoch: number = 0;
  private static checkNative?: () => Promise<boolean>;
  private static source: string = '';
  private static pending?: Promise<boolean>;
  private static watchers: number = 0;
  private static timer: number = -1;
  private static listeners: Set<() => void> = new Set<() => void>();

  /** Called only after the matching native authorization response succeeds. */
  static grant(source: string, check: () => Promise<boolean>): void {
    if (!source || source !== GeneratedServiceGate.source) {
      GeneratedServiceGate.revoke();
    }
    GeneratedServiceGate.source = source;
    GeneratedServiceGate.checkNative = check;
  }
  static revoke(): void {
    const wasGranted = !!GeneratedServiceGate.checkNative;
    ++GeneratedServiceGate.epoch;
    GeneratedServiceGate.source = '';
    GeneratedServiceGate.checkNative = undefined;
    GeneratedServiceGate.pending = undefined;
    if (GeneratedServiceGate.timer >= 0) { clearInterval(GeneratedServiceGate.timer); GeneratedServiceGate.timer = -1; }
    if (wasGranted) { GeneratedServiceGate.listeners.forEach((listener: () => void): void => { try { listener(); } catch (_) {} }); }
  }
  static subscribe(listener: () => void): void { GeneratedServiceGate.listeners.add(listener); }
  static current(epoch: number): boolean { return !!GeneratedServiceGate.checkNative && epoch === GeneratedServiceGate.epoch; }
  static async require(): Promise<number> {
    const epoch = GeneratedServiceGate.epoch;
    const check = GeneratedServiceGate.checkNative;
    if (!check) { throw new Error(GENERATION_LOGIN_REQUIRED); }
    let job = GeneratedServiceGate.pending;
    if (!job) {
      // Bound a hung native service; fail closed. A late result cannot restore a lease.
      job = new Promise<boolean>((resolve) => {
        const timeout = setTimeout((): void => resolve(false), 3000);
        check().then((ok: boolean): void => { clearTimeout(timeout); resolve(ok); }).catch((): void => { clearTimeout(timeout); resolve(false); });
      });
      GeneratedServiceGate.pending = job;
    }
    const valid = await job;
    if (GeneratedServiceGate.pending === job) { GeneratedServiceGate.pending = undefined; }
    if (!GeneratedServiceGate.current(epoch)) { throw new Error(GENERATION_LOGIN_REQUIRED); }
    if (!valid) { GeneratedServiceGate.revoke(); throw new Error(GENERATION_LOGIN_REQUIRED); }
    return epoch;
  }
  static assert(epoch: number): void {
    if (!GeneratedServiceGate.current(epoch)) { throw new Error(GENERATION_LOGIN_REQUIRED); }
  }
  /** Keep checking during long-running playback/generation, including screen lock.
   * AccountKit broadcasts are only documented in foreground, so don't rely on them. */
  static watch(): () => void {
    GeneratedServiceGate.watchers++;
    if (GeneratedServiceGate.timer < 0) {
      GeneratedServiceGate.timer = setInterval((): void => {
        GeneratedServiceGate.require().catch(() => {});
      }, 2000);
    }
    let released = false;
    return (): void => {
      if (released) { return; } released = true;
      GeneratedServiceGate.watchers = Math.max(0, GeneratedServiceGate.watchers - 1);
      if (!GeneratedServiceGate.watchers && GeneratedServiceGate.timer >= 0) {
        clearInterval(GeneratedServiceGate.timer); GeneratedServiceGate.timer = -1;
      }
    };
  }
}

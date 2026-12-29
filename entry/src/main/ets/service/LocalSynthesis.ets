import worker, { MessageEvents } from '@ohos.worker';
import { BusinessError } from '@kit.BasicServicesKit';
import { LocalModel } from './LocalModelFormat';
import { LocalTtsRequest, LocalTtsResponse } from './LocalTtsProtocol';
class LocalJob {
  request: LocalTtsRequest = new LocalTtsRequest();
  channel: string = '';
  resolve: (response: LocalTtsResponse) => void = () => {};
  reject: (error: Error) => void = () => {};
  cancelled: boolean = false;
}
// One native context at a time, including its asynchronous destruction interval.
// Cancel settles callers and removes queued work. The HAR has no native cancel API:
// a cancelled active generate may run until it returns (or the Worker exits).
export class LocalSynthesis {
  private static thread?: worker.ThreadWorker;
  private static modelKey: string = '';
  private static queue: LocalJob[] = [];
  private static active?: LocalJob;
  private static starting?: LocalJob;
  private static pumping: boolean = false;
  private static closing?: Promise<void>;
  private static closeDone?: () => void;
  private static closeFailed?: (error: Error) => void;
  private static closeTimeout: number = -1;
  private static sequence: number = 0;
  private static timeout: number = -1;
  private static idle: number = -1;
  static request(model: LocalModel, text: string, speaker: number, channel: string, probe: boolean = false): Promise<LocalTtsResponse> {
    if (LocalSynthesis.queue.length >= 8) { return Promise.reject(new Error('本地合成任务较多，请稍后重试')); }
    return new Promise<LocalTtsResponse>((resolve, reject): void => {
      const job = new LocalJob(); job.request.id = ++LocalSynthesis.sequence; job.request.model = model;
      job.request.text = text; job.request.speaker = speaker; job.request.action = probe ? 'probe' : 'generate';
      job.channel = channel; job.resolve = resolve; job.reject = reject;
      LocalSynthesis.queue.push(job); LocalSynthesis.pump();
    });
  }
  private static cancelJobs(matches: (job: LocalJob) => boolean): void {
    const cancel = (job: LocalJob): void => {
      if (matches(job) && !job.cancelled) { job.cancelled = true; job.reject(new Error('本地合成已取消')); }
    };
    LocalSynthesis.queue.forEach(cancel);
    LocalSynthesis.queue = LocalSynthesis.queue.filter((job: LocalJob) => !job.cancelled);
    if (LocalSynthesis.starting) { cancel(LocalSynthesis.starting); }
    if (LocalSynthesis.active) { cancel(LocalSynthesis.active); }
  }
  static cancel(channel: string): void {
    LocalSynthesis.cancelJobs((job: LocalJob): boolean => job.channel === channel);
    LocalSynthesis.releaseIdle();
  }
  static async releaseModel(id: string): Promise<void> {
    LocalSynthesis.cancelJobs((job: LocalJob): boolean => job.request.model.id === id);
    // Never unlink until onexit confirms destruction. On failure leave files intact.
    if (LocalSynthesis.modelKey.startsWith(id + ':')) { await LocalSynthesis.closeWorker(); }
  }
  private static releaseIdle(): void {
    if (LocalSynthesis.active || LocalSynthesis.starting || LocalSynthesis.queue.length) { return; }
    LocalSynthesis.closeWorker().catch(() => {});
  }
  private static closeWorker(): Promise<void> {
    if (LocalSynthesis.closing) { return LocalSynthesis.closing; }
    const thread = LocalSynthesis.thread;
    if (!thread) { return Promise.resolve(); }
    clearTimeout(LocalSynthesis.idle); LocalSynthesis.idle = -1;
    clearTimeout(LocalSynthesis.timeout);
    const active = LocalSynthesis.active; LocalSynthesis.active = undefined;
    if (active && !active.cancelled) { active.cancelled = true; active.reject(new Error('本地语音引擎正在释放')); }
    const closing = new Promise<void>((resolve, reject): void => {
      LocalSynthesis.closeDone = resolve; LocalSynthesis.closeFailed = reject;
    });
    LocalSynthesis.closing = closing;
    // Keep thread + closing even after rejection; a timeout is not proof of exit.
    LocalSynthesis.closeTimeout = setTimeout(() => {
      LocalSynthesis.closeFailed?.(new Error('本地语音引擎尚未退出，模型保留，请稍后重试'));
    }, 15000);
    try { thread.terminate(); }
    catch (error) { LocalSynthesis.diagnostic('terminate', error as BusinessError); LocalSynthesis.closeFailed?.(new Error('本地语音引擎释放失败，模型保留，请稍后重试')); }
    return closing;
  }
  private static exited(thread: worker.ThreadWorker): void {
    if (thread !== LocalSynthesis.thread) { return; }
    const expected = LocalSynthesis.closing !== undefined;
    clearTimeout(LocalSynthesis.timeout); clearTimeout(LocalSynthesis.closeTimeout);
    LocalSynthesis.thread = undefined; LocalSynthesis.modelKey = '';
    const done = LocalSynthesis.closeDone;
    LocalSynthesis.closing = undefined; LocalSynthesis.closeDone = undefined; LocalSynthesis.closeFailed = undefined;
    if (!expected) { LocalSynthesis.rejectPending('本地语音引擎已退出，请重试'); }
    done?.(); LocalSynthesis.pump();
  }
  private static rejectPending(message: string): void {
    const error = new Error(message);
    const active = LocalSynthesis.active; LocalSynthesis.active = undefined;
    if (active && !active.cancelled) { active.cancelled = true; active.reject(error); }
    const starting = LocalSynthesis.starting;
    if (starting && !starting.cancelled) { starting.cancelled = true; starting.reject(error); }
    LocalSynthesis.queue.splice(0).forEach((job: LocalJob) => { if (!job.cancelled) { job.cancelled = true; job.reject(error); } });
  }
  private static fail(thread: worker.ThreadWorker, message: string): void {
    if (thread !== LocalSynthesis.thread) { return; }
    clearTimeout(LocalSynthesis.timeout); LocalSynthesis.rejectPending(message);
    LocalSynthesis.closeWorker().catch(() => {});
  }
  private static pump(): void {
    LocalSynthesis.runNext().catch(() => {});
  }
  private static diagnostic(stage: string, error: BusinessError, job?: LocalJob): void {
    let message = error.message || '';
    if (job?.request.text) { message = message.split(job.request.text).join('[text]'); }
    if (job?.request.model.directory) { message = message.split(job.request.model.directory).join('[path]'); }
    message = message.replace(/(?:[a-zA-Z]:[\\/]|\/)[^\s"'，；]+/g, '[path]').slice(0, 240);
    console.warn('JYLOCAL worker failure stage=' + stage + ' code=' + (Number.isFinite(error.code) ? error.code : 0) + ' message=' + message);
  }
  private static async runNext(): Promise<void> {
    if (LocalSynthesis.active || LocalSynthesis.pumping || !LocalSynthesis.queue.length) { return; }
    LocalSynthesis.pumping = true; clearTimeout(LocalSynthesis.idle);
    const job = LocalSynthesis.queue.shift() as LocalJob; LocalSynthesis.starting = job;
    const key = job.request.model.id + ':' + job.request.model.directory;
    try {
      if (LocalSynthesis.closing) { await LocalSynthesis.closing; }
      if (LocalSynthesis.thread && LocalSynthesis.modelKey !== key) { await LocalSynthesis.closeWorker(); }
      if (job.cancelled) { return; }
      if (!LocalSynthesis.thread) {
        const thread = new worker.ThreadWorker('../workers/LocalTtsWorker.ets', { name: 'local-tts' });
        LocalSynthesis.thread = thread; LocalSynthesis.modelKey = key;
        thread.onmessage = (event: MessageEvents): void => {
          if (thread !== LocalSynthesis.thread || LocalSynthesis.closing) { return; }
          const response = event.data as LocalTtsResponse; const current = LocalSynthesis.active;
          if (!current || response.id !== current.request.id) { return; }
          clearTimeout(LocalSynthesis.timeout); LocalSynthesis.active = undefined;
          if (!current.cancelled) { if (response.error) { current.reject(new Error(response.error)); } else { current.resolve(response); } }
          if (response.error) { LocalSynthesis.closeWorker().catch(() => {}); }
          if (LocalSynthesis.queue.length) { LocalSynthesis.pump(); }
          else { LocalSynthesis.idle = setTimeout(() => LocalSynthesis.releaseIdle(), 30000); }
        };
        thread.onerror = (): void => LocalSynthesis.fail(thread, '本地语音引擎异常，可重新试听恢复');
        thread.onmessageerror = (): void => LocalSynthesis.fail(thread, '本地语音通信异常');
        thread.onAllErrors = (): void => LocalSynthesis.fail(thread, '本地语音运行失败');
        thread.onexit = (): void => LocalSynthesis.exited(thread);
      }
      LocalSynthesis.starting = undefined; LocalSynthesis.active = job;
      const currentThread = LocalSynthesis.thread as worker.ThreadWorker;
      LocalSynthesis.timeout = setTimeout(() => LocalSynthesis.fail(currentThread, '本地合成超时，请缩短文字或换用较小模型'), 120000);
      // A JSON command avoids passing taskpool/native class instances across runtimes.
      currentThread.postMessage(JSON.stringify(job.request));
    } catch (error) {
      LocalSynthesis.diagnostic('start-or-post', error as BusinessError, job);
      if (LocalSynthesis.active === job) { LocalSynthesis.active = undefined; }
      if (!job.cancelled) { job.cancelled = true; job.reject(new Error('本地语音引擎未就绪，请确认设备架构、内存或稍后重试')); }
      if (LocalSynthesis.thread && !LocalSynthesis.closing) { LocalSynthesis.closeWorker().catch(() => {}); }
    } finally {
      if (LocalSynthesis.starting === job) { LocalSynthesis.starting = undefined; }
      LocalSynthesis.pumping = false;
      if (!LocalSynthesis.active) { if (LocalSynthesis.queue.length) { LocalSynthesis.pump(); } else { LocalSynthesis.releaseIdle(); } }
    }
  }
}

export class BufferedAudio<T> { value?: T; error: string = ''; }
class AudioJob<T> {
  key: string = '';
  load: () => Promise<T> = async (): Promise<T> => { throw new Error('Missing audio loader'); };
  done: (result: BufferedAudio<T>) => void = (): void => {};
  result: Promise<BufferedAudio<T>> = Promise.resolve(new BufferedAudio<T>());
}

/** Small per-playback lookahead. Failures are retained until consumed, never unhandled promises. */
export class AudioBuffer<T> {
  private entries: Map<string, AudioJob<T>> = new Map();
  private waiting: AudioJob<T>[] = [];
  private running: number = 0;
  private stopped: boolean = false;
  private concurrency: number;
  constructor(concurrency: number = 2) { this.concurrency = concurrency; }
  prefetch(key: string, load: () => Promise<T>): void {
    if (this.stopped || this.entries.has(key)) { return; }
    const job = new AudioJob<T>(); job.key = key; job.load = load;
    job.result = new Promise<BufferedAudio<T>>((done) => { job.done = done; });
    this.entries.set(key, job); this.waiting.push(job); this.pump();
  }
  async take(key: string, load: () => Promise<T>): Promise<BufferedAudio<T>> {
    if (this.stopped) { const cancelled = new BufferedAudio<T>(); cancelled.error = '朗读已停止'; return cancelled; }
    this.prefetch(key, load); const job = this.entries.get(key)!;
    const result = await job.result; this.entries.delete(key); return result;
  }
  cancel(): void {
    this.stopped = true; this.waiting = [];
    const cancelled = new BufferedAudio<T>(); cancelled.error = '朗读已停止';
    this.entries.forEach((job) => job.done(cancelled)); this.entries.clear();
  }
  private pump(): void {
    while (!this.stopped && this.running < Math.max(1, this.concurrency) && this.waiting.length) {
      const job = this.waiting.shift()!; this.running++;
      const run = async (): Promise<void> => {
        const result = new BufferedAudio<T>();
        try { result.value = await job.load(); } catch (error) { result.error = (error as Error).message || '音频合成失败'; }
        job.done(result); this.running--; this.pump();
      };
      run();
    }
  }
}

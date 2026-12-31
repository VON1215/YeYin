export class SpeechSegment { id: number = 0; paragraph: number = 0; start: number = 0; text: string = ''; role: string = '旁白'; dialogue: boolean = false; }
export class Assignment { id: number = 0; role: string = ''; gender?: string; age?: string; traits?: string[]; }
export function speechSegments(paragraphs: string[]): SpeechSegment[] {
  const result: SpeechSegment[] = []; const quotes: string[] = [];
  paragraphs.forEach((text: string, paragraph: number) => {
    let start = 0; let end = 0; let dialogue = quotes.length > 0;
    const append = (): void => {
      if (end <= start) { return; }
      const segment = new SpeechSegment(); segment.id = result.length; segment.paragraph = paragraph; segment.start = start; segment.text = text.substring(start, end); segment.dialogue = dialogue; result.push(segment); start = end;
    };
    for (const character of text) {
      let slashes = 0; for (let i = end - 1; i >= 0 && text[i] === '\\'; i--) { slashes++; }
      const straight = character === '"' && slashes % 2 === 0;
      const opening = /[“「『]/.test(character) || straight && quotes[quotes.length - 1] !== '"';
      const closing = /[”」』]/.test(character) || straight && !opening;
      // Opening quotes separate narration from speech; closing quotes belong to speech.
      if (opening) { append(); quotes.push(character); dialogue = true; }
      end += character.length;
      if (closing && quotes.length) { quotes.pop(); }
      const next = text.substring(end, end + 1);
      if ((/[。！？!?；;”」』]/.test(character) || closing) && !/[”」』"。！？!?；;]/.test(next) || end - start >= 160) { append(); dialogue = quotes.length > 0; }
    }
    append();
  });
  return result;
}
export function applyAssignments(segments: SpeechSegment[], assignments: Assignment[]): SpeechSegment[] {
  const roles: Map<number, string> = new Map();
  assignments.forEach((item: Assignment) => { if (Number.isInteger(item.id) && item.id >= 0 && item.id < segments.length && typeof item.role === 'string' && item.role.trim().length <= 40 && item.role.trim()) { roles.set(item.id, item.role.trim()); } });
  return segments.map((source: SpeechSegment) => { const result = new SpeechSegment(); result.id = source.id; result.paragraph = source.paragraph; result.start = source.start; result.text = source.text; result.dialogue = source.dialogue; result.role = source.dialogue ? roles.get(source.id) || '旁白' : '旁白'; return result; });
}
export function speechCacheMatches(segments: SpeechSegment[], turns: SpeechSegment[]): boolean {
  return segments.length === turns.length && segments.every((source: SpeechSegment, index: number) => {
    const saved = turns[index]; return !!saved && saved.id === source.id && saved.paragraph === source.paragraph && saved.start === source.start && saved.text === source.text && saved.dialogue === source.dialogue && typeof saved.role === 'string' && !!saved.role.trim() && (source.dialogue || saved.role === '旁白');
  });
}
export function analysisBatches(segments: SpeechSegment[]): SpeechSegment[][] {
  // Keep narration context bounded by characters/segments while capping dialogue targets at the previous 140 per request.
  const batches: SpeechSegment[][] = []; let batch: SpeechSegment[] = []; let size = 0; let targets = 0;
  for (const segment of segments) {
    const dialogue = segment.dialogue ? 1 : 0;
    if (batch.length && (batch.length >= 224 || size + segment.text.length > 6500 || targets + dialogue > 140)) {
      batches.push(batch); batch = []; size = 0; targets = 0;
    }
    batch.push(segment); size += segment.text.length; targets += dialogue;
  }
  if (batch.length) { batches.push(batch); } return batches;
}
export function dialogueAnalysisBatches(segments: SpeechSegment[]): SpeechSegment[][] {
  // Narration remains in mixed batches as attribution context, but needs no remote label.
  return analysisBatches(segments).filter((batch: SpeechSegment[]) => batch.some((segment: SpeechSegment) => segment.dialogue));
}
export const ANALYSIS_BATCH_WORKERS: number = 3;
export const ANALYSIS_BATCH_ATTEMPTS: number = 2;
export const ANALYSIS_BATCH_RETRY_MS: number = 400;
export function analysisDelay(ms: number): Promise<void> {
  return new Promise<void>((done) => { setTimeout(done, ms); });
}
// N75 M2: bounded-concurrency scheduler for chapter labelling batches.
// - Only the batch whose own request failed is retried (at most `attempts` tries).
// - The first terminal failure stops dispatching new batches and waiting retries, rejects
//   immediately, ignores in-flight results, and never reports progress past the failure.
//   Speech keeps the previous whole-chapter cache, so a partial label set is never saved.
// - `wait` and `execute` are injected so node --test can drive failures deterministically.
export function runAnalysisBatches(
  total: number,
  concurrency: number,
  attempts: number,
  retryDelayMs: number,
  execute: (batch: number, attempt: number) => Promise<Assignment[]>,
  onProgress: (completed: number, total: number) => void,
  wait: (ms: number) => Promise<void>,
  canRetry?: (error: Error) => boolean
): Promise<Assignment[]> {
  const totalBatches = Math.max(0, Math.floor(total));
  if (totalBatches === 0) { return Promise.resolve([] as Assignment[]); }
  const workerLimit = Math.max(1, Math.min(totalBatches, Math.floor(concurrency) || 1));
  const maxAttempts = Math.max(1, Math.floor(attempts) || 1);
  return new Promise<Assignment[]>((resolve, reject) => {
    let next = 0; let completed = 0; let active = 0; let stopped = false; let settled = false; let failure: Error | undefined = undefined;
    const results: Assignment[] = [];
    const finish = (): void => {
      if (settled) { return; }
      if (failure) { settled = true; reject(failure); return; }
      if (completed === totalBatches && active === 0) { settled = true; resolve(results); }
    };
    const stop = (error: Error): void => {
      if (stopped) { return; }
      stopped = true; failure = error; finish();
    };
    const worker = async (): Promise<void> => {
      while (!stopped) {
        const index = next;
        if (index >= totalBatches) { return; }
        next++; active++;
        let result: Assignment[] | undefined = undefined; let error: Error | undefined = undefined; let ok = false;
        for (let attempt = 1; attempt <= maxAttempts && !stopped; attempt++) {
          try {
            result = await execute(index, attempt); error = undefined; ok = true; break;
          } catch (caught) {
            error = caught instanceof Error ? caught : new Error(String(caught));
            let retry = true;
            try { if (canRetry) { retry = canRetry(error); } } catch (_) { retry = false; }
            if (stopped || attempt === maxAttempts || !retry) { break; }
            try { await wait(retryDelayMs * attempt); } catch (_) {}
          }
        }
        active--;
        if (stopped) { finish(); return; }
        if (!ok) { stop(error || new Error('分析失败')); return; }
        if (result) { for (const item of result) { results.push(item); } }
        completed++;
        try { onProgress(completed, totalBatches); } catch (_) {}
        finish();
      }
    };
    for (let i = 0; i < workerLimit; i++) { worker(); }
  });
}

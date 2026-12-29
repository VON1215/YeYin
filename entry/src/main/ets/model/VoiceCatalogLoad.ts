import { Voice } from './Voice';
export const VOICE_CATALOG_LOCAL_MS: number = 2500;
export const VOICE_CATALOG_NATIVE_MS: number = 3500;
export const VOICE_CATALOG_EXTRAS_MS: number = 2500;
export const VOICE_CATALOG_SUMMARY_MS: number = 6500;
export class VoiceCatalogSummary {
  count: number = 0; partial: boolean = true; capturedAt: number = 0;
}
export function validVoiceCatalogSummary(snapshot?: VoiceCatalogSummary): VoiceCatalogSummary | undefined {
  if (!snapshot || !Number.isSafeInteger(snapshot.count) || snapshot.count < 0 || typeof snapshot.partial !== 'boolean' ||
    !Number.isFinite(snapshot.capturedAt) || Date.now() - snapshot.capturedAt > 60000 || snapshot.capturedAt > Date.now()) { return undefined; }
  const out = new VoiceCatalogSummary(); out.count = snapshot.count; out.partial = snapshot.partial; out.capturedAt = snapshot.capturedAt; return out;
}
export function parseVoiceCatalogSummary(raw: string): VoiceCatalogSummary | undefined {
  try { return raw ? validVoiceCatalogSummary(JSON.parse(raw) as VoiceCatalogSummary) : undefined; } catch (_) { return undefined; }
}
/** A staged local-only list must not hide a larger known catalog. */
export function chooseVoiceCatalogSummary(displayed?: VoiceCatalogSummary, background?: VoiceCatalogSummary): VoiceCatalogSummary | undefined {
  if (!displayed) { return background; }
  if (!background) { return displayed; }
  if (!displayed.partial) { return !background.partial && background.capturedAt > displayed.capturedAt ? background : displayed; }
  if (background.count > displayed.count || (background.count === displayed.count && !background.partial)) { return background; }
  return displayed;
}
export function countCatalogVoices(voices: Voice[]): number {
  const ids = new Set<string>();
  for (const voice of voices) { if (voice.id && !voice.hidden) { ids.add(voice.id); } }
  return ids.size;
}
export class VoiceCatalogResult {
  voices: Voice[] = [];
  systemIncomplete: boolean = false;
  extrasIncomplete: boolean = false;
}
/** Bounded observer, not a claim to cancel a native SDK operation. A late
 * completion resolves no state, and timer handles are cleared on all paths. */
export function voiceCatalogDeadline<T>(task: Promise<T>, milliseconds: number): Promise<T> {
  return new Promise<T>((resolve: (value: T) => void, reject: (reason: Error) => void): void => {
    let settled = false;
    const timer = setTimeout((): void => { if (!settled) { settled = true; reject(new Error('Voice catalog request timed out')); } },milliseconds);
    task.then((value: T): void => { if (!settled) { settled = true; clearTimeout(timer); resolve(value); } },
      (error: Error): void => { if (!settled) { settled = true; clearTimeout(timer); reject(new Error(error?.message || 'Voice catalog request failed')); } });
  });
}

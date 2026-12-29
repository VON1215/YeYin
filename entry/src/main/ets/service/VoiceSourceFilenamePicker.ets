import { fileUri } from '@kit.CoreFileKit';
import { voiceSourceBasename } from './VoiceSourceFilename';

// Use the platform FileUri.name contract. Do not infer an archive name from
// a provider path, package manifest, or model directory when it is absent.
export function selectedVoiceSourceFilename(uri: string, extension: string): string | undefined {
  try { return voiceSourceBasename(new fileUri.FileUri(uri).name, extension); }
  catch (_) { return undefined; }
}

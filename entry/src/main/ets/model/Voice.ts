export class Voice {
  id: string = '';
  name: string = '';
  provider: string = 'system';
  // Optional strictly validated declarative native import; old catalogue rows
  // never inherit this marker or its more restrictive authorization.
  nativeAdapter?: string;
  nativeAuthentication?: string;
  nativeResponseFormat?: string;
  nativeSampleRate?: number;
  nativeChannels?: number;
  pluginId: string = '';
  voiceId: string = '13';
  model: string = '';
  endpoint: string = '';
  speed: number = 1;
  group: string = '';
  gender: string = '未知';
  ages: string[] = [];
  description: string = '';
  metadataDeclared?: string[];
  inferNameMetadata?: boolean;
  importBatch?: string;
  importFileName?: string;
  importSources?: VoiceImportSource[];
  // Transient, exact local catalogue evidence; never imported from user JSON.
  catalogShortName?: string;
  catalogDerivedDescription?: boolean;
  downloadable: boolean = false;
  autoDisabled?: boolean;
  enabled: boolean = true;
  hidden: boolean = false;
}
export class VoiceProfile {
  metadataVersion: number = 1;
  nameEdited?: boolean;
  id: string = '';
  name: string = '';
  gender: string = '未知';
  ages: string[] = [];
  description: string = '';
  speed: number = 1;
  autoDisabled?: boolean;
  enabled: boolean = true;
  hidden: boolean = false;
}

// Import ownership is local-only. File identities never carry a URI, raw
// configuration, authentication token, or a digest of the secret content.
export class VoiceImportSource {
  id: string = '';
  name: string = '';
}
const VOICE_IMPORT_UUID: RegExp = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function isImportedVoice(voice: Voice): boolean {
  return !!voice && ['legacy-tts', 'openai'].includes(voice.provider) &&
    typeof voice.id === 'string' && voice.id.startsWith('custom:') && VOICE_IMPORT_UUID.test(voice.id.slice(7));
}
export function validVoiceImportId(id: string): boolean {
  return VOICE_IMPORT_UUID.test(id) || /^file:[a-f0-9]{64}$/.test(id);
}
export function safeVoiceImportName(value: string): string {
  const parts = value.split(/[\\/]/);
  const name = parts[parts.length - 1] || '';
  if (name.length <= 5 || name.length > 255 || !/\.json$/i.test(name) ||
    /[\\/\x00-\x1f\x7f-\x9f:\u202a-\u202e\u2066-\u2069?#]/.test(name) || !name.slice(0,-5).trim()) { return ''; }
  return name;
}
export function voiceImportSources(voice: Voice): VoiceImportSource[] {
  if (!isImportedVoice(voice)) { return []; }
  const out: VoiceImportSource[] = [];
  // Once migrated, an explicit array supersedes the historical single-batch
  // fields. Never synthesize a former source from the voice's display name.
  if (Array.isArray(voice.importSources)) {
    for (const candidate of voice.importSources) {
      if (!candidate || typeof candidate.id !== 'string' || !validVoiceImportId(candidate.id) ||
        typeof candidate.name !== 'string' || !safeVoiceImportName(candidate.name) ||
        out.some((source: VoiceImportSource): boolean => source.id === candidate.id)) { continue; }
      const source = new VoiceImportSource(); source.id = candidate.id; source.name = safeVoiceImportName(candidate.name);
      out.push(source);
    }
  } else if (voice.importBatch && VOICE_IMPORT_UUID.test(voice.importBatch) &&
    voice.importFileName && voice.importFileName !== '音色配置.json') {
    const name = safeVoiceImportName(voice.importFileName);
    if (name) {
      const source = new VoiceImportSource(); source.id = voice.importBatch; source.name = name; out.push(source);
    }
  }
  return out;
}
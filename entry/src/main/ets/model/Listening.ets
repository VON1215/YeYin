import { RoleAlias } from './RoleIdentity';
export { RoleAlias } from './RoleIdentity';
export { Voice } from './Voice';
export class Role {
  name: string = '';
  gender: string = '';
  age: string = '';
  traits?: string[];
  manualIdentity?: boolean;
  voiceMatchReason?: string;
  voice: string = 'system:13';
  // auto: host-assigned narrator; manual: explicit user pick; legacy: preserve old saved data.
  voiceSelection: string = '';
  automaticAssignmentVersion?: number;
  speed: number = 1;
}
export class SpeechTurn {
  role: string = '旁白';
  text: string = '';
  paragraph: number = 0;
  start: number = 0;
}
export class Cast {
  roles: Role[] = [];
  aliases?: RoleAlias[];
  enabled: boolean = true;
  title: string = '';
  updated: number = 0;
  // Presence means at least one completed remote AI analysis contributed to this archive.
  aiAnalysis?: boolean;
}
export class PluginVoice { id: string = ''; name: string = ''; sampleRate: number = 24000; gender?: string; ages?: string[]; age?: string; description?: string; }
export class PluginTts { handler: string = 'synthesize'; voices: PluginVoice[] = []; }
export class PluginContributions { tts?: PluginTts; castManager?: Object; }
export class PluginSetting { key: string = ''; label: string = ''; type: string = ''; default?: string; }
export class PluginAction { id: string = ''; label: string = ''; handler: string = ''; }
export class PluginManifest {
  format: string = ''; formatVersion: number = 1; id: string = ''; name: string = ''; version: string = '';
  main: string = ''; runtime: string = ''; description: string = ''; permissions: string[] = []; domains: string[] = [];
  contributes: PluginContributions = new PluginContributions(); settings: PluginSetting[] = []; actions: PluginAction[] = [];
}
export class PluginRecord { manifest: PluginManifest = new PluginManifest(); directory: string = ''; sourceFileName?: string; }
export class AudioResult { bytes: Uint8Array = new Uint8Array(); outputFormat: string = ''; sampleRate: number = 24000; }
export class LoginRequest {
  url: string = ''; title: string = ''; callbackUrlPrefix: string = '';
  requestId: string = ''; mode: string = 'verify'; detail: boolean = false;
  waitForSelector: string = ''; cookieNames: string[] = []; storageKeys: string[] = [];
}

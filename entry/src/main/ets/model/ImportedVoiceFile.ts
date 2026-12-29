import { Voice, VoiceImportSource, isImportedVoice, voiceImportSources, safeVoiceImportName } from './Voice';

export class ImportedVoiceFile {
  id: string = '';
  name: string = '';
  voiceIds: string[] = [];
  known: boolean = true;
}

export function displayVoiceImportFileName(value: string): string {
  return safeVoiceImportName(value);
}

/** Every proven original file appears once. Unknown historical sources are an
 * informational count, never individual fake filenames or deletable groups. */
export function importedVoiceFiles(voices: Voice[]): ImportedVoiceFile[] {
  const groups = new Map<string, ImportedVoiceFile>();
  for (const voice of voices) {
    if (!isImportedVoice(voice)) { continue; }
    const sources = voiceImportSources(voice);
    if (sources.length === 0) {
      const key = 'unknown-json-origin';
      let entry = groups.get(key);
      if (!entry) {
        entry = new ImportedVoiceFile(); entry.id = key; entry.name = '原文件名未知'; entry.known = false;
        groups.set(key, entry);
      }
      entry.voiceIds.push(voice.id);
      continue;
    }
    for (const source of sources) {
      let entry = groups.get(source.id);
      if (!entry) {
        entry=new ImportedVoiceFile();entry.id=source.id;entry.name=source.name;groups.set(source.id,entry);
      }
      entry.voiceIds.push(voice.id);
    }
  }
  return Array.from(groups.values());
}

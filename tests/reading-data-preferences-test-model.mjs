import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const pure={parseReadingBackup,parseProgressSync};vm.createContext(pure);
const code=p=>read(p).replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
vm.runInContext(stripTypeScriptTypes(code('model/ReadingDataArchive.ts')+'\n'+code('model/ReadingDataPreferences.ts'))+
 '\nglobalThis.model={ReadingDataArchive,ReadingDataPreference,ReadingDataRevision,READING_DATA_PREFERENCE_KEYS,parseReadingDataArchive};globalThis.semantics={READING_DATA_PREFERENCES_JOURNAL,localPortablePreference,portablePreferenceDefault,storedPortablePreference,preferenceBaseline,preferenceRow,preferenceUpdates,parsePreferenceJournal,replacePreferenceRow};',pure);
export const {model,semantics}=pure;

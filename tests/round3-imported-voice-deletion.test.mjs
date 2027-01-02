import {officialOpenAiRouteFixture} from './official-openai-voice-route-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const source = (file) => readFileSync(new URL('../entry/src/main/ets/' + file, import.meta.url), 'utf8');
const strip = (code) => stripTypeScriptTypes(code);
const helpers = source('model/Voice.ts').replace(/^export /gm,'');
const group = vm.runInNewContext(strip(helpers + '\n' + source('model/ImportedVoiceFile.ts')
  .replace(/^import[^\n]*\n/gm, '').replace(/^export /gm, '') + '\nimportedVoiceFiles'));
const id = (tail) => '00000000-0000-4000-8000-' + String(tail).padStart(12, '0');
const voice = (tail, batch, provider = 'legacy-tts') => ({
  id: 'custom:' + id(tail), name: 'fixture-' + tail, provider,
  importFileName: 'voices.json', importBatch: batch, hidden: tail === 2
});

test('selected JSON import batch includes its hidden voice and excludes other files and manual entries', async () => {
  const selected = id(10), other = id(20);
  const all = [voice(1, selected), voice(2, selected), voice(3, other),
    voice(4, undefined, 'openai'), { id: 'custom:1790000000', provider: 'openai', name: 'manual' }];
  const grouped = group(all);
  assert.equal(grouped.length, 3);
  assert.equal(grouped[0].name, grouped[1].name, 'same basename alone must not determine deletion');
  assert.equal(grouped[2].name, '原文件名未知'); assert.equal(grouped[2].known, false);
  const lib = source('service/VoiceLibrary.ets');
  const method = lib.slice(lib.indexOf('  static async removeImportedFile('), lib.indexOf('  static async removeInstalledPlugin('));
  const settings = { profiles: all.map(item => ({ id: item.id, hidden: item.hidden })), order: all.map(item => item.id) };
  const calls = [];
  const Library = {
    readSettingsPreference: async () => JSON.stringify(all),
    saveSystemVoicePreferencesV3: async (profiles, order, journal, _oldProfiles, _oldOrder, _oldJournal, _guard, key, next, expected) => {
      calls.push({ profiles: JSON.parse(profiles), order: JSON.parse(order), journal, key, voices: JSON.parse(next), expected });
    }
  };
  const klass = vm.runInNewContext(strip(helpers + '\nclass VoiceLibrary {' + method + '}\nVoiceLibrary'), { Library, importedVoiceFiles: group });
  klass.enqueue = (operation) => operation();
  klass.stateV3 = async () => ({ ...settings, journalText: 'same', profilesText: 'original', orderText: 'original' });
  const removed = await klass.removeImportedFile(selected);
  assert.equal(Array.from(removed, item => item.id).join(','), all.slice(0, 2).map(item => item.id).join(','));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].key, 'voices');
  assert.equal(calls[0].expected, JSON.stringify(all));
  for (const rows of [calls[0].voices.map(item => item.id), calls[0].profiles.map(item => item.id), calls[0].order]) {
    assert.deepEqual(rows, all.slice(2).map(item => item.id));
  }
  await klass.removeImportedFile('unknown-json-origin');
  await klass.removeImportedFile(id(99));
  assert.equal(calls.length, 1);
});

test('plugin cleanup only accepts the exact installed app-owned copy', () => {
  const code = source('service/PluginFiles.ets');
  const method = code.slice(code.indexOf('function removePluginCopy'), code.indexOf('function samplePluginScript')).replace(/@Concurrent\s*$/, '');
  const removed = [];
  const root = '/synthetic/files/plugins';
  const sandbox = { fs: { accessSync: () => true, lstatSync: (name) => ({
    isDirectory: () => true, isSymbolicLink: () => name.endsWith('package-2')
  }), rmdirSync: (path) => removed.push(path) } };
  const remove = vm.runInNewContext(strip(method + '\nremovePluginCopy'), sandbox);
  remove(root, root + '/package-1');
  assert.throws(() => remove(root, '/some-folder/package-1'));
  assert.throws(() => remove(root, root + '/package-1/../../package-2'));
  assert.throws(() => remove(root, root + '/package-2'));
  assert.deepEqual(removed, [root + '/package-1']);
});

test('existing voice edits publish the saved card without rediscovering the catalogue', async () => {
  const text = source('pages/VoiceManager.ets');
  const method = text.slice(text.indexOf('  private onlyVoiceSpeedChanged()'), text.indexOf('  private allVisibleVoicesSelected()'));
  const calls = [];
  const service = {
    ...officialOpenAiRouteFixture,
    VoiceLibrary: { invalidateImportedFailureLeases(){},save: async (value) => calls.push(['save', value.description]) },
    Speech: { refreshVoiceConfig: () => calls.push(['invalidate']) }
  };
  const Manager = vm.runInNewContext(strip('class Manager {' + method.replace('private async save()', 'async save()') + '}\nManager'), service);
  const manager = Object.assign(new Manager(), {
    edited: { id: 'fixture', name: 'Initial', description: 'old' }, voices: [{ id: 'fixture', description: 'old' }],
    editName: 'Edited', editDescription: 'new', pageShown: true, editVisible: true,
    publishVoiceCatalog: (rows) => calls.push(['publish', rows[0].name, rows[0].description]),
    toast: () => {}, load: async () => calls.push(['reload'])
  });
  await manager.save();
  assert.deepEqual(calls, [['save','new'],['invalidate'],['publish','Edited','new']]);
  assert.equal(manager.editVisible, false);
  assert.match(text, /Text\(this\.cardVoice\(voice\)\.name\)/);
  assert.match(text, /Text\(voiceSubtitle\(this\.cardVoice\(voice\), \(source: string\): string => appUiText\(source, this.appUiLanguage\)\)\)/);
});

test('one file removes only unique voices; shared voice and credentials retain other file ownership',async()=>{
 const a=id(10),b=id(20),A={id:a,name:'a.json'},B={id:b,name:'b.json'};
 const all=[{...voice(1,a),importSources:[A]}, {...voice(2,a),importSources:[A,B]}, {...voice(3,b),importSources:[B]}];
 const first=group(all);assert.deepEqual(Array.from(first,x=>[x.name,x.voiceIds.length]),[['a.json',2],['b.json',2]]);
 const lib=source('service/VoiceLibrary.ets');
 const method=lib.slice(lib.indexOf('  static async removeImportedFile('),lib.indexOf('  static async removeInstalledPlugin('));
 let store=all,profiles=all.map(v=>({id:v.id})),order=all.map(v=>v.id),calls=0;
 const Library={readSettingsPreference:async()=>JSON.stringify(store),saveSystemVoicePreferencesV3:async(p,o,_j,_a,_b,_c,_guard,_key,next)=>{
    calls++; store=JSON.parse(next);profiles=JSON.parse(p);order=JSON.parse(o);
 }};
 const klass=vm.runInNewContext(strip(helpers+'\nclass VoiceLibrary{'+method+'}\nVoiceLibrary'),{Library,importedVoiceFiles:group});
 klass.enqueue=fn=>fn();klass.stateV3=async()=>({profiles,order,journalText:'same'});
 assert.deepEqual(Array.from(await klass.removeImportedFile(a),x=>x.id),[all[0].id]);
 assert.deepEqual(store.map(v=>v.id),[all[1].id,all[2].id]);assert.deepEqual(store[0].importSources,[B]);assert.deepEqual(order,store.map(v=>v.id));
 assert.deepEqual(Array.from(group(store),x=>[x.name,x.voiceIds.length]),[['b.json',2]]);
 assert.deepEqual(Array.from(await klass.removeImportedFile(b),x=>x.id),[all[1].id,all[2].id]);
 assert.equal(calls,2);assert.equal(store.length,0);
});
test('source display keeps exact permitted filename including extension, no truncation or invented replacement',()=>{
 const basename=vm.runInNewContext(strip(helpers+'\nsafeVoiceImportName'));
 const name='语音'.repeat(90)+'.json';assert.equal(basename('D:/fixture/'+name),name);
 assert.equal(basename('bad\u202e.json'),'');assert.equal(basename('bad.json?secret'),'');
});
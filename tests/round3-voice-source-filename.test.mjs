import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { voiceSourceBasename } from '../entry/src/main/ets/service/VoiceSourceFilename.ts';
const read=(p)=>fs.readFileSync('entry/src/main/ets/'+p,'utf8');
test('source filename preserves official picker basename and only valid archive filename',()=>{
  for(const [name,ext] of [['声音 包.v1.qyplugin','.qyplugin'],['sherpa-onnx-多语种.ZIP','.zip']])assert.equal(voiceSourceBasename(name,ext),name);
  for(const name of [undefined,'','manifest','C:\\private\\sound.zip','folder/sound.zip','file://docs/sound.zip','../sound.zip','source.zip?token=private','x\u0000.zip','x\u202E.zip','.zip'])assert.equal(voiceSourceBasename(name,'.zip'),undefined);
  assert.equal(voiceSourceBasename('voice.zip','.qyplugin'),undefined);
});
test('only explicitly selected source filename reaches installed metadata, not package display name or URI',()=>{
 const api=read('service/VoiceSourceFilenamePicker.ets');
 assert.match(api,/new fileUri\.FileUri\(uri\)\.name/);
 assert.match(api,/voiceSourceBasename\(/);
 const plugin=read('service/PluginFiles.ets'), local=read('service/LocalModelFiles.ets');
 assert.match(plugin,/const sourceFileName = selectedVoiceSourceFilename\(uri, '\.qyplugin'\);[\s\S]*?record\.sourceFileName = sourceFileName;/);
 assert.match(local,/const sourceFileName = selectedVoiceSourceFilename\(uri, '\.zip'\);[\s\S]*?model\.sourceFileName = sourceFileName;/);
 assert.match(read('model/Listening.ets'),/class PluginRecord[^\n]*sourceFileName\?: string/);
 assert.match(read('service/LocalModelFormat.ts'),/class LocalModel[\s\S]*?sourceFileName\?: string/);
 assert.match(read('service/Plugins.ets'),/await VoiceLibrary\.saveImportedPlugin\(record\)/);
 assert.match(read('service/VoiceLibrary.ets'),/records\[index\] = record;.*records.push\(record\)/);
 assert.match(read('service/LocalModelTasks.ets'),/publishModel,root,JSON.stringify\(model\)/);
});

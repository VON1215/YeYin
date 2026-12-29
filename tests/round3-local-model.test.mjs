import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelPath, modelZipDirectory, recognizeLocalModel, localPcm } from '../entry/src/main/ets/service/LocalModelFormat.ts';
function directory(items) {
 const chunks=items.map(({name='model.onnx',size=1,packed=1,offset=0,mode=0,method=8,flags=0})=>{
  const b=Buffer.alloc(46+name.length); b.writeUInt32LE(0x02014b50); b.writeUInt16LE(flags,8);b.writeUInt16LE(method,10);b.writeUInt32LE(packed,20);b.writeUInt32LE(size,24);b.writeUInt16LE(name.length,28);b.writeUInt32LE(mode,38);b.writeUInt32LE(offset,42);b.write(name,46);return b;
 }); return Buffer.concat(chunks);
}
test('R3 ZIP rejects traversal, ambiguous paths, encrypted and symlink entries before extraction',()=>{
 for(const p of ['../model','/model','C:/model','a\\b','a/./b','a//b','a/../b','a /b','a\0b','模型/model']) assert.throws(()=>modelPath(p));
 assert.equal(modelPath('vits/espeak-ng-data/'),'vits/espeak-ng-data');
 for(const item of [{name:'../x'},{mode:0xa0000000},{flags:1},{method:99},{offset:99999}]) assert.throws(()=>modelZipDirectory(directory([item]),1,1000));
});
test('R3 ZIP rejects duplicates, path conflicts, truncation and decompression bombs',()=>{
 for(const items of [[{name:'A'},{name:'a'}],[{name:'a'},{name:'a/b'}],[{size:2**30+1}],[{size:2000000,packed:1}]]) assert.throws(()=>modelZipDirectory(directory(items),items.length,1000));
 assert.throws(()=>modelZipDirectory(directory([{}]).subarray(0,30),1,1000));
 assert.equal(modelZipDirectory(directory([{name:'m/model.onnx',size:120000000,packed:100000000}]),1,200000000)[0].size,120000000);
});
test('R3 identifies VITS and Matcha, carries language resources, rejects ambiguous/unsupported models',()=>{
 const v=recognizeLocalModel(['vits/model.onnx','vits/tokens.txt','vits/lexicon.txt','vits/espeak-ng-data/phontab','vits/date.fst']);
 assert.equal(v.kind,'vits');assert.equal(v.dataDir,'vits/espeak-ng-data');assert.equal(v.lexicon,'vits/lexicon.txt');
 const m=recognizeLocalModel(['matcha/tokens.txt','matcha/model-steps-3.onnx','matcha/vocos-22khz.onnx']);assert.equal(m.kind,'matcha');
 for(const f of [[],['a/tokens.txt','b/tokens.txt'],['tokens.txt','kokoro.onnx','voices.bin'],['tokens.txt','encoder.onnx','decoder.onnx'],['tokens.txt','model-steps-3.onnx']]) assert.throws(()=>recognizeLocalModel(f));
});
test('R3 PCM conversion clips samples, sanitizes NaN, respects playback bounds',()=>{
 const p=localPcm(new Float32Array([-2,-1,0,1,2,NaN]),22050);const v=new DataView(p.buffer);
 assert.deepEqual(Array.from({length:6},(_,i)=>v.getInt16(i*2,true)),[-32768,-32768,0,32767,32767,0]);
 assert.throws(()=>localPcm(new Float32Array(),22050));assert.throws(()=>localPcm(new Float32Array([1]),0));
});

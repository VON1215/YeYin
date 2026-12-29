import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {dictionaryBucket,dictionaryEntries,dictionaryPinyinLabel,DICTIONARY_INDEX_BYTES,DICTIONARY_ENTRIES_BYTES,dictionaryDataLength} from '../entry/src/main/ets/service/DictionaryIndex.ts';
const path=new URL('../entry/src/main/resources/rawfile/dictionary/',import.meta.url);
const index=fs.readFileSync(new URL('index.bin',path)),data=fs.readFileSync(new URL('entries.bin',path));
function search(word){const range=dictionaryBucket(index,word);return range.length?dictionaryEntries(data.subarray(range[0],range[0]+range[1]).toString('utf8'),word):[]}
test('actual on-disk CC-CEDICT buckets retain compiled byte boundaries for every initial character',()=>{
 assert.equal(index.readUInt32LE(index.length-8)+index.readUInt32LE(index.length-4),data.length);
 for(let pos=0;pos<index.length;pos+=12){const offset=index.readUInt32LE(pos+4),size=index.readUInt32LE(pos+8);assert.ok(size>0&&offset+size<=data.length);assert.equal(data[offset+size-1],10);if(offset)assert.equal(data[offset-1],10)}
});
test('actual CC-CEDICT hits ordinary Chinese words, single characters and traditional forms with authentic pronunciation',()=>{
 for(const word of ['阅读','閱讀','我','你好','的','苹果','蘋果','中国','中國']){
   const rows=search(word);assert.ok(rows.length>0,word);assert.ok(rows.every(r=>r.word===word&&r.pinyin&&r.meaning),word)
 }
 assert.equal(search('zzzznotaword').length,0);
});

test('numbered CC-CEDICT pronunciation is displayed as tone-marked pinyin without altering raw readings',()=>{
 assert.equal(dictionaryPinyinLabel('ni3 hao3'),'nǐ hǎo');
 assert.equal(dictionaryPinyinLabel('nu:3 lu:4 Zhong1 guo2'),'nǚ lǜ Zhōng guó');
 assert.equal(dictionaryPinyinLabel('de5 liu2 shui3 ou3'),'de liú shuǐ ǒu');
 assert.equal(dictionaryPinyinLabel(search('阅读')[0].pinyin),'yuè dú');
 assert.equal(search('hello').length,0,'English lookup cannot fabricate an English entry in a Chinese-English dictionary');
 assert.equal(index.length,DICTIONARY_INDEX_BYTES);assert.equal(data.length,DICTIONARY_ENTRIES_BYTES);
 assert.equal(dictionaryDataLength(index),data.length);
});
test('actual service rebuilds invalid cached bytes in new version and rejects broken raw asset rather than claiming no match',async()=>{
 const files=new Map([['/local/dictionary-v1/entries.bin',Buffer.alloc(1)],['/local/dictionary-v2/entries.bin',Buffer.alloc(5)]]);
 const dirs=new Set(['/local','/local/dictionary-v2']),fd=new Map();let serial=0,rawReads=0,broken=false;
 const native={
  accessSync:p=>files.has(p)||dirs.has(p), mkdir:async p=>{dirs.add(p)},statSync:x=>({size:files.get(typeof x==='number'?fd.get(x):x).length}),
  openSync:p=>{fd.set(++serial,p);return {fd:serial}},open:async p=>{files.set(p,Buffer.alloc(0));return native.openSync(p)},
  closeSync:f=>fd.delete(f.fd),close:async f=>fd.delete(f.fd),OpenMode:{CREATE:1,WRITE_ONLY:2,TRUNC:4},
  write:async(n,buf)=>{const out=Buffer.from(buf);files.set(fd.get(n),out);return out.length},
  readSync(n,buf,options={}){const source=files.get(fd.get(n));const start=options.offset??0;const count=Math.min(options.length??buf.byteLength,source.length-start);new Uint8Array(buf).set(source.subarray(start,start+count));return count},
  rename:async(a,b)=>{files.set(b,files.get(a));files.delete(a)}
 };
 const resourceManager={async getRawFileContent(name){rawReads++;const bytes=name.endsWith('index.bin')?index:data;
  const padded=Buffer.alloc(bytes.length+12);bytes.copy(padded,6);return new Uint8Array(padded.buffer,padded.byteOffset+6,bytes.length-(broken?1:0));}};
 const ctx={fs:native,util:{TextDecoder:{create:()=>({decodeToString:b=>Buffer.from(b).toString('utf8')})}},
  taskpool:{Task:class{constructor(fn,...args){this.fn=fn;this.args=args}},execute:async t=>t.fn(...t.args)},
  Library:{context:{filesDir:'/local',resourceManager}},dictionaryBucket,dictionaryEntries,dictionaryDataLength,DICTIONARY_ENTRIES_BYTES,DICTIONARY_INDEX_BYTES};
 const src=fs.readFileSync(new URL('../entry/src/main/ets/service/Dictionary.ets',import.meta.url),'utf8').replace(/^import .*;\r?$/gm,'').replace('@Concurrent','').replace('export class','class');
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(src)+'\nglobalThis.Dictionary=Dictionary;',ctx);
 const dict=ctx.Dictionary;
 assert.ok((await dict.lookup('阅读')).length);assert.equal(rawReads,2);assert.equal(files.get('/local/dictionary-v2/entries.bin').length,data.length);
 assert.equal(files.get('/local/dictionary-v1/entries.bin').length,1,'old cache untouched');
 assert.ok((await dict.lookup('我')).length);assert.equal(rawReads,2);
 files.set('/local/dictionary-v2/entries.bin',Buffer.alloc(1));await assert.rejects(dict.lookup('中国'),/Dictionary lookup unavailable/);
 broken=true;await assert.rejects(dict.lookup('中国'),/resource not intact/);
 broken=false;assert.ok((await dict.lookup('中国')).length);
});
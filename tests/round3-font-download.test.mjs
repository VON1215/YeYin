import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as fonts from '../entry/src/main/ets/model/ReaderTypography.ts';

test('R3-19 catalog uses fixed public HTTPS sources and exact integrity metadata', () => {
  const catalog = fonts.DOWNLOAD_READER_FONTS;
  assert.equal(catalog?.length, 5);
  assert.equal(new Set(catalog.map(font => font.family)).size, 5);
  assert.deepEqual(catalog.map(font => font.family), fonts.BUNDLED_READER_FONTS.map(font => font.family));
  for (const font of catalog) {
    assert.ok(['IPA Font License 1.0', 'SIL OFL 1.1'].includes(font.license));
    assert.match(font.sha256, /^[a-f0-9]{64}$/);
    assert.ok(font.size > 1024 && font.size < 20 * 1024 * 1024);
    assert.equal(fonts.downloadFontFileName(font.key), font.key + '.ttf');
    for (const url of font.sources) assert.match(url, /^https:\/\/(mirrors\.tuna\.tsinghua\.edu\.cn\/CTAN|ftp\.fau\.de\/ctan)\/fonts\/lxgw-fonts\/[A-Za-z0-9-]+\.ttf$/);
  }
  assert.equal(fonts.downloadFontFileName('../private'), '');
  assert.equal(fonts.downloadFontForKey('external-JYExtFont1'), undefined);
});
test('R3-19 rejects changed lengths, corrupt header or wrong pinned digest', () => {
  const font = fonts.DOWNLOAD_READER_FONTS[0];
  const header = [0, 1, 0, 0];
  assert.equal(fonts.downloadFontDataMatches(font, font.size, header, font.sha256), true);
  assert.equal(fonts.downloadFontDataMatches(font, font.size - 1, header, font.sha256), false);
  assert.equal(fonts.downloadFontDataMatches(font, font.size, [60, 104, 116, 109], font.sha256), false);
  assert.equal(fonts.downloadFontDataMatches(font, font.size, header, '0'.repeat(64)), false);
});
test('R3-19 a missing saved alias falls back without losing the chosen family', () => {
  const saved = fonts.BUNDLED_READER_FONTS[0].family;
  assert.equal(fonts.usableReaderFontFamily(saved, ['JYExtFont1']), '');
  assert.equal(fonts.usableReaderFontFamily(saved, [saved, 'JYExtFont1']), saved);
  assert.equal(fonts.usableReaderFontFamily('JYExtFont1', ['JYExtFont1']), 'JYExtFont1');
  assert.equal(fonts.usableReaderFontFamily('', [saved]), '');
});
test('R3-19 actual picker invokes explicit downloads, no startup downloads or bundled TTFs', () => {
  const page = readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets', import.meta.url), 'utf8');
  const store = readFileSync(new URL('../entry/src/main/ets/service/ReaderFontStore.ets', import.meta.url), 'utf8');
  const directory = new URL('../entry/src/main/resources/rawfile/fonts/', import.meta.url);
  assert.match(page, /prepareReaderFonts\(/);
  assert.match(page, /ReaderFontStore\.downloadFont\(/);
  assert.match(page, /readerFontDownload_/);
  assert.match(page, /LongPressGesture[\s\S]*?this\.removeReaderFont\(option\)/);
  assert.doesNotMatch(page, /ReaderFontStore\.registerBundled\(/);
  assert.doesNotMatch(store, /\$rawfile\(font\.file\)/);
  if (existsSync(directory)) assert.ok(readdirSync(directory).every(name => !/\.(ttf|otf)$/i.test(name)));
});


import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { stripTypeScriptTypes } from 'node:module';

// Exercise the actual ArkTS service with platform boundaries stubbed. The
// synthetic font header/payload is deliberately not a real usable font; use
// native device tests for loadFontSync or real rendering claims.
function storeHarness({badBoth = false, shortWrite = false, registerFails = false, api = 26} = {}) {
  const payload = new Uint8Array(2048); payload.fill(65); payload.set([0, 1, 0, 0]);
  const asset = {...fonts.DOWNLOAD_READER_FONTS[0], size: payload.length,
    sha256: createHash('sha256').update(payload).digest('hex')};
  const catalog = fonts.BUNDLED_READER_FONTS[0];
  const files = new Map(), folders = new Set(), handles = new Map(), events = [], requests = [];
  let fd = 0, destroys = 0;
  const platform = {
    OpenMode:{CREATE:1, WRITE_ONLY:2, TRUNC:4, READ_ONLY:0},
    accessSync(path){return files.has(path)||folders.has(path);},
    lstatSync(path){if(!files.has(path))throw Error('missing');return{size:files.get(path).length,isFile:()=>true,isSymbolicLink:()=>false};},
    openSync(path,mode){if(mode&1)files.set(path,new Uint8Array());if(!files.has(path))throw Error('missing');handles.set(++fd,path);return{fd};},
    readSync(id,buffer){const source=files.get(handles.get(id));new Uint8Array(buffer).set(source.slice(0,buffer.byteLength));return Math.min(source.length,buffer.byteLength);},
    closeSync(id){handles.delete(id);},
    async write(id,buffer){const content=new Uint8Array(buffer).slice();const amount=shortWrite?content.length-1:content.length;files.set(handles.get(id),content.slice(0,amount));events.push('write');return amount;},
    statSync(id){return {size:files.get(handles.get(id)).length};},
    fsyncSync(){events.push('fsync');},
    renameSync(from,to){events.push('rename');files.set(to,files.get(from));files.delete(from);},
    unlinkSync(path){if(!files.has(path))throw Error('missing');files.delete(path);},
    mkdirSync(path){folders.add(path);}
  };
  const originalCode = readFileSync(new URL('../entry/src/main/ets/service/ReaderFontStore.ets', import.meta.url), 'utf8');
  const context={...fonts, BUNDLED_READER_FONTS:[catalog], ArrayBuffer, Uint8Array, deviceInfo:{sdkApiVersion:api},
    downloadFontForKey:key=>key===asset.key?asset:undefined,
    fs:platform, Library:{async setting(){return ''},async setSetting(){throw Error('unexpected preference write')}},
    SystemFontCatalog:{systemOption:()=>({key:'system',family:''}),isRegistered:()=>events.includes('register') && !registerFails,registerFont(_ui,family,src){events.push('register');assert.equal(family,asset.family);assert.ok(files.has(src.slice('file://'.length)));return !registerFails;},downloadOption(font,installed,registered=installed){return{...font,downloadable:true,installed,registered};}},
    cryptoFramework:{createMd(){const hash=createHash('sha256');return{async update(blob){hash.update(blob.data);},async digest(){return{data:new Uint8Array(hash.digest())};}};}},
    http:{RequestMethod:{GET:'GET'},HttpDataType:{ARRAY_BUFFER:0},createHttp(){return{async request(url,options){requests.push(url);assert.equal(options.maxRedirects,0);assert.equal(options.maxLimit,asset.size+1);assert.equal(options.header,undefined);const bytes=payload.slice();if(badBoth||requests.length===1)bytes[bytes.length-1]^=1;return{responseCode:200,result:bytes.buffer};},destroy(){destroys++;}};}}
  };
  const source=originalCode.replace(/^import[\s\S]*?;\r?\n/gm,'').replace(/^export /gm,'')+'\nglobalThis.store=ReaderFontStore;';
  vm.runInNewContext(stripTypeScriptTypes(source),context);
  const path='/original-fixture/'+fonts.DOWNLOADED_READER_FONT_DIR+'/'+fonts.downloadFontFileName(asset.key);
  return{store:context.store,asset,path,files,events,requests,destroys:()=>destroys};
}
test('R3-19 actual store is offline on startup and verifies fallback before atomic installation', async () => {
  const h=storeHarness();
  const startup=await h.store.restoreDownloaded({},'/original-fixture');
  assert.equal(startup[1].installed,false);assert.equal(h.requests.length,0);
  const result=await h.store.downloadFont({},h.asset.key,'/original-fixture');
  assert.equal(result.ok,true);assert.equal(result.option.installed,true);
  assert.equal(h.requests.length,2);assert.equal(h.destroys(),2);
  assert.deepEqual(h.events,['write','fsync','rename']);assert.equal(result.option.registered,false);
  assert.ok(h.files.has(h.path));assert.equal(h.files.has(h.path+'.pending'),false);
  const restored=await h.store.restoreDownloaded({},'/original-fixture');
  assert.equal(restored[1].installed,true);assert.equal(restored[1].registered,false);assert.equal(h.requests.length,2);
  const enabled=await h.store.restoreSelected({},'/original-fixture',h.asset.family);assert.equal(enabled[1].registered,true);assert.equal(h.events.at(-1),'register');
  assert.equal(h.store.removeDownloaded('../private','/original-fixture'),false);
  assert.equal(h.store.removeDownloaded(h.asset.key,'/original-fixture'),true);
  assert.equal((await h.store.restoreDownloaded({},'/original-fixture'))[1].installed,false);
});
test('R3-19 actual store leaves no partial font after corrupted mirrors or short write', async () => {
  for(const flags of [{badBoth:true},{shortWrite:true}]){
    const h=storeHarness(flags); const result=await h.store.downloadFont({},h.asset.key,'/original-fixture');
    assert.equal(result.ok,false);assert.ok(result.message);
    assert.equal(h.files.has(h.path),false);assert.equal(h.files.has(h.path+'.pending'),false);
    assert.equal((await h.store.restoreDownloaded({},'/original-fixture'))[1].installed,false);
  }
});

test('R3 download remains installed when targeted activation fails, without misreporting activation',async()=>{
 const h=storeHarness({registerFails:true});
 const result=await h.store.downloadFont({},h.asset.key,'/original-fixture');
 assert.equal(result.ok,true);assert.equal(result.option.installed,true);assert.equal(result.option.registered,false);
 assert.ok(!h.events.includes('register'));
 const selected=await h.store.restoreSelected({},'/original-fixture',h.asset.family);
 assert.equal(selected[1].installed,true);assert.equal(selected[1].registered,false);
 assert.ok(h.files.has(h.path));assert.equal(h.files.has(h.path+'.pending'),false);
});
test('redownloading a previously registered alias is not itself an activation',async()=>{
 const h=storeHarness();
 await h.store.downloadFont({},h.asset.key,'/original-fixture');
 const ready=await h.store.restoreSelected({},'/original-fixture',h.asset.family);
 assert.equal(ready[1].registered,true);
 assert.equal(h.store.removeDownloaded(h.asset.key,'/original-fixture'),true);
 const prior=h.events.filter(e=>e==='register').length;
 const reinstalled=await h.store.downloadFont({},h.asset.key,'/original-fixture');
 assert.equal(reinstalled.ok,true);assert.equal(reinstalled.option.registered,false);
 assert.equal(h.events.filter(e=>e==='register').length,prior);
});

test('older SDK cannot open a font download request; existing installed font still works and local startup stays offline',async()=>{
 for(const api of [20,21,22]){
  const h=storeHarness({api});const result=await h.store.downloadFont({},h.asset.key,'/original-fixture');
  assert.equal(result.ok,false);assert.match(result.message,/\u7cfb\u7edf\u5b57\u4f53|\u672c\u5730\u5b57\u4f53/);assert.equal(h.requests.length,0);assert.equal(h.destroys(),0);assert.equal(h.files.has(h.path),false);assert.equal(h.files.has(h.path+'.pending'),false);
  const bytes=new Uint8Array(h.asset.size);bytes.set([0,1,0,0]);h.files.set(h.path,bytes);
  const available=await h.store.restoreSelected({},'/original-fixture',h.asset.family);assert.equal(available[1].registered,true);assert.equal(h.requests.length,0);
  const installed=await h.store.downloadFont({},h.asset.key,'/original-fixture');assert.equal(installed.ok,true);assert.equal(h.requests.length,0);
 }
 for(const api of [23,24,26]){const h=storeHarness({api});assert.equal((await h.store.downloadFont({},h.asset.key,'/original-fixture')).ok,true);assert.equal(h.requests.length,2);}
});

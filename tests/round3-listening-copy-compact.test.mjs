import { readUiContractSource } from './ui-contract-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>readUiContractSource(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
test('role footer has no standing annotation; compatibility note and first consent retain exact scope',()=>{
 const panel=read('components/ListeningPanel.ets'),legacy=read('pages/Listening.ets');
 const expected='音色与语速仅用于本书。未分析章节用旁白，联网分析需授权。';
 assert.doesNotMatch(panel,/id\('listeningExplanation'\)/);
 assert.match(panel,/id\('listeningManageVoices'\)/);
 for (const [source,id] of [[legacy,'legacyListeningExplanation']]){
  const match=new RegExp("Text\\('([^']+)'\\)\\s*\\.id\\('"+id+"'\\)").exec(source);
  assert.ok(match,id);assert.equal(match[1],expected);assert.ok(match[1].length<=36);
 }
 assert.match(panel,/Text\('改名会更新本书角色与朗读段落。'\)/);
 const settings=read('pages/Settings.ets'),about=read('pages/About.ets'),gate=read('service/RemoteSpeechConsent.ets');
 assert.doesNotMatch(settings,/remoteSpeechNetworking/);assert.match(settings,/RemoteSpeechScopeCatalog.setChecked/);assert.match(about,/联网能力默认可用/);assert.match(gate,/requireOrigins/);
 assert.match(gate,/return await RemoteSpeechConsent.checkOrigins/);
 for(const src of [panel,legacy]){assert.match(src,/Speech\.analyzeWithConsent\(/);}
});

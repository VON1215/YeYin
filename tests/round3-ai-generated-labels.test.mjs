import test from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const src=f=>readFileSync(new URL('../entry/src/main/ets/'+f,import.meta.url),'utf8');
test('Reader header and toolbar omit their audio designation while Player retains its separate audio badge',()=>{
 const reader=src('pages/Reader.ets'),player=src('pages/Player.ets'),header=src('components/PageHeader.ets');
 assert.doesNotMatch(reader,/readerAiAudioLabel|readerToolbarAiAudioLabel/);
 assert.match(reader,/readerHeaderFrame'\).height\(READER_HEADER_BASE_HEIGHT \+ this.headerMargin\)/);
 assert.match(player,/statusLabel: this.noBook \? '' : appUiText\(this.statusView\(\), this.appUiLanguage\)/);
 assert.doesNotMatch(player,/mediaLabel:/);
 assert.doesNotMatch(header,/playerAiAudioLabel|mediaLabel/);
 assert.match(header,/Text\(this.statusLabel\).id\('playerStatus'\)/);
 assert.doesNotMatch(reader,/Span\([^\n]*AI生成/);
});
test('Player integrates AI label in the existing state badge only while narration is active, preserves preparation/loading/paused/idle labels',()=>{
 const player=src('pages/Player.ets'),i=player.indexOf('  private statusView()'),j=player.indexOf('\n  private ',i+3);
 assert.ok(i>=0&&j>i);
 const code=player.slice(i,j).replace(/^  private statusView\(\): string/,'function statusView()');
 const view=vm.runInNewContext(stripTypeScriptTypes('('+code+')'),{playerStatusLabel:()=> '待朗读'});
 const state={playing:false,sessionActive:false,loading:false,loadingChapter:-1,liveStatus:''};
 assert.equal(view.call(state),'待朗读');
 assert.equal(view.call({...state,sessionActive:true}),'已暂停');
 assert.equal(view.call({...state,playing:true,liveStatus:'正在准备'}),'正在准备');
 assert.equal(view.call({...state,playing:true,liveStatus:'正在下载内置音色，请稍候'}),'正在下载内置音色，请稍候');
 assert.equal(view.call({...state,loading:true,loadingChapter:1}),'正在加载');
 assert.equal(view.call({...state,playing:true,liveStatus:'正在朗读 · 旁白'}),'AI生成·朗读');
 assert.equal(view.call({...state,playing:true,liveStatus:'正在朗读 · 旁白',loading:true,loadingChapter:1}),'AI生成·朗读');
 assert.equal(view.call({...state,playing:false,liveStatus:'正在朗读 · 旁白'}),'待朗读');
});
test('only active audition or playback has compact, non-shrinking designation in existing rows; role analysis annotation is hidden from this interface',()=>{
 const panel=src('components/ListeningPanel.ets'),legacy=src('pages/Listening.ets'),manager=src('pages/VoiceManager.ets');
 for(const page of [panel,legacy,manager]){
  assert.doesNotMatch(page,/试听音频为AI生成|AI生成音频/);
 }
 assert.match(panel,/if \(this.previewPlaying\) \{[\s\S]*?Text\('AI生成'\).id\('listeningAiAudioLabel'\)/);
 assert.doesNotMatch(panel,/if \(this.previewPlaying \|\| this.playing\) \{[\s\S]{0,100}Text\('AI生成'\)/);
 assert.match(legacy,/if \(this.previewPlaying && !this.voiceSheet\) \{\s*Text\('AI生成'\).id\('legacyListeningAiAudioLabel'\)/);
 assert.match(legacy,/if \(this.previewPlaying\) \{ Text\('AI生成'\).id\('legacyVoicePickerAiAudioLabel'\)/);
 assert.match(manager,/if \(this.previewPlaying && !this.editVisible\) \{ Text\('AI生成'\).id\('voiceManagerAiAudioLabel'\)/);
 assert.match(manager,/if \(this.previewPlaying\) \{ Text\('AI生成'\).id\('voiceEditorAiAudioLabel'\)/);
 assert.match(manager,/finally \{ if \(this.previewSeq === seq\) \{[^\n]*this.previewPlaying = false/);
 for(const page of [panel,legacy]){
  assert.match(page,/正在分析|AI生成中/); assert.match(page,/分析角色/);
  assert.doesNotMatch(page,/if \(this.cast.aiAnalysis === true\) \{ Text\('AI生成'\)/);
 }
 assert.doesNotMatch(src('pages/CastLibrary.ets'),/Text\('含AI生成角色分析'\)/);
});

test('existing preview accessibility wording also uses the uniform AI-generated designation',()=>{
 for(const page of ['components/ListeningPanel.ets','pages/Listening.ets','pages/VoiceManager.ets']){
  const content=src(page);
  assert.match(content,/accessibilityText\([^\n]*试听[^\n]*AI生成/);
  assert.doesNotMatch(content,/AI合成/);
 }
 for(const page of ['pages/Player.ets','pages/Reader.ets'])assert.doesNotMatch(src(page),/AI合成/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { api, select, text } from './fixtures/tts-format-audit-harness.mjs';

const base='https://speech.example.com/speech';
const query='language_code=zh-cmn-Hans-CN&speaker=reader-natural&speaking_rate=1&text={{encodeURIComponent(speakText)}}&volume=0.85';
const row=(qs=query,endpoint=base,contentType='audio/wav',header='')=>[{name:'Independent authorized static query',url:endpoint+'?'+qs,contentType,header,enabledCookieJar:false}];

test('static HTTPS speech parameters preserve exact values, encoded single utterance and typed MP3/WAV declaration',()=>{
  for(const p of ['{{encodeURIComponent(speakText)}}','{{java.encodeURI(speakText)}}','{{speakText}}']){
    const cfg=row(query.replace('{{encodeURIComponent(speakText)}}',p));
    const result=select(cfg,true);
    assert.equal(result.state,'https');
    const {voice,template,authorization}=result.item;
    assert.equal(voice.endpoint,base);
    assert.equal(voice.enabled,true);
    const built=api.buildLegacyRequest(template,authorization,text,1.6);
    const u=new URL(built.url);
    assert.equal(u.origin,'https://speech.example.com');
    assert.equal(u.pathname,'/speech');
    assert.deepEqual([...u.searchParams.entries()],[['language_code','zh-cmn-Hans-CN'],['speaker','reader-natural'],['speaking_rate','1'],['text',text],['volume','0.85']]);
    assert.equal(built.method,'GET'); assert.equal(built.expectedFormat,'audio/wav');
    assert.equal(built.headers.Authorization,undefined);assert.equal(built.headers.Accept,'audio/mpeg, audio/wav, audio/mp3');
    assert(!Object.hasOwn(voice,'authorization'));
  }
});

test('valid bounded HTTPS locale, speaker and decimal settings decode once and retain their values when requested at other speed',()=>{
  const rows=[
    ['zh-CN','voice_1.2','0.5','0'],
    ['en-US','42','2.0','100.000'],
    ['yue-Hant-HK','reader-2','1.25','1.0'],
    ['fr-FR','speaker_3','1.000','50'],
  ];
  for(const [lang,speaker,rate,volume] of rows){
    const q='text={{speakText}}&language_code='+encodeURIComponent(lang)+'&speaker='+encodeURIComponent(speaker)+'&speaking_rate='+rate+'&volume='+volume;
    const result=select(row(q,base,'audio/mpeg'),true);
    assert.equal(result.state,'https');const req=api.buildLegacyRequest(result.item.template,'',text,0.7);
    const p=new URL(req.url).searchParams;
    assert.equal(p.get('language_code'),lang);assert.equal(p.get('speaker'),speaker);assert.equal(p.get('speaking_rate'),rate);assert.equal(p.get('volume'),volume);
    assert.equal(p.get('text'),text);assert.equal(req.expectedFormat,'audio/mpeg');
  }
});

test('validated anonymous static HTTPS follows the explicit default switch and keeps independently gated request',()=>{
  const cfg=row();cfg[0].enabled=true;
  assert.equal(select(cfg,true).item.voice.enabled,true);
  cfg[0].enabled=false;assert.equal(select(cfg,true).item.voice.enabled,false);
  const keyed=select(row(query,base,'audio/wav',JSON.stringify({Authorization:'Bearer original-fixture'})),true);assert.equal(keyed.item.voice.enabled,false);
  assert.equal(select(row('text={{speakText}}&v=reader',base,'audio/wav'),true).item.voice.enabled,true);
});

test('new keys are not enabled for HTTP, even explicit per-source HTTP import, and legacy unchanged anonymous GET remains disabled',()=>{
  for(const q of [query,'text={{speakText}}&language_code=zh-CN','text={{speakText}}&speaker=demo','text={{speakText}}&speaking_rate=1','text={{speakText}}&volume=1']){
    const cfg=row(q,'http://speech.example.com/speech');assert.equal(select(cfg,false).state,'http-rejected');assert.equal(select(cfg,true).state,'http-rejected');
  }
  assert.equal(select(row('tex={{speakText}}&per=3&lan=zh','http://speech.example.com/speech'),true).state,'http-disabled');
});

test('reject key/token/credential URL values, unknown keys, duplicate keys, arbitrary expressions and ambiguous/unsafe field values',()=>{
  const bad=[
    ['language_code=zh-cmn-Hans-CN','language_code=zh-CN%26key%3Dabc'],
    ['language_code=zh-cmn-Hans-CN','language_code=zh%2Fsecret'],
    ['language_code=zh-cmn-Hans-CN','language_code=zh_CN'],
    ['language_code=zh-cmn-Hans-CN','language_code=aaaaaaaaaaaa'],
    ['language_code=zh-cmn-Hans-CN','language_code={{speakText}}'],
    ['speaker=reader-natural','speaker=a%26text%3Dfake'],
    ['speaker=reader-natural','speaker=a%2526fake'],
    ['speaker=reader-natural','speaker=..'],
    ['speaker=reader-natural','speaker=%2Fraw'],
    ['speaker=reader-natural','speaker=a%40b'],
    ['speaker=reader-natural','speaker=ABCDEF1234567890ABCDEF123456'],
    ['speaker=reader-natural','speaker=%00bad'],
    ['speaker=reader-natural','speaker=Bad%20Space'],
    ['speaker=reader-natural','speaker='],
    ['speaking_rate=1','speaking_rate=NaN'],
    ['speaking_rate=1','speaking_rate=Infinity'],
    ['speaking_rate=1','speaking_rate=-1'],
    ['speaking_rate=1','speaking_rate=0.49'],
    ['speaking_rate=1','speaking_rate=2.01'],
    ['speaking_rate=1','speaking_rate=1e0'],
    ['speaking_rate=1','speaking_rate={{speed}}'],
    ['volume=0.85','volume=-1'],
    ['volume=0.85','volume=100.001'],
    ['volume=0.85','volume=1.0000'],
    ['volume=0.85','volume=NaN'],
    ['volume=0.85','volume=1&volume=1'],
    ['speaker=reader-natural','speaker=reader-natural&speaker=other'],
    ['speaker=reader-natural','speaker=reader-natural&token=secret'],
    ['speaker=reader-natural','speaker=reader-natural&key=secret'],
    ['speaker=reader-natural','speaker=reader-natural&lang=zh'],
    ['text={{encodeURIComponent(speakText)}}','text={{java.encodeURI(java.encodeURI(speakText))}}'],
  ];
  for(const [from,to] of bad)assert.equal(select(row(query.replace(from,to)),true).state,'unsupported',to);
  for(const endpoint of ['https://localhost/speech','https://127.0.0.1/speech','https://example.com:8080/speech','https://host.example.com@bad.example.com/speech','https://speech.example.com/../speech']){
    assert.equal(select(row(query,endpoint),true).state,'unsupported',endpoint);
  }
});
test('do not widen authentication or login fields; existing exact static bearer storage remains separate from URI',()=>{
  const header=JSON.stringify({Authorization:'Bearer ORIGINAL-FIXTURE-ONLY'});
  const good=select(row(query,base,'audio/mpeg',header),true);
  assert.equal(good.state,'https');
  assert.equal(good.item.authorization,'Bearer ORIGINAL-FIXTURE-ONLY');
  assert.throws(()=>api.buildLegacyRequest(good.item.template,'','A',1));
  const req=api.buildLegacyRequest(good.item.template,good.item.authorization,'A',1);
  assert.equal(req.headers.Authorization,good.item.authorization);assert(!req.url.includes(good.item.authorization));
  for(const h of [JSON.stringify({Cookie:'secret'}),JSON.stringify({'X-Api-Key':'secret'}),JSON.stringify({Authorization:'invalid'}),JSON.stringify({Authorization:'Bearer bad\r\nInjected'}),JSON.stringify({Authorization:'Bearer x','authorization':'Bearer y'})])assert.equal(select(row(query,base,'audio/mpeg',h),true).state,'unsupported');
  for(const field of ['loginUrl','jsLib','loginCheckJs','enabledCookieJar']){
    const cfg=row();cfg[0][field]=field==='enabledCookieJar'?true:'ORIGINAL-TEST-NONEMPTY';
    assert.equal(select(cfg,true).state,'unsupported');
  }
});

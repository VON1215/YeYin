import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { speechSegments } from '../entry/src/main/ets/service/SpeechSegments.ts';
import { toPlayerSentences, toPlayerParagraphs, playerParagraphIndex, PlayerParagraphStore, playerTextIndent } from '../entry/src/main/ets/service/PlayerView.ts';
test('R3-13: TTS utterances share continuous original paragraphs without merging source anchors',()=>{
 const source=['第一章 晨会','林岚说：“第一句话。第二句话！第三句话？”她放下笔。','普通正文第一句。后面第二句。'];
 const segments=speechSegments(source);const sentences=toPlayerSentences(segments,[],0);const paragraphs=toPlayerParagraphs(sentences);
 assert.equal(paragraphs.length,source.length);assert.deepEqual(paragraphs.map(p=>p.text),source);
 assert.equal(paragraphs[1].sentences.length,5); // narration + three spoken utterances + narration
 for(const p of paragraphs)for(const s of p.sentences){assert.equal(source[s.paragraph].slice(s.start,s.end),s.text);assert.equal(sentences[s.index],s);}
 assert.equal(playerTextIndent(22,1,paragraphs[0].heading,true),0);
 assert.equal(playerTextIndent(22,1,paragraphs[1].heading,true),46);
 assert.equal(playerTextIndent(22,1,paragraphs[2].heading,true),46);
});
test('R3-13: displayed replacements retain exact sentence source positions and individual click targets',()=>{
 const segments=[{paragraph:0,start:0,text:'甲说：',role:'旁白',dialogue:false},{paragraph:0,start:3,text:'“你好。”',role:'甲',dialogue:true},{paragraph:0,start:8,text:'“再见。”',role:'甲',dialogue:true}];
 const sentences=toPlayerSentences(segments,['主角说：','“您好。”','“再会。”']);const rows=toPlayerParagraphs(sentences);
 assert.equal(rows.length,1);assert.equal(rows[0].text,'主角说：“您好。”“再会。”');
 assert.deepEqual(rows[0].sentences.map(s=>[s.index,s.start,s.end]),[[0,0,3],[1,3,8],[2,8,13]]);
 assert.equal(playerParagraphIndex(rows,1),0);assert.equal(playerParagraphIndex(rows,-1),-1);assert.equal(playerParagraphIndex(rows,99),-1);
});
test('R3-13: punctuation not sent to TTS remains visible without changing utterance anchors',()=>{
 const segments=[{paragraph:0,start:0,text:'……',role:'旁白',dialogue:false},{paragraph:0,start:2,text:'第一句。',role:'旁白',dialogue:false},{paragraph:0,start:6,text:'！！',role:'旁白',dialogue:false},{paragraph:0,start:8,text:'第二句。',role:'旁白',dialogue:false}];
 const sentences=toPlayerSentences(segments);assert.equal(sentences.length,2);assert.equal(toPlayerParagraphs(sentences)[0].text,'……第一句。！！第二句。');
 assert.deepEqual(sentences.map(s=>[s.start,s.end]),[[2,6],[8,12]]);
});
test('R3-7: speech ticks invalidate only affected lazy paragraph rows with stable immutable snapshots',()=>{
 const segments=[];for(let p=0;p<2000;p++)for(let s=0;s<5;s++)segments.push({paragraph:p,start:s*4,text:'原创句。',role:'旁白',dialogue:false});
 const sentences=toPlayerSentences(segments);const store=new PlayerParagraphStore();const t=performance.now();store.replace(sentences,0);const built=performance.now()-t;
 assert.equal(sentences.length,10000);assert.equal(store.rows.length,2000);
 const before=store.rows[0];assert.deepEqual(store.setActive(1),[0]);assert.equal(before.activeSentence,0);assert.equal(store.rows[0].activeSentence,1);
 assert.deepEqual(store.setActive(1),[]);assert.deepEqual(store.setActive(5),[0,1]);assert.equal(store.rows[0].activeSentence,-1);assert.equal(store.rows[1].activeSentence,5);
 let notifications=0;const tick=performance.now();for(let i=6;i<10000;i++)notifications+=store.setActive(i).length;const elapsed=performance.now()-tick;
 assert.ok(notifications<=2*(10000-6));assert.ok(built<1000&&elapsed<1000);
 console.log('R3-7 10000 utterances -> 2000 paragraph rows; build '+built.toFixed(1)+'ms; 9994 ticks '+elapsed.toFixed(1)+'ms; row notifications '+notifications);
});

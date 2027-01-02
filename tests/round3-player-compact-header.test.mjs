import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const read=p=>fs.readFileSync('entry/src/main/ets/'+p+'.ets','utf8');
const player=read('pages/Player'),header=read('components/PageHeader');
test('current book, chapter and sentence progress occupy one reactive compact header; no lower duplicate row',()=>{
 const line=player.split('\n').find(l=>l.includes('PageHeader({'));assert.ok(line);
 assert.match(line,/backSurface: true, backSurfaceSize: PLAYER_ROUND_CONTROL_SIZE, backSurfaceContentSize: PLAYER_ROUND_CONTENT_SIZE, bookInfo: true, title: this\.headerBookTitle\(\), subtitle: this\.headerChapterTitle\(\), progress: this\.headerSentenceProgress\(\), statusLabel: this\.noBook \? '' : appUiText\(this\.statusView\(\), this.appUiLanguage\), statusActive: this\.playing/);
 assert.doesNotMatch(player,/id\('playerBookTitle'\)|id\('playerProgress'\)|id\('playerStatus'\)/);
 assert.match(header,/@Prop bookInfo: boolean = false/);
 for(const id of ['playerBookTitle','playerChapterTitle','playerProgress','playerStatus'])assert.equal(header.split(`id('${id}')`).length-1,1);
 assert.match(header,/Text\(this\.title\)\.id\('playerBookTitle'\)[^\n]*\.maxLines\(1\)[^\n]*TextOverflow\.Ellipsis[^\n]*\.layoutWeight\(1\)/);
 assert.match(header,/Text\(this\.subtitle\)\.id\('playerChapterTitle'\)[^\n]*\.layoutWeight\(1\)/);
 assert.match(header,/Text\(this\.progress\)\.id\('playerProgress'\)/);
 assert.match(player,/private headerSentenceProgress\(\): string \{[^}]*loading[^}]*loadingChapter[^}]*return '';/);
});
test('scroll area immediately follows header and fills the available transcript viewport',()=>{
 assert.doesNotMatch(player,/PLAYER_LIST_MAX_HEIGHT/);
 assert.match(player,/id\('playerSentenceList'\)\.width\('100%'\)\.height\('100%'\)[^\n]*onScrollIndex[^\n]*followScroll\.onVisibleRange[^\n]*onScrollStop[^\n]*onWillScroll/);
 assert.match(player,/id\('playerScrollArea'\)\.width\('100%'\)\.height\('100%'\)/);
 assert.match(player,/id\('playerScrollArea'\)[^\n]*\s*\}\.width\('100%'\)\.layoutWeight\(1\)/);
 assert.match(player,/Column\(\) \{ this\.controls\(\) \}\.width\('100%'\)\.padding\(\{ left: 20, right: 20, bottom: 12 \}\)/);
});

test('actual header methods react to chapter/position changes and never show old progress while target chapter loads',()=>{
 const chapter=player.slice(player.indexOf('private chapterTitleAt('),player.indexOf('private fadeColor('));
 const props=player.slice(player.indexOf('private headerBookTitle('),player.indexOf('private canPrevious('));
 const view=fs.readFileSync('entry/src/main/ets/service/PlayerView.ts','utf8');const progress=view.slice(view.indexOf('export function playerProgressLabel('),view.indexOf('export function playerBlockFontSize(')).replace('export ','');
 const ctx={appUiText:v=>v,ChineseText:{display:x=>x}};
 vm.runInNewContext(stripTypeScriptTypes(progress+'\nclass Header{'+chapter+props+'};globalThis.h=new Header();'),ctx);
 const h=ctx.h;Object.assign(h,{book:{title:'Original title',chapters:[{title:'Chapter one'},{title:'Chapter two'}]},chapter:0,activeIndex:2,sentences:new Array(10),loading:false,loadingChapter:-1,noBook:false});
 assert.equal(h.headerBookTitle(),'Original title');assert.equal(h.headerChapterTitle(),'Chapter one');assert.match(h.headerSentenceProgress(),/3 \/ 10/);
 h.activeIndex=4;assert.match(h.headerSentenceProgress(),/5 \/ 10/);h.loading=true;h.loadingChapter=1;assert.match(h.headerChapterTitle(),/Chapter two/);assert.equal(h.headerSentenceProgress(),'');
 h.chapter=1;h.loading=false;h.loadingChapter=-1;h.activeIndex=0;h.sentences=new Array(3);assert.equal(h.headerChapterTitle(),'Chapter two');assert.match(h.headerSentenceProgress(),/1 \/ 3/);
 h.noBook=true;h.book={title:'',chapters:[]};assert.ok(h.headerBookTitle());assert.equal(h.headerChapterTitle(),'');assert.equal(h.headerSentenceProgress(),'');
});

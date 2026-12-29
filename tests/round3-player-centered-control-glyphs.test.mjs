import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/'+p,import.meta.url),'utf8');
test('centered-chevron opt-in affects only left/right; unrelated native icons and ordinary chevrons still use official glyphs',()=>{const icon=read('ets/components/AppIcon.ets'),a=icon.indexOf('  private useOfficialSymbol()'),b=icon.indexOf('\n  build()',a);const ctx=vm.createContext({resolveOfficialIconSymbol:()=>({id:1})});vm.runInContext(stripTypeScriptTypes('class I{'+icon.slice(a,b)+'};globalThis.I=I;'),ctx);const i=new ctx.I();i.centeredBack=false;for(const [name,opt,expected] of [['chevron-left',true,false],['chevron-right',true,false],['chevron-left',false,true],['chevron-right',false,true],['search',true,true]]){Object.assign(i,{name,centeredChevron:opt});assert.equal(i.useOfficialSymbol(),expected);}});
test('chapter icons combine bar and chevron into one exact-centered mirror 24-grid geometry, including light variant',()=>{for(const suffix of ['', '-light']){let paired=[];for(const name of ['previous','next']){const svg=read('resources/rawfile/icons/player-chapter-'+name+suffix+'.svg');assert.match(svg,/viewBox="0 0 24 24"/);assert.match(svg,/lucide-static v1\.94\.0 - ISC/);const bar=svg.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/).slice(1).map(Number);const stroke=Number(svg.match(/stroke-width="([\d.]+)"/)[1])/2;const pts=svg.match(/<path d="M([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)"/).slice(1).map(Number);const xs=[pts[0],pts[2],pts[4]],ys=[pts[1],pts[3],pts[5]];const bounds=[Math.min(bar[0],Math.min(...xs)-stroke),Math.min(bar[1],Math.min(...ys)-stroke),Math.max(bar[0]+bar[2],Math.max(...xs)+stroke),Math.max(bar[1]+bar[3],Math.max(...ys)+stroke)];assert.deepEqual(bounds.map(v=>Number(v.toFixed(6))),[5,6,19,18]);paired.push({bar,pts});}assert.equal(paired[0].bar[0]+paired[1].bar[0]+paired[0].bar[2],24);for(let i=0;i<6;i++)assert.equal(i%2?paired[0].pts[i]:Number((paired[0].pts[i]+paired[1].pts[i]).toFixed(8)),i%2?paired[1].pts[i]:24);}});
test('five buttons each use centered stacks, preserve existing visible artwork scale, sizes and state/action contracts',()=>{const source=read('ets/pages/Player.ets'),a=source.indexOf('  @Builder controls()'),b=source.indexOf('  build()',a),controls=source.slice(a,b);const ids=['playerPreviousChapter','playerPrevious','playerToggle','playerNext','playerNextChapter'];assert.equal((controls.match(/Stack\(\{ alignContent: Alignment.Center \}\)/g)||[]).length,5);assert.equal((controls.match(/centeredChevron: true/g)||[]).length,2);assert.match(controls,/name: 'player-chapter-previous', iconSize: PLAYER_CHAPTER_ICON_SIZE/);assert.match(controls,/name: 'player-chapter-next', iconSize: PLAYER_CHAPTER_ICON_SIZE/);assert.match(controls,/name: this.playing \? 'pause' : 'play', iconSize: 24/);for(const id of ids){const line=controls.split('\n').find(l=>l.includes(`id('${id}')`));assert.match(line,id==='playerToggle'?/\.height\(48\)\.width\(72\)/:/\.height\(PLAYER_ROUND_CONTROL_SIZE\)\.width\(PLAYER_ROUND_CONTROL_SIZE\)/);assert.match(line,/\.padding\(0\).*\.enabled\(.*\.opacity\(.*\.accessibilityText\(.*\.onClick\(/);}assert.match(controls,/\.id\('playerControls'\)\.width\('100%'\)\.height\(48\)\.justifyContent\(FlexAlign.SpaceBetween\)/);});

test('the Player header glyphs take the inner sentence-navigation scale while chapter glyphs and other headers retain their sizes',()=>{
 const player=read('ets/pages/Player.ets'),header=read('ets/components/PageHeader.ets');
 assert.match(player,/const PLAYER_CHAPTER_ICON_SIZE: number = 24/);
 assert.match(player,/const PLAYER_SENTENCE_ICON_SIZE: number = 20/);
 assert.match(player,/name: 'chevron-left', iconSize: PLAYER_SENTENCE_ICON_SIZE, centeredChevron: true/);
 assert.match(player,/name: 'chevron-right', iconSize: PLAYER_SENTENCE_ICON_SIZE, centeredChevron: true/);
 assert.match(player,/PageHeader\([^\n]*backIconSize: PLAYER_SENTENCE_ICON_SIZE/);
 assert.match(player,/name: 'audio-lines', iconSize: PLAYER_SENTENCE_ICON_SIZE/);
 assert.match(header,/@Prop backIconSize: number = 20/);
 assert.match(header,/iconSize: this\.backIconSize, centeredBack: this\.backSurface/);
});
test('top back and roles use exactly the same round target and centered content envelope as sentence navigation',()=>{
 const player=read('ets/pages/Player.ets'),header=read('ets/components/PageHeader.ets');
 assert.match(player,/const PLAYER_ROUND_CONTROL_SIZE: number = 46/);
 assert.match(player,/const PLAYER_ROUND_CONTENT_SIZE: number = 36/);
 for(const id of ['playerVoiceRoles','playerPrevious','playerNext']){
  const line=player.split('\n').find(l=>l.includes(`id('${id}')`));
  assert.match(line,/(?:\.width\(PLAYER_ROUND_CONTROL_SIZE\)\.height\(PLAYER_ROUND_CONTROL_SIZE\)|\.height\(PLAYER_ROUND_CONTROL_SIZE\)\.width\(PLAYER_ROUND_CONTROL_SIZE\))\.padding\(0\)\.backgroundColor\(this\.tv\(\)\.surface\)/);
  const prior=player.slice(0,player.indexOf(line)).split('\n').at(-2);
  assert.match(prior,/Stack\(\{ alignContent: Alignment.Center \}\)/);
  assert.match(prior,/(?:\.width\(PLAYER_ROUND_CONTENT_SIZE\)\.height\(PLAYER_ROUND_CONTENT_SIZE\)|\.height\(PLAYER_ROUND_CONTENT_SIZE\)\.width\(PLAYER_ROUND_CONTENT_SIZE\))/);
 }
 assert.match(player,/PageHeader\([^\n]*backSurfaceSize: PLAYER_ROUND_CONTROL_SIZE, backSurfaceContentSize: PLAYER_ROUND_CONTENT_SIZE/);
 assert.match(header,/\.width\(this.backSurface \? this.backSurfaceContentSize : this.backIconSize\)\.height\(this.backSurface \? this.backSurfaceContentSize : this.backIconSize\)/);
 assert.match(header,/\.id\('pageBack'\)\.width\(this.backSurface \? this.backSurfaceSize : 44\)\.height\(this.backSurface \? this.backSurfaceSize : 44\)\.padding\(0\)/);
 assert.match(header,/constraintSize\(\{ minHeight: this.subtitle \? 72 : 64 \}\)\.padding\(\{ left: 8, right: 16, top: 8, bottom: 8 \}\)/);
});
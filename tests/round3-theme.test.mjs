import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { APP_THEME_KEYS, APP_THEME_DEFAULT, APP_THEME_BACKGROUNDS, APP_THEME_ACCENTS, appThemeFor, themeContrast } from '../entry/src/main/ets/model/AppTheme.ts';
import { readerThemePalette, readerThemeColor, readerThemeIsDark, readerThemeTransitionDuration, READER_THEME_TRANSITION_MS, READER_TEXTURE_THEMES } from '../entry/src/main/ets/model/ReaderTheme.ts';
import { WindowColorQueue } from '../entry/src/main/ets/model/WindowColorQueue.ts';
import { BASES, TILE, makeTexture, rgbPng, PROCEDURAL_TEXTURE_NAMES } from '../assets/generate-reader-textures.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const src=p=>readFileSync(root+p,'utf8');
const hex=rgb=>'#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
const rgb=value=>[1,3,5].map(i=>parseInt(value.slice(i,i+2),16));

function contrast(theme,label){
  for(const surface of ['bg','surface','surfaceAlt','field']){
    for(const ink of ['text','muted','accent','icon','dangerText']){
      const ratio=themeContrast(theme[ink],theme[surface]);
      assert.ok(ratio>=4.5,label+' '+ink+' on '+surface+' '+ratio);
    }
  }
  for(const [ink,surface] of [['accent','accentSoft'],['dangerText','dangerSoft'],['onPrimary','primary'],['onPrimary','danger']]){
    assert.ok(themeContrast(theme[ink],theme[surface])>=4.5,label+' '+ink+' on '+surface);
  }
  assert.ok(themeContrast(theme.statusInk,theme.bg)>=3,label+' status');
}

test('R3-15: paper default refresh keeps preference keys and semantic reader/app surfaces aligned',()=>{
  assert.equal(APP_THEME_DEFAULT,'paper');
  assert.equal(APP_THEME_KEYS.length,17);
  assert.equal(readerThemeColor('paper'),'#f4f2ec');
  assert.equal(appThemeFor('paper').bg,'#f4f2ec');
  assert.equal(appThemeFor('invalid').bg,'#f4f2ec');
  assert.equal(appThemeFor('custom:#AbC').bg,'#aabbcc');
  const paper=appThemeFor('paper');
  assert.equal(APP_THEME_ACCENTS.paper,'#365f91');
  assert.equal(paper.icon,'#1a1c1f');
  assert.notEqual(paper.icon,paper.accent);
  assert.notEqual(paper.surface,paper.bg);
  assert.notEqual(paper.surface,paper.surfaceAlt);
  for(const key of APP_THEME_KEYS){
    const palette=readerThemePalette(key),app=appThemeFor(key);
    assert.equal(APP_THEME_BACKGROUNDS[key],palette.bg,key);
    assert.equal(APP_THEME_ACCENTS[key],palette.accent,key);
    assert.equal(app.dark,readerThemeIsDark(key),key);
    assert.ok(themeContrast(palette.fg,palette.bg)>=4.5,key+' reader ink');
    contrast(app,key);
  }
});

test('R3-15/24: custom surfaces remain readable with bounded palette reuse',()=>{
  const selected=appThemeFor('paper');
  assert.equal(appThemeFor('paper'),selected,'same palette is reused across component reads');
  for(let r=0;r<=255;r+=51)for(let g=0;g<=255;g+=51)for(let b=0;b<=255;b+=51){
    const key='custom:'+hex([r,g,b]),tokens=appThemeFor(key);
    assert.equal(tokens.dark,readerThemeIsDark(key),key);
    contrast(tokens,key);
  }
  assert.deepEqual(appThemeFor('paper'),selected,'cache eviction does not alter visual tokens');
  assert.notEqual(appThemeFor('paper'),selected,'custom palette flood cannot grow cache unbounded');
});

test('R3-18: same-polarity solid transitions are short; texture, photo and light/dark changes are atomic',()=>{
  for(const pair of [['paper','white'],['blue','rose'],['night','custom:#000']]){
    assert.equal(readerThemeTransitionDuration(pair[0],pair[1]),READER_THEME_TRANSITION_MS,pair.join(' -> '));
  }
  for(const pair of [['paper','night'],['night','paper'],['white','custom:#333'],['paper','paper'],['texture-fiber','texture-wave'],['paper','texture-linen'],['texture-linen','paper']]){
    assert.equal(readerThemeTransitionDuration(pair[0],pair[1]),0,pair.join(' -> '));
  }
  assert.equal(readerThemeTransitionDuration('paper','green',true),0);
});

const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const colors=name=>({background:name,foreground:'ink',navigation:name,navigationForeground:'ink'});
test('R3-18: latest native bar write wins after stale in-flight write settles',async()=>{
  const q=new WindowColorQueue(),entered=deferred(),first=deferred(),writes=[];
  const a=q.request(colors('a'), async state=>{entered.resolve();await first.promise;writes.push(state.background);});
  await entered.promise;
  const b=q.request(colors('b'), async state=>{writes.push(state.background);});
  const c=q.request(colors('c'), async state=>{writes.push(state.background);});
  first.resolve();
  await Promise.all([a,b,c]);
  assert.deepEqual(writes,['a','c']);
});
test('R3-18: obsolete window lookup and failure do not overwrite newest state',async()=>{
  const q=new WindowColorQueue(),entered=deferred(),lookup=deferred(),writes=[];
  const a=q.request(colors('old'), async (state,active)=>{entered.resolve();await lookup.promise;if(active()){writes.push(state.background);}});
  await entered.promise;
  const b=q.request(colors('new'), async state=>{writes.push(state.background);throw new Error('window gone');});
  lookup.resolve();await Promise.all([a,b]);
  await q.request(colors('latest'),async state=>{writes.push(state.background);});
  assert.deepEqual(writes,['new','latest']);
});
test('R3-18: Reader applies visual and shared theme together and retargets keyed non-interactive backdrop',()=>{
  const reader=src('entry/src/main/ets/pages/Reader.ets');
  assert.doesNotMatch(reader,/@State\s+@Watch\('applyWindowStyle'\)\s+theme:/);
  const paint=reader.slice(reader.indexOf('private paintTheme('),reader.indexOf('private chooseTheme('));
  assert.match(paint,/const paint = \(\): void => \{[\s\S]*this\.theme = next;[\s\S]*this\.themeKey = readerThemeForAppearance\(next, this\.tv\(\)\.dark\);/);
  assert.match(paint,/getUIContext\(\)\.animateTo\(/);
  assert.match(paint,/this\.saveThemePreference\(\);[\s\S]*this\.applyWindowStyle\(\)/);
  assert.match(reader,/ForEach\(\[this\.themeKey\],[\s\S]*this\.textureBackdrop\(theme\)/);
  const texture=reader.slice(reader.indexOf('@Builder textureBackdrop('),reader.indexOf('@Builder imageBackdrop('));
  assert.match(texture,/transition\(TransitionEffect\.IDENTITY\)\.hitTestBehavior\(HitTestMode\.None\)/);
  assert.match(texture,/backgroundColor\(this.themeColor\(theme\)\)/);
  assert.doesNotMatch(texture,/TransitionEffect\.OPACITY/);
  assert.match(src('entry/src/main/ets/service/WindowStyle.ets'),/WindowStyle\.colors\.request\(state,/);
});
test('R3-18: four unchanged reproducible RGB tiles retain IDs and low-contrast readable paper',()=>{
  const hashes=new Set();
  assert.deepEqual(Object.keys(BASES).map(x=>'texture-'+x),READER_TEXTURE_THEMES);
  assert.equal(TILE,256,'approved paper tile resolution');
  for(const name of PROCEDURAL_TEXTURE_NAMES){
    const palette=readerThemePalette('texture-'+name),base=rgb(BASES[name]),data=makeTexture(name);
    const bytes=readFileSync(root+'entry/src/main/resources/base/media/reader_texture_'+name+'.png');
    assert.deepEqual(bytes,rgbPng(data,TILE,TILE),name+' reproducible PNG');
    assert.equal(bytes.readUInt32BE(16),TILE);
    assert.equal(bytes.readUInt32BE(20),TILE);
    assert.equal(bytes[25],2,'RGB opaque');
    assert.ok(bytes.length<50*1024,name+' compressed size bounded');
    hashes.add(createHash('sha256').update(bytes).digest('hex'));
    const sums=[0,0,0];let minimum=Infinity;
    for(let i=0;i<data.length;i+=3){
      const px=[data[i],data[i+1],data[i+2]];
      for(let c=0;c<3;c++){sums[c]+=px[c];assert.ok(Math.abs(px[c]-base[c])<=12,name+' low amplitude');}
      minimum=Math.min(minimum,themeContrast(palette.fg,hex(px)));
    }
    sums.forEach((sum,c)=>assert.ok(Math.abs(sum/(TILE*TILE)-base[c])<=2,name+' base colour'));
    assert.ok(minimum>=7,name+' visible reader ink '+minimum);
    for(let j=0;j<TILE;j++)for(let c=0;c<3;c++){
      assert.ok(Math.abs(data[(j*TILE)*3+c]-data[(j*TILE+TILE-1)*3+c])<=2,name+' horizontal edge');
      assert.ok(Math.abs(data[j*3+c]-data[((TILE-1)*TILE+j)*3+c])<=2,name+' vertical edge');
    }
  }
  assert.equal(hashes.size,4);
});

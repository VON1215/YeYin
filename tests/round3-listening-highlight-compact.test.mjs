import {test} from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import {LISTENING_HIGHLIGHT_CARD_ROW_GAP,LISTENING_HIGHLIGHT_CARD_VERTICAL_PADDING,LISTENING_HIGHLIGHT_SWATCH,LISTENING_HIGHLIGHT_DOT,LISTENING_HIGHLIGHT_CUSTOM_DOT} from '../entry/src/main/ets/model/ListeningPanelLayout.ts';
const src=f=>readFileSync(new URL('../entry/src/main/ets/'+f,import.meta.url),'utf8');
const panel=src('components/ListeningPanel.ets'),legacy=src('pages/Listening.ets');
const main=panel.slice(panel.indexOf('@Builder highlightRow()'),panel.indexOf('private canRemoveRole('));
const start=legacy.lastIndexOf('Column({ space:',legacy.indexOf("Text('朗读高亮')"));
const compat=legacy.slice(start,legacy.indexOf('if (this.voiceCatalogPending)',start));
test('both highlight cards reclaim vertical space without shrinking the visible colors or touch wrapper',()=>{
 const beforeMain=8+6*2+44,beforeLegacy=4+10*2+44;
 const after=LISTENING_HIGHLIGHT_CARD_ROW_GAP+LISTENING_HIGHLIGHT_CARD_VERTICAL_PADDING*2+LISTENING_HIGHLIGHT_SWATCH;
 assert.equal(beforeMain-after,12);assert.equal(beforeLegacy-after,16);
 assert.equal(LISTENING_HIGHLIGHT_SWATCH,44);
 assert.equal(LISTENING_HIGHLIGHT_DOT,30);assert.equal(LISTENING_HIGHLIGHT_CUSTOM_DOT,30);
 for(const card of [main,compat]){
  assert.match(card,/Column\(\{ space: LISTENING_HIGHLIGHT_CARD_ROW_GAP \}\)/);
  assert.match(card,/top: LISTENING_HIGHLIGHT_CARD_VERTICAL_PADDING, bottom: LISTENING_HIGHLIGHT_CARD_VERTICAL_PADDING/);
  assert.match(card,/Text\('朗读高亮'\)/);
  assert.equal((card.match(/\.width\(44\)\s*\.height\(44\)/g)||[]).length,2);
  assert.match(card,card===main?/backgroundColor\(this.roleCardSurface\(\)\).borderRadius\(14\)/:/backgroundColor\(this.tv\(\).surface\).borderRadius\(14\)/);
  assert.match(card,/border\(\{ width: this.highlightColor === color \? 2 : 0, color: ensureThemeContrast/);
  assert.doesNotMatch(card,/✓|name: 'check'/);
  assert.match(card,/朗读高亮颜色/);
 }
 assert.match(main,/left: 12, right: 10/);assert.match(compat,/left: 10, right: 10/);
});

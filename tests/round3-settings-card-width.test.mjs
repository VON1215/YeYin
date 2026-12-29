import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {READER_FLOATING_SHEET_SIDE} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
const s=fs.readFileSync('entry/src/main/ets/pages/Settings.ets','utf8');
const r=fs.readFileSync('entry/src/main/ets/pages/Reader.ets','utf8');
test('settings phone cards share the reader footer 10vp exterior gutter and one responsive width cap',()=>{
 assert.equal(READER_FLOATING_SHEET_SIDE,10);
 assert.match(r,/width\('100%'\)\.padding\(\{ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE \}\)/);
 assert.match(s,/const SETTINGS_CARD_MAX_WIDTH: number = 480/);
 assert.match(s,/import \{ READER_FLOATING_SHEET_SIDE \} from '\.\.\/model\/ReaderPanelLayout'/);
 const main=s.slice(s.indexOf('  build() {'),s.indexOf('if (this.loginVisible &&',s.indexOf('  build() {')));
 assert.match(main,/Scroll\(this.scroller\) \{\s*Column\(\) \{\s*Column\(\{ space: 12 \}\)/);
 assert.match(main,/constraintSize\(\{ maxWidth: this.section === 'voices' \? '100%' : SETTINGS_CARD_MAX_WIDTH \}\)/);
 assert.match(main,/left: this.section === 'voices' \? 20 : READER_FLOATING_SHEET_SIDE, right: this.section === 'voices' \? 20 : READER_FLOATING_SHEET_SIDE/);
 assert.match(main,/id\('personalSettingsList'\)\.width\('100%'\)\.alignItems\(HorizontalAlign.Center\)/);
 assert.doesNotMatch(main,/maxWidth: 304/);
 const start=s.indexOf('@Builder accountPage()'),end=s.indexOf('  @Builder ',start+1),account=s.slice(start,end);
 assert.match(account,/maxWidth: SETTINGS_CARD_MAX_WIDTH/);assert.match(account,/left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE/);
 assert.match(account,/\.align\(Alignment.Top\)/);
 for(const [screen,expected] of [[320,300],[360,340],[393,373],[430,410],[600,480],[950,480]]){
  const card=Math.min(screen-2*READER_FLOATING_SHEET_SIDE,480);assert.equal(card,expected);
  assert.equal((screen-card)/2,screen-card-(screen-card)/2);assert.ok((screen-card)/2>=10);
 }
});
test('book settings uses full available card width; current row touch sizes and dedicated voices remain independent',()=>{
 const a=s.indexOf('@Builder readingPreferences()'),b=s.indexOf('  private showAbout',a),book=s.slice(a,b);
 assert.match(book, /\}\s*\.width\('100%'\)\s*\}\s*$/);
 for(const id of ['volumePageSwitch','hideReadingStatusBarCheckbox','screenTimeoutSelect','pageMotionSelect'])assert.ok(book.includes(id),id);
 assert.match(book,/responseRegion\(\{ x: -4, y: -12, width: 48, height: 48 \}\)/);
 assert.match(book,/id\('hideReadingStatusBarCheckbox'\)[\s\S]{0,300}responseRegion\(\{ x: -4, y: -12, width: 48, height: 48 \}\)/);
 assert.match(book,/id\('volumePageSwitch'\)[^\n]*responseRegion\(\{ x: -4, y: -12, width: 48, height: 48 \}\)/);
 assert.doesNotMatch(book,/maxWidth: 304|onAreaChange/);
});

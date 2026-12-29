import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const model=readFileSync(new URL('../entry/src/main/ets/components/CenteredSelectOption.ets',import.meta.url),'utf8');
const settings=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
const component=settings.slice(settings.indexOf('@Builder centeredSelectLabel('),settings.indexOf('@Builder pageMotionMenu('));
test('two settings menus use real anchored MenuItem callbacks, compact center and selected-only rounded background',()=>{
 assert.match(model,/export const CENTERED_SELECT_MENU_WIDTH: number = 128/);
 assert.match(model,/CENTERED_SELECT_MENU_WIDTH - 16/);
 assert.doesNotMatch(component,/LayoutPolicy|\.layoutWeight\(|menuItemContentModifier|triggerSelect/);
 assert.match(component,/\.width\(CENTERED_SELECT_MENU_WIDTH\)\.constraintSize\(\{ minHeight: 44 \}\)/);
 assert.match(component,/\.textAlign\(TextAlign.Center\)/);
 assert.match(component,/\.padding\(\{ left: 8, right: 8 \}\)/);
 assert.match(component,/\.borderRadius\(selected \? 8 : 0\)/);
 assert.match(component,/id\('centeredSelectLabel_' \+ index\)/);
 assert.match(component,/id\('centeredSelectOption_' \+ index\)/);
 assert.match(component,/MenuItem\(\(\) => \{ this\.centeredSelectLabel\(label, index, selected\) \}\)/);
 assert.match(component,/\.selectIcon\(false\)/);
 assert.match(component,/\.accessibilitySelected\(selected\)/);
 assert.match(component,/\.onChange\(\(checked: boolean\) => \{ if \(checked && this\.settingsUsable\(\) && !this\.settingsSaving\(\)\) \{ action\(index\); \} \}\)/);
 assert.match(settings,/\.bindMenu\(this\.pageMotionMenu, \{ placement: Placement.BottomRight \}\)/);
 assert.match(settings,/\.bindMenu\(this\.screenTimeoutMenu, \{ placement: Placement.BottomRight \}\)/);
 assert.match(settings,/id\('pageMotionSelect'\)\.height\(36\)/);
 assert.match(settings,/Text\(this\.t\(pageMotionLabel\(this\.pageMotion\)\)\)\.id\('pageMotionValue'\)/);
 assert.match(settings,/Text\(this\.screenTimeoutLabel\(this\.screenTimeout\)\)\.id\('screenTimeoutValue'\)/);
 assert.doesNotMatch(settings,/@Builder readingChoiceTrigger\(label:/);
 assert.match(settings,/id\('screenTimeoutSelect'\)\.height\(36\)/);
 assert.match(settings,/this\.savePageMotion\(index\)/);assert.match(settings,/this\.saveScreenTimeout\(index\)/);
 assert.doesNotMatch(settings,/menuItemContentModifier|triggerSelect/);
 assert.doesNotMatch(model,/@Builder/);
});

test('only the two anchored select triggers render a small solid downward triangle independent of font glyphs',()=>{for(const id of ['pageMotionSelect','screenTimeoutSelect']){const end=settings.indexOf("id('"+id+"')");const begin=settings.lastIndexOf('Button({ type: ButtonType.Normal })',end);const trigger=settings.slice(begin,end);assert.match(trigger,/Polygon\(\{ width: 10, height: 6 \}\)\.points\(\[\[0, 0\], \[10, 0\], \[5, 6\]\]\)\.fill\(this.tv\(\).text\)\.strokeWidth\(0\)/);assert.match(trigger,/hitTestBehavior\(HitTestMode.None\)\.accessibilityLevel\('no'\)/);assert.match(trigger,/alignItems\(VerticalAlign.Center\)/);assert.doesNotMatch(trigger,/chevron|Text\('▾'\)/);}assert.equal((settings.match(/Polygon\(\{ width: 10, height: 6 \}\)/g)||[]).length,2);});

// Compact paint does not shrink the actual 48vp response region or the row spacing.
test('compact reading select triggers preserve full 48vp touch surface and smaller centered labels',()=>{
 for(const [id,value] of [['pageMotionSelect','pageMotionValue'],['screenTimeoutSelect','screenTimeoutValue']]){
  const end=settings.indexOf("id('"+id+"')"),begin=settings.lastIndexOf('Button({ type: ButtonType.Normal })',end);
  const trigger=settings.slice(begin,end+350);
  assert.match(trigger,new RegExp("id\\('"+value+"'\\)\\.fontSize\\(14\\)"));
  assert.match(trigger,/Row\(\{ space: 6 \}\)/);assert.match(trigger,/\.height\(36\)\.constraintSize\(\{ minWidth: 48, maxWidth: '58%' \}\)\.borderRadius\(18\)/);
  assert.match(trigger,/\.padding\(\{ left: 12, right: 12 \}\)\.backgroundColor\(this.tv\(\).field\)/);
  assert.match(trigger,/\.responseRegion\(\{ x: 0, y: -6, width: '100%', height: 48 \}\)/);
 }
 assert.match(settings,/id\('pageMotionEntry'\)\.width\('100%'\)\.constraintSize\(\{ minHeight: 48 \}\)/);
 assert.match(settings,/\.bindMenu\(this.screenTimeoutMenu, \{ placement: Placement.BottomRight \}\)\s*\}\.width\('100%'\)\.constraintSize\(\{ minHeight: 48 \}\)/);
});

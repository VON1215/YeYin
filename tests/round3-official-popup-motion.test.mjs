import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const read = p => readFileSync(new URL('../entry/src/main/ets/' + p, import.meta.url), 'utf8');
const effects = read('components/SettingsMotion.ets');
const reader = read('pages/Reader.ets');
const shelf = read('pages/Index.ets');
class Effect {
  constructor(kind, data) { this.kind = kind; this.data = data; }
  animation(options) { this.options = options; return this; }
  combine(other) { this.next = other; return this; }
}
const effectFactory = {
  translate: value => new Effect('translate', value),
  scale: value => new Effect('scale', value),
  asymmetric: (enter, exit) => new Effect('asymmetric', {enter,exit})
};
Object.defineProperty(effectFactory, 'OPACITY', {get:()=>new Effect('opacity')});
const ctx = {
  curves:{springMotion:(...args)=>({spring:args})},
  Curve:{FastOutSlowIn:'monotonic',EaseOut:'ease-out'},
  TransitionEffect:effectFactory,
  READER_TOOLBAR_OFFSET:10, READER_TOOLBAR_MS:120,
  SETTINGS_REVEAL_MS:120, SETTINGS_ACCORDION_OFFSET:8, SETTINGS_ACCORDION_MS:120,
  DIRECTORY_MENU_SCALE:.96,DIRECTORY_MENU_MS:120
};
const executable = effects.slice(effects.indexOf('export function popupSpringCurve'),effects.length)
  .replaceAll('export function ', 'function ');
vm.runInNewContext(stripTypeScriptTypes(executable) + ';globalThis.motion={popupSpringCurve,dockedPopupSpringCurve,toolbarRiseTransition,settingsSectionTransition,settingsAccordionTransition,menuRevealTransition}', ctx);
function plain(x) { return JSON.parse(JSON.stringify(x)); }

test('first-open transforms use public spring; exit and opacity remain bounded',()=>{
  const p=plain(ctx.motion.toolbarRiseTransition());
  assert.deepEqual(p.data.enter.data,{y:30});
  assert.deepEqual(p.data.enter.options.curve,{spring:[.30,.80,.05]});
  assert.equal(p.data.enter.options.duration,undefined,'physical spring determines duration');
  assert.deepEqual(p.data.enter.next.options,{duration:120,curve: 'monotonic'});
  assert.deepEqual(p.data.exit.data,{y:10});
  assert.deepEqual(p.data.exit.options,{duration:120,curve:'monotonic'});
  for(const helper of ['settingsSectionTransition','settingsAccordionTransition','menuRevealTransition']){
    const effect=plain(ctx.motion[helper]());
    assert.deepEqual(effect.data.enter.options.curve,{spring:[.30,.80,.05]});
    assert.equal(effect.data.enter.next.kind,'opacity');
    assert.equal(effect.data.enter.next.options.curve,'monotonic');
    assert.equal(effect.data.exit.options.duration,120);
  }
  assert.deepEqual(plain(ctx.motion.dockedPopupSpringCurve()),{spring:[.30,1,.05]});
});

test('system routes and native sheet hosts retain native ownership; springs only decorate local nodes',()=>{
  const route=read('navigation/CentralDestination.ets');
  assert.match(route,/NavDestination\(\)/);
  assert.doesNotMatch(route,/\.customTransition\(|\.transition\(|\.animation\(/);
  assert.match(shelf,/Navigation\(this\.stack\)/);
  assert.match(shelf,/\.bindSheet\(\$\$this\.sortSheet/);
  assert.match(reader,/\.bindSheet\(\$\$this\.showReplace/);
  assert.match(reader,/\.bindSheet\(\$\$this\.showNote/);
  assert.match(reader,/id\('readerPrimaryPanelSlot'\)[\s\S]*?\.transition\(toolbarRiseTransition\(\)\)/);
  assert.equal((reader.match(/\.animation\(\{ curve: popupSpringCurve\(\) \}\)/g)||[]).length,4);
  assert.match(shelf,/animateTo\(\{ curve: dockedPopupSpringCurve\(\) \}/);assert.match(shelf,/animateTo\(\{duration:SHELF_FOLDER_SORT_MS,curve:Curve.FastOutSlowIn,finishCallbackType:FinishCallbackType.REMOVED,onFinish:finish\}/);
  assert.match(reader,/id\('readerWindowScrim'\)[\s\S]{0,300}menuBackdropTransition\(\)/);
});

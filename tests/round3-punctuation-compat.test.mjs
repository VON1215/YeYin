import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const read=(name)=>readFileSync(new URL('../entry/src/main/ets/service/'+name,import.meta.url),'utf8');
function run(name,ctx,exports){const source=read(name).replace(/^import [^\r\n]*\r?\n/gm,'').replace(/\bexport /g,'');vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(source+'\nObject.assign(globalThis,{'+exports+'});'),ctx);return ctx;}
function measurement(api){const styles=[];const text={FontWeight:{W400:400,W500:500,W600:600,W700:700},TextAlign:{JUSTIFY:0,START:1},WordBreak:{NORMAL:0},BreakStrategy:{GREEDY:0},FontStyle:{ITALIC:1},FontCollection:{getGlobalInstance:()=>({})},ParagraphBuilder:class{constructor(style){styles.push(style);}pushStyle(){}addText(){}build(){return{layoutSync(){},getHeight(){return 12},getLineCount(){return 1}};}}};const c=run('TextLayout.ets',{deviceInfo:{sdkApiVersion:api},text},'BlockTextLayout,RichBlockLayout,measureBlock,measureRichBlock');c.measureBlock('original。',new c.BlockTextLayout());c.measureRichBlock('original。',new c.RichBlockLayout());return styles;}
for(const api of [20,22,23,24,25,26,27])test('API '+api+' measurement and rendering use same available punctuation options',()=>{
 const expected=api>=26?['leading','hanging']:api>=23?['leading']:[];
 for(const s of measurement(api)){assert.equal(Object.hasOwn(s,'compressHeadPunctuation'),expected.includes('leading'));assert.equal(Object.hasOwn(s,'punctuationOverflow'),expected.includes('hanging'));if(api>=23)assert.equal(s.compressHeadPunctuation,true);if(api>=26)assert.equal(s.punctuationOverflow,true);}
 const calls=[];const c=run('PunctuationModifier.ets',{deviceInfo:{sdkApiVersion:api}},'PunctuationModifier');const instance={};if(api>=23)instance.compressLeadingPunctuation=(x)=>{assert.equal(x,true);calls.push('leading');};if(api>=26)instance.punctuationOverflow=(x)=>{assert.equal(x,true);calls.push('hanging');};new c.PunctuationModifier().applyNormalAttribute(instance);assert.deepEqual(calls,expected);
});

import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('app manifest is version 0.2.5/205 while new package retains the maintenance version/developer/build values',()=>{
 const a=JSON.parse(read('AppScope/app.json5')).app;
 assert.equal(a.bundleName,'com.yeyin.reader');assert.equal(a.versionName,'0.2.5');assert.equal(a.versionCode,205);assert.equal(a.buildVersion,'1');
 assert.equal(a.cloudStructuredDataSyncEnabled,true);
 assert.doesNotMatch(read('entry/src/main/ets/service/AppLanguage.ts'),/版本 0\.2\.4|Version 0\.2\.4/);
});
test('About actual loadVersion uses installed manifest version without a stale fallback',async()=>{
 const s=read('entry/src/main/ets/pages/About.ets');const i=s.indexOf('  private async loadVersion()'),j=s.indexOf('  private async loadLicense()',i);assert.ok(i>=0&&j>i);
 const info=JSON.parse(read('AppScope/app.json5')).app;const ctx=vm.createContext({bundleManager:{BundleFlag:{GET_BUNDLE_INFO_DEFAULT:0},async getBundleInfoForSelf(){return info;}}});
 vm.runInContext(stripTypeScriptTypes('class About{'+s.slice(i,j)+'};globalThis.About=About;'),ctx);
 const page=new ctx.About();page.version='';page.versionLoading=true;page.disposed=false;await page.loadVersion();
 assert.equal(page.version,'0.2.5');assert.equal(page.versionLoading,false);
 assert.match(s,/this\.t\('版本 '\) \+ this\.version/);assert.doesNotMatch(s,/0\.2\.[45]/);
});

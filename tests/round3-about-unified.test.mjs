import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=(p)=>fs.readFileSync('entry/src/main/ets/'+p,'utf8');
test('personal settings has one About entry and no redundant privacy route',()=>{
 const s=read('pages/Settings.ets'); assert.match(s,/row\('book-open', '关于'/);
 assert.match(s,/this\.onOpen\('About', settingsIslandParams\('', '', this.uiLanguage\)\)/);
 assert.doesNotMatch(s,/privacyDataEntry|privacyDataFallbackEntry|@Builder aboutDialog|@Builder privacyDataPage/);
 const routes=JSON.parse(fs.readFileSync('entry/src/main/resources/base/profile/main_pages.json','utf8'));
 assert.ok(routes.src.includes('pages/About'));
});
test('About centers actual app icon/name and reads installed version; one scroll group and no confirmation',()=>{
 const s=read('pages/About.ets');
 assert.match(s,/getBundleInfoForSelf\(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT\)/);
 assert.match(s,/getDrawableDescriptor\(\$r\('app.media.layered_image'\).id\)/);
 assert.match(s,/id\('aboutIcon'\)/);assert.match(s,/id\('aboutVersion'\)/);assert.doesNotMatch(s,/0\.2\.4|aboutClose/);
 assert.match(s,/id\('aboutPrivacyDataEntry'\)/);assert.match(s,/id\('aboutLicensesEntry'\)/);
 assert.match(s,/id\('privacyDataPage'\)/);assert.doesNotMatch(s,/id\('revokeRemoteSpeechConsent'\)/);
 assert.match(s,/@StorageProp\('appUiResolvedThemeKey'\)/);
});
test('actual license texts bundled and identifiers whitelisted, no fake contact routes',()=>{
 const catalog=read('model/AboutCatalog.ts');
 for(const name of ['quickjs-LICENSE.txt','lucide-LICENSE.txt','opencc-LICENSE.txt','cc-cedict-ATTRIBUTION.txt','sherpa-onnx-LICENSE.txt','onnxruntime-1.16.3-LICENSE.txt','onnxruntime-1.16.3-ThirdPartyNotices.txt','IPA-1.0.txt','LXGW-Fonts-LICENSE.txt']) {
  assert.ok(catalog.includes(name),name);
  assert.ok(fs.existsSync('entry/src/main/resources/rawfile/'+(name.includes('IPA-')||name.includes('LXGW-')?'font-licenses/':'third-party/')+name),name);
 }
 assert.equal(fs.readFileSync('quickjs/LICENSE','utf8'),fs.readFileSync('entry/src/main/resources/rawfile/third-party/quickjs-LICENSE.txt','utf8'));
 assert.equal(fs.readFileSync('licenses/lucide-LICENSE','utf8'),fs.readFileSync('entry/src/main/resources/rawfile/third-party/lucide-LICENSE.txt','utf8'));
 assert.equal(fs.readFileSync('licenses/opencc-LICENSE','utf8'),fs.readFileSync('entry/src/main/resources/rawfile/third-party/opencc-LICENSE.txt','utf8'));
});
test('native notices are chunked losslessly, including surrogate pairs',async()=>{
 const m=await import('../entry/src/main/ets/model/AboutCatalog.ts');
 const text='甲'.repeat(95)+'😀'+'乙'.repeat(81)+'\n'+('notice '.repeat(120));
 const chunks=m.aboutLicenseChunks(text,100);
 assert.equal(chunks.map(x=>x.text).join(''),text);
 assert.ok(chunks.every(x=>x.text.length<=100));
 assert.ok(chunks.every(x=>!/[\uD800-\uDBFF]$/.test(x.text)));
 assert.equal(m.aboutLicense('../secret'),undefined);
});
test('About new labels are localized in supported UI languages',async()=>{
 const lang=await import('../entry/src/main/ets/service/AppLanguage.ts');
 for(const s of ['关于','开源许可','应用信息、隐私与开源许可','正在读取版本','版本信息暂不可用','正在加载许可','许可内容读取失败']) {
  assert.notEqual(lang.localizeText(s,'en'),s);
  assert.notEqual(lang.localizeText(s,'zh-Hant'),s);
 }
});

import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';
const page=readFileSync('entry/src/main/ets/pages/WebDavSettings.ets','utf8').replace(/\r\n/g,'\n'),shelf=readFileSync('entry/src/main/ets/pages/Index.ets','utf8'),service=readFileSync('entry/src/main/ets/service/ProgressAutoProvider.ets','utf8').replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
const OLD1='webDavAutoProgressConsentV1',OLD2='webDavReadingDataConsentV2',OLD3='webDavCompositeV3AutoConsent',V3='webDavCompositeV4AutoConsent';
function fixture(values={},fail=''){const data=new Map(Object.entries(values)),calls=[],ctx={Library:{async readSettingsPreference(k,d){return data.get(k)??d},async saveSettingsPreference(k,v){calls.push([k,v]);if(k===fail)throw Error('fixture');data.set(k,v)}}};vm.runInNewContext(stripTypeScriptTypes(service)+';globalThis.P=ProgressAutoProvider;',ctx);return{p:ctx.P,data,calls}}
test('only full-data WebDAV controls visible; no legacy disclosure or old action IDs',()=>{
 const build=page.slice(page.indexOf('  build() {'),page.indexOf('// Compatibility Router entry'));
 for(const id of ['webDavEndpoint','webDavSave','webDavAutoCompositeV3','webDavCompositeV3Upload','webDavCompositeV3Download','webDavUnsupported'])assert.match(build,new RegExp("id\\('"+id+"'\\)"));
 for(const id of ['webDavLegacyDisclosure','webDavAutoReadingData','webDavReadingDataUpload','webDavReadingDataDownload','webDavAutoProgress','webDavUpload','webDavDownload'])assert.doesNotMatch(build,new RegExp("id\\('"+id+"'\\)"));
 assert.doesNotMatch(build,/legacyExpanded|legacySummary/);
 assert.match(build,/webDavLegacyRetirementNotice/);
});
test('retirement clears local old consent once, retains real V3-only, Huawei and credentials, never dispatches network',async()=>{
 const h=fixture({[OLD1]:'opaque',[OLD2]:'opaque2',huaweiCloudProgressConsentV1:'enabled',credentialOpaque:'keep'});
 assert.equal(await h.p.retireLegacyWebDavConsent(),'retired');assert.equal(h.data.get(OLD1),'');assert.equal(h.data.get(OLD2),'');assert.equal(h.data.get('credentialOpaque'),'keep');assert.equal(h.data.get('huaweiCloudProgressConsentV1'),'enabled');
 assert.deepEqual(h.calls,[[OLD1,''],[OLD2,'']]);assert.equal(await h.p.retireLegacyWebDavConsent(),'retired');assert.equal(h.calls.length,2);
 const old=fixture({[OLD3]:'valid'});assert.equal(await old.p.retireLegacyWebDavConsent(),'reauthorize');assert.equal(old.data.get(OLD3),'');assert.equal(old.data.get(V3),undefined);
 const clean=fixture({[V3]:'valid'});assert.equal(await clean.p.retireLegacyWebDavConsent(),'none');assert.equal(clean.data.get(V3),'valid');assert.equal(clean.calls.length,0);
});
test('failed consent retirement is visible and does not imply success; shelf may only enable V3',async()=>{
 const h=fixture({[OLD1]:'opaque'},OLD1);assert.equal(await h.p.retireLegacyWebDavConsent(),'failed');assert.equal(h.data.get(OLD1),'opaque');
 const coordinator=readFileSync(new URL('../entry/src/main/ets/service/ReadingAutoSync.ets',import.meta.url),'utf8');
 assert.doesNotMatch(shelf,/WebDavAutoProgress\.setShelfVisible|WebDavAutoReadingData\.setShelfVisible/);
 assert.match(coordinator,/WebDavAutoProgress.setShelfVisible\(false\)/);assert.match(coordinator,/WebDavAutoReadingData.setShelfVisible\(false\)/);assert.match(coordinator,/WebDavAutoCompositeV3.setShelfVisible\(true,/);
 assert.match(readFileSync(new URL('../entry/src/main/ets/service/AppServices.ets',import.meta.url),'utf8'),/await ProgressAutoProvider.retireLegacyWebDavConsent\(\)/);assert.match(page,/await ProgressAutoProvider.retireLegacyWebDavConsent\(\)/);
});
test('anomalous concurrent V3 and old grants revoke V3 first; failure leaves competing blocker in place',async()=>{
 const h=fixture({[OLD1]:'old',[V3]:'stale-v3'});assert.equal(await h.p.retireLegacyWebDavConsent(),'reauthorize');assert.deepEqual(h.calls,[[V3,''],[OLD1,'']]);assert.equal(h.data.get(V3),'');
 const f=fixture({[OLD2]:'old',[V3]:'stale-v3'},V3);assert.equal(await f.p.retireLegacyWebDavConsent(),'failed');assert.deepEqual(f.calls,[[V3,'']]);assert.equal(f.data.get(OLD2),'old');assert.equal(f.data.get(V3),'stale-v3');
});

test('visible WebDAV copy retains full scope and privacy without routine unresolved history or legacy migration messaging',()=>{assert.doesNotMatch(page,/未定位历史标注|新增未定位标注/);assert.match(page,/未定位标注未合并，保留本机数据。/);assert.match(page,/书架、阅读与听书记录、书签、笔记及设置。/);assert.match(page,/服务器备份未加密。/);assert.doesNotMatch(page,/['"][^'"\n]*(?:V[234] 阅读数据|V[234] 备份|旧版自动同步|舊版自動同步|旧授权不自动升级)[^'"\n]*['"]/);});

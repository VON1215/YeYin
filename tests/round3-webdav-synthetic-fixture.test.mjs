import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import * as dav from '../entry/src/main/ets/model/WebDav.ts';
const servicePath=new URL('../entry/src/ohosTest/ets/test/Round3WebDavSyntheticFixtureService.ets',import.meta.url);
const UUID='11111111-1111-4111-8111-111111111111', endpoint='https://fixture.invalid/dav/existing-backup.json', target='https://fixture.invalid/dav/yueting-fixture-'+UUID+'.json';
function mock({sdk=26,storedEndpoint=endpoint,secretEndpoint=endpoint,profileRegistry='',failAt='',preflight=404,put=201,del=204,final=404,etag='"fixture-tag"',alter=false,encoding='',lengthMismatch=false,stringResult=false,headerOverride={}}={}){
 const events=[];let expected='',getCount=0,requests=0;let responseBuffer;
 const ctx={...dav,ArrayBuffer,Uint8Array,deviceInfo:{sdkApiVersion:sdk},preferences:{async getPreferences(context,opts){assert.equal(context.id,'synthetic-context');assert.equal(opts.name,'reading');return{async get(k){if(k==='webDavProfilesV2')return profileRegistry;assert.equal(k,'webDavEndpointV1');events.push('endpoint');return storedEndpoint}}}},
 SecureStore:{async get(k){assert.equal(k,'webDavCredentialsV1');events.push('secure-config');return JSON.stringify({endpoint:secretEndpoint,configId:'22222222-2222-4222-8222-222222222222',username:'fixture-user',password:'fixture-secret'})}},
 util:{generateRandomUUID:()=>UUID,TextEncoder:class{encodeInto(v){return new TextEncoder().encode(v)}},Base64Helper:class{encodeToStringSync(bytes){return Buffer.from(bytes).toString('base64')}}},
 http:{RequestMethod:{HEAD:'HEAD',GET:'GET',PUT:'PUT',DELETE:'DELETE'},HttpDataType:{ARRAY_BUFFER:1},createHttp:()=>({async request(url,opts){
  requests++;events.push({url,method:opts.method,headers:opts.header,redirects:opts.maxRedirects,limit:opts.maxLimit,cache:opts.usingCache,proxy:opts.usingProxy});
  if(failAt===opts.method)throw Error('never leak fixture-user fixture-secret '+url);
  let status=200,data=new Uint8Array(0),header={};
  if(opts.method==='HEAD')status=preflight;
  if(opts.method==='PUT'){status=put;expected=new TextDecoder().decode(opts.extraData);assert.equal(JSON.parse(expected).nonce,UUID)}
  if(opts.method==='GET'){getCount++;if(getCount===1){data=new TextEncoder().encode(alter?'foreign content':expected);header={ETag:etag,'Content-Length':String(data.length+(lengthMismatch?1:0)),...(encoding?{'Content-Encoding':encoding}:{})}}else status=final}
  if(opts.method==='DELETE')status=del;
  responseBuffer=data;return{responseCode:status,header:opts.method==='GET'&&getCount===1?{...header,...headerOverride}:header,result:stringResult&&opts.method==='GET'?new TextDecoder().decode(data):data.buffer};
 },destroy(){events.push('destroy')}})}
 };
 const src=readFileSync(servicePath,'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(src)+';globalThis.S=Round3WebDavSyntheticFixtureService;',ctx);
 return{events,S:ctx.S,get expected(){return expected},get lastBody(){return responseBuffer},run:()=>ctx.S.run({id:'synthetic-context'})};
}
const methods=h=>h.events.filter(e=>typeof e==='object').map(e=>e.method);
test('one random sibling HEAD404, conditional PUT, exact GET strong ETag, conditional exact DELETE and final GET404, no production resource',async()=>{
 const h=mock();await h.run();assert.deepEqual(methods(h),['HEAD','PUT','GET','DELETE','GET']);
 const requests=h.events.filter(e=>typeof e==='object');assert.ok(requests.every(r=>r.url===target&&r.redirects===0&&r.cache===false&&r.proxy===false&&r.limit<=8192));
 assert.equal(requests[1].headers['If-None-Match'],'*');assert.equal(requests[3].headers['If-Match'],'"fixture-tag"');assert.equal(requests[3].headers['Content-Type'],undefined);
 assert.equal(JSON.parse(h.expected).format,'yueting-webdav-synthetic-test');assert.ok(requests.every(r=>r.url!==endpoint));
});
test('unsafe platform/mismatched config/invalid source never sends credentials or any network request',async()=>{
 for(const options of [{sdk:22},{secretEndpoint:'https://other.invalid/read.json'},{storedEndpoint:'http://fixture.invalid/read.json'}]){
  const h=mock(options);await assert.rejects(h.run(),/stage=config/);assert.deepEqual(methods(h),[]);if(options.sdk)assert.deepEqual(h.events,[]);
 }
});
test('existing/colliding file, unsupported HEAD, redirect or failed conditional create stops without any later operation',async()=>{
 for(const status of [200,302,405]){const h=mock({preflight:status});await assert.rejects(h.run(),/stage=head/);assert.deepEqual(methods(h),['HEAD'])}
 for(const put of [412,409,302,500]){const h=mock({put});await assert.rejects(h.run(),/stage=put/);assert.deepEqual(methods(h),['HEAD','PUT'])}
});
test('altered bytes/weak ETag/wrong encoding or length never deletes; exact delete conflict and unconfirmed absence never retry',async()=>{
 for(const opt of [{alter:true},{etag:'W/"weak"'},{etag:''},{encoding:'gzip'},{lengthMismatch:true}]){
  const h=mock(opt);await assert.rejects(h.run(),/stage=read/);assert.deepEqual(methods(h),['HEAD','PUT','GET']);
 }
 const raced=mock({del:412});await assert.rejects(raced.run(),/stage=delete/);assert.deepEqual(methods(raced),['HEAD','PUT','GET','DELETE']);
 const remain=mock({final:200});await assert.rejects(remain.run(),/stage=verifyAbsent/);assert.deepEqual(methods(remain),['HEAD','PUT','GET','DELETE','GET']);
 const interrupted=mock({failAt:'PUT'});await assert.rejects(interrupted.run(),e=>/stage=put.*possibleFixtureRemaining=1/.test(e.message)&&!e.message.includes('fixture-secret')&&!e.message.includes(endpoint));assert.deepEqual(methods(interrupted),['HEAD','PUT']);
});
test('test-only runner has explicit token and not part of default suite; no Library/db or original data fixture',()=>{
 const runner=readFileSync(new URL('../entry/src/ohosTest/ets/testrunner/Round3WebDavSyntheticFixtureRunner.ets',import.meta.url),'utf8');
 const fixture=readFileSync(new URL('../entry/src/ohosTest/ets/test/Round3WebDavSyntheticFixture.test.ets',import.meta.url),'utf8');
 const list=readFileSync(new URL('../entry/src/ohosTest/ets/test/List.test.ets',import.meta.url),'utf8');
 assert.match(runner,/round3WebDavSyntheticFixture/);assert.doesNotMatch(list,/WebDavSyntheticFixture/);
 assert.match(fixture,/args\.parameters\['webDavFixtureConsent'\] !== 'approved-webdav-synthetic-v1'/);
 assert.match(fixture,/appProvisionType !== 'debug'/);
 const service=readFileSync(servicePath,'utf8');assert.doesNotMatch(service,/import .*Library|Library\.|\.getAll\(|\.startAbility\(|\.querySql\(|console\./);
});
test('exact synthetic read diagnostics classify non-bytes, malformed headers and weak ETag without values',async()=>{
 for(const [opt,pattern] of [
   [{stringResult:true},/resultKind=string/],
   [{headerOverride:{'Content-Length':['120','120']}},/length=invalid/],
   [{headerOverride:{'Content-Encoding':['gzip','identity']}},/encoding=invalid/],
   [{etag:'W/"secret-opaque-tag"'},/etag=weakOrInvalid/],
   [{alter:true},/bytesMatch=0/]
 ]){
  const h=mock(opt);await assert.rejects(h.run(),e=>/stage=read/.test(e.message)&&pattern.test(e.message)&&!e.message.includes('secret-opaque-tag')&&!e.message.includes('fixture-secret')&&!e.message.includes(endpoint)&&!e.message.includes('foreign content'));
  assert.deepEqual(methods(h),['HEAD','PUT','GET']);
 }
 const h=mock({headerOverride:{ETag:['"fixture-tag"'],'Content-Encoding':['identity']}});
 await h.run();assert.deepEqual(methods(h),['HEAD','PUT','GET','DELETE','GET']);
});test('actual runner log allowlist forwards service diagnostics but rejects suffix values, foreign URLs and unsafe IDs',async()=>{
 const fixture=readFileSync(new URL('../entry/src/ohosTest/ets/test/Round3WebDavSyntheticFixture.test.ets',import.meta.url),'utf8');
 const pattern=fixture.match(/if \((\/.+\/\.test\(message\))\) \{/);
 assert.ok(pattern);
 const accepts=vm.runInNewContext('(message)=>'+pattern[1]);
 const h=mock({etag:'W/"untrusted"'});
 let actual='';try{await h.run();}catch(e){actual=e.message;}
 assert.ok(accepts(actual),actual);
 assert.ok(accepts('WebDAV fixture failed stage=put status=0 possibleFixtureRemaining=1 fixtureId='+UUID));
 assert.ok(accepts('WebDAV fixture failed stage=config status=0 possibleFixtureRemaining=0'));
 for(const unsafe of [actual+' https://fixture.invalid',actual.replace('weakOrInvalid','secret-token'),actual.replace('resultKind=buffer','resultKind=body-secret'),actual.replace('actualBytes=','actualBytes=999999999'),actual.replace(UUID,'ffffffff-ffff-ffff-ffff-ffffffffffff'),actual.replace('stage=read','stage=delete')])assert.equal(accepts(unsafe),false,unsafe);
});test('legacy network fixture refuses V2 registry before reading stale credentials or sending requests',async()=>{
 const h=mock({profileRegistry:'{"version":2,"profiles":[],"activeId":"","retired":[]}'});
 await assert.rejects(h.run(),/stage=config/);assert.deepEqual(h.events,[]);
});

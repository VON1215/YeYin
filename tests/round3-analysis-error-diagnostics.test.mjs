import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {listeningActionError} from '../entry/src/main/ets/model/ListeningActionError.ts';
const shown=detail=>listeningActionError(new Error(detail),'analysis');
const read=f=>readFileSync(new URL('../entry/src/main/ets/'+f+'.ets',import.meta.url),'utf8');
test('analysis failures distinguish actionable configuration, login and network authorization rather than voice errors',()=>{
 for(const [input,expected] of [
  ['请先启用角色分析模型',/启用.*模型/],
  ['Analysis profile unavailable',/启用.*模型/],
  ['请先登录华为账号后使用朗读与人物分析',/华为账号.*登录/],
  ['DeepSeek 需要 API 密钥，请先输入或保存密钥',/DeepSeek.*API Key.*保存/],
  ['分析配置已变更，请重新发起分析',/配置.*变更/],
  ['请填写有效的 HTTPS 接口地址',/HTTPS.*地址/],
  ['联网功能未启用或授权设置暂不可用，请在设置中勾选允许联网功能。',/允许联网功能/],
  ['此服务未取得当前联网授权，请在设置中查看并勾选允许联网功能。',/分析服务.*授权/],
  ['分析服务已变更，请重新确认授权',/分析服务.*变更/],
  ['当前系统版本无法安全限制网络重定向，为保护书籍文字，暫不支持远程分析及朗读，请使用系统离线或本地音色。',/系统.*安全.*分析/],
  ['模型未返回有效内容，请检查模型名称或思考设置',/模型.*有效内容/],
  ['分析接口未返回有效的角色标注',/格式.*兼容/],
  ['模型标注不完整，未覆盖本章对白；请重试或更换模型',/标注不完整/],
  ['接口可连接，但角色标注未通过示例验证',/角色标注.*验证/],
 ]){
  const actual=shown(input);assert.match(actual,expected,input);assert.doesNotMatch(actual,/该音色|本章角色分析失败，请检查分析服务后重试/);
 }
});
test('known host-generated HTTP codes provide safe specific reader-facing guidance',()=>{
 for(const [code,suffix,expected] of [
  [400,'',/模型.*配置/],[401,'，请检查密钥',/API Key/],[402,'，请检查服务余额',/余额/],
  [403,'',/访问权限/],[404,'',/接口.*模型/],[408,'',/超时/],[413,'',/过大|太长/],
  [422,'',/模型.*配置/],[429,'，请稍后重试',/稍后重试/],[503,'',/暂不可用/],[504,'',/超时/],[302,'',/重定向/]
 ]){
  const actual=shown('分析接口返回 HTTP '+code+suffix);assert.match(actual,expected);assert.ok(actual.includes('HTTP '+code));
 }
});
test('remote response body, account identifier, token, address and book text never surface',()=>{
 for(const detail of ['分析接口返回 HTTP 401，secret=abc https://private.invalid/text','Unexpected token PRIVATE_BOOK_CONTENT in JSON','https://private.invalid/secret?key=abc','API Key abc PRIVATE_BOOK_CONTENT','HTTP 429 PRIVATE_BOOK_CONTENT','分析接口返回 HTTP 500\nPRIVATE_BOOK_CONTENT']){
  const safe=shown(detail);
  assert.doesNotMatch(safe,/secret=abc|https:\/\/|PRIVATE_BOOK_CONTENT|key=abc/);
  assert.equal(safe,'本章角色分析失败，请检查分析服务后重试。');
 }
});
function harness(path){
 const source=read(path),a=source.indexOf('  private async analyzeCurrentChapter()'),b=source.indexOf('  private async saveRole()',a);
 assert.ok(a>=0&&b>a);
 let instance;
 const panel=path.includes('components/');
 let hide=false;
 const ctx={Speech:{async analyzeWithConsent(){if(hide){if(panel)instance.previewSeq++;else instance.voiceLoadGeneration++}throw Error('分析接口返回 HTTP 401，请检查密钥')}},
  async requestGenerationLogin(){return true},listeningActionError};
 vm.runInNewContext(stripTypeScriptTypes('class S{'+source.slice(a,b)+'};globalThis.S=S;'),ctx);
 instance=Object.assign(new ctx.S(),{disposed:false,pageShown:true,analyzing:false,savingRole:false,previewConsentPending:false,playing:false,ready:true,book:{id:'fixture',chapter:1},previewSeq:0,voiceLoadGeneration:1,status:'',getUIContext:()=>({})});
 return{instance,stale:()=>hide=true};
}
test('actual book panel and compatibility Listening display the same safe error only while the originating view remains current',async()=>{
 for(const path of ['components/ListeningPanel','pages/Listening']){
  const h=harness(path);await h.instance.analyzeCurrentChapter();assert.match(h.instance.status,/API Key/);
  h.stale();await h.instance.analyzeCurrentChapter();assert.equal(h.instance.status,'','late error from closed/reopened view must not explain new view');
 }
});
test('analysis model test connection also uses the safe analysis diagnostic, keeping configuration editor errors separate',()=>{
 const source=read('pages/AnalysisSettings'),a=source.indexOf('  private async runTest()'),b=source.indexOf('  private async save()',a);
 assert.match(source.slice(a,b),/listeningActionError\(e as Error, ?'analysis'\)/);
});

test('sanitized NetworkKit diagnostics distinguish DNS, connection, timeout, TLS, and safety rejection',()=>{
 for(const [code,expected] of [[2300005,/无法解析/],[2300006,/无法解析/],[2300007,/连接失败/],[2300028,/超时/],[2300047,/重定向/],[2300060,/证书/],[2300998,/安全限制/],[201,/权限/],[401,/参数/],[0,/连接失败/]]){
  const actual=shown('分析服务网络请求失败（错误码 '+code+'）');assert.match(actual,expected);assert.ok(actual.includes(String(code)));
 }
 for(const input of ['分析服务网络请求失败（错误码 2300028）SECRET','分析服务网络请求失败（错误码 999999999999）','分析服务网络请求失败（错误码 https://secret.invalid）'])assert.equal(shown(input),'本章角色分析失败，请检查分析服务后重试。');
});
test('model-output diagnostics recognize strict normalized categories; service limitations remain explicit',()=>{
 for(const [input,expected] of [
 ['分析服务响应格式无效',/格式不兼容/],
 ['模型输出被截断，请降低思考强度或更换模型',/输出被截断/],
 ['模型响应受服务方限制，请检查服务规则',/服务方限制.*服务规则/],
 ['模型角色标注冲突，请重试或更换模型',/标注冲突/],
 ])assert.match(shown(input),expected);
});

/** Fixed, privacy-safe diagnostics only. Audio acceptance stays in the transport.
 * Classify exact codes and HTTP statuses; never echo provider messages. */
interface VoiceErrorFields {
  err_no?: number|string;
  code?: number|string;
  type?: string;
  error_code?: number|string;
  errorCode?: number|string;
  error?: Object;
  reason?: string;
}
function reasonForCode(value: number|string|undefined): string {
  if(typeof value!=='string')return '';
  if(['insufficient_quota','quota_exceeded','billing_hard_limit_reached','QuotaExceeded','quotaExceeded'].includes(value))return 'quota';
  if(['service_not_enabled','service_disabled','service_not_activated','ServiceNotEnabled','access_not_configured'].includes(value))return 'not-enabled';
  if(['invalid_api_key','invalid_token','authentication_error','unauthorized','insufficient_scope','permission_denied','access_denied','authorization_failed'].includes(value))return 'auth';
  return '';
}
function voiceErrorReason(parsed:VoiceErrorFields,status:number):string {
  const reasons:string[]=[];
  const collect=(entry:VoiceErrorFields):void=>{
    for(const code of [entry.code,entry.type,entry.error_code,entry.errorCode]){
      const reason=reasonForCode(code);
      if(reason&&!reasons.includes(reason))reasons.push(reason);
    }
  };
  collect(parsed);
  // Published guest trial refusal: exact status plus exact reason, never a free-text hint.
  if(status===401&&parsed.reason==='free_allowance_exhausted'&&!reasons.includes('quota'))reasons.push('quota');
  if(parsed.error&&typeof parsed.error==='object'&&!Array.isArray(parsed.error)){
    const nested=parsed.error as VoiceErrorFields;
    collect(nested);
    // Observed HTTP 429 on an explicitly public no-account trial. Only the
    // exact nested error.code is evidence, not messages or similarly named fields.
    if(status===429&&nested.code==='free_shared_quota_exhausted'&&!reasons.includes('quota'))reasons.push('quota');
  }
  return reasons.length===1?reasons[0]:'';
}
export function voiceResponseDiagnostic(status:number,body:Object|undefined,adapter:string=''):string {
  const safe=Number.isInteger(status)&&status>=100&&status<=599?status:0;
  const prefix='status='+safe+' content=';
  if(!(body instanceof ArrayBuffer))return prefix+'unknown';
  const b=new Uint8Array(body);
  const wav=b.length>=12&&b[0]===82&&b[1]===73&&b[2]===70&&b[3]===70&&b[8]===87&&b[9]===65&&b[10]===86&&b[11]===69;
  const mp3=b.length>=12&&((b[0]===73&&b[1]===68&&b[2]===51)||(b[0]===255&&(b[1]&224)===224&&(b[1]&6)!==0&&(b[2]&240)!==240));
  if(wav||mp3)return prefix+'audio';
  // Bound JSON parsing. Log only a fixed reason from exact code fields, not
  // arbitrary responses, error descriptions, request data, tokens or strings.
  if(b.length>8192)return prefix+'unknown';
  let start=b.length>=3&&b[0]===239&&b[1]===187&&b[2]===191?3:0;
  while(start<b.length&&[9,10,13,32].includes(b[start]))start++;
  if(b[start]!==123&&b[start]!==91)return prefix+'unknown';
  let raw='';for(let i=start;i<b.length;i++)raw+=String.fromCharCode(b[i]);
  try {
    const parsed=JSON.parse(raw) as VoiceErrorFields;
    if(parsed&&safe===200&&adapter==='baidu-short-speech-v1'&&!Array.isArray(parsed)){
      if(parsed.err_no===502)return prefix+'json reason=baidu-short-token-or-quota';
      if(parsed.err_no===503)return prefix+'json reason=baidu-short-encoding-or-service';
      if(parsed.err_no===501||parsed.err_no===513)return prefix+'json reason=baidu-short-parameter';
      if(parsed.err_no===6)return prefix+'json reason=baidu-short-permission';
      if(parsed.err_no===13||parsed.err_no===15||parsed.err_no===18)return prefix+'json reason=baidu-short-rate';
      if(parsed.err_no===16)return prefix+'json reason=baidu-short-quota';
    }
    if(parsed&&parsed.err_no===502)return prefix+'json service=502';
    if(parsed&&!Array.isArray(parsed)){
      if(safe===200&&adapter==='baidu-sync-speech-v1'&&parsed.error===undefined){
        if(parsed.code===100020)return prefix+'json reason=baidu-auth';
        if(parsed.code===100021)return prefix+'json reason=baidu-permission-or-quota';
        if(parsed.code===100002)return prefix+'json reason=baidu-parameter';
        if(parsed.code===100001||parsed.code===100030)return prefix+'json reason=baidu-service';
      }
      const reason=voiceErrorReason(parsed,safe);
      if(reason)return prefix+'json reason='+reason;
    }
    return prefix+'json';
  } catch (_) { return prefix+'unknown'; }
}
function exactReason(status:number,diagnostic:string,reason:string):boolean {
  return diagnostic==='status='+status+' content=json reason='+reason;
}
function baiduRefusal(status:number,diagnostic:string,host:string):boolean {
  return status===200&&diagnostic==='status=200 content=json service=502'&&(host==='tts.baidu.com'||host==='tsn.baidu.com');
}
export function nativeVoiceRateLimited(status: number, diagnostic: string): boolean {
  return status === 429 || exactReason(status, diagnostic, 'baidu-short-rate');
}

export function voiceResponseMessage(status:number,diagnostic:string='',host:string='',stage:string=''):string {
  if(status===200){
    if(exactReason(status,diagnostic,'baidu-short-token-or-quota'))return '百度短文本 Access Token 校验失败或对应额度不足，请检查本人资源授权';
    if(exactReason(status,diagnostic,'baidu-short-encoding-or-service'))return '百度短文本合成后端错误，可能包含非 GBK 字符，请检查文本或服务';
    if(exactReason(status,diagnostic,'baidu-short-parameter'))return '百度短文本参数或字符不受支持，请检查文本';
    if(exactReason(status,diagnostic,'baidu-short-permission'))return '百度短文本应用未获对应语音合成权限';
    if(exactReason(status,diagnostic,'baidu-short-rate'))return '百度短文本请求频率或并发达到限制，请稍后重试';
    if(exactReason(status,diagnostic,'baidu-short-quota'))return '百度短文本报告额度或字数限制，请检查本人资源';
    if(exactReason(status,diagnostic,'baidu-auth'))return '百度语音服务鉴权失败，请检查自有 API Key';
    if(exactReason(status,diagnostic,'baidu-permission-or-quota'))return '百度语音服务报告音色权限或账户额度不足，具体原因尚不明确';
    if(exactReason(status,diagnostic,'baidu-parameter'))return '百度语音服务报告请求参数无效，请核实音色和文本';
    if(exactReason(status,diagnostic,'baidu-service'))return '百度语音服务内部异常，请稍后重试';
  }
  if(baiduRefusal(status,diagnostic,host))return '百度音色服务鉴权失败（502），请更新音色配置';
  if([200,400,401,402,403,429].includes(status)){
    if(exactReason(status,diagnostic,'quota'))return '音色服务明确报告额度不足，请核实服务额度';
    if(exactReason(status,diagnostic,'not-enabled'))return '音色服务明确报告未启用，请在服务平台核实是否开通';
    if(exactReason(status,diagnostic,'auth'))return '音色服务明确报告认证或权限失败，请检查服务密钥和授权';
  }
  if(status===401)return '音色服务身份验证失败（HTTP 401），请检查服务密钥或登录授权';
  // An unspecified 403 is forbidden, but the cause may be access policy,
  // region, user entitlement, credential scope or another provider limit.
  if(status===403)return '音色服务拒绝访问（HTTP 403），具体原因未明确，请核实服务权限及访问限制';
  if(status===402)return '音色服务要求付费（HTTP 402），请核实服务计费与账户状态';
  if(status===429)return '音色服务限流或额度受限（HTTP 429），请稍后重试或核实额度';
  if(status===408||status===504)return '音色服务请求超时（HTTP '+status+'），请稍后重试';
  if(status===404||status===410)return '音色服务接口或资源不存在（HTTP '+status+'），请检查配置';
  if([400,405,413,415,422].includes(status))return '音色服务请求不兼容（HTTP '+status+'），请检查接口和模型配置';
  if(status>=300&&status<400)return '音色服务发生重定向，请检查安全接口地址';
  if(status>=500&&status<=599)return '音色服务暂不可用（HTTP '+status+'），请稍后重试';
  if(status>=400&&status<=499)return '音色服务拒绝请求（HTTP '+status+'），请检查服务配置';
  if(stage==='content-type')return '音色服务返回的媒体类型与音频格式不符';
  if(stage==='signature'&&diagnostic==='status=200 content=audio')return '音色服务返回的音频数据无效或不完整';
  if(stage==='format')return '音色服务返回内容或音频格式不兼容';
  return '第三方音色服务未返回有效音频';
}
// HarmonyOS NetworkKit official bounded numeric categories. Never pass raw BusinessError.
export function voiceNetworkFailureMessage(code:number|undefined):string {
  if(code===2300028)return '音色服务网络请求超时，请稍后重试';
  if(code===2300005||code===2300006)return '无法解析音色服务地址，请检查网络和接口';
  if([2300035,2300058,2300059,2300060,2300077].includes(code||0))return '音色服务 HTTPS 安全验证失败，请检查服务证书';
  if(code===2300047)return '音色服务发生重定向，请检查安全接口地址';
  if(code===2300094||code===2300009)return '音色服务网络鉴权失败，请核实访问权限';
  if([2300001,2300003,401].includes(code||0))return '音色服务请求参数或地址无效，请检查配置';
  if([201,2300996,2300997,2300998].includes(code||0))return '音色服务请求受到系统安全限制，请核实联网权限与接口地址';
  if([2300008,2300016,2300052,2300061,2300063].includes(code||0))return '音色服务网络响应无效或超限，请检查接口';
  return '音色服务网络连接失败，请检查网络后重试';
}
// Only clear service-level refusal is an auto-disable trigger. Quota and
// unknown 403 are never assumed to be permanent auth problems.
export function permanentVoiceResponseFailure(status:number,diagnostic:string='',host:string=''):boolean {
  if(exactReason(status,diagnostic,'quota'))return false;
  if(status===200&&(exactReason(status,diagnostic,'baidu-auth')||exactReason(status,diagnostic,'baidu-short-permission')))return true;
  return [401,404,410].includes(status)||(status===403&&(exactReason(status,diagnostic,'auth')||exactReason(status,diagnostic,'not-enabled')))||baiduRefusal(status,diagnostic,host);
}
export function safeVoiceFailureMessage(detail:string):boolean {
  let base=detail;
  const suffix='，已自动停用';
  if(base.endsWith(suffix))base=base.substring(0,base.length-suffix.length);
  if([
    voiceResponseMessage(200),voiceResponseMessage(200,'','','format'),voiceResponseMessage(200,'','','content-type'),
    voiceResponseMessage(200,'status=200 content=audio','','signature'),
    voiceResponseMessage(200,'status=200 content=json reason=baidu-short-token-or-quota'),voiceResponseMessage(200,'status=200 content=json reason=baidu-short-encoding-or-service'),
    voiceResponseMessage(200,'status=200 content=json reason=baidu-short-parameter'),voiceResponseMessage(200,'status=200 content=json reason=baidu-short-permission'),
    voiceResponseMessage(200,'status=200 content=json reason=baidu-short-rate'),voiceResponseMessage(200,'status=200 content=json reason=baidu-short-quota'),
    '百度短文本不支持此扩展字符（GBK），未发送文本','百度短文本朗读文字过长，未发送',
    voiceResponseMessage(200,'status=200 content=json reason=baidu-auth'),voiceResponseMessage(200,'status=200 content=json reason=baidu-permission-or-quota'),
    voiceResponseMessage(200,'status=200 content=json reason=baidu-parameter'),voiceResponseMessage(200,'status=200 content=json reason=baidu-service'),
    voiceResponseMessage(200,'status=200 content=json reason=quota'),voiceResponseMessage(200,'status=200 content=json reason=not-enabled'),
    voiceResponseMessage(200,'status=200 content=json reason=auth'),voiceResponseMessage(200,'status=200 content=json service=502','tts.baidu.com'),
    voiceNetworkFailureMessage(undefined),voiceNetworkFailureMessage(2300028),voiceNetworkFailureMessage(2300006),
    voiceNetworkFailureMessage(2300060),voiceNetworkFailureMessage(2300047),voiceNetworkFailureMessage(2300094),
    voiceNetworkFailureMessage(2300003),voiceNetworkFailureMessage(201),voiceNetworkFailureMessage(2300063),
    '音色返回的音频无法解码或播放','音频解码失败','音频播放失败','音频大小无效','音色配置缺失，请重新导入音色配置','HTTP 音色服务器无法安全解析',
    'HTTP 音色地址未通过安全检查','此原生音色需要在音色设置中填写服务密钥',
    '请先登录华为账号后使用朗读与人物分析','原生音色授权或配置已变更','朗读已停止','Speech request cancelled',
    '音色配置已变更，请重新导入','音色服务地址已变更，请重新导入','音色配置未保存在本机，请重新导入',
    '音色服务地址无效','原生音色配置无效','原生音色配置无效或不支持此协议版本','原生音色配置已变更，请重新选择',
    'HTTP音色配置未保存','HTTP音色配置已变更','HTTP音色配置无效','HTTP音色尚未授权，请在音色管理中确认','HTTP音色尚未授权','HTTP音色需要独立授权'
  ].includes(base))return true;
  // Reconstruct the complete generated shape instead of echoing arbitrary suffix.
  const match=/（HTTP ([1-5][0-9]{2})）/.exec(base);
  return !!match&&base===voiceResponseMessage(Number(match[1]));
}

/** A confirmed service refusal does not become retryable just because the local
 * auto-disable write failed. A 429 must not spend the two immediate legacy
 * retries; it may be retried by the user later. No implicit auth conclusion. */
export function voiceFailureStopsRetry(detail:string):boolean {
  if(detail.endsWith('，已自动停用')&&safeVoiceFailureMessage(detail))return true;
  return [
    voiceResponseMessage(401),voiceResponseMessage(402),voiceResponseMessage(403),
    voiceResponseMessage(404),voiceResponseMessage(410),voiceResponseMessage(429),
    voiceResponseMessage(200,'status=200 content=json reason=baidu-short-token-or-quota'),voiceResponseMessage(200,'status=200 content=json reason=baidu-short-encoding-or-service'),
    voiceResponseMessage(200,'status=200 content=json reason=baidu-short-parameter'),voiceResponseMessage(200,'status=200 content=json reason=baidu-short-permission'),
    voiceResponseMessage(200,'status=200 content=json reason=baidu-short-rate'),voiceResponseMessage(200,'status=200 content=json reason=baidu-short-quota'),
    '百度短文本不支持此扩展字符（GBK），未发送文本','百度短文本朗读文字过长，未发送',
    voiceResponseMessage(200,'status=200 content=json reason=baidu-auth'),voiceResponseMessage(200,'status=200 content=json reason=baidu-permission-or-quota'),
    voiceResponseMessage(200,'status=200 content=json reason=baidu-parameter'),
    voiceResponseMessage(200,'status=200 content=json reason=quota'),
    voiceResponseMessage(200,'status=200 content=json reason=not-enabled'),
    voiceResponseMessage(200,'status=200 content=json reason=auth'),
    voiceResponseMessage(200,'status=200 content=json service=502','tts.baidu.com'),
    'Speech request cancelled','朗读已停止'
  ].includes(detail);
}

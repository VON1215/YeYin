import { safeVoiceFailureMessage } from '../service/VoiceResponseDiagnostic.ts';
/** Short user-facing UI summaries; never present raw remote error body, stack,
 * credentials, request URL or provider debugging payload to readers. */
function analysisActionError(detail: string): string {
  // Only fixed app-generated categories and bounded numeric status codes are
  // recognized; provider response text, stack, URL, credential and book
  // passages are never returned as part of a reader-facing message.
  switch (detail) {
    case '请先启用角色分析模型':
    case 'Analysis profile unavailable': return '请先在分析模型中添加并启用模型。';
    case '请先登录华为账号后使用朗读与人物分析':
    case '登录状态已变更，请重试': return '华为账号授权已失效，请重新登录后分析。';
    case '分析配置正在变更，请重试':
    case '分析配置已变更，请重新发起分析':
    case '分析配置不存在，请重试': return '分析配置已变更或不存在，请重新选择模型。';
    case '请填写有效的 HTTPS 接口地址':
    case '请填写 HTTPS 接口地址': return '请检查分析模型的 HTTPS 接口地址。';
    case 'DeepSeek 需要 API 密钥，请先输入或保存密钥': return 'DeepSeek 尚未配置 API Key，请填写并保存。';
    case '接口类型或服务地址已变更，请重新输入 API Key': return '服务地址已变更，请重新填写 API Key。';
    case '请填写配置名称和模型': return '请先填写并保存模型配置。';
    case '联网功能未启用或授权设置暂不可用，请在设置中勾选允许联网功能。':
    case '联网授权暂不可用，请重试。':
    case '联网功能已关闭或授权已变更':
    case '联网授权已变更，请重试':
    case '联网授权记录无效': return '联网授权记录无效，请重试。';
    case '此服务未取得当前联网授权，请在设置中查看并勾选允许联网功能。':
    case '此服务未取得当前联网授权，请确认具体服务的授权。':
    case '尚未确认本次文字发送授权': return '分析服务尚未获得联网授权，请在设置中确认。';
    case '分析服务已变更，请重新确认授权':
    case '联网服务已变更，请查看更新后的服务再勾选。': return '分析服务地址已变更，请重新确认联网授权。';
    case '当前系统版本无法安全限制网络重定向，为保护书籍文字，暫不支持远程分析及朗读，请使用系统离线或本地音色。':
      return '当前系统不支持安全在线分析。';
    case '分析服务响应格式无效':
    case '分析接口未返回有效的角色标注': return '模型返回格式不兼容，请检查或更换分析模型。';
    case '模型未返回有效内容，请检查模型名称或思考设置': return '模型未返回有效内容，请检查模型名称或思考设置。';
    case '模型输出被截断，请降低思考强度或更换模型': return '模型输出被截断，请降低思考强度或更换模型。';
    case '模型响应受服务方限制，请检查服务规则': return '模型响应受服务方限制，请检查服务规则。';
    case '模型标注不完整，未覆盖本章对白；请重试或更换模型': return '模型标注不完整，请重试或更换模型。';
    case '模型角色标注冲突，请重试或更换模型': return '模型角色标注冲突，请重试或更换模型。';
    case '接口可连接，但角色标注未通过示例验证': return '接口已连接，但角色标注未通过验证，请检查模型。';
  }
  const status = /^(?:分析接口返回|模型列表请求返回) HTTP ([1-5][0-9]{2})(?:，请检查密钥|，请检查服务余额|，请稍后重试)?$/.exec(detail);
  if (status) {
    const code = Number(status[1]); const label = '（HTTP ' + code + '）';
    if (code === 401 || code === 403) { return '分析接口鉴权失败' + label + '，请检查 API Key 和访问权限。'; }
    if (code === 402) { return '分析服务余额不足或需付费' + label + '，请检查账户余额。'; }
    if (code === 404) { return '分析接口或模型不存在' + label + '，请检查地址和模型名称。'; }
    if (code === 408 || code === 504) { return '分析服务响应超时' + label + '，请稍后重试。'; }
    if (code === 413) { return '分析请求过大' + label + '，请检查模型上下文限制。'; }
    if (code === 429) { return '分析服务限流' + label + '，请稍后重试。'; }
    if (code === 400 || code === 422) { return '分析请求不兼容' + label + '，请检查模型配置。'; }
    if (code >= 300 && code < 400) { return '分析服务发生重定向' + label + '，请检查安全接口地址。'; }
    if (code >= 500) { return '分析服务暂不可用' + label + '，请稍后重试。'; }
    if (code >= 400) { return '分析服务拒绝请求' + label + '，请检查模型配置。'; }
    return '分析接口响应异常' + label + '，请检查模型服务。';
  }
  // NetworkKit error codes: only the sanitized service-generated shape
  // reaches this branch, not a raw BusinessError or response body.
  const network = /^分析服务网络请求失败（错误码 (0|201|401|230[0-9]{4})）$/.exec(detail);
  if (network) {
    const code = Number(network[1]); const label = '（错误码 ' + code + '）';
    if (code === 2300028) { return '分析服务连接超时' + label + '，请稍后重试。'; }
    if (code === 2300005 || code === 2300006) { return '无法解析分析服务地址' + label + '，请检查网络和接口。'; }
    if (code === 2300047) { return '分析服务发生重定向' + label + '，请检查安全接口地址。'; }
    if (code === 2300058 || code === 2300059 || code === 2300060 || code === 2300077) {
      return '分析服务 HTTPS 安全验证失败' + label + '，请检查服务证书。';
    }
    if (code === 2300094 || code === 2300009) { return '分析服务鉴权失败' + label + '，请检查访问权限。'; }
    if (code === 401 || code === 2300001 || code === 2300003) { return '分析服务请求参数或地址无效' + label + '，请检查模型配置。'; }
    if (code === 201 || code === 2300996 || code === 2300997 || code === 2300998) {
      return '分析服务请求受到系统安全限制' + label + '，请检查联网权限和 HTTPS 地址。';
    }
    if (code === 2300008 || code === 2300016 || code === 2300052 || code === 2300061) {
      return '分析服务响应格式无效' + label + '，请检查接口配置。';
    }
    if (code === 2300063) { return '分析服务响应过大' + label + '，请检查模型输出限制。'; }
    if (code === 2300027) { return '设备内存不足' + label + '，请稍后重试。'; }
    return '分析服务网络连接失败' + label + '，请检查网络后重试。';
  }
  return '本章角色分析失败，请检查分析服务后重试。';
}

export function listeningActionError(error: Error, operation: string): string {
  const detail=error?.message||'';
  if (operation==='analysis') { return analysisActionError(detail); }
  if(operation==='preview'&&safeVoiceFailureMessage(detail)){
    return detail==='Speech request cancelled'?'试听已取消':detail;
  }
  // Exact messages from the declarative native adapter, never remote payloads.
  if (operation==='preview' && [
    '此原生音色需要在音色设置中填写服务密钥',
    '原生音色服务繁忙，请稍后重试',
    '原生音色请求过多，请稍后重试',
    '原生音色返回格式无效',
    '原生音色服务未返回有效音频',
    '原生音色网络连接失败，请检查服务后重试'
  ].includes(detail)) { return detail; }
  if (operation==='save' && (detail==='原生音色服务地址、模型和音色ID不可在此修改，请导入新配置' ||
      detail==='此原生音色不使用密钥，请清空密钥')) { return detail; }

  if(operation==='preview'&&detail==='音色服务异常，已自动停用')return detail;
  if(operation==='preview' && detail==='百度音色服务鉴权失败（502），请更新音色配置'){return detail;}
  // Only exact host-generated diagnostic shapes are allowed to reach previews;
  // never surface a provider-supplied response body or arbitrary suffix.
  if (operation==='preview' && /^(微软音色服务授权失败（HTTP (401|403)）|微软音色服务繁忙（HTTP 429），请稍后重试|微软音色服务暂不可用（HTTP 5[0-9]{2}），请稍后重试|微软音色服务拒绝请求（HTTP [34][0-9]{2}）|微软音色服务网络连接失败，请检查网络后重试)$/.test(detail)) { return detail; }
  if (/允许联网功能|联网功能已关闭或授权已变更/.test(detail)) { return '请先保存服务配置并确认具体服务授权。'; }
  if (/需要确认新的服务地址/.test(detail)) { return operation==='preview' ? '此音色需确认新的服务地址，请在人物音色设置中确认。' : '此音色需要确认新的服务地址，请重新选择后重试。'; }
  if (/网络域名不明确|未声明的网络|网络域名未授权|服务地址不安全或未声明/.test(detail)) { return '该音色的服务地址不明确，暂无法使用。'; }
  if (/尚未授权|重新确认授权|授权发送文字/.test(detail)) { return operation==='preview' ? '该音色尚未授权，请在人物音色设置中确认后再试听。' : '该服务尚未授权或地址已变更，请重新确认。'; }
  if (/非安全 HTTPS|HTTPS 接口|重定向/.test(detail)) { return '该服务地址或系统网络能力不满足安全要求。'; }
  if (operation==='save') { return '角色设置未保存，请重试。'; }
  return '试听失败，请检查音色是否可用。';
}

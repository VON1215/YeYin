/** Fixed, privacy-safe diagnostics only. Actual audio acceptance stays in the transport. */
export function voiceResponseDiagnostic(status:number,body:Object|undefined):string {
  const safe=Number.isInteger(status)&&status>=100&&status<=599?status:0;
  const prefix='status='+safe+' content=';
  if(!(body instanceof ArrayBuffer))return prefix+'unknown';
  const b=new Uint8Array(body);
  const wav=b.length>=12&&b[0]===82&&b[1]===73&&b[2]===70&&b[3]===70&&b[8]===87&&b[9]===65&&b[10]===86&&b[11]===69;
  const mp3=b.length>=12&&((b[0]===73&&b[1]===68&&b[2]===51)||(b[0]===255&&(b[1]&224)===224&&(b[1]&6)!==0&&(b[2]&240)!==240));
  if(wav||mp3)return prefix+'audio';
  // Only attempt a bounded JSON decode. Do not log any actual source text or arbitrary codes.
  if(b.length>8192)return prefix+'unknown';
  let start=b.length>=3&&b[0]===239&&b[1]===187&&b[2]===191?3:0;
  while(start<b.length&&[9,10,13,32].includes(b[start]))start++;
  if(b[start]!==123&&b[start]!==91)return prefix+'unknown';
  let raw='';for(let i=start;i<b.length;i++)raw+=String.fromCharCode(b[i]);
  try {
    const parsed=JSON.parse(raw) as Record<string,number|string|boolean|null>;
    if(parsed&&parsed.err_no===502)return prefix+'json service=502';
    return prefix+'json';
  } catch (_) { return prefix+'unknown'; }
}
export function voiceResponseMessage(status:number,diagnostic:string='',host:string=''):string {
  if(status===200 && diagnostic==='status=200 content=json service=502' && (host==='tts.baidu.com'||host==='tsn.baidu.com'))return '百度音色服务鉴权失败（502），请更新音色配置';
  if(status===401||status===403)return '第三方音色服务授权失败';
  if(status===429)return '第三方音色服务请求过多，请稍后重试';
  if(status>=500&&status<=599)return '第三方音色服务暂不可用';
  return '第三方音色服务未返回有效音频';
}

// Service-level refusal only, not a local permission failure, timeout or HTTP 5xx.
export function permanentVoiceResponseFailure(status:number,diagnostic:string='',host:string=''):boolean {
  return [401,403,404,410].includes(status)||(status===200&&diagnostic==='status=200 content=json service=502'&&(host==='tts.baidu.com'||host==='tsn.baidu.com'));
}

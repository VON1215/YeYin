export const ANALYSIS_THINKING_DEFAULT = 'high';

export class AnalysisProfile {
  id: string = '';
  name: string = '';
  provider: string = 'custom';
  baseUrl: string = '';
  model: string = '';
  thinking: string = ANALYSIS_THINKING_DEFAULT;
}
export class AnalysisMessage { role: string = ''; content: string = ''; }
export class AnalysisThinking { type: string = 'disabled'; }
export class AnalysisFormat { type: string = 'json_object'; }
export class AnalysisRequest {
  model: string = '';
  messages: AnalysisMessage[] = [];
  max_tokens: number = 4096;
  temperature?: number;
  response_format?: AnalysisFormat;
  thinking?: AnalysisThinking;
  reasoning_effort?: string;
}

// Saved profiles only ever use these four strengths. Missing, empty or stale
// values (including pre-thinking legacy profiles) fall back to the new default.
export function analysisThinkingOrDefault(value?: string): string {
  if (value === 'off' || value === 'low' || value === 'high' || value === 'max') { return value; }
  return ANALYSIS_THINKING_DEFAULT;
}

export function normalizeAnalysisProfiles(profiles: AnalysisProfile[]): AnalysisProfile[] {
  for (const profile of profiles) {
    profile.thinking = analysisThinkingOrDefault(profile.thinking);
  }
  return profiles;
}

// Official DeepSeek requests: off disables thinking; every other strength
// enables it and sends the chosen value as reasoning_effort.
export function applyAnalysisThinking(request: AnalysisRequest, thinking?: string): void {
  const effort = analysisThinkingOrDefault(thinking);
  request.thinking = new AnalysisThinking();
  request.thinking.type = effort === 'off' ? 'disabled' : 'enabled';
  if (effort !== 'off') {
    request.reasoning_effort = effort;
    request.max_tokens = 12000;
  }
}

/** Only application-generated response errors leave the transport boundary.
 * Never forward an API body, request URL, credential or provider stack. */
class AnalysisResponseMessage { content?: string; }
class AnalysisResponseChoice { message?: AnalysisResponseMessage; finish_reason?: string; }
class AnalysisCompletionEnvelope { choices?: AnalysisResponseChoice[]; }

export const ANALYSIS_RESPONSE_INVALID = '分析服务响应格式无效';
export const ANALYSIS_RESPONSE_EMPTY = '模型未返回有效内容，请检查模型名称或思考设置';
export const ANALYSIS_RESPONSE_TRUNCATED = '模型输出被截断，请降低思考强度或更换模型';
export const ANALYSIS_RESPONSE_RESTRICTED = '模型响应受服务方限制，请检查服务规则';
export const ANALYSIS_ASSIGNMENTS_INVALID = '分析接口未返回有效的角色标注';
export const ANALYSIS_ASSIGNMENTS_INCOMPLETE = '模型标注不完整，未覆盖本章对白；请重试或更换模型';
export const ANALYSIS_ASSIGNMENTS_CONFLICT = '模型角色标注冲突，请重试或更换模型';

export function parseAnalysisCompletion(raw: string): string {
  let result: AnalysisCompletionEnvelope;
  try { result = JSON.parse(raw) as AnalysisCompletionEnvelope; }
  catch (_) { throw new Error(ANALYSIS_RESPONSE_INVALID); }
  if (!result || !Array.isArray(result.choices) || !result.choices.length || !result.choices[0]) {
    throw new Error(ANALYSIS_RESPONSE_INVALID);
  }
  const choice = result.choices[0];
  // Official DeepSeek/OpenAI-compatible finish reasons. Some compatible
  // providers omit finish_reason; a complete nonempty content is still valid.
  if (choice.finish_reason === 'length') { throw new Error(ANALYSIS_RESPONSE_TRUNCATED); }
  if (choice.finish_reason === 'content_filter') { throw new Error(ANALYSIS_RESPONSE_RESTRICTED); }
  if (choice.finish_reason && choice.finish_reason !== 'stop') { throw new Error(ANALYSIS_RESPONSE_INVALID); }
  if (!choice.message) { throw new Error(ANALYSIS_RESPONSE_INVALID); }
  const content = choice.message.content;
  // JSON mode may return only spaces even on finish_reason=stop.
  if (content === undefined || content === null || (typeof content === 'string' && !content.trim())) {
    throw new Error(ANALYSIS_RESPONSE_EMPTY);
  }
  if (typeof content !== 'string') { throw new Error(ANALYSIS_RESPONSE_INVALID); }
  return content;
}

export function analysisNetworkCode(code: number | undefined): number {
  return Number.isInteger(code) && code !== undefined && (code === 201 || code === 401 || code >= 2300000 && code <= 2309999) ? code : 0;
}
export function analysisNetworkFailure(code: number | undefined): string {
  return '分析服务网络请求失败（错误码 ' + analysisNetworkCode(code) + '）';
}

// Only explicitly classified transient/format failures get the one existing
// retry. Don't retry a rejected credential, subscription, rate limit,
// revoked authorization, changed profile, or service content restriction.
export function analysisRetryAllowed(error: Error): boolean {
  const detail = error.message;
  return detail === ANALYSIS_RESPONSE_INVALID || detail === ANALYSIS_RESPONSE_EMPTY || detail === ANALYSIS_RESPONSE_TRUNCATED ||
    detail === ANALYSIS_ASSIGNMENTS_INVALID || detail === ANALYSIS_ASSIGNMENTS_INCOMPLETE || detail === ANALYSIS_ASSIGNMENTS_CONFLICT ||
    /^分析接口返回 HTTP (500|502|503|504)$/.test(detail) ||
    /^分析服务网络请求失败（错误码 (2300007|2300028|2300055|2300056)）$/.test(detail);
}

/** DeepSeek's documented first-party API requires Bearer credentials. Other
 * compatible endpoints may intentionally be local/private keyless servers. */
export const ANALYSIS_DEEPSEEK_KEY_REQUIRED = 'DeepSeek 需要 API 密钥，请先输入或保存密钥';
export function analysisRequestHeaders(endpoint: string, key: string, json: boolean = false): Record<string, string> {
  const token = key.trim();
  if (/^https:\/\/api\.deepseek\.com(?::443)?(?:\/|$)/i.test(endpoint) && !token) {
    throw new Error(ANALYSIS_DEEPSEEK_KEY_REQUIRED);
  }
  const headers: Record<string, string> = {};
  if (json) { headers['Content-Type'] = 'application/json'; }
  if (token) { headers['Authorization'] = 'Bearer ' + token; }
  return headers;
}

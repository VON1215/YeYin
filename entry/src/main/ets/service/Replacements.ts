export class ReplacementRule { from: string = ''; to: string = ''; }
export class ReplacedText { text: string = ''; anchors: number[] = []; }
class ImportedRule { from?: string; to?: string; pattern?: string; replacement?: string; isRegex?: boolean; enabled?: boolean; }
class ImportedRules { rules: ImportedRule[] = []; }
export function manualReplacement(source: string, target: string): ReplacementRule {
  const rule = new ReplacementRule(); rule.from = source.trim(); rule.to = target;
  if (!rule.from.length || rule.from.length > 200) { throw new Error('要替换的文字需为 1–200 字'); }
  if (rule.to.length > 200) { throw new Error('替换文字不能超过 200 字'); }
  return rule;
}
export function normalizeRules(rules: ReplacementRule[]): ReplacementRule[] {
  if (!Array.isArray(rules) || rules.length > 500) { throw new Error('规则应为数组，最多 500 条'); }
  const result: ReplacementRule[] = [];
  for (const item of rules) {
    if (!item || typeof item.from !== 'string' || !item.from.length || typeof item.to !== 'string' || item.from.length > 200 || item.to.length > 200) { throw new Error('每条规则需要非空原文和替换文字，各不超过 200 字；替换文字可留空'); }
    const rule = new ReplacementRule(); rule.from = item.from; rule.to = item.to;
    const index = result.findIndex((existing: ReplacementRule) => existing.from === rule.from);
    if (index >= 0) { result[index] = rule; } else { result.push(rule); }
  }
  return result;
}
// Undo restores a removed rule at its old position. If the same source text was added again
// meanwhile, the newer rule wins and no duplicate is introduced.
export function restoreRemovedRule(rules: ReplacementRule[], removed: ReplacementRule, index: number): ReplacementRule[] {
  const next = normalizeRules(rules).filter((rule: ReplacementRule) => rule.from !== removed.from);
  const at = index > 0 ? Math.min(index, next.length) : 0;
  next.splice(at, 0, removed);
  return normalizeRules(next);
}
// A book-specific spelling overrides the same global match, including deletion rules.
export function combinedRules(global: ReplacementRule[], book: ReplacementRule[], enabled: boolean): ReplacementRule[] {
  const local = normalizeRules(book);
  return enabled ? normalizeRules(global).filter((rule: ReplacementRule) => !local.some((item: ReplacementRule) => item.from === rule.from)).concat(local) : local;
}
export function importReplacementRules(content: string): ReplacementRule[] {
  const text = content.replace(/^\uFEFF/, ''); const rules: ReplacementRule[] = [];
  if (!text.trim()) { throw new Error('规则文件为空'); }
  if (text.trimStart().startsWith('[') || text.trimStart().startsWith('{')) {
    let incoming: ImportedRule[];
    try { const parsed = JSON.parse(text) as ImportedRules; incoming = Array.isArray(parsed) ? parsed as ImportedRule[] : parsed?.rules; }
    catch (_) { throw new Error('JSON 格式不正确'); }
    if (!Array.isArray(incoming) || incoming.length > 500) { throw new Error('JSON 需要规则数组，最多 500 条'); }
    for (const item of incoming) {
      if (!item || typeof item !== 'object') { throw new Error('JSON 中存在无效规则'); }
      if (item.enabled === false) { continue; }
      if (item.isRegex === true) { throw new Error('当前支持文字替换，请将正则规则转换为文字规则后导入'); }
      const rule = new ReplacementRule(); rule.from = item.from === undefined ? item.pattern! : item.from; rule.to = item.to === undefined ? item.replacement! : item.to; rules.push(rule);
    }
  } else {
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim() || line.trimStart().startsWith('#')) { continue; }
      let index = line.indexOf('=>'); let separator = 2;
      if (index < 0) { index = line.indexOf('\t'); separator = 1; }
      if (index < 0) { throw new Error('TXT 每行使用 原文=>替换文字 或制表符分隔'); }
      const rule = new ReplacementRule(); rule.from = line.substring(0, index); rule.to = line.substring(index + separator); rules.push(rule);
    }
  }
  const normalized = normalizeRules(rules); if (!normalized.length) { throw new Error('文件中没有可导入的文字规则'); } return normalized;
}
export function replaceText(source: string, rules: ReplacementRule[]): ReplacedText {
  let text = source; let anchors: number[] = [];
  for (let i = 0; i <= source.length; i++) { anchors.push(i); }
  for (const rule of rules) {
    if (!rule.from || rule.from.length > 200 || rule.to.length > 200) { continue; }
    let found = text.indexOf(rule.from);
    // A missed rule leaves both the current text and all source anchors intact.
    // In a long paragraph it must not copy the entire anchor array.
    if (found < 0) { continue; }
    const pieces: string[] = []; const mapped: number[] = []; let position = 0;
    while (found >= 0) {
      pieces.push(text.substring(position, found));
      // Do not spread an arbitrarily long slice into push(); ArkTS engines
      // limit call argument counts. Copy each existing anchor exactly instead.
      for (let i = position; i < found; i++) { mapped.push(anchors[i]); }
      pieces.push(rule.to);
      const start = anchors[found]; const end = anchors[found + rule.from.length];
      for (let i = 0; i < rule.to.length; i++) { mapped.push(start + (end - start) * i / rule.to.length); }
      position = found + rule.from.length; found = text.indexOf(rule.from, position);
    }
    pieces.push(text.substring(position));
    // Include the final end anchor exactly as the original slice(position).
    for (let i = position; i < anchors.length; i++) { mapped.push(anchors[i]); }
    text = pieces.join(''); anchors = mapped;
  }
  const result = new ReplacedText(); result.text = text; result.anchors = anchors; return result;
}

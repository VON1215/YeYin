export class RoleAlias {
  alias: string = '';
  target: string = '';
}

export interface NamedRole {
  name: string;
}

function validCharacterName(name: string): boolean {
  return typeof name === 'string' && name === name.trim() && name.length > 0 && name.length <= 40 &&
    name !== '旁白' && !/[\u0000-\u001f\u007f]/.test(name);
}

// Keep a flat, unambiguous alias graph. Reject malformed/cyclic data rather
// than making an arbitrary merge; each alias maps to exactly one live role.
export function normalizeRoleAliases(input: RoleAlias[]): RoleAlias[] {
  if (!Array.isArray(input) || input.length > 20000) { throw new Error('人物别名记录无效'); }
  const map = new Map<string, string>();
  for (const row of input) {
    if (!row || !validCharacterName(row.alias) || !validCharacterName(row.target) ||
        row.alias === row.target || (map.has(row.alias) && map.get(row.alias) !== row.target)) {
      throw new Error('人物别名冲突');
    }
    map.set(row.alias, row.target);
  }
  const out: RoleAlias[] = [];
  map.forEach((initial: string, alias: string): void => {
    let target = initial;
    const path = new Set<string>([alias]);
    while (map.has(target)) {
      if (path.has(target)) { throw new Error('人物别名不能循环'); }
      path.add(target);
      target = map.get(target) || target;
    }
    const row = new RoleAlias(); row.alias = alias; row.target = target; out.push(row);
  });
  return out;
}

export function parseRoleAliases(raw: string): RoleAlias[] {
  if (!raw) { return []; }
  return normalizeRoleAliases(JSON.parse(raw) as RoleAlias[]);
}

export function roleAliasTarget(name: string, aliases: RoleAlias[]): string {
  return aliases.find((row: RoleAlias): boolean => row.alias === name)?.target || name;
}

// Canonical person wins if it exists; a pure rename projects the same original
// role into the new name without losing its manually assigned voice or speed.
export function canonicalRoleList<T extends NamedRole>(roles: T[], aliases: RoleAlias[]): T[] {
  if (!aliases.length) { return roles; }
  const canonicalNames = new Set<string>(roles.map((role: T): string => role.name));
  const seen = new Set<string>(); const result: T[] = [];
  for (const role of roles) {
    const name = roleAliasTarget(role.name, aliases);
    if ((name !== role.name && canonicalNames.has(name)) || seen.has(name)) { continue; }
    if (name === role.name) { result.push(role); }
    else { const copy = JSON.parse(JSON.stringify(role)) as T; copy.name = name; result.push(copy); }
    seen.add(name);
  }
  return result;
}

function aliasRecord(alias: string, target: string): RoleAlias {
  const row = new RoleAlias(); row.alias = alias; row.target = target; return row;
}

function requireRole<T extends NamedRole>(roles: T[], name: string): void {
  if (!validCharacterName(name) || !roles.some((role: T): boolean => role.name === name)) {
    throw new Error('人物不存在或不能作为别名使用');
  }
}

export function mergeRoleAliases<T extends NamedRole>(roles: T[], aliases: RoleAlias[], source: string, target: string): RoleAlias[] {
  requireRole(roles, source); requireRole(roles, target);
  if (source === target) { throw new Error('不能合并到同一个人物'); }
  const remaining = aliases.filter((row: RoleAlias): boolean => row.alias !== source && row.alias !== target)
    .map((row: RoleAlias): RoleAlias => aliasRecord(row.alias, row.target === source ? target : row.target));
  remaining.push(aliasRecord(source, target));
  return normalizeRoleAliases(remaining);
}

export function renameRoleAliases<T extends NamedRole>(roles: T[], aliases: RoleAlias[], source: string, target: string): RoleAlias[] {
  requireRole(roles, source);
  if (!validCharacterName(target) || roles.some((role: T): boolean => role.name === target && target !== source)) {
    throw new Error('人物名称已经存在或无效');
  }
  if (source === target) { return aliases; }
  const previous = roleAliasTarget(target, aliases);
  if (previous !== target && previous !== source) { throw new Error('该名称已是其他人物的别名，请使用合并'); }
  // If renaming to one of this person's aliases, promote it without creating a
  // cycle; the former name and remaining aliases all resolve to the new name.
  const renamed = aliases.filter((row: RoleAlias): boolean => row.alias !== target && row.alias !== source)
    .map((row: RoleAlias): RoleAlias => aliasRecord(row.alias, row.target === source ? target : row.target));
  renamed.push(aliasRecord(source, target));
  return normalizeRoleAliases(renamed);
}

export function replaceRoleAliases<T extends NamedRole>(roles: T[], aliases: RoleAlias[], target: string, names: string[]): RoleAlias[] {
  requireRole(roles, target);
  const result = aliases.filter((row: RoleAlias): boolean => row.target !== target);
  const requested = new Set<string>();
  for (const value of names) {
    if (typeof value !== 'string') { throw new Error('人物别名无效'); }
    const name = value.trim();
    if (!validCharacterName(name) || name === target) { throw new Error('人物别名无效'); }
    if (roles.some((role: T): boolean => role.name === name) || result.some((row: RoleAlias): boolean => row.alias === name)) {
      throw new Error('名称已属于其他人物，请使用合并');
    }
    if (!requested.has(name)) { requested.add(name); result.push(aliasRecord(name,target)); }
  }
  return normalizeRoleAliases(result);
}

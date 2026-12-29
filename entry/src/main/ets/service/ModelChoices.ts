export function uniqueModelIds(ids: string[]): string[] {
  return Array.from(new Set<string>(ids.filter((id: string) => typeof id === 'string' && !!id.trim()).map((id: string) => id.trim())));
}

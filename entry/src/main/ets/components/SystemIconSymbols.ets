import { resourceManager } from '@kit.LocalizationKit';

// Narrow official HarmonyOS Symbol pilot. Every resource below was checked in
// the installed SDK sysResource.js; runtime availability still differs by OS.
// User-approved specialized SVGs and all other icons remain unchanged.
const officialIconCache: Map<string, Resource | undefined> = new Map<string, Resource | undefined>();
function officialIconResource(name: string): Resource | undefined {
  switch (name) {
    case 'x': return $r('sys.symbol.xmark');
    case 'check': return $r('sys.symbol.checkmark');
    case 'plus': return $r('sys.symbol.plus');
    case 'minus': return $r('sys.symbol.minus');
    case 'search': return $r('sys.symbol.magnifyingglass');
    case 'trash-2': return $r('sys.symbol.trash');
    case 'arrow-up': return $r('sys.symbol.arrow_up');
    case 'arrow-down': return $r('sys.symbol.arrow_down');
    case 'chevron-left': return $r('sys.symbol.chevron_left');
    case 'chevron-right': return $r('sys.symbol.chevron_right');
    default: return undefined;
  }
}
/** Cache only the finite allowlist (including failed lookups), not arbitrary
 * icon names. Fail closed to existing SVG on old/missing native resources. */
export function resolveOfficialIconSymbol(name: string): Resource | undefined {
  if (officialIconCache.has(name)) { return officialIconCache.get(name); }
  const resource = officialIconResource(name);
  if (!resource) { return undefined; }
  let available: Resource | undefined = undefined;
  try {
    if (resource.id > 0 && resourceManager.getSysResourceManager().getSymbol(resource.id) > 0) { available = resource; }
  } catch (_) { /* Unsupported system resource: keep the known local SVG. */ }
  officialIconCache.set(name, available);
  return available;
}

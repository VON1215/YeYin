function modulePath(base: string, relative: string): string {
  if (!relative.startsWith('./') && !relative.startsWith('../')) { throw new Error('插件只支持包内相对模块'); }
  const parts = (base.substring(0, base.lastIndexOf('/') + 1) + relative).split('/'); const result: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') { continue; }
    if (part === '..') { if (!result.length) { throw new Error('插件模块路径越界'); } result.pop(); }
    else { result.push(part); }
  }
  return result.join('/');
}
export function bundleScript(modules: Map<string, string>, main: string): string {
  if (!modules.has(main)) { throw new Error('插件缺少入口模块'); }
  const factories: string[] = [];
  modules.forEach((original: string, path: string) => {
    const names: string[] = [];
    let source = original.replace(/import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]\s*;?/g, (_: string, bindings: string, relative: string): string => {
      const target = modulePath(path, relative); if (!modules.has(target)) { throw new Error('插件缺少依赖模块'); }
      return 'const {' + bindings.replace(/\bas\b/g, ':') + '}=__require(' + JSON.stringify(target) + ');';
    });
    source = source.replace(/export\s+(async\s+)?(function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g, (_: string, async: string, kind: string, name: string): string => { names.push(name); return (async || '') + kind + ' ' + name; });
    source = source.replace(/export\s*\{([^}]+)\}\s*;?/g, (_: string, items: string): string => {
      return items.split(',').map((item: string): string => { const pair = item.trim().split(/\s+as\s+/); return pair[0] ? 'exports[' + JSON.stringify(pair[1] || pair[0]) + ']=' + pair[0] + ';' : ''; }).join('');
    });
    source += '\n' + names.map((name: string): string => 'exports[' + JSON.stringify(name) + ']=' + name + ';').join('\n');
    factories.push(JSON.stringify(path) + ':function(exports,__require){\n' + source + '\n}');
  });
  return '(function(){const modules={' + factories.join(',\n') + '};const cache={};function require(id){if(cache[id])return cache[id];if(!modules[id])throw new Error("缺少模块");const exports={};cache[id]=exports;modules[id](exports,require);return exports;}globalThis.__plugin=require(' + JSON.stringify(main) + ');})();';
}

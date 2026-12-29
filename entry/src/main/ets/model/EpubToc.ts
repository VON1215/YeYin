// Parse EPUB navigation sources (NCX and the EPUB3 Navigation Document) without
// depending on the runtime's XML parser.  The result feeds both the persisted
// table of contents and the pure grouping helpers below; it deliberately has no
// ArkUI or file system imports so it can be tested directly with Node.
// v4 adds per-entry fragment landing (paragraph/character) and spine-ordered
// insertion of chapters omitted by the navigation document.  v5 repairs
// navigation-source fallback (a damaged NCX can now fall through to nav) and
// makes XML comment/CDATA blocks unable to masquerade as NCX/nav markup.
export const EPUB_TOC_VERSION: number = 6;
// Layout-only corrections preserve all authored group IDs and the portable fold epoch.
export const EPUB_TOC_LAYOUT_VERSION: number = 1;
export const EPUB_TOC_MAX_NODES: number = 5000;
export const EPUB_TOC_MAX_DEPTH: number = 24;

export class EpubTocNode {
  id: string = '';
  title: string = '';
  href: string = '';
  children: EpubTocNode[] = [];
}

export class EpubTocEntry {
  id: string = '';
  title: string = '';
  chapter: number = -1;
  depth: number = 0;
  group: boolean = false;
  childCount: number = 0;
  paragraph: number = 0;
  character: number = 0;
  endChapter?: number; // display-only continuation range; never a reading anchor
}

export class EpubTocLanding {
  paragraph: number = 0;
  character: number = 0;
}

function entityCode(code: number): string {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) { return ''; }
  try { return String.fromCodePoint(code); } catch (_) { return ''; }
}

// Single-pass entity decoding: "&amp;lt;" stays "&lt;" instead of being
// decoded a second time, while numeric and named entities in labels work.
export function decodeNcxText(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]{1,8}|#[0-9]{1,8}|[A-Za-z]{2,8});/g, (all: string, body: string): string => {
    if (body.substring(0, 2).toLowerCase() === '#x') { return entityCode(parseInt(body.substring(2), 16)); }
    if (body.substring(0, 1) === '#') { return entityCode(parseInt(body.substring(1), 10)); }
    if (body === 'amp') { return '&'; }
    if (body === 'lt') { return '<'; }
    if (body === 'gt') { return '>'; }
    if (body === 'quot') { return '"'; }
    if (body === 'apos') { return "'"; }
    if (body === 'nbsp') { return ' '; }
    switch (body) {
      case 'ndash': return '–';
      case 'mdash': return '—';
      case 'lsquo': return '‘';
      case 'rsquo': return '’';
      case 'ldquo': return '“';
      case 'rdquo': return '”';
      case 'hellip': return '…';
      case 'middot': return '·';
      case 'bull': return '•';
      case 'laquo': return '«';
      case 'raquo': return '»';
      case 'copy': return '©';
      case 'reg': return '®';
      case 'trade': return '™';
      case 'deg': return '°';
      case 'times': return '×';
      case 'divide': return '÷';
      case 'plusmn': return '±';
      case 'frac12': return '½';
      case 'frac14': return '¼';
      case 'frac34': return '¾';
      default: return all;
    }
  });
}

function attrValue(raw: string, name: string): string {
  const match = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*["\x27]([^"\x27]*)["\x27]', 'i').exec(raw);
  return match ? decodeNcxText(match[1]) : '';
}

export function cleanNcxLabel(text: string): string {
  // The tokenizer has already removed markup around text nodes; do not strip
  // angle brackets here, because "&lt;..." and CDATA may contain literal text.
  return decodeNcxText(text).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Tolerant tokenizer for the navMap subtree.  Unknown markup is skipped,
// malformed/unclosed structures never throw, and node/depth limits bound work
// on untrusted EPUBs.
export function parseNcxNodes(xml: string): EpubTocNode[] {
  if (!xml) { return []; }
  // Locate navMap on a length-preserving mask of comments and CDATA.  Their
  // literal text can contain "<navMap>" or "</navMap>" (for example a book
  // title), which must neither create a fake TOC nor cut the real one short.
  // The original xml is still sliced for the tokenizer below so CDATA labels
  // remain readable as text.
  const masked: string = xml.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g, (part: string): string => {
    return ' '.repeat(part.length);
  });
  const map = /<(?:[A-Za-z_][\w.-]*:)?navMap\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?navMap>/i.exec(masked);
  if (!map) { return []; }
  const innerStart: number = map.index + masked.substring(map.index).indexOf('>') + 1;
  const inner: string = xml.substring(innerStart, innerStart + map[1].length);
  const roots: EpubTocNode[] = [];
  const stack: EpubTocNode[] = [];
  let total: number = 0;
  let suppressed: number = 0;
  let inLabel: boolean = false;
  let inText: boolean = false;
  let labelText: string = '';
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\/?([A-Za-z_][\w:.-]*)([^>]*)>|([^<]+)/g;
  let match: RegExpExecArray | null = token.exec(inner);
  while (match !== null) {
    const cdata: string | undefined = match[1];
    const tagName: string | undefined = match[2];
    const text: string | undefined = match[4];
    if (cdata !== undefined) {
      if (suppressed === 0 && inText && stack.length) { labelText += cdata; }
    } else if (tagName !== undefined) {
      const tag: string = match[0];
      const closing: boolean = tag.substring(0, 2) === '</';
      const selfClosing: boolean = /\/\s*>$/.test(tag);
      const colon: number = tagName.lastIndexOf(':');
      const name: string = (colon >= 0 ? tagName.substring(colon + 1) : tagName).toLowerCase();
      if (suppressed > 0) {
        if (name === 'navpoint') {
          if (closing) { suppressed--; }
          else if (!selfClosing) { suppressed++; }
        }
      } else if (name === 'navpoint') {
        if (closing) {
          if (stack.length) { stack.pop(); }
        } else if (!selfClosing) {
          if (total >= EPUB_TOC_MAX_NODES) { break; }
          if (stack.length >= EPUB_TOC_MAX_DEPTH) {
            // Everything inside this over-deep node is ignored as a unit.
            suppressed = 1;
          } else {
            const node: EpubTocNode = new EpubTocNode();
            node.id = attrValue(match[3], 'id');
            if (stack.length) { stack[stack.length - 1].children.push(node); } else { roots.push(node); }
            stack.push(node);
            total++;
          }
        }
      } else if (name === 'navlabel') {
        if (closing) { inLabel = false; } else if (!selfClosing) { inLabel = true; }
      } else if (name === 'text') {
        if (closing) {
          if (inText && stack.length) {
            const title: string = cleanNcxLabel(labelText);
            if (title) { stack[stack.length - 1].title = title; }
          }
          inText = false;
        } else if (!selfClosing && inLabel && stack.length) {
          inText = true;
          labelText = '';
        }
      } else if (name === 'content' && !closing && stack.length) {
        const src: string = attrValue(match[3], 'src');
        if (src) { stack[stack.length - 1].href = src; }
      }
    } else if (text !== undefined) {
      if (suppressed === 0 && inText && stack.length) { labelText += text; }
    }
    match = token.exec(inner);
  }
  return roots;
}

function isTocNav(rawAttributes: string): boolean {
  const types: string[] = attrValue(rawAttributes, 'epub:type').toLowerCase().split(/\s+/);
  if (types.indexOf('toc') >= 0) { return true; }
  const roles: string[] = attrValue(rawAttributes, 'role').toLowerCase().split(/\s+/);
  if (roles.indexOf('doc-toc') >= 0) { return true; }
  // Be forgiving of older generators that omit semantics but name the toc nav.
  if (attrValue(rawAttributes, 'id').toLowerCase() === 'toc') { return true; }
  // Some generators emit a plain type attribute; accept it only when it marks a TOC.
  const legacyTypes: string[] = attrValue(rawAttributes, 'type').toLowerCase().split(/\s+/);
  return legacyTypes.indexOf('toc') >= 0;
}

// EPUB3 packages may ship only a Navigation Document (XHTML) instead of an
// NCX.  Parse its toc <nav> into the same node shape as parseNcxNodes so both
// paths share all mapping, grouping and count logic.  Only the nav marked as
// the table of contents is read; landmarks/page-list navs are ignored.
export function parseNavNodes(xhtml: string): EpubTocNode[] {
  if (!xhtml) { return []; }
  const document: string = xhtml.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  // CDATA is character data, not markup.  Mask it (at the same length) while
  // finding the toc <nav> and its closing tag so literals such as
  // "<nav epub:type='toc'>" or "</nav>" inside CDATA cannot redirect or truncate
  // the selection.  Parse the selected original slice below so CDATA labels
  // still contribute their text to the title.
  const masked: string = document.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, (part: string): string => {
    return ' '.repeat(part.length);
  });
  const navOpen = /<(?:[A-Za-z_][\w.-]*:)?nav\b([^>]*)>/gi;
  let inner: string = '';
  let open: RegExpExecArray | null = navOpen.exec(masked);
  while (open !== null) {
    if (!/\/\s*$/.test(open[1]) && isTocNav(open[1])) {
      const tail: string = masked.substring(navOpen.lastIndex);
      const close = /<\/(?:[A-Za-z_][\w.-]*:)?nav\s*>/i.exec(tail);
      const innerEnd: number = navOpen.lastIndex + (close ? close.index : tail.length);
      inner = document.substring(navOpen.lastIndex, innerEnd);
      break;
    }
    open = navOpen.exec(masked);
  }
  if (!inner) { return []; }

  const roots: EpubTocNode[] = [];
  const listStack: EpubTocNode[][] = [];
  const itemStack: EpubTocNode[] = [];
  const token = /<!\[CDATA\[([\s\S]*?)\]\]>|<\/?([A-Za-z_][\w:.-]*)([^>]*)>|([^<]+)/g;
  let total: number = 0;
  let suppressed: number = 0;
  let labelTag: string = '';
  let labelDepth: number = 0;
  let labelText: string = '';

  const finishLabel = (name: string): void => {
    if (labelDepth === 0 || labelTag !== name) { return; }
    labelDepth--;
    if (labelDepth === 0) {
      const title: string = cleanNcxLabel(labelText);
      if (title && itemStack.length && !itemStack[itemStack.length - 1].title) {
        itemStack[itemStack.length - 1].title = title;
      }
      labelTag = '';
      labelText = '';
    }
  };

  let match: RegExpExecArray | null = token.exec(inner);
  while (match !== null) {
    const cdata: string | undefined = match[1];
    const tagName: string | undefined = match[2];
    const text: string | undefined = match[4];
    if (cdata !== undefined) {
      if (suppressed === 0 && labelDepth > 0) { labelText += cdata; }
    } else if (tagName !== undefined) {
      const tag: string = match[0];
      const closing: boolean = tag.substring(0, 2) === '</';
      const selfClosing: boolean = /\/\s*>$/.test(tag);
      const colon: number = tagName.lastIndexOf(':');
      const name: string = (colon >= 0 ? tagName.substring(colon + 1) : tagName).toLowerCase();
      if (suppressed > 0) {
        if (name === 'li') {
          if (closing) { suppressed--; }
          else if (!selfClosing) { suppressed++; }
        }
      } else if (name === 'li') {
        if (closing) {
          // Tolerate an unclosed label by discarding it when the item ends.
          labelTag = '';
          labelDepth = 0;
          labelText = '';
          if (itemStack.length) { itemStack.pop(); }
        } else if (!selfClosing) {
          if (total >= EPUB_TOC_MAX_NODES) { break; }
          if (itemStack.length >= EPUB_TOC_MAX_DEPTH) {
            suppressed = 1;
          } else if (listStack.length) {
            const node: EpubTocNode = new EpubTocNode();
            listStack[listStack.length - 1].push(node);
            itemStack.push(node);
            total++;
          }
        }
      } else if (name === 'ol') {
        if (!selfClosing) {
          if (closing) {
            if (listStack.length) { listStack.pop(); }
          } else {
            listStack.push(itemStack.length ? itemStack[itemStack.length - 1].children : roots);
          }
        }
      } else if (name === 'a' || name === 'span') {
        if (closing) {
          finishLabel(name);
        } else if (itemStack.length) {
          const item: EpubTocNode = itemStack[itemStack.length - 1];
          if (name === 'a' && !item.href) {
            const href: string = attrValue(match[3], 'href');
            if (href) { item.href = href; }
          }
          if (!selfClosing) {
            if (labelDepth > 0 && labelTag === name) {
              labelDepth++;
            } else if (labelDepth === 0 && !item.title) {
              labelTag = name;
              labelDepth = 1;
              labelText = '';
            }
          }
        }
      }
    } else if (text !== undefined) {
      if (labelDepth > 0) { labelText += text; }
    }
    match = token.exec(inner);
  }
  return roots;
}

function fallbackTitle(index: number, chapterTitles: string[]): string {
  const title: string = chapterTitles[index] || '';
  return title.trim() ? title.trim() : '第 ' + (index + 1) + ' 节';
}

export function generatedEpubTitle(title: string): boolean {
  return /^(?:正文(?:\s*[·.、:：-]?\s*[0-9０-９]+)?|第\s*[0-9０-９]+\s*节)$/.test(title.trim());
}

// A navigation label manufactured by a converter must not hide a real heading
// already found in the target XHTML. Authored labels/groups remain unchanged.
export function epubTocTitle(navTitle: string, chapterTitle: string, index: number): string {
  const nav = navTitle.trim(); const chapter = chapterTitle.trim();
  if (!nav || (generatedEpubTitle(nav) && chapter && !generatedEpubTitle(chapter))) { return chapter || '第 ' + (index + 1) + ' 节'; }
  return nav;
}

export function flatTocEntries(chapterTitles: string[]): EpubTocEntry[] {
  const entries: EpubTocEntry[] = [];
  for (let index = 0; index < chapterTitles.length && entries.length < EPUB_TOC_MAX_NODES; index++) {
    const entry: EpubTocEntry = new EpubTocEntry();
    entry.id = 'toc_' + entries.length;
    entry.title = fallbackTitle(index, chapterTitles);
    entry.chapter = index;
    entry.depth = 0;
    entry.group = false;
    entry.childCount = 0;
    entries.push(entry);
  }
  return entries;
}
// Each TXT volume is both a real source landing and a collapsible header.
// The existing directory separates title navigation from arrow collapse.
export function groupedTxtTocEntries(chapterTitles: string[], volumes: boolean[]): EpubTocEntry[] {
  if (chapterTitles.length !== volumes.length) { throw new Error('Invalid TXT volume index'); }
  const entries: EpubTocEntry[] = [];
  const count = Math.min(chapterTitles.length, EPUB_TOC_MAX_NODES);
  let group: EpubTocEntry | undefined = undefined;
  for (let index = 0; index < count; index++) {
    const entry = new EpubTocEntry(); entry.id = 'toc_' + index;
    entry.title = fallbackTitle(index, chapterTitles); entry.chapter = index;
    if (volumes[index]) {
      group = entry;
    } else if (group) {
      entry.depth = 1; group.group = true; group.childCount++;
    }
    entries.push(entry);
  }
  return entries;
}

// The fragment part (decoded) of a TOC href.  A missing/empty '#' means the
// entry points at the chapter start.
export function tocHrefFragment(href: string): string {
  const hash: number = href.indexOf('#');
  if (hash < 0) { return ''; }
  const fragment: string = href.substring(hash + 1);
  if (!fragment) { return ''; }
  try { return decodeURIComponent(fragment); } catch (_) { return fragment; }
}

class TocLayoutNode {
  entry: EpubTocEntry;
  children: TocLayoutNode[] = [];
  firstChapter: number = -1;
  lastChapter: number = -1;
  childrenOrdered: boolean = true;
  hasGroups: boolean = false;
  constructor(entry: EpubTocEntry) { this.entry = entry; }
}

function layoutSpan(node: TocLayoutNode): void {
  let first: number = node.entry.chapter;
  let last: number = node.entry.chapter;
  for (let index = 0; index < node.children.length; index++) {
    const child: TocLayoutNode = node.children[index];
    layoutSpan(child);
    if (child.firstChapter >= 0 && (first < 0 || child.firstChapter < first)) { first = child.firstChapter; }
    if (child.lastChapter > last) { last = child.lastChapter; }
  }
  node.firstChapter = first;
  node.lastChapter = last;
}

function insertMissing(layout: TocLayoutNode[], rootHasGroups: boolean, rootOrdered: boolean, chapter: number, sequence: number, chapterTitles: string[]): EpubTocEntry {
  // Put an omitted chapter inside the tightest nested group whose chapter span
  // brackets it; otherwise place it among root entries in spine order.  This
  // gives missing middle chapters their real reading order and lets their leaf
  // behave like every other chapter rather than becoming a trailing appendix.
  let siblings: TocLayoutNode[] = layout;
  let depth: number = 0;
  let hasGroups: boolean = rootHasGroups;
  let ordered: boolean = rootOrdered;
  while (true) {
    let next: TocLayoutNode | null = null;
    if (hasGroups) {
      let index: number = 0;
      if (ordered) {
        // Spans are non-overlapping in a normal reading-order TOC.  Skip
        // straight to the first sibling whose span reaches this chapter
        // instead of rescanning every preceding sibling for every omitted
        // chapter (which made large partial TOCs quadratic).
        let low: number = 0;
        let high: number = siblings.length;
        while (low < high) {
          const middle: number = (low + high) >> 1;
          if (siblings[middle].lastChapter >= chapter) { high = middle; } else { low = middle + 1; }
        }
        index = low;
      }
      for (; index < siblings.length; index++) {
        const candidate: TocLayoutNode = siblings[index];
        if (ordered && candidate.firstChapter > chapter) { break; }
        if (candidate.entry.group && candidate.firstChapter >= 0 && candidate.firstChapter <= chapter && chapter <= candidate.lastChapter) {
          next = candidate;
          break;
        }
      }
    }
    if (!next) { break; }
    siblings = next.children;
    hasGroups = next.hasGroups;
    ordered = next.childrenOrdered;
    depth++;
  }
  let at: number = siblings.length;
  if (ordered) {
    let low: number = 0;
    let high: number = siblings.length;
    while (low < high) {
      const middle: number = (low + high) >> 1;
      if (siblings[middle].firstChapter > chapter) { high = middle; } else { low = middle + 1; }
    }
    at = low;
  } else {
    for (let index = 0; index < siblings.length; index++) {
      if (siblings[index].firstChapter > chapter) { at = index; break; }
    }
  }
  const entry: EpubTocEntry = new EpubTocEntry();
  entry.id = 'toc_' + sequence;
  entry.title = fallbackTitle(chapter, chapterTitles);
  entry.chapter = chapter;
  entry.depth = depth;
  entry.group = false;
  entry.childCount = 0;
  const node: TocLayoutNode = new TocLayoutNode(entry);
  node.firstChapter = chapter;
  node.lastChapter = chapter;
  siblings.splice(at, 0, node);
  return entry;
}

function siblingsOrdered(nodes: TocLayoutNode[]): boolean {
  for (let index = 1; index < nodes.length; index++) {
    if (nodes[index].firstChapter < nodes[index - 1].firstChapter || nodes[index].lastChapter < nodes[index - 1].lastChapter) { return false; }
  }
  return true;
}

function markSiblingOrder(nodes: TocLayoutNode[]): void {
  for (let index = 0; index < nodes.length; index++) {
    const node: TocLayoutNode = nodes[index];
    node.childrenOrdered = siblingsOrdered(node.children);
    markSiblingOrder(node.children);
  }
}

function countGroupChildren(node: TocLayoutNode): Set<number> {
  const descendants: Set<number> = new Set();
  for (let index = 0; index < node.children.length; index++) {
    const child: TocLayoutNode = node.children[index];
    if (child.entry.chapter >= 0) { descendants.add(child.entry.chapter); }
    const nested: Set<number> = countGroupChildren(child);
    nested.forEach((chapter: number) => descendants.add(chapter));
  }
  if (node.entry.group) { node.entry.childCount = descendants.size; }
  return descendants;
}

function flattenLayout(layout: TocLayoutNode[]): EpubTocEntry[] {
  const rows: EpubTocEntry[] = [];
  for (let index = 0; index < layout.length; index++) {
    const node: TocLayoutNode = layout[index];
    rows.push(node.entry);
    const nested: EpubTocEntry[] = flattenLayout(node.children);
    for (let child = 0; child < nested.length; child++) { rows.push(nested[child]); }
  }
  return rows;
}

function isAuthoredContinuationTitle(raw:string,authored:string):boolean {
  const title=raw.trim().replace(/\s+/g,' ');
  return title.length>0 && title===authored.trim().replace(/\s+/g,' ') && (
    /^(?:\u7b2c\s*[\u96f6\u3007\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u5343\u4e07\u842c\u4e24\u5169\d\uff10-\uff19]+\s*[\u7ae0\u8282\u7bc0\u56de]|Chapter\s+\d+)(?:[\s:\uff1a\u3001\-\u2014]+\S)/i.test(title) || /^.{0,24}(?:\u756a\u5916|\u5916\u4f20|\u5916\u50b3)(?:[\s:\uff1a\u3001\-\u2014]+\S|\s*[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\d\uff10-\uff19]+$|\s*\([^()]+\)$|\s*\uff08[^\uff08\uff09]+\uff09$)/.test(title));
}
export function tocEntryContainsChapter(entry:EpubTocEntry,chapter:number):boolean {
  return entry.chapter>=0 && chapter>=entry.chapter && chapter<=Math.max(entry.chapter,entry.endChapter??entry.chapter);
}

// Flatten NCX/nav nodes to the persisted row list in document order.  Every
// direct or nested chapter is mapped through its resolved href.  A fragment
// href can additionally resolve to a paragraph/character via resolveAnchor.
// Spine chapters omitted by a partial TOC are inserted at their reading
// position (inside a bracketing group when possible), never lost at the end.
// Return null when the navigation source contributed no resolvable chapter at
// all.  Callers use this to distinguish "this NCX is empty/broken" from a real
// result and try the EPUB3 nav fallback before finally using flat chapters.
export function flattenEpubTocCandidate(nodes: EpubTocNode[], resolveHref: (href: string) => string, chapterPaths: string[], chapterTitles: string[], resolveAnchor?: (fragment: string, chapter: number) => EpubTocLanding | null, titleOnly?: boolean[]): EpubTocEntry[] | null {
  const chapterByPath: Map<string, number> = new Map();
  for (let index = 0; index < chapterPaths.length; index++) {
    const path: string = chapterPaths[index];
    if (path && !chapterByPath.has(path)) { chapterByPath.set(path, index); }
  }
  let sequence: number = 0;
  const build = (list: EpubTocNode[], depth: number): EpubTocEntry[] => {
    const rows: EpubTocEntry[] = [];
    for (let index = 0; index < list.length; index++) {
      if (sequence >= EPUB_TOC_MAX_NODES) { break; }
      const node: EpubTocNode = list[index];
      let chapter: number = -1;
      let landing: EpubTocLanding | null = null;
      if (node.href) {
        try {
          const path: string = resolveHref(node.href);
          if (chapterByPath.has(path)) {
            chapter = chapterByPath.get(path) as number;
            const fragment: string = tocHrefFragment(node.href);
            if (fragment && resolveAnchor) { landing = resolveAnchor(fragment, chapter); }
          }
        } catch (_) { chapter = -1; }
      }
      const cappedDepth: number = Math.min(depth, EPUB_TOC_MAX_DEPTH);
      const children: EpubTocEntry[] = node.children.length ? build(node.children, cappedDepth + 1) : [];
      if (children.length === 0 && chapter < 0) { continue; }
      const entry: EpubTocEntry = new EpubTocEntry();
      entry.id = 'toc_' + sequence;
      sequence++;
      entry.title = chapter >= 0 ? epubTocTitle(node.title, chapterTitles[chapter] || '', chapter) : (node.title || '未命名分组');
      entry.chapter = chapter;
      entry.depth = cappedDepth;
      entry.group = children.length > 0;
      // Count unique descendant chapter targets rather than occurrences.  Several
      // NCX anchors may point at a fragment in one XHTML file (which currently
      // resolves to that chapter's start); such anchors must not inflate the
      // group badge into a fake chapter count.
      const descendantSet: Set<number> = new Set();
      for (let childIndex = 0; childIndex < children.length; childIndex++) {
        const child: EpubTocEntry = children[childIndex];
        if (child.chapter >= 0) { descendantSet.add(child.chapter); }
      }
      entry.childCount = descendantSet.size;
      entry.paragraph = landing ? Math.max(0, Math.floor(landing.paragraph)) : 0;
      entry.character = landing ? Math.max(0, Math.floor(landing.character)) : 0;
      rows.push(entry);
      for (let childIndex = 0; childIndex < children.length; childIndex++) { rows.push(children[childIndex]); }
    }
    return rows;
  };
  const original: EpubTocEntry[] = build(nodes, 0);
  // Distinguish "the navigation file mapped nothing" from a partial TOC
  // before filling in omitted spine chapters below.  Once filled, the result
  // would never be empty and a damaged NCX could never fall through to nav.
  if (!original.length) { return null; }
  // Rebuild the row tree so missing chapters can be inserted into the right
  // group without disturbing original ids (saved collapse state stays valid).
  const layout: TocLayoutNode[] = [];
  const parents: TocLayoutNode[] = [];
  let rootHasGroups: boolean = false;
  for (let index = 0; index < original.length; index++) {
    const entry: EpubTocEntry = original[index];
    while (parents.length > entry.depth) { parents.pop(); }
    const node: TocLayoutNode = new TocLayoutNode(entry);
    if (parents.length) {
      const parent: TocLayoutNode = parents[parents.length - 1];
      parent.children.push(node);
      if (entry.group) { parent.hasGroups = true; }
    } else {
      layout.push(node);
      if (entry.group) { rootHasGroups = true; }
    }
    if (entry.group) { parents.push(node); }
  }
  for (let index = 0; index < layout.length; index++) { layoutSpan(layout[index]); }
  const rootOrdered: boolean = siblingsOrdered(layout);
  markSiblingOrder(layout);
  let nextSequence: number = sequence;
  let nextEntryCount: number = original.length;
  const covered: Set<number> = new Set();
  const exactLeaves: Map<number,EpubTocEntry> = new Map();
  const explicitCounts: Map<number,number> = new Map();
  const pathCounts: Map<string,number> = new Map();
  let authoredOrdered=true; let previousChapter=-1;
  for (const path of chapterPaths) { pathCounts.set(path,(pathCounts.get(path)||0)+1); }
  for (let index = 0; index < original.length; index++) {
    const entry=original[index];
    if (entry.chapter >= 0) {
      covered.add(entry.chapter);
      if(entry.chapter<previousChapter){authoredOrdered=false;} previousChapter=entry.chapter;
      explicitCounts.set(entry.chapter,(explicitCounts.get(entry.chapter)||0)+1);
      if (!entry.group && entry.paragraph===0 && entry.character===0) { exactLeaves.set(entry.chapter,entry); }
    }
  }
  for (let chapter = 0; chapter < chapterPaths.length && nextEntryCount < EPUB_TOC_MAX_NODES; chapter++) {
    if (covered.has(chapter)) { continue; }
    // EPUB spine items can be physical continuations of one authored chapter.
    // Only an omitted item with metadata-only title, a distinct path and the
    // exact complete numbered or named bonus label of the preceding unique explicit leaf may
    // share that logical TOC entry. Explicit anchors are never suppressed.
    const preceding=exactLeaves.get(chapter-1);
    if (rootOrdered && authoredOrdered && titleOnly?.[chapter] && preceding &&
        (pathCounts.get(chapterPaths[chapter])||0)===1 &&
        (pathCounts.get(chapterPaths[chapter-1])||0)===1 &&
        explicitCounts.get(preceding.chapter)===1 &&
        isAuthoredContinuationTitle(chapterTitles[chapter],preceding.title)) {
      preceding.endChapter=chapter;
      exactLeaves.set(chapter,preceding);
    } else {
      insertMissing(layout, rootHasGroups, rootOrdered, chapter, nextSequence, chapterTitles);
    }
    // Preserve generated IDs after a continuation, as well as authored group IDs.
    nextSequence++;
    nextEntryCount++;
  }
  for (let index = 0; index < layout.length; index++) { countGroupChildren(layout[index]); }
  const entries: EpubTocEntry[] = flattenLayout(layout);
  return entries.length ? entries : null;
}

// Convenience flattening for direct callers/tests that want the old
// "never return an empty TOC when chapters exist" guarantee.  BookParsing uses
// flattenEpubTocCandidate so it can fall back to the next navigation source
// first; flat chapters remain the last resort after every source is exhausted.
export function flattenEpubToc(nodes: EpubTocNode[], resolveHref: (href: string) => string, chapterPaths: string[], chapterTitles: string[], resolveAnchor?: (fragment: string, chapter: number) => EpubTocLanding | null): EpubTocEntry[] {
  const entries: EpubTocEntry[] | null = flattenEpubTocCandidate(nodes, resolveHref, chapterPaths, chapterTitles, resolveAnchor);
  return entries !== null ? entries : flatTocEntries(chapterTitles);
}

// Collapsed groups are stored by entry id.  Hiding a group skips every
// following row that is deeper than its header, including nested subgroups.
export function visibleEpubToc(entries: EpubTocEntry[], collapsed: string[]): EpubTocEntry[] {
  const closed: Set<string> = new Set(collapsed);
  const rows: EpubTocEntry[] = [];
  let hiddenDepth: number = -1;
  for (let index = 0; index < entries.length; index++) {
    const entry: EpubTocEntry = entries[index];
    if (hiddenDepth >= 0) {
      if (entry.depth > hiddenDepth) { continue; }
      hiddenDepth = -1;
    }
    rows.push(entry);
    if (entry.group && closed.has(entry.id)) { hiddenDepth = entry.depth; }
  }
  return rows;
}

export function toggleCollapsedToc(collapsed: string[], id: string): string[] {
  const next: string[] = collapsed.slice();
  const at: number = next.indexOf(id);
  if (at >= 0) { next.splice(at, 1); } else { next.push(id); }
  return next;
}

// Zero-based whole-book page offset for each chapter.  Directory rows used
// to sum counts.slice(0, chapter) independently for every visible row, which
// becomes O(rows × chapters) for a long book while scrolling/rebuilding the
// list.  Build the prefix once whenever counts change; rows then do O(1) lookup.
export function tocPageStarts(counts: number[]): number[] {
  const starts: number[] = [];
  let running: number = 0;
  for (let index = 0; index < counts.length; index++) {
    starts.push(running);
    if (counts[index] > 0) { running += counts[index]; }
  }
  return starts;
}

// Fold state is persisted per book as JSON ids.  Ignore malformed or stale ids
// (e.g. an older parser assigned different ids) instead of hiding wrong rows.
export function serializeCollapsedToc(collapsed: string[]): string {
  return JSON.stringify(collapsed);
}

export function decodeCollapsedToc(raw: string, entries: EpubTocEntry[]): string[] {
  if (!raw) { return []; }
  let parsed: string[] = [];
  try {
    const candidate: string[] = JSON.parse(raw) as string[];
    if (Array.isArray(candidate)) { parsed = candidate; }
  } catch (_) { return []; }
  const groups: Set<string> = new Set();
  for (let index = 0; index < entries.length; index++) {
    if (entries[index].group) { groups.add(entries[index].id); }
  }
  const result: string[] = [];
  for (let index = 0; index < parsed.length; index++) {
    const id: string = parsed[index];
    if (typeof id === 'string' && groups.has(id) && result.indexOf(id) < 0) { result.push(id); }
  }
  return result;
}

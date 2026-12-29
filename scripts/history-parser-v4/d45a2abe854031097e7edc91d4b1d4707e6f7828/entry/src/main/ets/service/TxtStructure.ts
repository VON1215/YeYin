export class HeadingMatch { offset: number = 0; title: string = ''; }
export class ParagraphSlice { offset: number = 0; text: string = ''; }
export class TxtChapterRange { title: string = ''; start: number = 0; end: number = 0; }

export function isChapterHeading(line: string): boolean {
  const title = line.trim();
  if (!title || title.length > 60) { return false; }
  if (/^(?:序章|序言|楔子|尾声|后记)$/i.test(title)) { return true; }
  if (/^Chapter\s+\d+(?:\s|[:.\-]|$)[^\n]{0,40}$/i.test(title)) { return true; }
  const numbered = /^第[零〇一二三四五六七八九十百千万两\d０-９]+([章节卷回部篇集])(.*)$/.exec(title);
  if (!numbered || /。/.test(numbered[2])) { return false; }
  if (/[卷部篇集]/.test(numbered[1])) {
    // “第一部电影…” and sentence-like descriptions are prose, not volume headings.
    return (!numbered[2] || /^[\s:：\-—]/.test(numbered[2])) && !/[，,。；;！？!?]/.test(numbered[2]);
  }
  return true;
}
export function chapterHeadings(text: string, startsAtLineBoundary: boolean = true): HeadingMatch[] {
  const result: HeadingMatch[] = [];
  // Skip long body lines using a single native LF search; only complete lines
  // up to the historical 80-code-unit ceiling can contain a heading.
  let start = 0;
  while (start < text.length) {
    const lf = text.indexOf('\n', start);
    const end = lf >= 0 ? lf : text.length;
    if ((start > 0 || startsAtLineBoundary) && end > start && end - start <= 80) {
      const line = text.substring(start, end);
      if (isChapterHeading(line)) {
        const heading = new HeadingMatch(); heading.offset = start; heading.title = line.trim(); result.push(heading);
      }
    }
    if (lf < 0) { break; }
    start = lf + 1;
  }
  return result;
}
// Offsets may be UTF-16 positions in a pure test or encoded byte offsets in the
// file scanner. Only actual headings create visible chapters; I/O block size is
// deliberately absent from this function.
export function txtChapterRanges(headings: HeadingMatch[], start: number, end: number, hasPreface: boolean): TxtChapterRange[] {
  if (!(end > start)) { return []; }
  const sections: TxtChapterRange[] = [];
  for (let i = 0; i < headings.length; i++) {
    const heading = headings[i];
    if (heading.offset < start || heading.offset >= end || (i > 0 && heading.offset <= headings[i - 1].offset)) { throw new Error('TXT 章节位置无效'); }
  }
  if (!headings.length || (hasPreface && headings[0].offset > start)) {
    const preface = new TxtChapterRange(); preface.title = '正文'; preface.start = start; preface.end = headings.length ? headings[0].offset : end; sections.push(preface);
  }
  for (let i = 0; i < headings.length; i++) {
    const section = new TxtChapterRange(); section.title = headings[i].title; section.start = headings[i].offset;
    section.end = i + 1 < headings.length ? headings[i + 1].offset : end; sections.push(section);
  }
  return sections;
}
export function paragraphSlices(text: string): ParagraphSlice[] {
  const result: ParagraphSlice[] = []; let offset = 0;
  for (const line of text.split('\n')) {
    const trimmed = line.trim(); const leading = trimmed ? line.indexOf(trimmed) : 0;
    for (let index = 0; index < trimmed.length; index += 1000) { const slice = new ParagraphSlice(); slice.offset = offset + leading + index; slice.text = trimmed.substring(index, index + 1000); result.push(slice); }
    offset += line.length + 1;
  }
  return result;
}

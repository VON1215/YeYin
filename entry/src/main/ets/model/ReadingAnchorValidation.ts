import type { ReadingDataBook } from './ReadingDataArchive';

// For explicitly confirmed local migration, validate every referenced chapter,
// but never hold unrelated chapter text or exceed a bounded validation budget.
const DEFERRED_CHAPTER_LIMIT: number = 24;
const CHAPTER_CHARACTER_LIMIT: number = 2000000;
const COMPLETE_CHARACTER_LIMIT: number = 67108864;
const SCHEMA_CHAPTER_INDEX_LIMIT: number = 1000000;

export class ValidationPosition {
  paragraph: number = 0;
  character: number = 0;
}
export class ReadingAnchorGroup {
  chapter: number = 0;
  positions: ValidationPosition[] = [];
}
export class ReadingAnchorBatchResult {
  valid: boolean = false;
  characters: number = 0;
}

function positionValid(position: ValidationPosition,paragraphs: string[],strict: boolean): boolean {
  if (paragraphs.length === 0) { return position.paragraph === 0 && position.character === 0; }
  if (position.paragraph >= paragraphs.length) { return false; }
  const value = paragraphs[position.paragraph];
  const offset = position.character;
  if (offset > value.length) { return false; }
  // Legacy progress data can use fractional offsets; complete migration
  // must instead establish an exact UTF-16 boundary.
  if (strict && offset > 0 && offset < value.length) {
    const before = value.charCodeAt(offset-1);
    const after = value.charCodeAt(offset);
    if (before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff) { return false; }
  }
  return true;
}

/** Validate metadata and retain only chapter + position coordinates. Grouping
 * is independent of source reads, so each chapter is scheduled exactly once. */
export function prepareReadingAnchorGroups(chapterCount:number,incoming:ReadingDataBook,
  completeLocalValidation:boolean,schemaAnnotationLimit:number):ReadingAnchorGroup[]|undefined {
  if (!Number.isSafeInteger(chapterCount) || chapterCount < 0 ||
    incoming.marks.length + incoming.notes.length > schemaAnnotationLimit) { return undefined; }
  const groups = new Map<number,ReadingAnchorGroup>();
  const add = (chapter: number,paragraph: number,character: number): boolean => {
    if (!Number.isSafeInteger(chapter) || chapter < 0 || chapter >= chapterCount ||
      chapter > SCHEMA_CHAPTER_INDEX_LIMIT || !Number.isSafeInteger(paragraph) ||
      paragraph < 0 || !Number.isFinite(character) || character < 0 ||
      (completeLocalValidation && !Number.isSafeInteger(character))) { return false; }
    let group = groups.get(chapter);
    if (group === undefined) {
      if (groups.size >= (completeLocalValidation ? schemaAnnotationLimit+1 : DEFERRED_CHAPTER_LIMIT)) { return false; }
      group=new ReadingAnchorGroup();group.chapter=chapter;
      groups.set(chapter,group);
    }
    const position = new ValidationPosition(); position.paragraph = paragraph; position.character = character;
    group.positions.push(position);
    return true;
  };
  if (incoming.progress && !add(incoming.progress.chapter,incoming.progress.paragraph,incoming.progress.character)) { return undefined; }
  for (const a of incoming.marks) { if (!a.deleted && !add(a.chapter,a.paragraph,a.character)) { return undefined; } }
  for (const a of incoming.notes) { if (!a.deleted && !add(a.chapter,a.paragraph,a.character)) { return undefined; } }
  return Array.from(groups.values());
}
export function readingAnchorCharacterBudget(completeLocalValidation:boolean):number {
  return completeLocalValidation ? COMPLETE_CHARACTER_LIMIT : CHAPTER_CHARACTER_LIMIT;
}
/** Source chapter reads and UTF-16 checks run within the caller's execution
 * environment. A bounded batch reports only its character budget and proof. */
export async function validateReadingAnchorBatch(groups:ReadingAnchorGroup[],loadChapter:(chapter:number)=>Promise<string[]>,
  guard:()=>boolean,completeLocalValidation:boolean,totalLimit:number):Promise<ReadingAnchorBatchResult> {
  const result=new ReadingAnchorBatchResult();let characters=0;
  for (const group of groups) {
    if (!guard()) { return result; }
    let paragraphs: string[];
    try { paragraphs = await loadChapter(group.chapter); } catch (_) { return result; }
    if (!guard()) { return result; }
    let chapterCharacters = 0;
    for (const value of paragraphs) {
      chapterCharacters += value.length;
      if (chapterCharacters > CHAPTER_CHARACTER_LIMIT || characters + chapterCharacters > totalLimit) { return result; }
    }
    characters += chapterCharacters;
    for (const position of group.positions) { if (!positionValid(position,paragraphs,completeLocalValidation)) { return result; } }
    paragraphs = [];
  }
  result.valid=guard();result.characters=characters;return result;
}
/** Public in-process contract, retained for verification and legacy callers. */
export async function validateReadingDataAnchors(chapterCount:number,incoming:ReadingDataBook,
  loadChapter:(chapter:number)=>Promise<string[]>,guard:()=>boolean,completeLocalValidation:boolean,schemaAnnotationLimit:number):Promise<boolean> {
  if(!guard())return false;
  const groups=prepareReadingAnchorGroups(chapterCount,incoming,completeLocalValidation,schemaAnnotationLimit);
  if(groups===undefined)return false;
  return (await validateReadingAnchorBatch(groups,loadChapter,guard,completeLocalValidation,readingAnchorCharacterBudget(completeLocalValidation))).valid;
}

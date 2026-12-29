export interface PlayerSegmentInput {
  paragraph: number;
  start: number;
  text: string;
  role: string;
  dialogue: boolean;
}

export class PlayerSentence {
  index: number = 0;
  paragraph: number = 0;
  start: number = 0;
  end: number = 0;
  text: string = '';
  role: string = '旁白';
  dialogue: boolean = false;
  heading: boolean = false;
  leadingText: string = '';
  trailingText: string = '';
}

export class PlayerParagraph {
  index: number = 0;
  paragraph: number = 0;
  firstIndex: number = 0;
  lastIndex: number = 0;
  heading: boolean = false;
  text: string = '';
  sentences: PlayerSentence[] = [];
  activeSentence: number = -1;
  generation: number = 0;
}

// Rendering groups are independent from TTS requests: never change utterance
// anchors to make the listening page look like normal continuous paragraphs.
export function toPlayerParagraphs(sentences: PlayerSentence[]): PlayerParagraph[] {
  const result: PlayerParagraph[] = [];
  for (const sentence of sentences) {
    let paragraph = result.length ? result[result.length - 1] : undefined;
    if (!paragraph || paragraph.paragraph !== sentence.paragraph || paragraph.heading !== sentence.heading) {
      paragraph = new PlayerParagraph(); paragraph.index = result.length; paragraph.paragraph = sentence.paragraph;
      paragraph.firstIndex = sentence.index; paragraph.heading = sentence.heading; result.push(paragraph);
    }
    paragraph.sentences.push(sentence); paragraph.text += sentence.leadingText + sentence.text + sentence.trailingText; paragraph.lastIndex = sentence.index;
  }
  return result;
}

export function playerParagraphRenderKey(paragraph: PlayerParagraph): string {
  return paragraph.generation + ':' + paragraph.index + ':' + paragraph.activeSentence;
}

export function playerParagraphIndex(paragraphs: PlayerParagraph[], sentenceIndex: number): number {
  let low = 0; let high = paragraphs.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1; const paragraph = paragraphs[middle];
    if (sentenceIndex < paragraph.firstIndex) { high = middle - 1; }
    else if (sentenceIndex > paragraph.lastIndex) { low = middle + 1; }
    else { return middle; }
  }
  return -1;
}

// Pure store used by IDataSource. A speech tick changes at most the old and
// new paragraph, instead of invalidating every sentence's active/idle key.
export class PlayerParagraphStore {
  rows: PlayerParagraph[] = [];
  private activeRow: number = -1;
  private generation: number = 0;
  replace(sentences: PlayerSentence[], active: number = -1): void {
    this.rows = toPlayerParagraphs(sentences);
    this.generation++;
    for (const row of this.rows) { row.generation = this.generation; }
    this.activeRow = -1; this.setActive(active);
  }
  setActive(sentence: number): number[] {
    const next = playerParagraphIndex(this.rows, sentence); const changed: number[] = [];
    if (this.activeRow >= 0 && this.activeRow !== next) { this.replaceActive(this.activeRow, -1); changed.push(this.activeRow); }
    if (next >= 0 && this.rows[next].activeSentence !== sentence) { this.replaceActive(next, sentence); changed.push(next); }
    this.activeRow = next; return changed;
  }
  private replaceActive(index: number, active: number): void {
    const source = this.rows[index]; const row = new PlayerParagraph();
    row.index = source.index; row.paragraph = source.paragraph; row.firstIndex = source.firstIndex; row.lastIndex = source.lastIndex;
    row.heading = source.heading; row.text = source.text; row.sentences = source.sentences; row.activeSentence = active; row.generation = source.generation; this.rows[index] = row;
  }
}

export function toPlayerSentences(segments: PlayerSegmentInput[], displayTexts: string[] = [], headingParagraph: number = -1): PlayerSentence[] {
  const result: PlayerSentence[] = [];
  let pendingPunctuation = ''; let pendingParagraph = -1;
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    if (!segment.text) { continue; }
    const shown = displayTexts[index] && displayTexts[index].length ? displayTexts[index] : segment.text;
    if (!/[\p{L}\p{N}]/u.test(segment.text) || !/[\p{L}\p{N}]/u.test(shown)) {
      const previous = result.length ? result[result.length - 1] : undefined;
      if (previous && previous.paragraph === segment.paragraph) { previous.trailingText += shown; }
      else { pendingPunctuation = pendingParagraph === segment.paragraph ? pendingPunctuation + shown : shown; pendingParagraph = segment.paragraph; }
      continue;
    }
    const sentence = new PlayerSentence();
    sentence.index = result.length;
    sentence.paragraph = segment.paragraph;
    sentence.start = segment.start;
    sentence.end = segment.start + segment.text.length;
    sentence.text = shown;
    sentence.role = segment.role || '旁白';
    sentence.dialogue = segment.dialogue;
    sentence.heading = segment.paragraph === headingParagraph;
    if (pendingParagraph === segment.paragraph) { sentence.leadingText = pendingPunctuation; }
    pendingPunctuation = ''; pendingParagraph = -1;
    result.push(sentence);
  }
  return result;
}

export function playerSentenceIndex(sentences: PlayerSentence[], paragraph: number, character: number): number {
  if (!sentences.length) { return -1; }
  // speechSegments emits non-overlapping source ranges in chapter order.
  // Find the first utterance whose end has not already passed the anchor.
  // A gap selects the following sentence; beyond-end anchors select the last.
  let low = 0; let high = sentences.length;
  while (low < high) {
    const middle = (low + high) >> 1; const sentence = sentences[middle];
    if (sentence.paragraph < paragraph || (sentence.paragraph === paragraph && sentence.end <= character)) {
      low = middle + 1;
    } else { high = middle; }
  }
  return Math.min(low, sentences.length - 1);
}

export function adjacentPlayerSentence(index: number, count: number, direction: number): number {
  if (index < 0 || index >= count || !direction) { return -1; }
  const target = index + (direction > 0 ? 1 : -1);
  return target >= 0 && target < count ? target : -1;
}

export function playerStatusLabel(playing: boolean, active: boolean): string {
  return playing ? '正在朗读' : active ? '已暂停' : '待朗读';
}

export function playerActionLabel(playing: boolean, active: boolean = true): string {
  return playing ? '暂停' : active ? '继续' : '开始';
}

export function playerProgressLabel(index: number, count: number): string {
  return index >= 0 && count > 0 ? '第 ' + (index + 1) + ' / ' + count + ' 句' : '';
}

export function playerBlockFontSize(fontSize: number, heading: boolean): number {
  return heading ? Math.round(fontSize * 1.45) : fontSize;
}

export function playerBlockLineHeight(fontSize: number, lineSpacing: number, heading: boolean): number {
  return playerBlockFontSize(fontSize, heading) + Math.max(0, lineSpacing);
}

export function playerTextIndent(fontSize: number, letterSpacing: number, heading: boolean, paragraphStart: boolean): number {
  return !heading && paragraphStart ? (fontSize + letterSpacing) * 2 : 0;
}

export function playerParagraphGap(paragraphSpacing: number, previousParagraph: number, currentParagraph: number): number {
  return previousParagraph >= 0 && previousParagraph !== currentParagraph ? Math.max(0, paragraphSpacing) : 0;
}

export function playerListGutter(horizontalMargin: number): number {
  return Math.min(20, Math.max(0, horizontalMargin));
}

export function playerTextInset(horizontalMargin: number): number {
  return Math.max(0, horizontalMargin - playerListGutter(horizontalMargin));
}

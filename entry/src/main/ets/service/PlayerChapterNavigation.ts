export class PlayerChapterStart {
  chapter: number = 0;
  paragraph: number = 0;
  character: number = 0;
}
// A chapter button always means the beginning of that chapter, unlike a
// previous-sentence button which may cross into the prior chapter's last turn.
export class PlayerChapterNavigation {
  private request: PlayerChapterStart | undefined = undefined;
  begin(chapter: number, count: number, direction: number): PlayerChapterStart | undefined {
    if (this.request || !Number.isInteger(chapter) || !Number.isInteger(count) || chapter < 0 || chapter >= count || (direction !== -1 && direction !== 1)) { return undefined; }
    const next = chapter + direction;
    if (next < 0 || next >= count) { return undefined; }
    const target = new PlayerChapterStart(); target.chapter = next; this.request = target; return target;
  }
  pending(): boolean { return this.request !== undefined; }
  finish(target: PlayerChapterStart): void { if (this.request === target) { this.request = undefined; } }
}

// A live narration session gets a separate player action beside the latest read book. A preview
// or stale id without its matching session must not open the player.
export function shelfUsesListeningAction(activeBookId: string, sessionBookId: string): boolean {
  return activeBookId.length > 0 && activeBookId === sessionBookId;
}
export function shelfReadingActionLabel(listening: boolean): string {
  return listening ? '返回听书' : '最近阅读';
}

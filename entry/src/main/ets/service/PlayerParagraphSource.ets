import { PlayerSentence, PlayerParagraph, PlayerParagraphStore, playerParagraphIndex } from './PlayerView';
export class PlayerParagraphSource implements IDataSource {
  private store: PlayerParagraphStore = new PlayerParagraphStore();
  private listeners: DataChangeListener[] = [];
  totalCount(): number { return this.store.rows.length; }
  getData(index: number): PlayerParagraph { return this.store.rows[index]; }
  registerDataChangeListener(listener: DataChangeListener): void { if (!this.listeners.includes(listener)) { this.listeners.push(listener); } }
  unregisterDataChangeListener(listener: DataChangeListener): void { this.listeners = this.listeners.filter((item: DataChangeListener) => item !== listener); }
  replace(sentences: PlayerSentence[], active: number): void {
    this.store.replace(sentences, active); this.listeners.forEach((listener: DataChangeListener) => listener.onDataReloaded());
  }
  setActive(sentence: number): void {
    for (const row of this.store.setActive(sentence)) { this.listeners.forEach((listener: DataChangeListener) => listener.onDataChange(row)); }
  }
  invalidateActive(sentence: number): void {
    const row=this.rowOf(sentence);
    if(row>=0){this.listeners.forEach((listener: DataChangeListener)=>listener.onDataChange(row));}
  }
  rowOf(sentence: number): number { return playerParagraphIndex(this.store.rows, sentence); }
  firstSentence(row: number): number { return row >= 0 && row < this.store.rows.length ? this.store.rows[row].firstIndex : -1; }
  lastSentence(row: number): number { return row >= 0 && row < this.store.rows.length ? this.store.rows[row].lastIndex : -1; }
}

import type { PlayerSentence } from './PlayerView';

// N145: keep this module plain TypeScript so Node tests can import it. ArkTS
// forbids a .ts module importing classes from an .ets file, so PlayerLoad only
// depends on the small structural shape it actually reads. Player.ets supplies
// real Book objects and casts the decoded JSON anchor back to Book at the edge.
export interface PlayerChapterLike {
  start: number;
  end: number;
  title: string;
}

export interface PlayerBookLike {
  id: string;
  title: string;
  chapters: PlayerChapterLike[];
  chapter: number;
  paragraph: number;
  character: number;
}

// N145: Player may be opened again and again for the same chapter (back from
// listening panel, reader circle, chapter turns). The sentence list only
// depends on the chapter text and the active replacement/typography inputs, so
// keep a tiny in-memory cache keyed by all of them. The replacement version
// invalidates the entry whenever local/global rules or their enable switch
// change; a new import/fingerprint or parser version changes the key itself.
export const PLAYER_CHAPTER_CACHE_LIMIT: number = 4;

export class PlayerChapterCacheEntry {
  sentences: PlayerSentence[] = [];
  version: string = '';
}

export class PlayerChapterCache {
  private entries: Map<string, PlayerChapterCacheEntry> = new Map<string, PlayerChapterCacheEntry>();
  private order: string[] = [];

  has(key: string): boolean { return this.entries.has(key); }

  get(key: string, version: string): PlayerSentence[] | undefined {
    const entry = this.entries.get(key);
    if (!entry || entry.version !== version || !entry.sentences.length) { return undefined; }
    // Callers assign the result to @State; hand out a fresh array so a cached
    // list is never observed/mutated by an earlier page instance.
    return entry.sentences.slice();
  }

  put(key: string, version: string, sentences: PlayerSentence[]): void {
    if (!key || !version || !sentences.length) { return; }
    const known = this.entries.has(key);
    const entry = new PlayerChapterCacheEntry();
    entry.version = version;
    entry.sentences = sentences.slice();
    this.entries.set(key, entry);
    if (!known) { this.order.push(key); }
    while (this.order.length > PLAYER_CHAPTER_CACHE_LIMIT) {
      const oldest = this.order.shift();
      if (oldest !== undefined) { this.entries.delete(oldest); }
    }
  }

  clear(): void {
    this.entries.clear();
    this.order = [];
  }

  size(): number { return this.entries.size; }
}

export function playerChapterCacheKey(bookId: string, fingerprint: string, parserVersion: number, chapter: number, start: number, end: number, title: string, traditional: boolean): string {
  return JSON.stringify([bookId, fingerprint, parserVersion, chapter, start, end, title, traditional]);
}

// N145: pick the book to show synchronously before any database read.
// A live/paused speech session always wins (it may be a different book than the
// reader page underneath). Otherwise the reader's current book object is the
// exact book/session that is being started, so its in-memory chapter/paragraph/
// character are fresher than the stored metadata that Library.find returns.
// The id check keeps the shortcut safe when the reader is showing another book.
export function pickPlayerBook<T extends PlayerBookLike>(activeBookId: string, session: T | undefined, reader: T | undefined): T | undefined {
  if (!activeBookId) { return undefined; }
  if (session && session.id === activeBookId && session.chapters.length > 0) { return session; }
  if (reader && reader.id === activeBookId && reader.chapters.length > 0) { return reader; }
  return undefined;
}

// N145: Reader can hand the live/paused session position over as a route
// parameter. The page may initialize before Speech.activeBookId/sessionBook()
// have caught up with a resume, so this anchor is authoritative for the visit:
// it carries both the book and its chapter/paragraph/character. A malformed or
// incomplete param returns undefined and the normal selection path runs.
export interface PlayerSpeechAnchor {
  book: PlayerBookLike;
  chapter: number;
  paragraph: number;
  character: number;
}

function playerAnchorCoordinate(value: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export function parsePlayerSpeechAnchor(raw: string): PlayerSpeechAnchor | undefined {
  if (!raw || typeof raw !== 'string') { return undefined; }
  try {
    const parsed = JSON.parse(raw) as PlayerBookLike;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.id !== 'string' || !parsed.id) { return undefined; }
    if (!Array.isArray(parsed.chapters)) { parsed.chapters = []; }
    const anchor: PlayerSpeechAnchor = {
      book: parsed,
      chapter: playerAnchorCoordinate(parsed.chapter),
      paragraph: playerAnchorCoordinate(parsed.paragraph),
      character: playerAnchorCoordinate(parsed.character)
    };
    return anchor;
  } catch (_) {
    return undefined;
  }
}

export const playerChapterCache: PlayerChapterCache = new PlayerChapterCache();

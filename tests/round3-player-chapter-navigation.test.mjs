import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlayerChapterNavigation } from '../entry/src/main/ets/service/PlayerChapterNavigation.ts';
import { adjacentPlayerSentence } from '../entry/src/main/ets/service/PlayerView.ts';
test('R3-27 chapter buttons reset source paragraph/character for previous and next chapters', () => {
 const move = new PlayerChapterNavigation();
 const previous = move.begin(2, 4, -1);
 assert.deepEqual({...previous}, {chapter:1,paragraph:0,character:0});
 move.finish(previous);
 const next = move.begin(1, 4, 1);
 assert.deepEqual({...next}, {chapter:2,paragraph:0,character:0});
});
test('R3-27 old speech positions cannot trigger a second chapter move while the destination loads', () => {
 const move = new PlayerChapterNavigation(); const request = move.begin(2, 4, -1);
 assert.equal(move.pending(), true);
 assert.equal(move.begin(2, 4, 1), undefined);
 move.finish({chapter:1,paragraph:0,character:0}); assert.equal(move.pending(), true);
 move.finish(request); assert.equal(move.pending(), false);
 assert.equal(move.begin(1, 4, -1).chapter, 0);
});
test('R3-27 first/last chapter bounds and invalid navigation never wrap or alter sentence controls', () => {
 for (const args of [[0,4,-1],[3,4,1],[0,0,1],[-1,4,1],[1.5,4,-1],[1,4,0],[1,4,-2]]) {
  const move = new PlayerChapterNavigation(); assert.equal(move.begin(...args), undefined); assert.equal(move.pending(), false);
 }
 assert.equal(adjacentPlayerSentence(3, 5, -1), 2);
 assert.equal(adjacentPlayerSentence(0, 5, -1), -1);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  scoreMatch,
  selectSuggestions,
} from '../dist/src/services/matcher.js';

const candidate = (submissionId, groupId, textScore, extra = {}) => ({
  submissionId,
  groupId,
  textScore,
  ...extra,
});

test('same brand and category rank above a string-only match', () => {
  const plain = scoreMatch(candidate('s1', 'g1', 0.6));
  const boosted = scoreMatch(
    candidate('s2', 'g2', 0.6, {
      submissionBrand: 'Nestlé',
      groupBrand: 'NESTLE',
      submissionCategoryId: 4,
      groupCategoryId: 4,
    }),
  );

  assert.ok(boosted.score > plain.score);
  assert.equal(boosted.score, 0.75);
});

test('limits suggestions to three per submission set and keeps the best per submission', () => {
  const suggestions = selectSuggestions([
    candidate('s1', 'g1', 0.7),
    candidate('s1', 'g2', 0.9),
    candidate('s2', 'g3', 0.8),
    candidate('s3', 'g4', 0.75),
    candidate('s4', 'g5', 0.6),
  ]);

  assert.equal(suggestions.length, 3);
  assert.deepEqual(
    suggestions.map((item) => [item.submissionId, item.groupId]),
    [
      ['s1', 'g2'],
      ['s2', 'g3'],
      ['s3', 'g4'],
    ],
  );
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeBrand,
  normalizeProductName,
} from '../dist/src/services/normalization.js';

test('normalizes accents, case, punctuation and size tokens', () => {
  assert.equal(normalizeProductName('MILO® Cereal 500 g'), 'milo cereal');
  assert.equal(normalizeProductName('Milo Drink 250mL'), 'milo drink');
  assert.equal(normalizeProductName('Caféau Lait - 1L'), 'cafeau lait');
  assert.equal(normalizeBrand('Nestlé S.A.'), 'nestle s a');
});

test('returns null when there is no product text', () => {
  assert.equal(normalizeProductName(null), null);
  assert.equal(normalizeProductName('   '), null);
});

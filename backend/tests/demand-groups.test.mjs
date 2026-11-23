import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDemandGroupData } from '../dist/src/services/demand-groups.js';

test('builds a demand group with a normalized name', () => {
  const data = buildDemandGroupData({
    canonicalName: 'Milo® Powder 400g',
    brand: 'Nestlé',
    notes: 'Review with category manager',
    category: 'cat-1',
  });

  assert.equal(data.canonicalName, 'Milo® Powder 400g');
  assert.equal(data.normalizedName, 'milo powder');
  assert.equal(data.brand, 'Nestlé');
  assert.equal(data.category, 'cat-1');
});

test('rejects an empty canonical name', () => {
  assert.throws(
    () => buildDemandGroupData({ canonicalName: '' }),
    (error) => error?.details?.[0]?.field === 'canonicalName',
  );
});

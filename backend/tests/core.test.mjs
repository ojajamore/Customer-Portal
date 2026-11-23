import assert from 'node:assert/strict';
import test from 'node:test';

import { getContract } from '../dist/src/services/contract.js';
import { assertTransition } from '../dist/src/services/status.js';
import { normalizeSource } from '../dist/src/services/source.js';
import { validateFields } from '../dist/src/services/validation.js';

const contract = getContract();
const category = '00000000-0000-4000-8000-000000000001';

const valid = () => ({
  missing_product: {
    clientRequestId: '11111111-1111-4111-8111-111111111111',
    type: 'missing_product',
    productName: 'Milk',
    category,
  },
  product_suggestion: {
    clientRequestId: '22222222-2222-4222-8222-222222222222',
    type: 'product_suggestion',
    productName: 'Oat milk',
    category,
    description: 'Please stock this',
  },
  product_feedback: {
    clientRequestId: '33333333-3333-4333-8333-333333333333',
    type: 'product_feedback',
    productName: 'Bread',
    category,
    rating: 4,
    feedbackCategory: 'quality',
  },
  shopping_experience: {
    clientRequestId: '44444444-4444-4444-8444-444444444444',
    type: 'shopping_experience',
    rating: 5,
    feedbackCategory: 'checkout',
    comments: 'Fast checkout',
  },
});

test('validation matrix accepts all four types', () => {
  for (const [type, payload] of Object.entries(valid())) {
    assert.doesNotThrow(() => validateFields(payload, type), type);
  }
});

test('validation matrix enforces each required field', () => {
  for (const [type, payload] of Object.entries(valid())) {
    for (const field of contract.validation[type].required) {
      const invalidPayload = { ...payload };
      delete invalidPayload[field];
      assert.throws(
        () => validateFields(invalidPayload, type),
        (error) => error.code === 'VALIDATION_ERROR' && error.details[0].field === field,
        `${type}.${field}`,
      );
    }
  }
});

test('server-owned fields are rejected from clients', () => {
  for (const field of contract.fields.serverOnly) {
    assert.throws(
      () => validateFields({ ...valid().missing_product, [field]: 'x' }, 'missing_product'),
      (error) =>
        error.code === 'VALIDATION_ERROR' &&
        error.details.some((detail) => detail.field === field && detail.rule === 'forbidden'),
      field,
    );
  }
});

test('status transitions come from the contract', () => {
  assert.doesNotThrow(() => assertTransition('new', 'under_review'));
  assert.throws(
    () => assertTransition('new', 'resolved'),
    (error) => error.status === 400 && error.code === 'VALIDATION_ERROR',
  );
});

test('source tags fall back to the contract default', () => {
  assert.equal(normalizeSource('aisle'), 'aisle');
  assert.equal(normalizeSource('unknown'), contract.sourceTags.fallback);
});

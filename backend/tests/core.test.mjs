import assert from 'node:assert/strict';
import test from 'node:test';

import { getContract } from '../dist/src/services/contract.js';
import { assertTransition } from '../dist/src/services/status.js';
import { normalizeSource } from '../dist/src/services/source.js';
import { validateFields } from '../dist/src/services/validation.js';

const contract = getContract();
const category = '00000000-0000-4000-8000-000000000001';

const metadata = (type, fieldValues) => ({
  formType: type,
  submittedAt: '2026-11-24T00:00:00.000Z',
  storeLocation: 'Test store',
  fieldValues: { storeLocation: 'Test store', ...fieldValues },
});

const valid = () => ({
  missing_product: {
    clientRequestId: '11111111-1111-4111-8111-111111111111',
    type: 'missing_product',
    productName: 'Milk',
    category,
    ...metadata('missing_product', { productName: 'Milk', category }),
  },
  product_suggestion: {
    clientRequestId: '22222222-2222-4222-8222-222222222222',
    type: 'product_suggestion',
    productName: 'Oat milk',
    category,
    description: 'Please stock this',
    ...metadata('product_suggestion', { productName: 'Oat milk', category, whyStock: 'Please stock this' }),
  },
  product_feedback: {
    clientRequestId: '33333333-3333-4333-8333-333333333333',
    type: 'product_feedback',
    productName: 'Bread',
    rating: 4,
    feedbackCategory: 'quality',
    ...metadata('product_feedback', { productName: 'Bread', overallRating: 4, buyAgain: 'yes' }),
  },
  shopping_experience: {
    clientRequestId: '44444444-4444-4444-8444-444444444444',
    type: 'shopping_experience',
    rating: 5,
    feedbackCategory: 'checkout',
    comments: 'Fast checkout',
    ...metadata('shopping_experience', {
      feedbackTopics: ['checkout'],
      overallRating: 5,
      feedbackType: 'compliment',
      tellUsMore: 'Fast checkout',
    }),
  },
});

test('validation matrix accepts all four types', () => {
  for (const [type, payload] of Object.entries(valid())) {
    assert.doesNotThrow(() => validateFields(payload, type), type);
  }
});

test('empty optional rating group items are accepted', () => {
  const payload = valid().product_feedback;
  payload.fieldValues.detailRatings = { quality: null, value: null, taste: null, packaging: null };
  assert.doesNotThrow(() => validateFields(payload, 'product_feedback'));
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

test('feedbackCategory is rejected for forms that do not accept it', () => {
  for (const type of ['missing_product', 'product_suggestion']) {
    assert.throws(
      () => validateFields({ ...valid()[type], feedbackCategory: 'other' }, type),
      (error) =>
        error.code === 'VALIDATION_ERROR' &&
        error.details.some((detail) => detail.field === 'feedbackCategory' && detail.rule === 'forbidden'),
      type,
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
  assert.equal(normalizeSource('aisle1'), 'aisle1');
  assert.equal(normalizeSource('aisle2'), 'aisle2');
  assert.equal(normalizeSource('aisle3'), 'aisle3');
  assert.equal(normalizeSource('unknown'), contract.sourceTags.fallback);
});

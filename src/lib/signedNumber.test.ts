import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSignedDecimalDraft, parseSignedDecimalDraft } from './signedNumber';

test('preserves negative-number intermediate states', () => {
  assert.equal(normalizeSignedDecimalDraft('-'), '-');
  assert.equal(normalizeSignedDecimalDraft('-.'), '-.');
  assert.equal(parseSignedDecimalDraft('-'), null);
  assert.equal(parseSignedDecimalDraft('-.'), null);
});

test('parses complete negative amounts', () => {
  assert.equal(parseSignedDecimalDraft('-1'), -1);
  assert.equal(parseSignedDecimalDraft('-1234.56'), -1234.56);
  assert.equal(parseSignedDecimalDraft('-.5'), -0.5);
});

test('normalizes mobile punctuation variants', () => {
  assert.equal(normalizeSignedDecimalDraft('−88'), '-88');
  assert.equal(normalizeSignedDecimalDraft('-12，5'), '-12.5');
  assert.equal(normalizeSignedDecimalDraft('12,5'), '12.5');
});

test('rejects non-numeric drafts', () => {
  assert.equal(normalizeSignedDecimalDraft('1-2'), null);
  assert.equal(normalizeSignedDecimalDraft('abc'), null);
  assert.equal(normalizeSignedDecimalDraft('1.2.3'), null);
});

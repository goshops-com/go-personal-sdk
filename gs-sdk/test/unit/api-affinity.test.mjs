import assert from 'node:assert/strict';
import test, { beforeEach, afterEach, mock } from 'node:test';
import { resetDom, mockFetch, seedSession, flush, jsonResponse } from './helpers/env.mjs';
import { getAffinity } from '../../src/api/index.js';
import { clearAffinityCache } from '../../src/utils/affinityCache.js';

const MINUTE = 60 * 1000;
const AFFINITY = { productAffinity: { category: [{ id: 'Remeras', score: 4 }] }, customerAffinityEmbedding: [0.6, 0.8] };
const NEWER = { productAffinity: { category: [{ id: 'Jeans', score: 2 }] }, customerAffinityEmbedding: [0.8, 0.6] };
const WITHOUT_VECTOR = { productAffinity: { category: [{ id: 'Camperas', score: 1 }] } };

const stored = () => JSON.parse(localStorage.getItem('gs_affinity_cache'));

beforeEach(() => {
  resetDom();
  seedSession();
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
  mock.method(console, 'error', () => {});
});

afterEach(() => {
  mock.restoreAll();
  mock.timers.reset();
});

test('asks the server and saves the answer when nothing is saved', async () => {
  const calls = mockFetch(() => AFFINITY);

  assert.deepEqual(await getAffinity(), AFFINITY);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
  assert.equal(new URL(calls[0].url).pathname, '/channel/whoiam/affinity');
  assert.equal(stored().key, 'project-1::session-1');
  assert.deepEqual(stored().data, AFFINITY);
});

test('answers the saved affinity at once and refreshes it on every call', async () => {
  let response = AFFINITY;
  const calls = mockFetch(() => response);
  await getAffinity();

  response = NEWER;
  assert.deepEqual(await getAffinity(), AFFINITY);
  await flush();
  assert.equal(calls.length, 2);
  assert.deepEqual(await getAffinity(), NEWER);
});

test('simultaneous calls make independent requests', async () => {
  const calls = mockFetch(() => AFFINITY);
  await Promise.all([getAffinity(), getAffinity()]);
  assert.equal(calls.length, 2);
  assert.deepEqual(stored().data, AFFINITY);
});

test('waits for the server when the saved affinity is older than 30 minutes', async () => {
  let response = AFFINITY;
  mockFetch(() => response);
  await getAffinity();

  response = NEWER;
  mock.timers.tick(30 * MINUTE + 1);
  assert.deepEqual(await getAffinity(), NEWER);
});

test('ignoreCache waits for the server and saves the answer', async () => {
  let response = AFFINITY;
  const calls = mockFetch(() => response);
  await getAffinity();

  response = NEWER;
  assert.deepEqual(await getAffinity({ ignoreCache: true }), NEWER);
  assert.equal(calls.length, 2);
  assert.deepEqual(stored().data, NEWER);
});

test('does not reuse the affinity saved for another visitor', async () => {
  const calls = mockFetch(() => AFFINITY);
  await getAffinity();

  seedSession({ customer_id: 'customer-1' });
  await getAffinity();
  assert.equal(calls.length, 2);
  assert.equal(stored().key, 'project-1::customer-1');
});

test('an answer without vector does not replace a saved vector, unless it expired', async () => {
  let response = AFFINITY;
  mockFetch(() => response);
  await getAffinity();

  response = WITHOUT_VECTOR;
  await getAffinity({ ignoreCache: true });
  assert.deepEqual(stored().data, AFFINITY);

  mock.timers.tick(30 * MINUTE + 1);
  await getAffinity();
  assert.deepEqual(stored().data, WITHOUT_VECTOR);
});

test('empty answers are not saved', async () => {
  mockFetch(() => ({}));
  assert.deepEqual(await getAffinity(), {});
  assert.equal(localStorage.getItem('gs_affinity_cache'), null);
});

test('rejects when the server fails and nothing is saved', async () => {
  mockFetch(() => jsonResponse({}, { status: 500 }));
  await assert.rejects(getAffinity(), /GET request failed: 500/);
  assert.equal(localStorage.getItem('gs_affinity_cache'), null);
});

test('a failed background refresh keeps answering the saved affinity', async () => {
  let fail = false;
  mockFetch(() => (fail ? jsonResponse({}, { status: 500 }) : AFFINITY));
  await getAffinity();

  fail = true;
  assert.deepEqual(await getAffinity(), AFFINITY);
  await flush();
  assert.deepEqual(stored().data, AFFINITY);
});

test('a corrupt entry reads as nothing saved', async () => {
  localStorage.setItem('gs_affinity_cache', '{not json');
  const calls = mockFetch(() => AFFINITY);
  assert.deepEqual(await getAffinity(), AFFINITY);
  assert.equal(calls.length, 1);
});

test('clearAffinityCache removes the saved affinity', async () => {
  mockFetch(() => AFFINITY);
  await getAffinity();
  clearAffinityCache();
  assert.equal(localStorage.getItem('gs_affinity_cache'), null);
});

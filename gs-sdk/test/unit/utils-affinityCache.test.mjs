import assert from 'node:assert/strict';
import test, { beforeEach, afterEach, mock } from 'node:test';
import { resetDom } from './helpers/env.mjs';
import {
  getCachedAffinity,
  setCachedAffinity,
  isAffinityStale,
  clearAffinityCache,
} from '../../src/utils/affinityCache.js';

const OWNER = 'project-1::session-1';
const MINUTE = 60 * 1000;
const WITH_VECTOR = { productAffinity: { category: [] }, customerAffinityEmbedding: [0.6, 0.8] };
const WITHOUT_VECTOR = { productAffinity: { category: [{ id: 'Remeras', score: 4 }] } };

let now;

beforeEach(() => {
  resetDom();
  now = Date.now();
  mock.timers.enable({ apis: ['Date'], now });
});

afterEach(() => {
  mock.timers.reset();
});

test('returns what was saved for the same visitor', () => {
  setCachedAffinity(OWNER, WITH_VECTOR);
  assert.deepEqual(getCachedAffinity(OWNER), WITH_VECTOR);
});

test('ignores what was saved for another project or visitor', () => {
  setCachedAffinity(OWNER, WITH_VECTOR);
  assert.equal(getCachedAffinity('project-1::customer-9'), null);
  assert.equal(getCachedAffinity('project-2::session-1'), null);
});

test('expires after 30 minutes', () => {
  setCachedAffinity(OWNER, WITH_VECTOR);
  mock.timers.tick(30 * MINUTE + 1);
  assert.equal(getCachedAffinity(OWNER), null);
});

test('is stale after a minute, or when there is nothing for the visitor', () => {
  assert.equal(isAffinityStale(OWNER), true);
  setCachedAffinity(OWNER, WITH_VECTOR);
  assert.equal(isAffinityStale(OWNER), false);
  assert.equal(isAffinityStale('project-1::customer-9'), true);
  mock.timers.tick(MINUTE + 1);
  assert.equal(isAffinityStale(OWNER), true);
});

test('does not save empty responses', () => {
  setCachedAffinity(OWNER, {});
  setCachedAffinity(OWNER, null);
  assert.equal(localStorage.getItem('gs_affinity_cache'), null);
});

test('a response without vector does not replace a saved vector of the same visitor', () => {
  setCachedAffinity(OWNER, WITH_VECTOR);
  setCachedAffinity(OWNER, WITHOUT_VECTOR);
  assert.deepEqual(getCachedAffinity(OWNER), WITH_VECTOR);

  setCachedAffinity('project-1::customer-9', WITHOUT_VECTOR);
  assert.deepEqual(getCachedAffinity('project-1::customer-9'), WITHOUT_VECTOR);
});

test('a corrupt entry reads as empty', () => {
  localStorage.setItem('gs_affinity_cache', '{not json');
  assert.equal(getCachedAffinity(OWNER), null);
  assert.equal(isAffinityStale(OWNER), true);
});

test('clearAffinityCache removes the saved affinity', () => {
  setCachedAffinity(OWNER, WITH_VECTOR);
  clearAffinityCache();
  assert.equal(getCachedAffinity(OWNER), null);
});

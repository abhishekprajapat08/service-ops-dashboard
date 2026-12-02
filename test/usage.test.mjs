import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dashboard, prepareUsage } from '../usage.mjs';
import { makeApp } from '../routes.mjs';

const raw = JSON.parse(readFileSync(new URL('../data/service-usage.json', import.meta.url), 'utf8'));

test('normalizes the supplied data and keeps an incomplete day visible', () => {
  const dataset = prepareUsage(raw);
  const result = dashboard(dataset);
  assert.equal(dataset.services.length, 8);
  assert.equal(dataset.rows.length, 238);
  assert.equal(result.quality.duplicateRows, 1);
  assert.equal(result.quality.normalizedRows, 1);
  assert.equal(result.quality.conflictingRows, 2);
  assert.equal(result.quality.observedDays, 238);
  assert.equal(result.quality.expectedDays, 240);
  assert.equal(result.quality.missingLatencies, 2);
  assert.equal(result.summary.missingCosts, 1);
  assert.equal(result.summary.rate, result.summary.errors / result.summary.requests);

  const gap = dashboard(dataset, { service: 'web-gateway', from: '2026-10-19', to: '2026-10-19' });
  assert.equal(gap.daily[0].rate, null);
  assert.equal(gap.summary.cost, null);
  assert.deepEqual(gap.breakdown[0].missingDates, ['2026-10-19']);
  assert.equal(result.breakdown.find(row => row.name === 'web-gateway').change, null);
  assert.equal(result.alerts[0].service, 'search');
  assert.deepEqual(result.breakdown.find(row => row.name === 'payments-api').missingDates, ['2026-10-19']);

  const cost = dashboard(dataset, { service: 'search', from: '2026-10-09', to: '2026-10-09' });
  assert.equal(cost.summary.cost, null);
  assert.equal(cost.summary.requests, 273809);
});

test('serves a filtered snapshot and validates API inputs', async () => {
  const app = makeApp(raw, { '/': { body: '<h1>Service health</h1>', type: 'text/html' } });
  const get = path => app(new Request('http://localhost' + path));
  assert.equal(await get('/').text(), '<h1>Service health</h1>');
  assert.equal((await get('/api/meta').json()).services.length, 8);
  const response = get('/api/usage?service=Payments-API&from=2026-10-12&to=2026-10-12');
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.summary.requests, 92895);
  assert.equal(result.summary.cost, 92.04);
  assert.equal(result.alerts.length, 0);
  assert.equal(get('/api/usage?service=unknown').status, 400);
  assert.equal(get('/api/usage?from=2026-10-21&to=2026-10-01').status, 400);
  assert.equal(get('/api/usage?to=2026-10-31').status, 400);
  assert.equal(get('/api/usage?from=2026-02-30').status, 400);
});

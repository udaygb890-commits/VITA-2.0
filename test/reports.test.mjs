import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { buildReport, contextualAwareness, createReportRoutes } from '../clinician-reports.mjs';

test('fictional instructions require a signed preview and explicit selection', async () => {
  const db = new DatabaseSync(':memory:');
  class RequestError extends Error {}
  try {
    const routes = createReportRoutes({ db, journal: () => [], measurements: () => [], body: async payload => payload, RequestError });
    const preview = routes['POST /api/clinician/preview'];
    const confirm = routes['POST /api/clinician/confirm'];
    const list = routes['GET /api/clinician/instructions'];
    const text = 'Fictional visit summary\nInstructions:\n- Bring the journal.\n- Record the time of symptoms.';
    await assert.rejects(preview({ text }), RequestError);
    const draft = await preview({ text, fictional: true });
    assert.deepEqual(draft.instructions.map(instruction => instruction.text), ['Bring the journal.', 'Record the time of symptoms.']);
    assert.deepEqual(list(), []);
    const request = { draft: draft.draft, signature: draft.signature, selected: [4], confirmed: true };
    await assert.rejects(confirm({ ...request, confirmed: false }), RequestError);
    await assert.rejects(confirm({ ...request, draft: draft.draft + 'a' }), RequestError);
    await assert.rejects(confirm({ ...request, selected: [9] }), RequestError);
    assert.deepEqual(list(), []);
    assert.deepEqual(await confirm(request), { saved: 1 });
    assert.deepEqual(await confirm(request), { saved: 0 });
    assert.deepEqual(list().map(instruction => instruction.text), ['Record the time of symptoms.']);
  } finally {
    db.close();
  }
});

test('daily, weekly and monthly reports apply local dates and explicit event dates', () => {
  const now = new Date('2026-12-10T22:00:00Z');
  const events = [
    { id: 1, kind: 'symptom', text: 'Chest tightness during exercise.', loggedAt: '2026-12-10T22:00:00Z' },
    { id: 2, kind: 'activity', text: 'Walked.', occurredOn: '2026-12-06', loggedAt: '2026-12-10T22:00:00Z' },
    { id: 3, kind: 'sleep', text: 'Took a nap.', occurredOn: '2026-11-15', loggedAt: '2026-12-10T22:00:00Z' }
  ];
  const measurements = [{ id: 1, type: 'heart_rate', measuredAt: '2026-12-10T21:00:00Z', value: 88 }];
  const input = { zone: 'Asia/Kolkata', now, events, measurements, instructions: [] };
  const daily = buildReport({ ...input, period: 'daily' });
  assert.equal(daily.through, '2026-12-11');
  assert.deepEqual(daily.events.map(event => event.id), [1]);
  assert.equal(daily.measurementCounts[0].latest.value, 88);
  assert.equal(daily.awareness[0].severity, 'urgent');
  assert.match(daily.awareness[0].message, /If sudden chest discomfort/);
  assert.deepEqual(buildReport({ ...input, period: 'weekly' }).events.map(event => event.id), [1, 2]);
  assert.deepEqual(buildReport({ ...input, period: 'monthly' }).events.map(event => event.id), [1, 2, 3]);
  assert.deepEqual(contextualAwareness([{ kind: 'symptom', text: 'Felt tired, no chest pain.' }]), []);
});
